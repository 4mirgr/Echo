import { describe, it, expect } from "vitest";
import { ecgVoltage } from "./ecg";
describe("ECG alignment with the modeled cardiac phase", () => {
  it("places QRS at end-diastole phase zero rather than end-systole", () => {
    expect(ecgVoltage(0)).toBeGreaterThan(0.9);
    expect(Math.abs(ecgVoltage(0.41))).toBeLessThan(0.1);
  });
  it("places the smaller T and P waves after and before QRS", () => {
    expect(ecgVoltage(0.3)).toBeGreaterThan(0.15);
    expect(ecgVoltage(0.87)).toBeGreaterThan(0.1);
    expect(ecgVoltage(0.87)).toBeLessThan(ecgVoltage(0));
  });
  it("is periodic so frame scrubbing across the cycle stays consistent", () => {
    expect(ecgVoltage(1)).toBeCloseTo(ecgVoltage(0), 8);
    expect(ecgVoltage(-0.13)).toBeCloseTo(ecgVoltage(0.87), 8);
  });
});
