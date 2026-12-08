import { expect, test, type Page } from "@playwright/test";

const activeCine = /\/media\/a4c-normal\.(mp4|webm)$/;

async function openClips(page: Page, path = "/") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "کلیپ واقعی", exact: true }).click();
}

for (const first of ["mp4", "webm"]) {
  test(`recovers from an unreadable ${first} source using the other encoding`, async ({
    page,
  }) => {
    await page.addInitScript((first) => {
      const original = HTMLMediaElement.prototype.canPlayType;
      HTMLMediaElement.prototype.canPlayType = function (mime) {
        if (mime.startsWith("video/mp4"))
          return first === "mp4" ? "probably" : "";
        return original.call(this, mime);
      };
    }, first);
    let rejected = 0;
    await page.route(activeCine, (route) => {
      if (
        route
          .request()
          .url()
          .endsWith("." + first)
      ) {
        rejected++;
        return route.fulfill({
          contentType: "text/html",
          body: "<h1>Unavailable</h1>",
        });
      }
      return route.continue();
    });
    await openClips(page);
    const video = page.getByTestId("reference-video");
    await expect
      .poll(() =>
        video.evaluate((v: HTMLVideoElement) =>
          v.readyState >= 2 ? v.currentSrc : "",
        ),
      )
      .toMatch(first === "mp4" ? /\.webm$/ : /\.mp4$/);
    expect(rejected).toBeGreaterThan(0);
  });
}

test("retries both formats from the beginning after a temporary outage", async ({
  page,
}) => {
  let first = "";
  let offline = true;
  await page.route(activeCine, (route) => {
    const url = route.request().url();
    first ||= url;
    return offline || url !== first
      ? route.fulfill({ status: 503, body: "" })
      : route.continue();
  });
  await openClips(page);
  const retry = page.getByRole("button", { name: "تلاش دوباره", exact: true });
  await expect(retry).toBeVisible();
  offline = false;
  await retry.click();
  const video = page.getByTestId("reference-video");
  await expect
    .poll(() =>
      video.evaluate((v: HTMLVideoElement) =>
        v.readyState >= 2 ? v.currentSrc : "",
      ),
    )
    .toBe(first);
});

test("a silent media request times out and decodes the alternate source", async ({
  page,
}) => {
  await page.clock.install();
  let stalled = "";
  await page.route(activeCine, (route) => {
    const url = route.request().url();
    stalled ||= url;
    if (url !== stalled) return route.continue();
    // Simulate a connection that hangs without firing the video's error event.
  });
  await openClips(page);
  await expect.poll(() => stalled).not.toBe("");
  await page.clock.fastForward(16_000);
  const video = page.getByTestId("reference-video");
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(2);
  expect(await video.evaluate((v: HTMLVideoElement) => v.currentSrc)).not.toBe(
    stalled,
  );
});

test("expired access exposes the mounted site's sign-in action", async ({
  page,
}) => {
  await page.route("**/api/account/session", (route) =>
    route.fulfill({ json: { authenticated: false, canRefresh: false } }),
  );
  await page.route(activeCine, (route) =>
    route.fulfill({ status: 401, body: "" }),
  );
  await openClips(page, "/echo/");
  await expect(
    page
      .getByTestId("reference-player")
      .getByRole("link", { name: "ورود دوباره به حساب سایت" }),
  ).toHaveAttribute("href", "/pages/account.html?next=%2Fecho%2F");
});

test("refreshable account renews and reloads a protected clip once", async ({
  page,
}) => {
  let denied = true;
  let expired = false;
  let refreshes = 0;
  const signedIn = {
    authenticated: true,
    account: {
      id: "learner",
      role: "user",
      name: "کارآموز",
      username: "learner",
    },
  };
  await page.route("**/api/account/session", (route) =>
    expired && denied
      ? route.fulfill({ status: 401, body: "" })
      : route.fulfill({ json: signedIn }),
  );
  await page.route("**/api/account/refresh", (route) => {
    refreshes++;
    denied = false;
    return route.fulfill({ json: signedIn });
  });
  await page.route(activeCine, (route) => {
    if (route.request().method() === "HEAD") expired = true;
    return denied ? route.fulfill({ status: 401, body: "" }) : route.continue();
  });
  await openClips(page, "/echo/");
  await expect
    .poll(() =>
      page
        .getByTestId("reference-video")
        .evaluate((v: HTMLVideoElement) => v.readyState),
    )
    .toBeGreaterThanOrEqual(2);
  expect(refreshes).toBe(1);
});

test("switching studies releases the previous player and its network source", async ({
  page,
}) => {
  await openClips(page);
  const old = await page.getByTestId("reference-video").elementHandle();
  await expect
    .poll(() =>
      old!.evaluate((element) => (element as HTMLVideoElement).readyState),
    )
    .toBeGreaterThanOrEqual(2);
  await page
    .getByLabel("فیلم معاینه", { exact: true })
    .selectOption({ label: "محور بلند پاراسترنال · طبیعی" });
  await expect
    .poll(() =>
      old!.evaluate((element) => {
        const video = element as HTMLVideoElement;
        return !video.isConnected && video.paused && !video.getAttribute("src");
      }),
    )
    .toBe(true);
  await expect
    .poll(() =>
      page
        .getByTestId("reference-video")
        .evaluate((v: HTMLVideoElement) =>
          v.readyState >= 2 ? v.currentSrc : "",
        ),
    )
    .toMatch(/plax-normal\.(mp4|webm)$/);
});
