import { describe, it, expect } from "vitest";
import { initialState } from "./types";
import { parseSession, frameAt, createSession, validateState } from "./session";

describe("training session safety and deterministic replay", () => {
  it("rejects malformed and nonfinite physiological settings", () => {
    expect(() => parseSession("{broken")).toThrow();
    const bad = initialState();
    bad.settings.prf = Infinity;
    expect(() => validateState(bad)).toThrow();
    const outside = initialState();
    outside.settings.depth = 0;
    expect(() => validateState(outside)).toThrow();
  });
  it("replays the last state at or before time and clamps to endpoints", () => {
    const a = initialState();
    const b = initialState();
    b.probe.tilt = 15;
    const recording = createSession([
      { at: 0, phase: 0.1, state: a },
      { at: 1000, phase: 0.5, state: b },
    ]);
    expect(frameAt(recording, -20).state.probe.tilt).toBe(0);
    expect(frameAt(recording, 999).state.probe.tilt).toBe(0);
    expect(frameAt(recording, 1000).state.probe.tilt).toBe(15);
    expect(frameAt(recording, 2000).phase).toBe(0.5);
  });
  it("round trips bounded recordings without sharing mutable input", () => {
    const state = initialState();
    const session = createSession([{ at: 0, phase: 0, state }]);
    state.settings.gain = 99;
    expect(session.steps[0].state.settings.gain).toBe(56);
    expect(parseSession(JSON.stringify(session)).steps[0].state.view).toBe(
      "A4C",
    );
  });
  it("rejects reference timelines that cannot reproduce real video timestamps", () => {
    const state = initialState();
    state.source = "reference";
    expect(() => createSession([{ at: 0, phase: 0, state }])).toThrow();
  });
  it("rejects unsorted samples and out of range phases", () => {
    expect(() =>
      createSession([
        { at: 5, phase: 0, state: initialState() },
        { at: 2, phase: 0, state: initialState() },
      ]),
    ).toThrow();
    expect(() =>
      createSession([{ at: 0, phase: 2, state: initialState() }]),
    ).toThrow();
  });
});
