"""Everyday-sound check: the AudioSet model names snaps/claps/typing but stays quiet on city sounds.

Run:  SOUNDLAB_DEVICE=cpu .venv/bin/python tests/test_everyday.py   (needs models/audioset_ast.pt)
Uses ESC-50 clips under data/esc50/unknown when present, else static/samples/everyday (ESC-50, CC BY-NC).\nCity samples must not trigger it.
"""
import os
import sys
from pathlib import Path

os.environ.setdefault("SOUNDLAB_DEVICE", "cpu")
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app import MODEL  # noqa: E402

assert MODEL.everyday is not None, "models/audioset_ast.pt is missing (see README)"
for cls in ["siren", "dog_bark", "jackhammer"]:
    r = MODEL.classify((ROOT / "static" / "samples" / f"{cls}.wav").read_bytes())
    assert r["everyday"] is None, f"{cls} sample wrongly heard as {r['everyday']}"
    print(cls, "-> city sound, everyday model stays quiet")
for folder, want in [("keyboard_typing", {"Keyboard typing"}), ("clapping", {"Clapping", "Applause"}), ("door_wood_knock", {"Knocking"})]:
    clips = sorted((ROOT / "data" / "esc50" / "unknown" / folder).glob("*.wav"))[:3]
    clips = clips or [ROOT / "static" / "samples" / "everyday" / f"{folder}.wav"]  # clean clone: one ESC-50 clip
    got = [MODEL.classify(c.read_bytes())["everyday"] for c in clips]
    print(folder, "->", [g and g["label"] for g in got])
    assert sum(bool(g) and g["label"] in want for g in got) >= min(2, len(clips)), f"{folder}: {got}"
print("EVERYDAY CHECK PASSED")
