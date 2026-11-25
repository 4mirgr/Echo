# Clinical reference basis for Echo

Research date: 2026-11-25. These are primary society guidelines, verified through the web search connector and opened at the linked sources. This document supports an educational design; it does not establish clinical validation of an implementation. No patient-specific diagnostic capability is implied.

## Acquisition and machine controls

**Mitchell et al., ASE comprehensive adult TTE, January 2019.** JASE 32(1):1–64; DOI `10.1016/j.echo.2018.06.004`.

- [Official guideline page](https://www.asecho.org/guideline/comprehensive-tte-in-adults/)
- [Verified complete PDF](https://www.asecho.org/wp-content/uploads/2019/01/2019_Comprehensive-TTE.pdf)

The guideline defines parasternal, apical, subcostal and suprasternal windows. Teach PLAX; PSAX at aortic, mitral, papillary and apical levels; A4C/A5C/A2C/A3C; subcostal four-chamber/IVC; and suprasternal aortic arch. Marker orientation must stay visible. Distinguish slide (skin translation), rotation (marker turns), tilt (different plane), rock (same-plane centering), angle (small optimizing maneuvers) and sweep (recorded sequence).

Controls to represent: 2D/B-mode gain, TGC, frequency, harmonic imaging, dynamic range, depth, sector width, focus and zoom; M-mode cursor/sweep; spectral velocity scale, baseline, sweep speed, wall filter, sample-volume size and gain; color ROI, gain, scale and map; TDI presets with lower velocity scales/larger samples. Routine color starts around ±50–70 cm/s; low-flow acquisition may require lower scales. Red normally means toward and blue away from the transducer; inversion and map selection change that convention. Color is not oxygenation or pressure. Relevant PDF sections: II.A–B, III.A–D, IV, VII–VIII.

## Doppler physics and artifacts

**Saric et al., ASE cardiac ultrasound artifacts, May 2026.** JASE 39(5), starts p.435; DOI `10.1016/j.echo.2026.01.007`.

- [Official guideline page, dated May 4, 2026](https://www.asecho.org/guideline/identification-and-mitigation-of-cardiac-ultrasound-artifacts/)
- [Verified PDF](https://www.asecho.org/wp-content/uploads/2026/05/PIIS0894731726000386.pdf)

Sections 4 and 5 support angle-dependent velocity, gain effects, aliasing and color artifacts. The Doppler relation is `Δf = 2 f0 v cos(θ) / c`, with `c ≈ 1540 m/s`. Under the usual zero-angle display assumption, beam misalignment reduces displayed velocity to `v cos(θ)`; perpendicular flow gives no axial Doppler signal. PW samples a chosen depth; CW measures along the beam and loses depth localization. PW and color alias; CW does not. The Nyquist **frequency** limit is `PRF/2`; a velocity limit also depends on frequency and angle. Deeper gates restrict achievable PRF. Baseline shift reallocates the displayed directional range; it does not increase PRF or recover missing frequency information. Overgain can fill the spectral window and obscure envelopes. Avoid treating an aliased peak as a valid quantitative velocity.

## Derived gradients are different from chamber pressure

**Baumgartner et al., EACVI/ASE aortic stenosis focused update, April 2017.** JASE 30(4):372–392; DOI `10.1016/j.echo.2017.02.009`.

- [Official guideline page](https://www.asecho.org/guideline/update-of-aortic-valve-stenosis/)
- [Verified PDF](https://asecho.org/wp-content/uploads/2017/04/2017ValveStenosisGuideline.pdf)

Use CW and multiple windows to obtain the highest well-aligned jet velocity. Do not teach routine angle correction as a substitute for beam alignment in AS. Simplified Bernoulli gives instantaneous `ΔP = 4v²` in mmHg for velocity in m/s, assuming proximal velocity can be neglected. Where proximal velocity matters, `ΔP = 4(vjet² − vproximal²)`. The mean gradient is the time average of instantaneous gradients during ejection: it is **not** `4 × (mean velocity)²`. Doppler peak instantaneous gradient differs from catheter peak-to-peak gradient. Pressure recovery, flow dependence and signal contamination limit comparisons. Relevant sections: Doppler parameters and mean pressure gradient, pp.376–380.

**Mukherjee et al., ASE right heart/PH, March 2025.** JASE 38(3):141–186; DOI `10.1016/j.echo.2025.01.006`. Replaces the 2010 ASE right-heart guideline.

- [Official guideline page](https://www.asecho.org/guideline/right-heart-in-adults-pulmonary-hypertension/)
- [Verified PDF currently linked by ASE](https://www.asecho.org/wp-content/uploads/2026/08/ASE-Right-Heart-Guidelines-May-2025.pdf)

`RVSP = 4(TR peak velocity)² + estimated RAP` requires a suitable TR envelope and an independent RAP estimate; it is not a direct chamber-pressure measurement. Equating RVSP with PASP assumes no relevant RV outflow/pulmonary obstruction. Incomplete signals, poor alignment, severe TR/early pressure equalization and RV failure can invalidate estimates. Definitive PH hemodynamic diagnosis/classification requires right-heart catheterization. Relevant sections C and I, especially pp.164–168. A pressure animation generated from a teaching model should be labeled **simulated**; it cannot be inferred from grayscale or color cine alone.

## Filling pressure and TDI

**Nagueh et al., ASE LV diastolic function/HFpEF update, July 2025.** JASE 38(7):537–569; DOI `10.1016/j.echo.2025.03.011`. Replaces the 2016 ASE/EACVI diastolic guideline.

- [Official guideline page](https://www.asecho.org/guideline/left-ventricular-diastolic-function-by-echo/)
- [Verified indexed full PDF](https://www.asecho.org/wp-content/uploads/2025/07/Left-Ventricular-Diastolic-Function.pdf)
- [Official replacement announcement](https://www.asecho.org/news/ase-publishes-updated-lv-diastolic-function-by-echo-guideline/)

Mitral E/A and annular e′ teach distinct blood-flow and tissue signals. E/e′ contributes to a multiparameter assessment of filling pressure; it should not become a universal exact LAP number. The general algorithm has exclusions and special-population pathways, including mitral disease/interventions, atrial fibrillation, transplant, noncardiac PH, pericardial constriction and LVAD. If grading is later implemented, use the current algorithm and its applicability conditions rather than a single ratio cutoff.

## Proposed acceptance checks (design inferences, not clinical validation)

- A 60° beam/flow mismatch halves axial velocity and quarters an uncorrected `4v²` gradient relative to perfect alignment.
- Increasing PW depth constrains PRF; increasing PRF changes aliasing; changing baseline alone leaves PRF unchanged.
- CW exposes no misleading single-depth gate and has no PW-style aliasing.
- Color legend includes direction, units, scale and inversion; pressure curves use a separate legend and explicit simulated provenance.
- Mitral inflow and TDI presets sample different targets and have different velocity scales.
- A cine labeled recorded cannot silently change its underlying anatomy, physiology or acquisition angle when a synthetic control changes.
- Every case records source, view, mode, timing and whether each displayed measurement is recorded, simulated or derived.

Actual cine access/reuse rights and dataset suitability require a separate media review. Freely readable guidelines do not automatically grant redistribution rights for their figures or videos.
