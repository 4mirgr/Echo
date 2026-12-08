import { expect, test } from "@playwright/test";

test("disabled scripting retains a local, manually opened reference viewer", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const requestedMedia: string[] = [];
  page.on("request", (request) => {
    if (/\.(mp4|webm)(?:$|\?)/.test(request.url()))
      requestedMedia.push(request.url());
  });
  await page.goto(baseURL!);
  await expect(page.locator("#compatibility-fallback")).toBeVisible();
  await expect(page.locator("#compatibility-status")).toContainText(
    "جاوااسکریپت فعال",
  );
  expect(requestedMedia).toEqual([]);
  await page
    .getByText("مشاهدهٔ کلیپ واقعی چهارحفره‌ای A4C", { exact: true })
    .click();
  await expect(
    page.getByAltText("فریم واقعی نمای چهارحفره‌ای؛ برای پخش کلیپ انتخاب کنید"),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "بازکردن فایل MP4" }),
  ).toHaveAttribute("href", /media\/a4c-normal\.mp4$/);
  await context.close();
});

test("missing canvas uses the static viewer instead of a blank workstation", async ({
  page,
}) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/");
  await expect(page.locator("#compatibility-status")).toContainText(
    "این مرورگر امکانات لازم",
  );
  await expect(page.locator("#compatibility-fallback")).toBeVisible();
  await expect(page.getByTestId("ultrasound-canvas")).toHaveCount(0);
  await page
    .getByText("مشاهدهٔ کلیپ واقعی چهارحفره‌ای A4C", { exact: true })
    .click();
  await page.locator("#compatibility-play").click();
  await expect(
    page.getByLabel("کلیپ واقعی چهارحفره‌ای؛ نمایشگر ساده"),
  ).toBeVisible();
});

test("failed application import preserves the simple reference viewer", async ({
  page,
}) => {
  await page.route("**/src/App.tsx*", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("#compatibility-status")).toContainText(
    "کارگاه تعاملی بارگذاری نشد",
  );
  await expect(page.locator("#compatibility-fallback")).toBeVisible();
});

test("the simple viewer decodes the alternate film after a broken MP4", async ({
  page,
}) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.clock.install();
  const attempted = page.waitForRequest("**/media/a4c-normal.mp4");
  await page.route("**/media/a4c-normal.mp4", (route) =>
    route.fulfill({ contentType: "video/mp4", body: "unreadable MP4" }),
  );
  await page.goto("/");
  await page.locator("#compatibility-fallback summary").click();
  await page.locator("#compatibility-play").click();
  await attempted;
  await page.clock.fastForward(16_000);
  await expect
    .poll(() =>
      page.locator("#compatibility-player video").evaluate((node) => {
        const video = node as HTMLVideoElement;
        return video.currentSrc.endsWith(".webm") && video.videoWidth > 0;
      }),
    )
    .toBe(true);
});

test("shared account session works without the newer native timeout API", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(AbortSignal, "timeout", {
      value: undefined,
      configurable: true,
    });
  });
  await page.route("**/api/account/session", (route) =>
    route.fulfill({
      json: {
        authenticated: true,
        account: {
          id: "compatible-student",
          role: "user",
          name: "کارآموز سازگاری",
          username: "student",
        },
      },
    }),
  );
  await page.goto("/echo/");
  await expect(
    page.getByRole("button", { name: "حساب کاربری", exact: true }),
  ).toContainText("کارآموز سازگاری");
  await expect(page.locator("#compatibility-fallback")).toBeHidden();
  expect(errors).toEqual([]);
});
