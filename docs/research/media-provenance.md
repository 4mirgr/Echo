# Echo cine media provenance

Retrieved in two groups on 2026-11-25 and 2026-12-08 UTC. These eleven original recordings supply the educational media library and research previews. They are genuine recorded echo cine clips, not AI-generated ultrasound. They have not been validated as a synchronized multi-view acquisition from one person and have no calibrated transducer-pose data.

## License and attribution

Each included file is licensed separately under [Creative Commons Attribution-ShareAlike 3.0 Unported](https://creativecommons.org/licenses/by-sa/3.0/) ([legal code](https://creativecommons.org/licenses/by-sa/3.0/legalcode)). This asset license is independent of any future code license. Credit the listed author, link to the file page and license, and identify adaptations. Adaptations of the media must use the same or a compatible license. The eleven source cine files have unchanged original bytes and only their local filenames differ. The additional `plax-color-mr.gif` is a resized, palette-quantized adaptation, documented in its own section below. No endorsement is implied. Preserve original embedded credits.

The four initial CardioNetworks files have a Commons VRT permission record, ticket `2011102310008874`. The three original normal clips visibly credit the Department of Echocardiography, AMC / I.A.C. van der Bilt, MD. The Color Doppler clip credits the AMC Echolab, AMC, The Netherlands.

| Local file | View / source context | Author | Original source and license record |
| --- | --- | --- | --- |
| [plax-normal.webm](../../research/media/plax-normal.webm) | PLAX, B-mode; normal | CardioNetworks / Vdbilt | [Commons file page](https://commons.wikimedia.org/wiki/File:PLAXnormal_(CardioNetworks_ECHOpedia).webm) · [verified revision](https://commons.wikimedia.org/w/index.php?title=File:PLAXnormal_(CardioNetworks_ECHOpedia).webm&oldid=884010838) · [original bytes](https://upload.wikimedia.org/wikipedia/commons/c/cd/PLAXnormal_%28CardioNetworks_ECHOpedia%29.webm) |
| [psax-papillary-normal.webm](../../research/media/psax-papillary-normal.webm) | PSAX, papillary-muscle level, B-mode; normal | CardioNetworks / Vdbilt | [Commons file page](https://commons.wikimedia.org/wiki/File:SAXPAP_normal_(CardioNetworks_ECHOpedia).webm) · [verified revision](https://commons.wikimedia.org/w/index.php?title=File:SAXPAP_normal_(CardioNetworks_ECHOpedia).webm&oldid=636434026) · [original bytes](https://upload.wikimedia.org/wikipedia/commons/2/22/SAXPAP_normal_%28CardioNetworks_ECHOpedia%29.webm) |
| [a4c-normal.webm](../../research/media/a4c-normal.webm) | A4C, B-mode; normal | CardioNetworks / Vdbilt | [Commons file page](https://commons.wikimedia.org/wiki/File:A4C_normal_(CardioNetworks_ECHOpedia).webm) · [verified revision](https://commons.wikimedia.org/w/index.php?title=File:A4C_normal_(CardioNetworks_ECHOpedia).webm&oldid=773339821) · [original bytes](https://upload.wikimedia.org/wikipedia/commons/1/1b/A4C_normal_%28CardioNetworks_ECHOpedia%29.webm) |
| [a4c-real.gif](../../research/media/a4c-real.gif) | A4C, B-mode; not clinically adjudicated; source describes four chambers | Fruehaufsteher2 | [Commons file page](https://commons.wikimedia.org/wiki/File:Ultrasound_of_human_heart_apical_4-cahmber_view.gif) · [verified revision](https://commons.wikimedia.org/w/index.php?title=File:Ultrasound_of_human_heart_apical_4-cahmber_view.gif&oldid=451131119) · [original bytes](https://upload.wikimedia.org/wikipedia/commons/5/59/Ultrasound_of_human_heart_apical_4-cahmber_view.gif) |
| [plax-color-mr.webm](../../research/media/plax-color-mr.webm) | PLAX, Color Doppler; PATHOLOGY: mitral-valve cleft with mitral regurgitation | CardioNetworks / Secretariat; AMC Echolab, AMC, The Netherlands | [Commons file page](https://commons.wikimedia.org/wiki/File:Cleft_of_mitral_valve_E00356_(CardioNetworks_ECHOpedia).webm) · [verified revision](https://commons.wikimedia.org/w/index.php?title=File:Cleft_of_mitral_valve_E00356_(CardioNetworks_ECHOpedia).webm&oldid=861951371) · [original bytes](https://upload.wikimedia.org/wikipedia/commons/3/3d/Cleft_of_mitral_valve_E00356_%28CardioNetworks_ECHOpedia%29.webm) |

Six further CardioNetworks B-mode loops cover apical two-, three- and five-chamber views, parasternal short axis at the apical level, the subcostal window and the suprasternal window. Source byte hashes matched the Commons image records. Each original retains its embedded institutional credit. The ten clinical library studies each include an H.264 MP4 and an independently decoded poster. [New source records and credit lines](../../research/media/ATTRIBUTION.md#additional-acoustic-windows--2026-12-08)

Full direct URLs, source attributions, precise dimensions/timing, retrieval date, byte counts, and SHA-256 digests are recorded in [manifest.json](../../research/media/manifest.json). WebM files were decoded with ffprobe/ffmpeg; representative frames of Color and A4C were visually inspected. The A4C GIF has also been visually inspected. A scanner date, ECG, vendor mark, and institutional credits may be embedded; keep them distinct from simulator-generated annotations. Source clinical descriptions have not undergone independent clinical adjudication.

### A4C GIF timing caveat

The A4C source page describes an approximately 0.6-second loop, but the original GIF encodes 20 frame delays summing to 0.63 seconds, including a zero-delay first frame. The installed ffprobe/ffmpeg decoder substitutes 100 ms for that frame and reports 0.73 seconds. Neither the source-page approximation nor the encoded sum is a universal playback duration. Manifest schema version 2 therefore records the source approximation, encoded delays/sum and observed ffprobe duration separately rather than asserting a single `duration_seconds` for this GIF. Before implementing deterministic frame stepping, choose and document a zero-delay normalization policy and derive a frame timestamp index from that policy. Do not infer a calibrated heart rate from the loop duration. The original media bytes are preserved.

## Educational limits

- `plax-color-mr.webm` is a **pathological** PLAX Color Doppler recording: mitral-valve cleft with mitral regurgitation. It must never be presented as the normal baseline or as the same patient as the normal clips.
- The Color Doppler colors are recorded velocity/direction information for the source acquisition. They are not pressure colors. Its visible scale and ECG belong to that recording.
- Playing, freezing, and frame stepping these recordings is valid. Resizing/cropping/tinting them does not reconstruct a new physical ultrasound acquisition, a new imaging plane, or the effect of gain/PRF on raw acquisition.
- There is no raw RF/IQ data, volumetric anatomy, frame-level manual segmentation, pose calibration, or matched PW/CW spectra in these files. New probe poses, spectral Doppler, and hemodynamic changes require a separate explicitly labeled model, calibrated dataset, or acquisition engine.
- These clips are from separate recordings, so any switch between them must be labeled a reference/view change. Do not present cross-fades as anatomically continuous probe sweeps.

## Dataset decisions

### EchoNet-Dynamic: do not redistribute

The [official Stanford research-use agreement](https://echonet.github.io/dynamic/) restricts use to personal, non-commercial research; clause 4 requires specific prior written permission for distribution of any portion, clause 5 prohibits sharing the dataset download link, and clause 6 prohibits derivative works. The MIT license of its model code does not license the patient videos. **No EchoNet-Dynamic files or download links have been included.** A future optional private import can require each researcher to obtain their own authorized copy.

### CAMUS: not selected for the public educational baseline

The [official CAMUS dataset description](https://www.creatis.insa-lyon.fr/Challenge/camus/databases.html) describes 500 patients and A2C/A4C sequences. The upstream [LICENSE_TERMS.md original download](https://humanheart-project.creatis.insa-lyon.fr/database/api/v1/item/66e2904d961576b1bad4ed75/download), retrieved from the official [CAMUS_public collection](https://humanheart-project.creatis.insa-lyon.fr/database/#collection/6373703d73e9f0047faa1bc8), states CC BY-NC-SA 4.0 **and additional terms restricting use to non-commercial scientific research** with a specified Leclerc et al. citation. This does not establish unrestricted educational or commercial redistribution rights. No CAMUS patient files have been downloaded or bundled.

Citation if an authorized CAMUS research integration is developed later: Leclerc S, Smistad E, Pedrosa J, et al. Deep Learning for Segmentation using an Open Large-Scale Dataset in 2D Echocardiography. IEEE TMI. 2019;38(9):2198–2210. [doi:10.1109/TMI.2019.2900516](https://doi.org/10.1109/TMI.2019.2900516).

### Optional 3D reference, not downloaded

[Apikal4D.gif by Kjetil Lenes](https://commons.wikimedia.org/wiki/File:Apikal4D.gif) is separately available under CC BY-SA 3.0 (alternatively GFDL). It shows a rendered 3D echo loop with a cut-away apex and incomplete leaflet data. It is a useful visual reference but is not a complete 4D volume that can be resliced for arbitrary transducer poses.

## Color cine GIF preview adaptation

[plax-color-mr.gif](../../research/media/plax-color-mr.gif) is an explicitly labeled CC BY-SA 3.0 adaptation of the included original Color Doppler WebM. ffmpeg was used to scale 608 × 480 to 456 × 360, preserve 17 fps approximately in GIF centisecond timing, generate an adaptive palette, and loop. Quantization reduces color precision; no new flow or anatomy was generated. The original WebM is retained. Hash and source are in the manifest. [View both animated reference previews](../../research/media/README.md).
