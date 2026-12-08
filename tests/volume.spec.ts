import { expect, test } from "@playwright/test";
import type { Locator } from "@playwright/test";

function sampledPixels(canvas: Locator) {
  return canvas.evaluate((el) => {
    const node = el as HTMLCanvasElement;
    const rgba = node
      .getContext("2d")!
      .getImageData(0, 0, node.width, node.height).data;
    const sample: number[] = [];
    for (let y = 0; y < node.height; y += 6) {
      for (let x = 0; x < node.width; x += 6)
        sample.push(rgba[(y * node.width + x) * 4]);
    }
    return sample;
  });
}

test("a real volume changes slice within one recorded phase and animates across acquired phases", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const requests: string[] = [];
  page.on("request", (req) => {
    if (/\/volume\/.+\.jpg/.test(req.url())) requests.push(req.url());
  });
  await page.goto("/");
  const open = page.getByRole("button", {
    name: "برش از حجم واقعی",
    exact: true,
  });
  await expect(open).toBeVisible();
  expect(requests).toEqual([]);
  await open.click();
  const canvas = page.getByTestId("volume-canvas");
  await canvas.scrollIntoViewIfNeeded();
  await expect
    .poll(
      async () => (await sampledPixels(canvas)).filter((v) => v > 25).length,
    )
    .toBeGreaterThan(80);
  const a = await sampledPixels(canvas);
  const changed = async (before: number[]) =>
    (await sampledPixels(canvas)).filter((v, i) => Math.abs(v - before[i]) > 5)
      .length;
  const control = page.getByRole("slider", { name: "چرخش برش روی تصویر" });
  await control.focus();
  for (let i = 0; i < 10; i++) await control.press("ArrowRight");
  await expect(control).toHaveAttribute("aria-valuenow", "20");
  await expect.poll(() => changed(a)).toBeGreaterThan(50);
  await expect(page.getByRole("slider", { name: "فاز ثبت‌شده" })).toHaveValue(
    "0",
  );
  const b = await sampledPixels(canvas);
  await page.getByRole("slider", { name: "فاز ثبت‌شده" }).fill("4");
  await expect.poll(() => changed(b)).toBeGreaterThan(50);
  await page.getByRole("button", { name: "پخش فازهای حجمی" }).click();
  await expect(
    page.getByRole("slider", { name: "فاز ثبت‌شده" }),
  ).not.toHaveValue("4");
});

test("a volume that failed to download can be retried on the same screen", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const atlas = "**/volume/vol-a-aw1-p00.jpg";
  await page.route(atlas, (route) => route.abort());
  await page.goto("/");
  await page
    .getByRole("button", { name: "برش از حجم واقعی", exact: true })
    .click();
  const viewer = page.getByRole("region", { name: "برش حجمی واقعی" });
  await expect(viewer.getByRole("alert")).toBeVisible();
  await page.unroute(atlas);
  await viewer.getByRole("button", { name: "تلاش دوباره" }).click();
  await expect(viewer.getByTestId("volume-canvas")).toBeVisible();
});
