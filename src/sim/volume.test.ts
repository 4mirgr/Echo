import { describe, expect, it } from "vitest";
import { renderVolumeSlice, VOLUME_STUDY } from "./volume";
import type { VolumePose } from "./volume";

const neutral: VolumePose = {
  rotation: 0,
  tilt: 0,
  rock: 0,
  lateralMm: 0,
  elevationMm: 0,
};
const [nx, ny, nz] = VOLUME_STUDY.dimensions;
const [sx, sy, sz] = VOLUME_STUDY.spacingMm;
const phase = new Uint8Array(nx * ny * nz);
// An off-axis 8 mm sphere in a rectangular, anisotropic grid exposes swapped
// lateral/depth/elevation axes and incorrect voxel-aspect ratios.
for (let y = 0; y < ny; y++)
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const dx = x * sx - 108.5 * 0.77979 - 20,
        dy = y * sy - 103.5 * 0.76845,
        dz = z * sz - 62;
      if (dx * dx + dy * dy + dz * dz <= 64) phase[x + (z + y * nz) * nx] = 200;
    }
const volume = { frames: [phase, new Uint8Array(phase.length)] };

function draw(pose: VolumePose, index = 0, w = 175, h = 141) {
  const target = {
    width: w,
    height: h,
    data: new Uint8ClampedArray(w * h * 4),
  } as ImageData;
  renderVolumeSlice(volume, target, index, pose);
  return target;
}
function bounds(image: ImageData) {
  let minX = image.width,
    maxX = -1,
    minY = image.height,
    maxY = -1;
  for (let y = 0; y < image.height; y++)
    for (let x = 0; x < image.width; x++) {
      if (image.data[4 * (y * image.width + x)] < 100) continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  return { minX, maxX, minY, maxY };
}

describe("recorded volume reslice geometry", () => {
  it("preserves measured field of view, position and a circular section in mm", () => {
    const a = bounds(draw(neutral));
    expect((a.minX + a.maxX) / 2).toBeCloseTo(107, 0);
    expect(Math.abs((a.minY + a.maxY) / 2 - 62)).toBeLessThanOrEqual(1);
    expect(Math.abs(a.maxX - a.minX - (a.maxY - a.minY))).toBeLessThanOrEqual(
      1,
    );
    const b = bounds(draw(neutral, 0, 350, 141));
    expect(Math.abs(b.maxX - b.minX - (a.maxX - a.minX))).toBeLessThanOrEqual(
      1,
    );
    expect(b.maxY - b.minY).toBe(a.maxY - a.minY);
  });
  it("resamples neighbouring physical planes on rotation, fanning and elevation offset", () => {
    for (const pose of [{ rotation: 90 }, { tilt: 18 }, { elevationMm: 13 }]) {
      expect(bounds(draw({ ...neutral, ...pose })).maxX).toBe(-1);
    }
    const original = bounds(draw(neutral)),
      translated = bounds(draw({ ...neutral, lateralMm: 10 }));
    expect(original.minX - translated.minX).toBeCloseTo(10, 0);
    expect(bounds(draw({ ...neutral, rock: 12 })).minX).toBeLessThan(
      original.minX - 10,
    );
  });
  it("reads the selected recorded phase and draws black outside measured coverage", () => {
    expect(bounds(draw(neutral, 1)).maxX).toBe(-1);
    expect(bounds(draw(neutral, 8)).maxX).toBe(-1);
    const beyond = draw({ ...neutral, elevationMm: 500 });
    expect(bounds(beyond).maxX).toBe(-1);
    expect(beyond.data[3]).toBe(255);
    const preview = { frames: [phase] },
      target = draw(neutral, 1);
    renderVolumeSlice(preview, target, 7, neutral);
    expect(bounds(target)).toEqual(bounds(draw(neutral)));
  });
});
