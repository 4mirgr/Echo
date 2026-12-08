import { test, expect } from "@playwright/test";

test("probe rotation, tilt and skin placement acquire real planes and skip unsupported angles", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const video = page.getByTestId("reference-video");
  const sourceContains = async (slug: string) => {
    await expect
      .poll(() =>
        video.evaluate(
          (v: HTMLVideoElement, expected: string) =>
            v.readyState >= 2 &&
            v.videoWidth > 100 &&
            v.currentSrc.includes(expected),
          slug,
        ),
      )
      .toBe(true);
  };
  await sourceContains("a4c-normal");
  const pixels = () =>
    video.evaluate((v: HTMLVideoElement) => {
      const c = document.createElement("canvas");
      c.width = 32;
      c.height = 24;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(v, 0, 0, c.width, c.height);
      return Array.from(ctx.getImageData(0, 0, c.width, c.height).data).filter(
        (_, i) => i % 4 === 0,
      );
    });
  const a4c = await pixels();
  const rotation = page.getByLabel("Rotation", { exact: true });
  await rotation.fill("30");
  await expect(page.getByText("در این زاویه فیلمی ثبت نشده است")).toBeVisible();
  await expect(video).toHaveCount(0);
  await rotation.fill("60");
  await sourceContains("a2c-normal");
  const a2c = await pixels();
  expect(
    a2c.filter((value, i) => Math.abs(value - a4c[i]) > 10).length,
  ).toBeGreaterThan(35);
  await rotation.fill("120");
  await sourceContains("a3c-normal");
  await rotation.fill("0");
  await page.getByLabel("Tilt", { exact: true }).fill("20");
  await sourceContains("a5c-normal");
  await page.getByRole("button", { name: "پاراسترنال", exact: true }).click();
  await sourceContains("plax-normal");
  await rotation.fill("90");
  await sourceContains("psax-papillary-normal");
  await page.getByLabel("Tilt", { exact: true }).fill("22");
  await sourceContains("psax-apical-normal");
  await page.getByLabel("Contact", { exact: true }).fill("0");
  await expect(page.getByText("تماس پروب را بیشتر کن")).toBeVisible();
  await page.getByRole("button", { name: "سوپراسترنال", exact: true }).click();
  await sourceContains("suprasternal-normal");
  const map = page.getByRole("application", { name: "Probe placement" });
  await map.scrollIntoViewIfNeeded();
  const point = await map.evaluate((svgElement) => {
    const svg = svgElement as unknown as SVGSVGElement;
    const subcostal = svg.createSVGPoint();
    subcostal.x = 150;
    subcostal.y = 178;
    const pt = subcostal.matrixTransform(svg.getScreenCTM()!);
    return { x: pt.x, y: pt.y };
  });
  await page.mouse.click(point.x, point.y);
  await sourceContains("subcostal-normal");
});
