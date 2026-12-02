#!/usr/bin/env python3
"""Validate checked-in cine bytes, provenance, decoder metadata, and local links.

Requires ffprobe/ffmpeg and Pillow. Does not fetch URLs, rewrite media, or infer
clinical measurements. GIF raw timing is checked separately from decoder policy.
"""
import argparse
from datetime import date
from fractions import Fraction
import hashlib
from io import BytesIO
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
from urllib.parse import unquote, urlsplit

REQUIRED = ("path", "title", "view", "mode", "clinical_context", "author", "original_source",
            "file_page", "permanent_revision_url", "direct_media_url", "license", "license_url",
            "license_legalcode_url", "retrieved_utc", "modifications", "sha256", "bytes", "width", "height")
URL_FIELDS = ("file_page", "permanent_revision_url", "direct_media_url", "license_url", "license_legalcode_url")


def _inside(root, relative):
    path = (root / relative).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError("asset path escapes repository")
    return path


def _near(left, right, tolerance=0.012):
    try:
        return math.isfinite(float(left)) and abs(float(left) - float(right)) <= tolerance
    except (TypeError, ValueError):
        return False


def _markdown_targets(text):
    # Balanced parentheses support source filenames such as (CardioNetworks).
    for match in re.finditer(r"\]\(", text):
        start = match.end()
        index, level = start, 1
        while index < len(text) and level:
            if text[index] == "(" and (index == 0 or text[index - 1] != "\\"):
                level += 1
            elif text[index] == ")" and (index == 0 or text[index - 1] != "\\"):
                level -= 1
            index += 1
        if level == 0:
            target = text[start:index - 1].strip()
            if target.startswith("<") and ">" in target:
                yield target[1:target.index(">")]
            elif target:
                yield target.split(' "', 1)[0].split(" '", 1)[0]


def validate_repository(root, manifest_path="research/media/manifest.json"):
    """Return actionable errors; an empty list means all validations passed."""
    root = Path(root).resolve()
    errors = []
    try:
        data = json.loads(_inside(root, manifest_path).read_text())
    except (OSError, ValueError) as exc:
        return [f"manifest cannot be read: {exc}"]
    if not isinstance(data, dict):
        return ["manifest root must be an object"]
    if data.get("schema_version") != 2:
        errors.append("manifest schema_version must be 2")
    assets = data.get("assets")
    if not isinstance(assets, list) or not assets:
        return errors + ["manifest assets must be a non-empty list"]
    paths = {a["path"] for a in assets if isinstance(a, dict) and isinstance(a.get("path"), str)}
    if len(paths) != len(assets):
        errors.append("manifest asset paths must be unique")
    tools_ready = all(shutil.which(command) for command in ("ffprobe", "ffmpeg"))
    if not tools_ready:
        errors.append("ffprobe and ffmpeg are required for media QA")
    try:
        from PIL import Image, ImageChops, ImageStat
    except ImportError:
        Image = None
        errors.append("Pillow is required for encoded GIF timing QA (pip install Pillow)")

    for asset in assets:
        if not isinstance(asset, dict):
            errors.append("each asset must be an object")
            continue
        label = str(asset.get("path", "<unnamed>"))
        def fail(message):
            errors.append(f"{label}: {message}")
        for field in REQUIRED:
            if asset.get(field) is None or asset.get(field) == "":
                fail(f"missing required field {field}")
        for field in URL_FIELDS:
            parsed = urlsplit(str(asset.get(field, "")))
            if parsed.scheme != "https" or not parsed.netloc:
                fail(f"{field} must be an absolute HTTPS URL")
        if asset.get("license") != "CC-BY-SA-3.0":
            fail("license is not in the reviewed CC-BY-SA-3.0 media allowlist")
        if "/licenses/by-sa/3.0" not in str(asset.get("license_url", "")):
            fail("license URL does not match CC-BY-SA-3.0")
        try:
            date.fromisoformat(str(asset.get("retrieved_utc", "")))
        except ValueError:
            fail("retrieved_utc must be an ISO date")
        parent = asset.get("derived_from")
        if parent is not None:
            if not isinstance(parent, str) or parent not in paths:
                fail("derivative parent is absent from manifest")
            if parent == label:
                fail("derivative cannot be its own parent")
            if str(asset.get("modifications", "")).lower().startswith("none"):
                fail("derivative must describe its modifications")
        for field in ("fallback_path", "poster_path"):
            if field in asset and (not isinstance(asset[field], str) or asset[field] not in paths):
                fail(f"{field} is absent from manifest")
        if not isinstance(asset.get("path"), str):
            fail("path must be a string")
            continue
        try:
            path = _inside(root, asset["path"])
        except ValueError as exc:
            fail(str(exc))
            continue
        if not path.is_file():
            fail("missing asset")
            continue
        payload = path.read_bytes()
        if len(payload) != asset.get("bytes"):
            fail("byte count mismatch")
        if hashlib.sha256(payload).hexdigest() != asset.get("sha256"):
            fail("SHA-256 mismatch")
        if path.suffix not in (".webm", ".gif", ".mp4", ".jpg"):
            fail("unsupported cine format (review new formats before adding)")
            continue
        if path.suffix == ".jpg":
            if asset.get("media_kind") != "poster" or not isinstance(asset.get("frame_index"), int) or asset["frame_index"] < 0:
                fail("JPEG must identify its poster role and non-negative source frame_index")
            if not isinstance(parent, str) or parent not in paths:
                fail("JPEG poster requires a recorded parent asset")
            elif Image is not None and tools_ready:
                try:
                    with Image.open(path) as poster:
                        if poster.format != "JPEG" or poster.size != (asset.get("width"), asset.get("height")):
                            fail("JPEG format/dimensions mismatch")
                        decoded = subprocess.run(["ffmpeg", "-v", "error", "-i", str(_inside(root, parent)), "-vf",
                            f"select=eq(n\\,{asset['frame_index']})", "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "-"],
                            capture_output=True, check=True, timeout=60)
                        with Image.open(BytesIO(decoded.stdout)) as source_frame:
                            if source_frame.size != poster.size:
                                fail("poster source frame dimensions mismatch")
                            else:
                                difference = ImageChops.difference(poster.convert("RGB"), source_frame.convert("RGB"))
                                if max(ImageStat.Stat(difference).mean) > 8:
                                    fail("poster differs from its decoded source frame (beyond JPEG compression tolerance)")
                except (OSError, ValueError, subprocess.SubprocessError) as exc:
                    fail(f"poster/source cannot be decoded: {exc}")
            continue
        gif_delays = None
        if path.suffix == ".gif" and Image is not None:
            try:
                with Image.open(path) as image:
                    gif_delays = []
                    for frame in range(image.n_frames):
                        image.seek(frame)
                        gif_delays.append(image.info.get("duration", 0))
                    if image.size != (asset.get("width"), asset.get("height")):
                        fail("GIF dimensions mismatch")
                    if "frames" in asset and image.n_frames != asset["frames"]:
                        fail("GIF frame count mismatch")
                if "encoded_frame_delays_ms" in asset and gif_delays != asset["encoded_frame_delays_ms"]:
                    fail("encoded GIF frame delays mismatch")
                if "encoded_duration_seconds" in asset and not _near(sum(gif_delays) / 1000, asset["encoded_duration_seconds"], 0.0001):
                    fail("encoded GIF duration mismatch")
                if 0 in gif_delays:
                    for field in ("encoded_frame_delays_ms", "encoded_duration_seconds", "timing_note"):
                        if field not in asset:
                            fail(f"zero-delay GIF needs {field}; cannot assume a physiological clock")
                    if "duration_seconds" in asset:
                        fail("zero-delay GIF must separate encoded timing from decoder playback duration")
                elif "duration_seconds" in asset and not _near(sum(gif_delays) / 1000, asset["duration_seconds"], 0.0001):
                    fail("GIF duration mismatch")
            except (OSError, ValueError) as exc:
                fail(f"GIF cannot be decoded: {exc}")
        if not tools_ready:
            continue
        try:
            result = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-show_entries",
                "stream=codec_type,codec_name,profile,level,pix_fmt,width,height,r_frame_rate,nb_read_frames", "-show_entries", "format=duration", "-of", "json", str(path)],
                text=True, capture_output=True, check=True, timeout=60)
            probe = json.loads(result.stdout)
            stream = probe["streams"][0]
            if (stream["width"], stream["height"]) != (asset.get("width"), asset.get("height")):
                fail("decoded dimensions mismatch")
            # A decoder's observed zero-delay substitution is evidence, not a
            # portable timing contract. Validate its raw delay table above.
            expected_duration = asset.get("duration_seconds") if gif_delays is not None and 0 in gif_delays else asset.get("observed_ffprobe_duration_seconds", asset.get("duration_seconds"))
            if expected_duration is not None and not _near(probe["format"]["duration"], expected_duration):
                fail(f"decoded duration mismatch: {probe['format']['duration']} vs {expected_duration}")
            if path.suffix in (".webm", ".mp4"):
                if "frame_rate" not in asset:
                    fail("video frame_rate is required for cine stepping")
                elif Fraction(stream["r_frame_rate"]) != Fraction(str(asset["frame_rate"])):
                    fail("video frame rate mismatch")
                if "frames" in asset and int(stream["nb_read_frames"]) != asset["frames"]:
                    fail("video frame count mismatch")
            if path.suffix == ".mp4":
                if len(probe["streams"]) != 1 or stream.get("codec_type") != "video":
                    fail("MP4 fallback must contain only the reviewed video stream, without audio")
                if stream.get("codec_name") != "h264" or asset.get("codec") != "h264":
                    fail("MP4 fallback must use H.264")
                if stream.get("pix_fmt") != "yuv420p" or asset.get("pixel_format") != stream.get("pix_fmt"):
                    fail("MP4 pixel format metadata mismatch: compatible fallback requires yuv420p")
                if stream.get("profile") not in ("Constrained Baseline", "Baseline") or int(stream.get("level", 999)) > 31:
                    fail("MP4 fallback must use Baseline profile at level 3.1 or lower")
                if asset.get("profile") != stream.get("profile") or asset.get("level") != stream.get("level"):
                    fail("MP4 profile/level metadata mismatch")
                if asset.get("format") != "video/mp4" or not isinstance(parent, str) or parent not in paths:
                    fail("MP4 fallback must identify video/mp4 format and recorded parent")
                # Top-level ISO media boxes: fast-start metadata precedes payload.
                boxes, offset = {}, 0
                while offset + 8 <= len(payload):
                    size = int.from_bytes(payload[offset:offset + 4], "big")
                    kind = payload[offset + 4:offset + 8]
                    boxes[kind] = offset
                    if size < 8:
                        break
                    offset += size
                if b"moov" not in boxes or b"mdat" not in boxes or boxes[b"moov"] > boxes[b"mdat"]:
                    fail("MP4 fallback must have fast-start metadata before video payload")
            decode = subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", str(path), "-map", "0:v:0", "-f", "null", "-"],
                                    text=True, capture_output=True, timeout=60)
            if decode.returncode or decode.stderr.strip():
                fail(f"full decode failed: {decode.stderr.strip()[:300]}")
        except (subprocess.SubprocessError, OSError, ValueError, KeyError, IndexError, ZeroDivisionError) as exc:
            fail(f"media probe failed: {exc}")

    # Metadata lineage is checked without trusting URLs or reopening network data.
    by_path = {a["path"]: a for a in assets if isinstance(a, dict) and isinstance(a.get("path"), str)}
    for label, asset in by_path.items():
        for field, kind in (("fallback_path", "cine"), ("poster_path", "poster")):
            target = asset.get(field)
            linked = by_path.get(target) if isinstance(target, str) else None
            if linked and (linked.get("derived_from") != label or linked.get("media_kind") != kind):
                errors.append(f"{label}: {field} does not identify a matching source derivative")
        recorded_parent = asset.get("derived_from")
        if label.endswith((".mp4", ".jpg")) and isinstance(recorded_parent, str) and recorded_parent in by_path:
            original = by_path[asset["derived_from"]]
            for field in ("view", "mode", "clinical_context", "author", "file_page", "width", "height"):
                if asset.get(field) != original.get(field):
                    errors.append(f"{label}: derivative changed original {field}")
        seen = {label}
        parent = asset.get("derived_from")
        while isinstance(parent, str) and parent in by_path:
            if parent in seen:
                errors.append(f"{label}: cyclic derivative lineage")
                break
            seen.add(parent)
            if by_path[parent].get("license") != asset.get("license"):
                errors.append(f"{label}: derivative license differs from reviewed source license")
            parent = by_path[parent].get("derived_from")

    for markdown in root.rglob("*.md"):
        if any(part in {"node_modules", ".git", "dist", "playwright-report", "test-results"} for part in markdown.relative_to(root).parts):
            continue
        for target in _markdown_targets(markdown.read_text(encoding="utf-8")):
            parsed = urlsplit(target)
            if parsed.scheme or parsed.netloc or not parsed.path:
                continue
            local = (root / unquote(parsed.path.lstrip("/"))) if parsed.path.startswith("/") else (markdown.parent / unquote(parsed.path))
            if not local.exists():
                errors.append(f"{markdown.relative_to(root)}: broken local link: {target}")
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--manifest", default="research/media/manifest.json")
    args = parser.parse_args()
    errors = validate_repository(args.root, args.manifest)
    if errors:
        print("Media QA failed:\n" + "\n".join(f"- {error}" for error in errors))
        return 1
    print("Media QA passed: bytes, SHA-256, metadata, full decode, compatible H.264, decoded posters, GIF timing, licenses, lineage, local links.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
