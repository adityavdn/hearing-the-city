"""Milestone 3 checks: parity with the notebook, invalid inputs, CPU time for one prediction.

Run:  SOUNDLAB_DEVICE=cpu .venv/bin/python tests/test_inference.py

Parity: the notebook path (librosa.load at 16 kHz, cut to 4 s, the notebook's own ast_fbank,
np.roll time shifts) is copied here from DL_Milestone3d_AST_room_fresh.ipynb and run on the same
weights as the app. The app path is MODEL.classify() on the raw file bytes, exactly what the
browser sends. Both must agree to 3 decimal places.
"""
import io
import json
import os
import sys
import time
from pathlib import Path

os.environ.setdefault("SOUNDLAB_DEVICE", "cpu")  # the brief asks for CPU numbers
os.environ.setdefault("SOUNDLAB_EVERYDAY", "0")  # time the ten-class model alone (tests/test_everyday.py covers the rest)
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import librosa  # noqa: E402
import numpy as np  # noqa: E402
import torch  # noqa: E402
import torchaudio  # noqa: E402

from app import MODEL, app  # noqa: E402  (loads models/urbansound_m3e.pt)

# three classes; one fold-10 test clip each when data/ is present
PARITY = ["dog_bark", "siren", "jackhammer"]
SR16, N16 = 16000, 16000 * 4
SHIFTS = (-20, 0, 20)


def notebook_probs(path):
    """The notebook's inference, line for line (WaveDS + ast_fbank + probs), in float32."""
    b = MODEL.meta
    y = librosa.load(path, sr=SR16, mono=True)[0]
    y = y[:N16] if len(y) >= N16 else np.pad(y, (0, N16 - len(y)))
    out = 0
    for s in SHIFTS:
        w = torch.from_numpy(np.roll(y, s * 186).astype(np.float32))
        f = torchaudio.compliance.kaldi.fbank(w.unsqueeze(0) - w.mean(), htk_compat=True, sample_frequency=SR16,
                                              use_energy=False, window_type="hanning", num_mel_bins=128,
                                              dither=0.0, frame_shift=10)
        n = b["AST_FRAMES"]
        f = f[:n] if len(f) >= n else torch.nn.functional.pad(f, (0, 0, 0, n - len(f)))
        x = ((f - b["AST_MEAN"]) / (b["AST_STD"] * 2))[None]
        net = MODEL.members[0][2]
        with torch.inference_mode():
            out = out + torch.softmax(net(x.to(next(net.parameters()).device)), 1)[0].cpu().numpy()
    return out / len(SHIFTS)


def parity():
    rows = []
    for cls in PARITY:
        # a clean clone has no data/ folder: fall back to the sample clip of that class (fold 9)
        found = sorted((ROOT / "data" / "us8k_fold10" / cls).glob("*.wav"))
        path = found[0] if found else ROOT / "static" / "samples" / f"{cls}.wav"
        nb = notebook_probs(path)
        res = MODEL.classify(path.read_bytes())
        ap = np.array([next(t["p"] for t in res["top"] if t["label"] == c) for c in MODEL.classes])
        i = int(nb.argmax())
        diff = float(np.abs(nb - ap).max())
        rows.append({"file": path.name, "truth": cls, "notebook": MODEL.classes[i], "p_notebook": round(float(nb[i]), 3),
                     "app": res["top"][0]["label"], "p_app": round(res["top"][0]["p"], 3), "max_abs_diff": diff})
        assert diff < 1e-3, f"{path.name}: notebook and app differ by {diff}"
    return rows


def invalid_inputs():
    c = app.test_client()
    cases = {
        "no file": {},
        "text file renamed .txt": {"audio": (io.BytesIO(b"hello"), "notes.txt")},
        "empty .wav": {"audio": (io.BytesIO(b""), "empty.wav")},
        "corrupt .wav": {"audio": (io.BytesIO(b"RIFF....not audio"), "broken.wav")},
    }
    rows = []
    for name, data in cases.items():
        r = c.post("/api/classify", data=data, content_type="multipart/form-data")
        assert r.status_code in (400, 415, 422), f"{name}: got {r.status_code}"
        rows.append({"case": name, "status": r.status_code, "message": r.get_json()["error"]})
    return rows


def cpu_time(runs=10):
    data = (ROOT / "static" / "samples" / "dog_bark.wav").read_bytes()
    MODEL.classify(data)  # warm-up
    ms = []
    for _ in range(runs):
        t0 = time.perf_counter()
        MODEL.classify(data)
        ms.append((time.perf_counter() - t0) * 1000)
    return {"device": MODEL.members[0][2].m.device.type, "threads": torch.get_num_threads(), "runs": runs,
            "median_ms": round(float(np.median(ms))), "min_ms": round(min(ms)), "max_ms": round(max(ms))}


if __name__ == "__main__":
    out = {"parity": parity(), "invalid": invalid_inputs(), "cpu_time": cpu_time()}
    print(json.dumps(out, indent=1))
    print("ALL CHECKS PASSED")
