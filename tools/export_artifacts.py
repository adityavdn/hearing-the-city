"""Write model/classes.json and model/config.json from the trained bundle.

The weights stay in models/urbansound_m3e.pt (171 MB, GitHub release v1.0). These two small files are the
readable half of the export contract: the class order the network was trained with and every
preprocessing setting inference must copy. Run: python tools/export_artifacts.py
"""
import json
import sys
from pathlib import Path

import torch

ROOT = Path(__file__).resolve().parents[1]
bundle = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "models" / "urbansound_m3e.pt"
b = torch.load(bundle, map_location="cpu", weights_only=True)
out = ROOT / "model"
out.mkdir(exist_ok=True)
(out / "classes.json").write_text(json.dumps(b["CLASSES"], indent=2) + "\n")
config = {
    "weights": bundle.name,
    "weights_url": "https://github.com/adityavdn/hearing-the-city/releases/download/v1.0/urbansound_m3e.pt",
    "architecture": "Audio Spectrogram Transformer (ASTForAudioClassification), 10-class head",
    "pretrained_from": b["AST_ID"],
    "members": [{"name": m["name"], "arch": m["arch"], "input": m["input"]} for m in b["members"]],
    "sample_rate": b["SR16"],
    "clip_seconds": b["DUR"],
    "features": {"type": "kaldi fbank", "num_mel_bins": 128, "frame_shift_ms": 10, "window": "hanning",
                 "htk_compat": True, "dither": 0.0, "frames": b["AST_FRAMES"]},
    "normalisation": {"mean": b["AST_MEAN"], "std": b["AST_STD"], "formula": "(fbank - mean) / (2 * std)"},
    "test_time_shifts_samples_x186": list(b["TTA_SHIFTS"]),
    "long_audio": {"window_s": 4.0, "hop_s": 2.0, "combine": "mean of window probabilities"},
    "not_sure_threshold": 0.5,
    "results": {"split": "UrbanSound8K fold 10 (test)", "n": 837, "accuracy": round(b["test_acc"], 4),
                "macro_f1": round(b["test_f1"], 4), "validation": {"split": "fold 9", "n": 816,
                "accuracy": round(b["val"]["val_acc"], 4), "macro_f1": round(b["val"]["val_f1"], 4)}},
}
(out / "config.json").write_text(json.dumps(config, indent=2) + "\n")
print("wrote", out / "classes.json", out / "config.json")
