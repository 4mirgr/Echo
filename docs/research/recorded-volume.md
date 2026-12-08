# Recorded volumetric echocardiography

The volume display uses the original grayscale signal of volunteer A, acoustic window 1, from *Registration of multi-view echocardiography sequences using a subspace similarity measure*, Devis Peressutti, Alberto Gomez, Graeme P. Penney and Andy P. King (King’s College London, 2015). The authors dedicated the dataset to the public domain under CC0 1.0. Their study imaged the left ventricles of four healthy volunteers with a Philips iE33 matrix-array probe. The public dataset contains several acoustic windows. This application derives its slices from one window in one volunteer. [Dataset and license](https://doi.org/10.5281/zenodo.30999) · [Acquisition and ECG gating](https://doi.org/10.1109/TBME.2016.2550487)

## Geometry and playback

The source MetaImage contains eight ECG-gated spatial volumes, each 224 × 208 × 208 voxels, at 0.77979 × 0.76845 × 0.67786 mm spacing. The fourth axis indexes acquired cardiac phases. The source provides no time interval in milliseconds for this recording. On-screen playback traverses the phases in order at an illustrative speed. No time interpolation, ECG trace, blood velocity or pressure is inferred from this series.

The derivative keeps all eight phases, downsamples the spatial dimensions to 160 × 144 × 144 and preserves the physical distance between the first and last voxel centre on each axis. A weak Gaussian filter precedes linear resampling. Each phase is packed as 12 × 12 grayscale JPEG tiles, with a lateral–depth slice per tile. The atlas contains only recorded intensities and has no patient overlays or source header. Assets total 2,350,085 bytes. The browser decodes them on demand, reconstructs the slice in millimetres using trilinear interpolation and leaves space outside acquisition coverage black. Orientation controls are relative to the selected acquisition. The display makes no standard-view assignment to this individually numbered window.

## Reproduction

Download the upstream `vol_A_aw_1.tar.gz` archive from the dataset record. Run `python scripts/prepare_volume.py /path/to/vol_A_aw_1.tar.gz` with Python 3.11+, NumPy, SciPy and Pillow. The script checks the upstream SHA-256 before processing. The reviewed archive and exact published derivative checksums are recorded in [the volume manifest](volume-assets.json). The source also publishes MD5 `18548da3d7376b8454fb08f0c1eb7a25`. JPEG bytes may depend on the Pillow and libjpeg versions. The spatial range, phase count and source data are fixed by the input archive.
