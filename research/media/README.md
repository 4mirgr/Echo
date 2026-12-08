# Real echo cine reference previews

These are genuine recorded echocardiograms collected for research and design review. They are separate recordings, not a synchronized patient model or transducer-pose simulation.

## Apical four-chamber B-mode

![Real A4C B-mode cine recording](a4c-real.gif)

**Author:** Fruehaufsteher2. **Source:** [Ultrasound of human heart apical 4-cahmber view.gif](https://commons.wikimedia.org/wiki/File:Ultrasound_of_human_heart_apical_4-cahmber_view.gif). **License:** [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Original bytes, local filename changed. Source describes four chambers; independent clinical adjudication has not been performed.

## PLAX Color Doppler — mitral-valve cleft with mitral regurgitation

![Real PLAX Color Doppler pathology cine recording: mitral regurgitation](plax-color-mr.gif)

**Pathology example, not the normal baseline. Author:** CardioNetworks / Secretariat; AMC Echolab, AMC, The Netherlands. **Source:** [Cleft of mitral valve E00356](https://commons.wikimedia.org/wiki/File:Cleft_of_mitral_valve_E00356_(CardioNetworks_ECHOpedia).webm). **License:** [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Adaptation: transcoded original WebM to looping GIF at 17 fps and 456 × 360 with adaptive palette; colors approximate the original recording. No new flow field or anatomy was generated. Original: [plax-color-mr.webm](plax-color-mr.webm).

These Doppler colors depict recorded flow information, **not pressure**. A pressure/gradient teaching model must be labeled separately. Scanner ECG, scale, and timing visible in the recordings belong to the source acquisitions.

[All file attributions](ATTRIBUTION.md) · [Source URLs, hashes, revisions, and metadata](manifest.json) · [Provenance, licensing, and limitations](../../docs/research/media-provenance.md)

## Browser-compatible training recordings

Only the active recording is loaded by the trainer. The player has a local H.264 MP4 and a WebM for each study. The still poster is the actual first frame of the matching original recording. Playback, frame stepping, scrub and speed have their own recording timeline; modeled heart rate and probe settings do not alter it. Reduced-motion preferences start the player paused, with a manual Play button.

| Reference | Compatible cine | Decoded still | Original author |
| --- | --- | --- | --- |
| A4C normal | [a4c-normal.mp4](a4c-normal.mp4) | [a4c-normal.jpg](a4c-normal.jpg) | CardioNetworks / Vdbilt |
| PLAX normal | [plax-normal.mp4](plax-normal.mp4) | [plax-normal.jpg](plax-normal.jpg) | CardioNetworks / Vdbilt |
| PSAX papillary normal | [psax-papillary-normal.mp4](psax-papillary-normal.mp4) | [psax-papillary-normal.jpg](psax-papillary-normal.jpg) | CardioNetworks / Vdbilt |
| PLAX Color, pathological mitral-valve cleft with MR | [plax-color-mr.mp4](plax-color-mr.mp4) | [plax-color-mr.jpg](plax-color-mr.jpg) | CardioNetworks / Secretariat; AMC Echolab, AMC, The Netherlands |
| Apical two-chamber | [a2c-normal.mp4](a2c-normal.mp4) | [a2c-normal.jpg](a2c-normal.jpg) | CardioNetworks / Vdbilt |
| Apical three-chamber | [a3c-normal.mp4](a3c-normal.mp4) | [a3c-normal.jpg](a3c-normal.jpg) | CardioNetworks / Vdbilt |
| Apical five-chamber | [a5c-normal.mp4](a5c-normal.mp4) | [a5c-normal.jpg](a5c-normal.jpg) | CardioNetworks / Vdbilt |
| Subcostal | [subcostal-normal.mp4](subcostal-normal.mp4) | [subcostal-normal.jpg](subcostal-normal.jpg) | CardioNetworks / Vdbilt |
| Parasternal short axis at apical level | [psax-apical-normal.mp4](psax-apical-normal.mp4) | [psax-apical-normal.jpg](psax-apical-normal.jpg) | CardioNetworks / Vdbilt |
| Suprasternal | [suprasternal-normal.mp4](suprasternal-normal.mp4) | [suprasternal-normal.jpg](suprasternal-normal.jpg) | CardioNetworks / Vdbilt |

All ten studies and their adaptations carry CC BY-SA 3.0. The collection totals 7.43 MB including the two GIFs. Each recording retains its own view and acquisition timing. [Authors and transformations](ATTRIBUTION.md) · [File records](manifest.json)
