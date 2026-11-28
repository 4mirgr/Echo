# Echo simulator: technical research and proposed architecture

Original research proposal dated 2026-11-25. The user authorized implementation of the hybrid approach and proposed upgrades on 2026-11-28. The runnable teaching implementation now exists; see README.md for actual capabilities and limits. Volumetric clinical reslicing remains a future stage.

## What the first release can represent honestly

Use a hybrid trainer with two visibly named image sources:

1. **Real reference cine**: a licensed recorded clinical clip, with source, view, author and license. Play, freeze, scrub and inspect it. Moving the virtual probe can select a matching recorded standard view, but must not claim to create a new patient-specific image between recorded views. A gap has an explicit “no matching reference recording” state. Display transformations such as gain or zoom must be labeled post-processing.
2. **Modeled acquisition**: a continuously animated anatomical teaching model. The virtual transducer changes the actual sampling plane, sampled structures, beam direction and modeled flow projection. Use grayscale for modeled B-mode and a labeled red/blue velocity map for color Doppler. Never call this a physically validated ultrasound image or a real patient recording.

Show the two side by side or provide an unambiguous source switch. Color overlays on real clips would otherwise imply patient-specific velocity data that the clip cannot provide. Do not infer flow or pressures from the grayscale reference video.

## Browser architecture

Proposed baseline: TypeScript, React, Vite, Canvas 2D for the first scan renderers, with an isolated anatomy/plane sampler that can later use WebGL/Three.js. Keep UI state and clinical models outside renderer code.

Modules:

- `domain/pose`: world coordinates, chest surface constraints, acoustic window, transducer position and quaternion; derive position/slide, rotate, rock and tilt from explicitly defined local axes.
- `domain/anatomy`: animated implicit surfaces or triangle meshes for chambers, myocardium, septa, valves and great vessels. Define landmarks and coordinate conventions once. All views sample this same model; do not morph one view drawing into another.
- `domain/scan`: beam origin, plane basis, fan angles, depth and sample coordinates; intersect scan plane with anatomy and sample the sector on an acoustic grid. A deterministic seeded texture and depth attenuation can approximate speckle, but are teaching effects, not acoustic wave simulation.
- `domain/hemodynamics`: phase-driven illustrative chamber motion and velocity fields, with case provenance and parameter bounds. This is the source for modeled B-mode motion, Doppler and optional illustrative pressure curves.
- `domain/doppler`: projected velocity, PRF limits, aliasing, gate eligibility, spectral envelope and image/spectrum settings.
- `media`: checked-in asset manifest, licensing metadata, local small cines, loading/failure fallback and matching tolerances. No dependence on remote hotlinks for core training.
- `render`: B-mode sector, modeled color ROI, M-mode time strip, Doppler spectral strip, ECG phase and optional hemodynamic curves. Render from snapshots of domain state.
- `training`: landmark targets, maneuver prompts, feedback, achieved view score and lessons. Keep this separate from graphics.

Single `requestAnimationFrame` clock drives cycle phase. Use elapsed time rather than frame count. Freeze preserves cine/spectrum state and enables scrubbing a bounded history. Heart rate changes phase progression; it must not change transducer orientation or fabricate a new reference clip. Reduce resolution/frame rate under load without changing simulated time.

State groups: `source`, `caseId`, `probePose`, `mode`, `bModeSettings`, `colorSettings`, `spectralSettings`, `mModeCursor`, `cycle`, `playback`, `overlays`, `lessonProgress`. Store physical values with units; convert only at the UI boundary. Explicit source and mode state transitions prevent an invisible sample gate affecting CW or an unsupported setting altering a real clip.

## Minimum meaningful controls

| Mode | Controls | Required visible consequence |
| --- | --- | --- |
| Probe | chest slide in two axes, rotate, rock/tilt, optional model-only contact setting; standard-view presets and reset | Change the sampled plane and Doppler beam; display orientation marker and pose values; out-of-window poses lose acquisition quality |
| B | depth, overall gain, TGC at several depths, dynamic range, frequency, focus marker, sector width, zoom, freeze/cine | Depth changes field of view; gain/TGC change modeled echoes by depth; dynamic range changes compression; simulated frequency tradeoff is described; do not claim a focus marker alone changes focusing |
| Color | draggable/resizable ROI, velocity scale/PRF, color gain, baseline, invert, wall filter, persistence | Velocity projection determines direction, low PRF aliases, high gain adds clutter, filter removes low Doppler components, persistence averages previous frames |
| PW | beam direction, depth and size of sample volume, frequency, PRF/scale, baseline, gain, wall filter, sweep speed; angle as teaching readout | Signal depends on tissue/flow within gate; PRF obeys range limit; baseline reallocates display range; velocity aliases; sweep speed changes time axis |
| CW | beam direction, velocity scale, baseline, gain, wall filter, sweep speed | Sample all intersected flow along beam; no range gate or gate-size controls; no PW sampling aliasing; scale overflow clips rather than falsely wraps |
| M | cursor position/angle, depth, sweep speed and gain | Plot model samples along the selected line over time, rather than reuse an unrelated waveform |
| Tissue Doppler (subsequent stage) | annular gate, lower scale, tissue-specific filtering/gain | Sample myocardial rather than blood velocity; derive modeled e′/a′ only when the gate is near modeled annulus |

Do not promise “all device variables”: commercial controls differ by vendor. Maintain an explicit implemented/planned list, with each implemented control tied to observable behavior. Unimplemented controls belong in a roadmap, not an apparently functional panel.

## Doppler and pressure semantics

For modeled flow vector **v**, define unit vector **b** explicitly from the sample toward the transducer. Beam velocity is then `v_beam = dot(v, b)`: positive is toward the transducer, red by default. The scan renderer may use an outward ray, but Doppler uses its negative. Apply this convention to color bar, spectrum and inversion. Red/blue is velocity direction relative to the probe and chosen map, not oxygenation or chamber pressure.

With sound speed `c = 1540 m/s` and transmit frequency `f0` in Hz:

- Doppler shift: `fD = 2 * f0 * v_beam / c`.
- Ideal unambiguous PW frequency interval: `[-PRF/2, PRF/2)`.
- Aliased frequency: `wrap(fD + PRF/2, PRF) - PRF/2` (positive modulo).
- Projected-velocity Nyquist magnitude: `c * PRF / (4 * f0)`.
- Simplified round-trip upper PRF limit for pulse-echo range `d`: `PRF <= c / (2*d)`; real systems also need acquisition overhead, multiple scan lines and processing time. Clamp settings and expose when depth constrains scale.

Do not apply `cos(theta)` a second time after projecting the velocity vector. Optional angle correction estimates speed as `v_beam / cos(theta)` and becomes unstable near 90 degrees; cardiac Doppler teaching should default to beam alignment, not silently “correct” a poorly aligned measurement. A baseline shift changes which direction gets more display range at fixed PRF; it does not increase total sampling bandwidth or recover true velocity after aliasing. A real-looking spectrogram can be synthesized from a velocity distribution and deterministic noise; it is not an acquired Doppler signal.

PW samples the modeled flow distribution inside the finite gate. Gate size can broaden spectra. A gate outside the relevant flow should not retain the same E/A or outflow trace. CW combines contributions along the beam and loses range specificity; do not give it a working PW gate. Wall filtering suppresses low frequency components and can remove low velocity signal; it does not change physiological pressure. Spectral gain changes brightness, not peak velocity. Sweep speed changes seconds per horizontal distance, not heart rate.

Optional pressure teaching panel has two separately labeled outputs:

- **Illustrative model pressures**: predeclared synchronized curves in mmHg. Their source is the teaching model, not image analysis. Avoid imposing one generic “normal” pressure on all patients or disease cases.
- **Doppler-derived gradient**: `deltaP = 4 * v_peak^2` in mmHg for velocity in m/s under simplified Bernoulli assumptions. When proximal velocity is material, the simplified expression is inadequate (`4*(v2^2-v1^2)` may be considered under its own assumptions). A gradient is not an absolute chamber pressure. RVSP additionally requires the appropriate TR peak velocity and an explicitly justified right-atrial pressure estimate; it must not be displayed from an unrelated PW trace.

## Staged acceptance criteria

### Stage 1: acquisition foundation and real reference cines

- Persian RTL interface with conventional English mode names, units and orientation markers; responsive desktop/tablet layout, keyboard-operable controls and visible focus.
- A4C, PLAX and PSAX target poses are defined against one model with reproducible reset positions. Free movement samples the model continuously. Do not label a pose as a standard view unless target criteria are met.
- At least one legally redistributable local reference cine has verified individual attribution and license. More views are added only when matching real assets are available; otherwise the absence is clear.
- Working B-mode controls and explicit real/reference source distinction. Only settings with implemented effects are enabled.
- Freeze, playback and phase scrubbing are synchronized across modeled image and modeled ECG; real cines retain their own recording timeline.
- Domain checks cover scan-plane geometry and reproducible presets. A manual/browser check verifies pose, source switch, load failure, freeze, keyboard navigation and Persian layout.

### Stage 2: Doppler engine

- Working modeled Color/PW/CW controls. PW gate movement demonstrably changes/loses flow signals. Depth constrains PW PRF; low PRF demonstrates aliasing; baseline/gain/sweep preserve physiological velocity. CW has range ambiguity and no PW gate.
- Modeled spectra and ECG use the same phase clock. Real/reference recordings remain separate and do not acquire fabricated patient-specific spectra.
- Automated domain tests cover projection sign, 90-degree loss, alias periodicity, depth-PRF bounds, baseline invariance and gate selection.

### Stage 3: measurements and hemodynamic teaching

- M-mode from actual model line history, TDI with myocardial sampling, additional standard views and demonstrable lesion cases validated by a domain reviewer.
- Clearly labeled illustrative pressure curves and/or derived-gradient lessons, with units and derivation. Pressure teaching must not resemble an actual pressure measured from a reference cine. Verify Bernoulli units and VTI integration.
- Case-specific objectives and reproducible settings, multiple licensed real examples per view, annotation and measurement exercises. Record validation version and reviewer rather than calling the model clinically validated without evidence.
- Performance and accessibility checks on target devices; durable asset licensing manifest and reproducible build/CI.

### Stage 4: closer image realism

- Replace/supplement the teaching anatomy with a legitimately licensed 3D/4D echocardiographic volume, tissue/flow labels and coordinate calibration, enabling reslicing through real volumetric data.
- Continuous time interpolation plus pose reslicing; quantitative comparison with reference planes, acceptable pose/phase errors and clinically reviewed failure cases.
- A 2D cine collection cannot supply missing out-of-plane anatomy. Higher fidelity speckle/attenuation/reverberation, beam response and Doppler require a validated forward model or appropriate raw/volumetric data. They are separate work from drawing the UI.

## Open scope decisions for the primary design

The first-release scope above is a proposal rather than a user-approved selection. The referenced project UUID has not been resolved. No existing stack or source code was present. Exact initial media, citations and case parameters require the other research findings and clinical review before implementation.
