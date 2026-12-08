"""Regenerate the eight de-identified LV texture atlases from Zenodo record 30999.

Usage: python scripts/prepare_volume.py /path/to/vol_A_aw_1.tar.gz
Requires NumPy, SciPy and Pillow. No source headers or patient fields are exported.
"""

import argparse
import hashlib
from pathlib import Path
import shutil
import tarfile
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

ARCHIVE_SHA256 = '002c159c498e923c94c37828cf4554bb4c2e1a48b285f9630c06fea98f3797c2'
MEMBER = 'vol_A/vol_A_aw_1/vol_A_aw_1'
DEST = Path(__file__).resolve().parents[1] / 'research' / 'volume'


def convert(archive):
    with archive.open('rb') as src:
        if hashlib.file_digest(src, 'sha256').hexdigest() != ARCHIVE_SHA256:
            raise ValueError('The archive does not match the reviewed Zenodo window A1')
    DEST.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as tmp, tarfile.open(archive, 'r:gz') as tar:
        # Read only the reviewed raw member. Do not copy its identifying context or headers.
        raw_file = Path(tmp) / 'intensity.raw'
        with tar.extractfile(MEMBER + '.raw') as raw, raw_file.open('wb') as out:
            shutil.copyfileobj(raw, out)
        phases = np.memmap(raw_file, mode='r', dtype='<f8', shape=(8, 208, 208, 224))
        for index, frame in enumerate(phases):
            # Keep physical endpoints; reduce spatial bandwidth before decimation.
            softened = gaussian_filter(frame.astype(np.float32), sigma=0.55)
            small = zoom(softened, (144 / 208, 144 / 208, 160 / 224), order=1, prefilter=False)
            image = np.rint(small).clip(0, 255).astype('uint8')
            # 12 by 12 tiles. Each tile is one complete X-Z slice at fixed Y.
            tiles = image.transpose(1, 0, 2).reshape(12, 12, 144, 160)
            atlas = tiles.transpose(0, 2, 1, 3).reshape(1728, 1920)
            Image.fromarray(atlas).save(DEST / f'vol-a-aw1-p{index:02}.jpg', quality=86, optimize=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    convert(parser.parse_args().archive)
