import { describe, expect, it } from "vitest";
import { initialState, type Vec3 } from "./types";
import {
  getAcquisition,
  getPlane,
  sampleAnatomy,
  scanPoint,
  viewQuality,
} from "./anatomy";

const length = (v: Vec3) => Math.hypot(...v);
const distance = (a: Vec3, b: Vec3) => Math.hypot(...a.map((x, i) => x - b[i]));
const dot = (a: Vec3, b: Vec3) => a.reduce((s, x, i) => s + x * b[i], 0);

describe("one shared continuous scan plane", () => {
  it("keeps an orthonormal plane under combined probe maneuvers", () => {
    const state = initialState();
    state.probe = {
      ...state.probe,
      rotation: 37,
      tilt: -12,
      rock: 18,
      x: 1,
      y: -0.5,
    };
    const { forward, right, normal } = getPlane(state);
    for (const vector of [forward, right, normal])
      expect(length(vector)).toBeCloseTo(1, 10);
    expect(dot(forward, right)).toBeCloseTo(0, 10);
    expect(dot(forward, normal)).toBeCloseTo(0, 10);
    expect(dot(right, normal)).toBeCloseTo(0, 10);
  });

  it("rotates an off-axis point continuously instead of swapping recorded views", () => {
    const state = initialState();
    const original = scanPoint(state, 0.3, 10);
    state.probe.rotation = 0.1;
    const tinyMove = scanPoint(state, 0.3, 10);
    state.probe.rotation = 45;
    const largeMove = scanPoint(state, 0.3, 10);
    expect(distance(original, tinyMove)).toBeGreaterThan(0);
    expect(distance(original, tinyMove)).toBeLessThan(0.02);
    expect(distance(original, largeMove)).toBeGreaterThan(1);
  });

  it("both translations and both angular sweeps change the actual sampling plane", () => {
    for (const control of ["x", "y", "tilt", "rock"] as const) {
      const state = initialState();
      const original = scanPoint(state, 0.2, 10);
      state.probe[control] = control === "x" || control === "y" ? 1 : 10;
      expect(distance(original, scanPoint(state, 0.2, 10))).toBeGreaterThan(
        0.5,
      );
    }
  });

  it("presets sample the same LV at the same world coordinate", () => {
    const state = initialState();
    const point: Vec3 = [0.75, -0.4, 0];
    expect(sampleAnatomy(point, 0, "normal").structure).toBe("LV");
    state.view = "PSAX";
    const { origin, forward } = getPlane(state);
    const planePoint = scanPoint(state, 0, 9);
    expect(planePoint[2]).toBeCloseTo(0);
    expect(origin[2]).toBeLessThan(-8);
    expect(forward[2]).toBeCloseTo(1);
    expect(sampleAnatomy(planePoint, 0, "normal").structure).toBe("LV");
  });
});

describe("animated 3D anatomy", () => {
  it("contracts the LV cavity and thickens myocardium between ED and ES", () => {
    const edge: Vec3 = [2.4, -0.4, 0];
    expect(sampleAnatomy(edge, 0, "normal").structure).toBe("LV");
    expect(sampleAnatomy(edge, 0.4, "normal").structure).toBe("myocardium");
    const muscle = sampleAnatomy([2.7, -0.4, 0], 0.2, "normal");
    expect(muscle.echo).toBeGreaterThan(0.3);
    expect(muscle.tissueVelocity[0]).toBeLessThan(0);
  });

  it("contains four cavities and an aortic lumen in genuinely different 3D positions", () => {
    const landmarks: [Vec3, string][] = [
      [[0.75, -0.4, 0], "LV"],
      [[-2.3, -0.4, 0], "RV"],
      [[0.9, 3.6, 0], "LA"],
      [[-1.8, 3.6, 0], "RA"],
      [[0.35, 3.8, -1.35], "aorta"],
    ];
    for (const [point, name] of landmarks)
      expect(sampleAnatomy(point, 0, "normal").structure).toBe(name);
    expect(sampleAnatomy([0, 0, 8], 0, "normal").structure).toBe("background");
  });

  it("returns a periodic model rather than a discontinuity at cycle boundaries", () => {
    const point: Vec3 = [2.7, -0.4, 0];
    expect(sampleAnatomy(point, 0, "mr")).toEqual(
      sampleAnatomy(point, 1, "mr"),
    );
    expect(sampleAnatomy(point, -0.8, "normal").tissueVelocity[0]).toBeCloseTo(
      sampleAnatomy(point, 0.2, "normal").tissueVelocity[0],
    );
  });

  it("samples papillary muscles and their chordal attachments inside the 3D LV cavity", () => {
    expect(sampleAnatomy([1.82, -0.92, 0.2], 0, "normal").structure).toBe(
      "papillary-muscle",
    );
    expect(sampleAnatomy([1.5, 0.92, 0.12], 0, "normal").structure).toBe(
      "chordae",
    );
    // Moving the plane behind these structures must lose the actual feature.
    expect(sampleAnatomy([1.5, 0.92, 0.9], 0, "normal").structure).not.toBe(
      "chordae",
    );
    expect(
      sampleAnatomy([1.82, -0.92, 0.2], 0.2, "normal").tissueVelocity[0],
    ).toBeLessThan(0);
  });

  it("moves the mitral leaflet from a coaptation surface to an open funnel", () => {
    expect(sampleAnatomy([1.4, 2.11, 0], 0.2, "normal").structure).toBe(
      "mitral-valve",
    );
    expect(sampleAnatomy([1.4, 1.9, 0], 0.6, "normal").structure).toBe(
      "mitral-valve",
    );
    expect(sampleAnatomy([1.4, 1.9, 0], 0.2, "normal").structure).not.toBe(
      "mitral-valve",
    );
    expect(sampleAnatomy([1.4, 2.11, 0], 0.6, "normal").structure).not.toBe(
      "mitral-valve",
    );
    expect(
      Math.abs(
        sampleAnatomy([1.4, 2.15, 0], 0.45, "normal").echo -
          sampleAnatomy([1.4, 2.15, 0], 0.45000001, "normal").echo,
      ),
    ).toBeLessThan(0.01);
  });

  it("wraps the RV cavity anteriorly around the LV while preserving their separating septum", () => {
    expect(sampleAnatomy([-0.8, 0, -2.3], 0, "normal").structure).toBe("RV");
    expect(sampleAnatomy([-1.3, 0, 0], 0, "normal").structure).toBe(
      "myocardium",
    );
    expect(sampleAnatomy([0.75, 0, 0], 0, "normal").structure).toBe("LV");
  });

  it("adds real spatial pericardial and thoracic fascia reflectors rather than screen overlays", () => {
    const pericardium = sampleAnatomy([3.16, -0.4, 0], 0, "normal");
    expect(pericardium.structure).toBe("pericardium");
    expect(pericardium.echo).toBeGreaterThan(0.6);
    expect(sampleAnatomy([0, -8.4, 0], 0, "normal").structure).toBe(
      "thoracic-fascia",
    );
    expect(sampleAnatomy([0, 0, -7.5], 0, "normal").structure).toBe(
      "thoracic-fascia",
    );
    expect(sampleAnatomy([0, 0, 8], 0, "normal").structure).toBe("background");
  });
});

describe("acquisition eligibility and real geometric sampling", () => {
  it("loses a PW signal when the gate leaves the modeled flow", () => {
    const state = initialState();
    state.mode = "PW";
    const flow = getAcquisition(state, 0.6);
    expect(flow.valid).toBe(true);
    expect(flow.target).toBe("mitral-inflow");
    expect(flow.velocity).toBeGreaterThan(0.2);
    state.settings.sampleDepth = 3;
    expect(getAcquisition(state, 0.6).valid).toBe(false);
    state.settings.sampleDepth = 10;
    state.settings.gateLateral = 0.95;
    expect(getAcquisition(state, 0.6).valid).toBe(false);
  });

  it("derives the sign from flow relative to the transducer", () => {
    const state = initialState();
    state.mode = "CW";
    state.scenario = "mr";
    const jet = getAcquisition(state, 0.2);
    expect(jet.valid).toBe(true);
    expect(jet.target).toBe("mitral-regurgitation");
    expect(jet.velocity).toBeLessThan(-3);
    state.scenario = "normal";
    expect(Math.abs(getAcquisition(state, 0.2).velocity)).toBeLessThan(2);
  });

  it("CW is independent of the PW range gate, while off-axis CW loses the jet", () => {
    const state = initialState();
    state.mode = "CW";
    state.scenario = "mr";
    const jet = getAcquisition(state, 0.2);
    state.settings.sampleDepth = 2;
    state.settings.sampleWidth = 1;
    expect(getAcquisition(state, 0.2)).toEqual(jet);
    state.probe.y = 5;
    expect(getAcquisition(state, 0.2).valid).toBe(false);
  });

  it("requires the apical beam to tilt into the posterior aortic root for an AS jet", () => {
    const state = initialState();
    state.mode = "CW";
    state.scenario = "as";
    expect(getAcquisition(state, 0.2).target).not.toBe("aortic-jet");
    state.probe.tilt = -6;
    const aligned = getAcquisition(state, 0.2);
    expect(aligned.valid).toBe(true);
    expect(aligned.target).toBe("aortic-jet");
    expect(aligned.velocity).toBeLessThan(-3.5);
  });

  it("preserves diastolic mitral inflow in the MR scenario after its systolic jet ends", () => {
    const state = initialState();
    state.mode = "PW";
    state.scenario = "mr";
    state.settings.sampleDepth = 12.4;
    const filling = getAcquisition(state, 0.6);
    expect(filling.valid).toBe(true);
    expect(filling.target).toBe("mitral-inflow");
    expect(filling.velocity).toBeGreaterThan(0.5);
  });

  it("low contact loses all usable acquisition quality", () => {
    const state = initialState();
    state.mode = "PW";
    expect(viewQuality(state)).toBeGreaterThan(0.7);
    state.probe.contact = 0;
    expect(viewQuality(state)).toBe(0);
    expect(getAcquisition(state, 0.6).valid).toBe(false);
    state.probe.contact = 85;
    state.probe.x = 12;
    expect(viewQuality(state)).toBeLessThan(0.01);
  });

  it("obtains tissue Doppler only from myocardial tissue, scaled by actual heart rate", () => {
    const state = initialState();
    state.mode = "TDI";
    state.settings.sampleDepth = 10;
    expect(getAcquisition(state, 0.2).valid).toBe(false);
    // A4C beam tilted laterally onto the basal inferoseptal modeled myocardium.
    state.settings.gateLateral = -0.16;
    state.settings.sampleDepth = 12;
    const reference = getAcquisition(state, 0.2);
    expect(reference.valid).toBe(true);
    expect(reference.target).toBe("myocardium");
    state.heartRate = 144;
    expect(getAcquisition(state, 0.2).tissueVelocity).toBeCloseTo(
      reference.tissueVelocity * 2,
    );
  });
});
