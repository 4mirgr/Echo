"""Check each atlas served by Vite against the reviewed volume manifest."""

import hashlib
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]


class PublishedVolumeTests(unittest.TestCase):
    def test_published_phases_match_manifest(self):
        manifest = json.loads((ROOT / 'docs/research/volume-assets.json').read_text())
        phases = manifest['atlases']
        names = [f'vol-a-aw1-p{i:02}.jpg' for i in range(8)]
        self.assertEqual([entry['file'] for entry in phases], names)
        public = ROOT / 'public/volume'
        self.assertEqual(sorted(p.name for p in public.iterdir()), names)
        for entry in phases:
            with self.subTest(phase=entry['file']):
                payload = (public / entry['file']).read_bytes()
                self.assertEqual(len(payload), entry['bytes'])
                self.assertEqual(hashlib.sha256(payload).hexdigest(), entry['sha256'])
