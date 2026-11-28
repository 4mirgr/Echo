"""Regression tests for media integrity, timing, lineage, and repository links."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from PIL import Image

from validate_media import validate_repository


class MediaValidationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.media = self.root / "research/media"
        self.media.mkdir(parents=True)
        frames = [Image.new("RGB", (12, 10), color) for color in ("black", "white")]
        frames[0].save(self.media / "cine.gif", save_all=True, append_images=frames[1:], duration=[30, 40], loop=0)
        payload = (self.media / "cine.gif").read_bytes()
        self.asset = {
            "path": "research/media/cine.gif", "title": "Fixture cine", "author": "Fixture author",
            "view": "A4C", "mode": "B-mode", "clinical_context": "test fixture",
            "file_page": "https://commons.wikimedia.org/wiki/File:Fixture.gif",
            "permanent_revision_url": "https://commons.wikimedia.org/w/index.php?title=File:Fixture.gif&oldid=1",
            "direct_media_url": "https://upload.wikimedia.org/fixture.gif",
            "license": "CC-BY-SA-3.0", "license_url": "https://creativecommons.org/licenses/by-sa/3.0/",
            "license_legalcode_url": "https://creativecommons.org/licenses/by-sa/3.0/legalcode",
            "original_source": "Original test fixture", "retrieved_utc": "2026-11-28",
            "modifications": "Original fixture", "width": 12, "height": 10,
            "bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest(),
            "duration_seconds": 0.07, "frames": 2,
        }
        self.write_manifest()

    def write_manifest(self):
        (self.media / "manifest.json").write_text(json.dumps({"schema_version": 2, "assets": [self.asset]}))

    def problems(self):
        return "\n".join(validate_repository(self.root))

    def test_valid_media_passes_full_decode(self):
        self.assertEqual(self.problems(), "")

    def test_tampered_bytes_are_rejected(self):
        with (self.media / "cine.gif").open("ab") as stream:
            stream.write(b"changed")
        problems = self.problems()
        self.assertIn("SHA-256 mismatch", problems)
        self.assertIn("byte count mismatch", problems)

    def test_missing_asset_is_rejected(self):
        (self.media / "cine.gif").unlink()
        self.assertIn("missing asset", self.problems())

    def test_duration_mismatch_is_rejected(self):
        self.asset["duration_seconds"] = 0.5
        self.write_manifest()
        self.assertIn("duration mismatch", self.problems())

    def test_zero_delay_requires_explicit_encoded_timing(self):
        frames = [Image.new("RGB", (12, 10), color) for color in ("black", "white")]
        frames[0].save(self.media / "cine.gif", save_all=True, append_images=frames[1:], duration=[0, 40], loop=0)
        payload = (self.media / "cine.gif").read_bytes()
        self.asset.update(bytes=len(payload), sha256=hashlib.sha256(payload).hexdigest(), duration_seconds=0.04)
        self.write_manifest()
        self.assertIn("zero-delay GIF needs encoded_frame_delays_ms", self.problems())
        self.asset.pop("duration_seconds")
        self.asset.update(encoded_frame_delays_ms=[0, 40], encoded_duration_seconds=0.04,
                          observed_ffprobe_duration_seconds=0.04, timing_note="Zero-delay is decoder-policy dependent")
        self.write_manifest()
        self.assertEqual(self.problems(), "")

    def test_encoded_frame_delays_are_compared(self):
        self.asset.update(encoded_frame_delays_ms=[30, 30], encoded_duration_seconds=0.06)
        self.write_manifest()
        self.assertIn("encoded GIF frame delays mismatch", self.problems())

    def test_derivative_requires_manifest_parent(self):
        self.asset["derived_from"] = "research/media/missing.webm"
        self.write_manifest()
        self.assertIn("derivative parent is absent", self.problems())

    def test_missing_license_is_rejected(self):
        del self.asset["license_url"]
        self.write_manifest()
        self.assertIn("missing required field license_url", self.problems())

    def test_relative_links_and_images_must_exist(self):
        (self.root / "README.md").write_text("![Preview](research/media/cine.gif)\n[Missing](docs/missing.md)\n")
        self.assertIn("broken local link: docs/missing.md", self.problems())
        (self.root / "README.md").write_text("![Preview](research/media/cine.gif)\n[External](https://example.org/path)\n")
        self.assertEqual(self.problems(), "")

    def test_paths_cannot_escape_repository(self):
        self.asset["path"] = "../outside.gif"
        self.write_manifest()
        self.assertIn("asset path escapes repository", self.problems())

    def test_malformed_manifest_is_reported_without_crashing(self):
        (self.media / "manifest.json").write_text("[]")
        self.assertIn("manifest root must be an object", self.problems())
        self.asset["path"] = ["invalid"]
        self.write_manifest()
        self.assertIn("path must be a string", self.problems())

    def test_cyclic_derivative_is_rejected(self):
        self.asset["derived_from"] = self.asset["path"]
        self.write_manifest()
        self.assertIn("cyclic derivative lineage", self.problems())


if __name__ == "__main__":
    unittest.main()
