import { expect, test, type Locator } from "@playwright/test";
import { clinicalStudies } from "../src/sim/recorded-windows";

async function frameSignature(video: Locator, stem: string) {
  return video.evaluate((element: HTMLVideoElement, name: string) => {
    if (
      !element.videoWidth ||
      element.readyState < element.HAVE_CURRENT_DATA ||
      ![".mp4", ".webm"].some((ext) =>
        element.currentSrc.endsWith(`/media/${name}${ext}`),
      )
    )
      return null;
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 48;
    const context = canvas.getContext("2d")!;
    context.drawImage(element, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let lit = 0;
    let hash = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 28) lit++;
      hash = (Math.imul(31, hash) + pixels[i]) | 0;
    }
    return lit > 30 ? hash : null;
  }, stem);
}

test("every recorded library study decodes and plays after switching films", async ({
  page,
}) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const select = page.locator("#clinical-study");
  const video = page.getByTestId("reference-video");
  // Visit the opening study last, exercising the same switch path for every film.
  for (const study of [...clinicalStudies.slice(1), clinicalStudies[0]]) {
    await test.step(study.filename, async () => {
      const stem = study.filename.replace(/\.webm$/, "");
      await select.selectOption({ label: study.title });
      await video.scrollIntoViewIfNeeded();
      await expect(video).toBeVisible();
      let first: number | null = null;
      await expect
        .poll(async () => (first = await frameSignature(video, stem)), {
          timeout: 12_000,
        })
        .not.toBeNull();
      await page
        .getByRole("button", { name: "پخش فیلم واقعی", exact: true })
        .click();
      await expect
        .poll(
          async () => {
            const next = await frameSignature(video, stem);
            return next !== null && next !== first;
          },
          { timeout: 12_000 },
        )
        .toBe(true);
    });
  }
});
