# Echo workstation implementation plan

> **For agentic workers:** Execute the independent modules in parallel as explicitly requested by the user; integrate and review the whole application before delivery. Use test-driven development for scientific and state behavior.

**Goal:** Deliver a runnable Persian echo training workstation with real licensed reference cine, continuous modeled scan-plane manipulation, six imaging modes, meaningful controls, lessons, recording/replay and reproducible checks.

**Architecture:** React/TypeScript UI around pure geometry, animated anatomy and Doppler functions. A single modeled cardiac clock feeds the scan, ECG, spectra and illustrative pressure curves; real recordings keep their own timeline and source attribution. Canvas rendering is a teaching approximation, not a validated acoustic solver.

**Tech stack:** React, TypeScript, Vite, Canvas 2D, Vitest, Playwright, Python/ffmpeg media QA.

**Spec:** `docs/research/simulation-architecture.md`, `docs/research/scope-and-acceptance.md`, `docs/reviews/2026-11-28-project-review.md`; user explicitly authorized all proposed upgrades and the hybrid approach on 2026-11-28. The unresolved historical UUID is not required for this independent implementation.

## Global constraints

- Keep real recordings and modeled acquisitions visibly distinct. Never synthesize patient-specific pressure or spectra from cine pixels.
- Units: geometry cm; modeled velocity m/s; transmit frequency MHz; PRF Hz; angles degrees; derived gradients mmHg. Positive Doppler velocity is toward the transducer.
- All settings that appear enabled must affect a documented behavior. CW has no depth gate or PW alias wrapping. Invalid envelopes must not yield definitive gradients.
- Preserve original media and attribution; bundled GIF previews are not calibrated physiological clocks.
- User selected multi-agent implementation. No additional design approval is required for the previously described upgrades.

## Review focus

1. Probe moved outside the acoustic window loses quality/signal rather than retaining an unchanged perfect scan.
2. Freeze/frame-step and hidden-tab time changes must not create divergent modeled image/ECG/spectrum phases.
3. Changing to real reference source must not expose synthetic acquisition controls or invented measured numbers.
4. Invalid/malformed imported sessions must not crash or inject non-finite settings; replay must end and restore control.
5. Small screens, keyboard controls and reduced-motion users must retain usable controls and a way to pause animation.

## Task 1 — Scientific engine

Files: `src/sim/types.ts`, `physics.ts`, `anatomy.ts` and corresponding `.test.ts` files.
Interface: shared `SimState`, `Probe`, `Settings`, `Vec3`, `Acquisition`, `SpectralSample` in types.ts. Anatomy exports `getPlane(state)`, `scanPoint(state, angleRadians, depthCm)`, `sampleAnatomy(point,phase,scenario)`, `getAcquisition(state,phase)`, `viewQuality(state)`. Physics exports `projectVelocity`, `aliasFrequency`, `nyquistVelocity`, `effectivePrf`, `spectralSample`, `estimateGradient`, `pressureAtPhase`.

- [x] Write meaningful failing tests for angle/projection, baseline wrapping (+600→−400 vs +600 at PRF1000), depth bounds, gate validity, gradient eligibility and changed scan planes.
- [x] Implement animated shared anatomy and pure Doppler/measurement functions.
- [x] Verify targeted tests then the full suite.

## Task 2 — Workstation and imaging

Files: `src/App.tsx`, `main.tsx`, `styles.css`, `components/EchoDisplay.tsx`, `SpectralDisplay.tsx`, `ProbePanel.tsx`, `ControlsPanel.tsx`.
Interface: display components consume `state:SimState, phase:number, frozen:boolean`; controls consume state and immutable update callbacks.

- [x] Add browser assertions for mode switching, probe motion, gate changes, freeze/frame-step and responsive layout before integration.
- [x] Build scan-sector rendering from shared anatomy (seeded speckle, depth attenuation, TGC, focus, compression); Color velocity projection, M-line history and spectral modes from shared acquisition.
- [x] Integrate six modes, actual controls, ECG and clearly simulated pressure/measurement displays; test browser behavior.

## Task 3 — Real cine, training and replay

Files: `components/ReferencePlayer.tsx`, `src/sim/session.ts`, `session.test.ts`, training integration in App.

- [x] Test session validation/replay boundaries and loss of eligibility before adding session code.
- [x] Provide local licensed WebM playback, freeze/frame-seek, loading/error feedback and source/license metadata; GIFs remain previews.
- [x] Add guided targets, geometry-derived feedback, record/replay/export and validated import.
- [x] Verify malformed imports, replay completion and independent real/model timelines.

## Task 4 — Media QA, CI and delivery

Files: `scripts/validate_media.py`, script tests, `.github/workflows/ci.yml`, `playwright.config.ts`, `tests/workstation.spec.ts`, README and implementation notes.

- [x] Test missing/tampered assets and timing-policy ambiguity then implement QA.
- [x] Run media QA, full unit suite, TypeScript/build and browser tests on desktop/mobile.
- [x] Inspect actual screenshots, request independent whole-branch review and fix material findings with regression tests.
- [x] Commit/push concrete result, update GitHub pull request and report verified behavior and fidelity limits.

## Execution record

- 2026-11-28: created feature branch from audited corrections; no existing app code to preserve. Selected Canvas teaching renderer and shared implicit 3D anatomy to allow continuous plane changes without claiming full ultrasound physics.

- Scientific engine, UI and media modules implemented by independent workers and integrated. Whole-branch reviewer found gate-depth preset bounds, ECG/QRS phase and recording time-cap defects; all fixed with observed failing→passing regressions.
- Verification: 59 Vitest tests, 12 Python media regression tests, seven Chromium browser tests, typecheck, media QA and production build pass. Production reference video reached readyState4. Model remains an illustrative analytic anatomy/flow renderer, not a validated ultrasound wave solver.
