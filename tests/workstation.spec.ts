import { test, expect, type Page } from "@playwright/test";

async function openModel(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "مدل تعاملی", exact: true }).click();
}

test("workstation modes, probe, freeze, and reference remain distinct", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openModel(page);
  await expect(
    page.getByRole("heading", { name: "کارگاه اکوکاردیوگرافی" }),
  ).toBeVisible();
  await expect(page.getByTestId("ultrasound-canvas")).toBeVisible();
  await page.getByRole("button", { name: "PW", exact: true }).click();
  await expect(page.getByTestId("spectral-canvas")).toBeVisible();
  await expect(page.getByLabel("Gate depth", { exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "CW", exact: true }).click();
  await expect(page.getByLabel("Gate depth", { exact: true })).toHaveCount(0);
  await expect(
    page.getByLabel("Velocity scale", { exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Freeze", exact: true }).click();
  const before = await page.getByTestId("phase-value").textContent();
  await page.waitForTimeout(400);
  expect(await page.getByTestId("phase-value").textContent()).toBe(before);
  await page.getByRole("button", { name: "Next frame", exact: true }).click();
  expect(await page.getByTestId("phase-value").textContent()).not.toBe(before);
  await page.getByRole("button", { name: "کلیپ واقعی", exact: true }).click();
  await expect(page.getByTestId("reference-player")).toBeVisible();
  await expect(page.getByLabel("Gain", { exact: true })).toBeDisabled();
  expect(errors).toEqual([]);
});

test("probe changes the rendered scan and resets reproducibly", async ({
  page,
}) => {
  await openModel(page);
  await page.getByRole("button", { name: "Freeze", exact: true }).click();
  const canvas = page.getByTestId("ultrasound-canvas");
  await expect(canvas).toBeVisible();
  const before = await canvas.screenshot();
  await page.getByLabel("Tilt", { exact: true }).fill("25");
  await page.waitForTimeout(150);
  const after = await canvas.screenshot();
  expect(before.equals(after)).toBe(false);
  await page.getByRole("button", { name: "Reset probe", exact: true }).click();
  await expect(page.getByLabel("Tilt", { exact: true })).toHaveValue("0");
});

test("guided training, record and replay work without an account", async ({
  page,
}) => {
  await openModel(page);
  await page
    .getByRole("button", { name: "Start recording", exact: true })
    .click();
  await page.getByRole("button", { name: "Color", exact: true }).click();
  await page.waitForTimeout(400);
  await page
    .getByRole("button", { name: "Stop recording", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Replay session", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Replay session", exact: true })
    .click();
  await expect(page.getByTestId("replay-status")).toBeVisible();
  await expect(page.getByTestId("replay-status")).not.toBeVisible({
    timeout: 10000,
  });
});

test("mobile layout keeps all major panels accessible without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openModel(page);
  await expect(page.getByTestId("ultrasound-canvas")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);
  await expect(page.getByLabel("Tilt", { exact: true })).toBeVisible();
});

test("valid UI presets remain recordable after reducing imaging depth", async ({
  page,
}) => {
  await openModel(page);
  await page.getByLabel("Depth", { exact: true }).fill("8");
  await page.getByRole("button", { name: "TDI", exact: true }).click();
  await page.getByLabel("View", { exact: true }).selectOption("PSAX");
  await page
    .getByRole("button", { name: "Start recording", exact: true })
    .click();
  await page.waitForTimeout(200);
  await page
    .getByRole("button", { name: "Stop recording", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Export session", exact: true }),
  ).toBeEnabled();
});

test("a frozen ten-minute recording auto-stops and stays replayable", async ({
  page,
}) => {
  await page.clock.install();
  await openModel(page);
  await page
    .getByRole("button", { name: "Start recording", exact: true })
    .click();
  await page.getByRole("button", { name: "Freeze", exact: true }).click();
  await page.clock.fastForward(601_000);
  await expect(
    page.getByRole("button", { name: "Stop recording", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Replay session", exact: true }),
  ).toBeEnabled();
});

test("keyboard users can exit the guide and return to the opening control", async ({
  page,
}) => {
  await page.goto("/");
  const help = page.getByRole("button", { name: "Help", exact: true });
  await help.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(help).toBeFocused();
});

test("hosted Echo uses the shared account menu and preserves failed logout", async ({
  page,
}) => {
  let logoutFailed = true;
  const identity = {
    id: "shared-learner",
    name: "کارآموز اکو",
    username: "learner",
    role: "user",
  };
  await page.route("**/api/account/**", async (route) => {
    if (route.request().url().endsWith("/logout"))
      return route.fulfill({
        status: logoutFailed ? 503 : 200,
        json: logoutFailed
          ? { error: "account_unavailable" }
          : { authenticated: false, account: null },
      });
    return route.fulfill({ json: { authenticated: true, account: identity } });
  });
  await page.route("**/pages/account.html?*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<h1>Shared account</h1>",
    }),
  );
  await page.goto("/echo/");
  const menu = page.getByRole("button", { name: "حساب کاربری", exact: true });
  await expect(menu).toContainText(identity.name);
  await menu.click();
  await expect(
    page.locator('nav[aria-label="حساب مشترک سایت"] a[href="/intmed/"]'),
  ).toBeVisible();
  await expect(
    page.locator(
      'nav[aria-label="حساب مشترک سایت"] a[href="/respiratory/ventilator/"]',
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "خروج از حساب", exact: true }).click();
  await expect(menu).toContainText(identity.name);
  await expect(page.locator(".site-account-logout-error")).toBeVisible();
  logoutFailed = false;
  await page
    .getByRole("button", { name: "تلاش دوباره برای خروج", exact: true })
    .click();
  await expect(page).toHaveURL(/\/pages\/account\.html\?next=%2Fecho%2F/);
});

test("hosted account refresh keeps a long username usable on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/account/session", (route) =>
    route.fulfill({ status: 401, json: { error: "sign_in_required" } }),
  );
  await page.route("**/api/account/refresh", (route) =>
    route.fulfill({
      json: {
        authenticated: true,
        account: {
          id: "shared-learner",
          name: "کارآموز آموزش قلب و اکوکاردیوگرافی",
          username: "learner",
          role: "user",
        },
      },
    }),
  );
  await page.goto("/echo/");
  const menu = page.getByRole("button", { name: "حساب کاربری", exact: true });
  await expect(menu).toContainText("کارآموز");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await menu.click();
  const box = await page
    .locator('nav[aria-label="حساب مشترک سایت"]')
    .boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(391);
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
});

test("the first scan is a real case and comparison follows the modeled view", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const video = page.getByTestId("reference-video");
  await expect(video).toBeVisible();
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth))
    .toBeGreaterThan(0);
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await page
    .getByLabel("فیلم معاینه")
    .selectOption({ label: "محور بلند · نارسایی میترال با داپلر رنگی" });
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentSrc))
    .toContain("plax-color-mr");
  await page.getByRole("button", { name: "مدل تعاملی", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Color", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("button", { name: "مقایسه با تصویر واقعی همین نما" })
    .click();
  const still = page.locator(".reference-compare img");
  await expect(still).toHaveAttribute("src", /plax-color-mr.jpg$/);
  await expect
    .poll(() => still.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await page.getByLabel("View", { exact: true }).selectOption("A4C");
  await expect(still).toHaveCount(0);
});
