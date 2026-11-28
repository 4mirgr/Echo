import { describe, it, expect } from "vitest";
import { initialState } from "./types";
import { spectralSample, estimateGradient } from "./physics";

describe("real geometry to Doppler integration", () => {
  it("loses a PW inflow signal when the gate leaves the actual chamber", () => {
    const s = initialState();
    s.mode = "PW";
    expect(spectralSample(s, 0.6).valid).toBe(true);
    s.settings.sampleDepth = 3;
    expect(spectralSample(s, 0.6).valid).toBe(false);
  });
  it("rejects a quantitative PW gradient even when modeled inflow is detected", () => {
    const s = initialState();
    s.mode = "PW";
    s.settings.prf = 500;
    const sample = spectralSample(s, 0.6);
    expect(sample.aliased).toBe(true);
    expect(estimateGradient(sample).value).toBeNull();
  });
  it("keeps CW acquisition independent of image depth and irrelevant range gate", () => {
    const s = initialState();
    s.mode = "CW";
    s.scenario = "as";
    s.probe.tilt = -6;
    s.settings.velocityScale = 6;
    const first = spectralSample(s, 0.22);
    expect(first.valid).toBe(true);
    expect(first.target).toBe("aortic-jet");
    expect(Math.abs(first.measuredVelocity)).toBeGreaterThan(3);
    s.settings.sampleDepth = 3;
    s.settings.sampleWidth = 1;
    s.settings.depth = 8;
    const changed = spectralSample(s, 0.22);
    expect(changed.valid).toBe(true);
    expect(changed.measuredVelocity).toBeCloseTo(first.measuredVelocity, 2);
  });
  it("TDI samples tissue instead of blood and scales tissue velocity with heart rate", () => {
    const s = initialState();
    s.mode = "TDI";
    s.settings.sampleDepth = 12;
    s.settings.gateLateral = -0.16;
    s.settings.wallFilter = 0.1;
    s.settings.prf = 1000;
    const a = spectralSample(s, 0.2);
    expect(a.target).toBe("myocardium");
    expect(a.valid).toBe(true);
    s.heartRate = 144;
    const b = spectralSample(s, 0.2);
    expect(b.measuredVelocity).toBeCloseTo(a.measuredVelocity * 2, 6);
  });
});
