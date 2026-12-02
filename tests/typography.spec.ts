import { test, expect } from "@playwright/test";

for (const width of [320, 768, 1920]) {
  test(`reference and modeled workstation fit ${width}px with usable local-font controls`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByTestId("reference-player")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: "مدل تعاملی", exact: true }).click();
    await expect(page.getByTestId("ultrasound-canvas")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    const formFonts = await page.evaluate(() =>
      [...document.querySelectorAll("button, input, select, textarea")]
        .filter((element) => element.getBoundingClientRect().height > 0)
        .map((element) => getComputedStyle(element).fontFamily),
    );
    expect(formFonts.length).toBeGreaterThan(10);
    expect(formFonts.every((family) => family.includes("Vazirmatn"))).toBe(
      true,
    );
    const slider = await page.getByLabel("Tilt", { exact: true }).boundingBox();
    expect(slider!.height).toBeGreaterThanOrEqual(24);
  });
}

test("static regular and bold baseline CSS faces decode from local WOFF assets", async ({
  page,
}) => {
  const loadedWoff = new Set<string>();
  page.on("response", (response) => {
    if (response.status() === 200 && response.url().endsWith(".woff"))
      loadedWoff.add(new URL(response.url()).pathname);
  });
  await page.goto("/");
  await expect(page.getByTestId("reference-player")).toBeVisible();
  // Exercise the non-variable baseline in a modern test engine, without changing
  // the bundled @font-face declarations or replacing their source URLs.
  await page.addStyleTag({
    content:
      "html:root, html:root button, html:root input, html:root select { font-family: Vazirmatn, Tahoma, sans-serif !important; }",
  });
  const weights = await page.evaluate(async () => {
    const loaded: string[] = [];
    for (const weight of [400, 700]) {
      const faces = await document.fonts.load(
        `${weight} 14px Vazirmatn`,
        "اکوکاردیوگرافی",
      );
      if (!faces.length || faces.some((face) => face.status !== "loaded"))
        throw new Error("Static Persian baseline face failed to load");
      loaded.push(...faces.map((face) => face.weight));
    }
    return loaded;
  });
  expect(weights).toContain("400");
  expect(weights).toContain("700");
  expect(loadedWoff.has("/fonts/Vazirmatn-Regular.woff")).toBe(true);
  expect(loadedWoff.has("/fonts/Vazirmatn-Bold.woff")).toBe(true);
});

test("shared account navigation stays within a 320px viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.route("**/api/account/**", (route) =>
    route.fulfill({
      json: {
        authenticated: true,
        account: {
          id: "typography-fixture",
          role: "user",
          name: "کاربر آزمایشی با نام طولانی برای کنترل نمایش حساب",
          username: "typography-fixture",
        },
      },
    }),
  );
  await page.goto("/echo/");
  await page.getByRole("button", { name: "حساب کاربری", exact: true }).click();
  const menu = page.locator('nav[aria-label="حساب مشترک سایت"]');
  await expect(menu).toBeVisible();
  const box = await menu.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
