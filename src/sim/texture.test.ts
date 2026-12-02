import { describe, expect, it } from "vitest";
import { initialState } from "./types";
import {
  createRasterWorkspace,
  renderUltrasound,
  tissueSpeckle,
  nextRasterWidth,
  targetRasterWidth,
} from "./texture";

const brightness = (pixels: Uint8ClampedArray) =>
  pixels.reduce(
    (sum, value, index) => (index % 4 === 3 ? sum : sum + value),
    0,
  );

describe("tissue-space echo raster", () => {
  it("keeps scattering reproducible and spatially correlated through small scan-plane translations", () => {
    const a = tissueSpeckle([0.74, -0.42, 0.11], 2.5);
    expect(tissueSpeckle([0.74, -0.42, 0.11], 2.5)).toBe(a);
    expect(Math.abs(tissueSpeckle([0.741, -0.42, 0.11], 2.5) - a)).toBeLessThan(
      0.05,
    );
    expect(tissueSpeckle([0.74, -0.42, 1.11], 2.5)).not.toBe(a);
    expect(Number.isFinite(tissueSpeckle([0.74, -0.42, 0.11], 5))).toBe(true);
  });

  it("renders actual moving anatomy and changes the slice when the probe moves", () => {
    const state = initialState();
    const raster = createRasterWorkspace(192, 139);
    const first = renderUltrasound(state, 0.04, raster, true).slice();
    const contracting = renderUltrasound(state, 0.35, raster, true).slice();
    expect(brightness(first)).toBeGreaterThan(10000);
    expect(contracting).not.toEqual(first);
    state.probe.tilt = 18;
    expect(renderUltrasound(state, 0.04, raster, true)).not.toEqual(first);
  });

  it("preserves the same tissue image while a range gate changes in B mode", () => {
    const state = initialState();
    const raster = createRasterWorkspace(192, 139);
    const first = renderUltrasound(state, 0.63, raster, true).slice();
    state.settings.sampleDepth = 4;
    state.settings.gateLateral = 0.7;
    expect(renderUltrasound(state, 0.63, raster, true)).toEqual(first);
  });

  it("responds to acquisition gain and deep attenuation without creating bright blood noise", () => {
    const state = initialState();
    const raster = createRasterWorkspace(192, 139);
    state.settings.gain = 0;
    expect(brightness(renderUltrasound(state, 0.63, raster, true))).toBe(0);
    state.settings.gain = 35;
    const low = brightness(renderUltrasound(state, 0.63, raster, true));
    state.settings.gain = 80;
    expect(
      brightness(renderUltrasound(state, 0.63, raster, true)),
    ).toBeGreaterThan(low);
    state.probe.contact = 0;
    expect(
      brightness(renderUltrasound(state, 0.63, raster, true)),
    ).toBeLessThan(low / 10);
  });

  it("keeps grayscale channels equal in B mode and changes modeled flow on color inversion", () => {
    const state = initialState();
    const raster = createRasterWorkspace(192, 139);
    const pixels = renderUltrasound(state, 0.63, raster, true);
    for (let i = 0; i < pixels.length; i += 4) {
      expect(pixels[i]).toBe(pixels[i + 1]);
      expect(pixels[i]).toBe(pixels[i + 2]);
    }
    state.mode = "Color";
    state.settings.prf = 10000;
    const normal = renderUltrasound(state, 0.63, raster, true).slice();
    state.settings.invert = true;
    expect(renderUltrasound(state, 0.63, raster, true)).not.toEqual(normal);
  });
});

describe("bounded adaptive raster resolution", () => {
  it("uses a smaller raster for compact displays while keeping desktop resolution bounded", () => {
    expect(targetRasterWidth(320)).toBeLessThan(targetRasterWidth(1000));
    expect(targetRasterWidth(10000)).toBeLessThanOrEqual(384);
  });
  it("reduces sample count when a frame is over budget and never increases beyond its display target", () => {
    expect(nextRasterWidth(336, 384, 55)).toBeLessThan(336);
    expect(nextRasterWidth(240, 240, 5)).toBe(240);
    expect(nextRasterWidth(240, 384, 8)).toBeGreaterThan(240);
    expect(nextRasterWidth(336, 384, 22)).toBe(336);
  });
});
