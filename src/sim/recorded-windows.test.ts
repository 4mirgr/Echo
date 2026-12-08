import { describe, expect, it } from "vitest";
import {
  clinicalStudies,
  recordedPreset,
  placeRecordedProbe,
  matchRecordedPlane,
  planeStudies,
  windows,
} from "./recorded-windows";
import manifest from "../../research/media/manifest.json";

describe("recorded window acquisition", () => {
  it("maps each teaching pose to a distinct original recording of that plane", () => {
    expect(new Set(planeStudies.map((s) => s.filename)).size).toBe(9);
    for (const study of planeStudies) {
      const plane = study.plane!;
      const p = recordedPreset(plane.window);
      const result = matchRecordedPlane({
        ...p,
        probe: { ...p.probe, rotation: plane.rotation, tilt: plane.tilt },
      });
      expect(result.acquired).toBe(true);
      expect(result.nearest.filename).toBe(study.filename);
    }
    for (const study of clinicalStudies) {
      const media = manifest.assets.find(
        (asset) => asset.path === "research/media/" + study.filename,
      );
      expect(media?.fallback_path).toBeTruthy();
      expect(media?.poster_path).toBeTruthy();
    }
  });
  it("can move between acoustic windows and rejects missing contact and off-plane poses", () => {
    const p = recordedPreset();
    expect(placeRecordedProbe(p, ...windows.suprasternal.anchor)).toMatchObject(
      { window: "suprasternal", probe: { x: 0, y: 0 } },
    );
    for (const off of [
      { contact: 0 },
      { rotation: 30 },
      { x: -3 },
      { y: 2 },
      { rock: 20 },
    ]) {
      expect(
        matchRecordedPlane({ ...p, probe: { ...p.probe, ...off } }).acquired,
      ).toBe(false);
    }
  });
});
