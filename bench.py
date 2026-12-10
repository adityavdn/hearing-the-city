"""Test bench: run whole folders of clips through the model, clean or through a simulated classroom.

Sets (folders under data/, see README):
- us8k:    UrbanSound8K fold 10, the test fold the model never trained on or was chosen with
- esc50:   ESC-50 clips of four classes we share (dog, siren, car horn, engine): a different dataset
- songs:   free songs, cut into 4 s pieces like the microphone hears them; should read as street music
- unknown: ESC-50 classroom sounds the model never learned (clapping, laughing, typing...); no right answer
- fsd:     FSD50K eval clips of eight shared classes, minus any recording UrbanSound8K was cut from
- aircon:  MS-SNSD air conditioner recordings, cut into 4 s pieces

CLI:  .venv/bin/python bench.py [set] [--room]   prints accuracy, per-class recall and the mistakes
"""
import io
import sys
import zlib
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

DATA = Path(__file__).parent / "data"
NOT_SURE = 0.5  # below this top probability the page says "not sure"
SONG_CUTS = (15, 45, 75, 105)  # seconds into each song where a 4 s piece is taken
AIRCON_CUTS = (0, 6, 12, 18)
SETS = {"us8k": "UrbanSound8K fold 10 (held-out test)", "own": "your own recordings (data/own/<class>/)", "esc50": "ESC-50, shared classes (other dataset)",
        "songs": "Free songs, 4 s pieces (street music)", "unknown": "Classroom sounds it never learned", "fsd": "FSD50K, eight classes (third dataset)",
        "aircon": "Air conditioner recordings (MS-SNSD)"}


def items(name):
    """(relative path, true label or None, start second or None) for every clip in a set."""
    if name == "us8k":
        return [(p, p.parent.name, None) for p in sorted((DATA / "us8k_fold10").glob("*/*.wav"))]
    if name == "esc50":
        return [(p, p.parent.name, None) for p in sorted((DATA / "esc50/known").glob("*/*.wav"))]
    if name == "unknown":
        return [(p, None, None) for p in sorted((DATA / "esc50/unknown").glob("*/*.wav"))]
    if name == "fsd":
        return [(p, p.parent.name, None) for p in sorted((DATA / "fsd50k").glob("*/*.wav"))]
    if name == "aircon":
        return [(p, "air_conditioner", t) for p in sorted((DATA / "mssnsd_aircon").glob("*/*.wav"))
                for t in AIRCON_CUTS if t + 4 <= sf.info(p).duration]
    if name == "songs":
        songs = [p for p in sorted((DATA / "songs").iterdir()) if p.suffix in (".ogg", ".mp3", ".wav", ".flac")]
        return [(p, "street_music", t) for p in songs for t in SONG_CUTS if t + 4 <= sf.info(p).duration]
    if name == "own":  # your own recordings: data/own/<class>/*.wav (class = one of the ten labels)
        return [(p, p.parent.name, None) for p in sorted((DATA / "own").glob("*/*")) if p.suffix.lower() in {".wav", ".flac", ".mp3", ".ogg"}]
    raise KeyError(name)


def room(y, sr, seed=0):
    """Classroom: laptop/phone speaker band, a measured room echo (MIT IR survey, test half only; the
    other half is for training) and fan-like noise at 15 dB SNR.
    ponytail: one speaker band and one noise level; record the real classroom if this matters."""
    rng = np.random.default_rng(seed)
    y = sosfilt(butter(4, [250, min(7000, sr / 2 - 1)], "bandpass", fs=sr, output="sos"), y)
    irs = sorted((DATA / "ir/test").glob("*.wav"))
    assert irs, "no echo files in data/ir/test: see CLASSROOM.md"
    ir, ir_sr = sf.read(irs[seed % len(irs)], dtype="float32", always_2d=True)
    ir = resample_poly(ir.mean(1), sr, ir_sr)
    y = fftconvolve(y, ir[np.abs(ir).argmax():])[:len(y)]
    noise = np.cumsum(rng.standard_normal(len(y)))  # brown noise, like a fan
    noise = sosfilt(butter(2, 30, "highpass", fs=sr, output="sos"), noise)
    p = lambda a: np.mean(a ** 2) + 1e-12
    y = y + noise * np.sqrt(p(y) / p(noise) / 10 ** (15 / 10))
    return (0.5 * y / (np.abs(y).max() + 1e-9)).astype(np.float32)


def clip_bytes(path, start=None, simulate_room=False):
    info = sf.info(path)
    a, b = (int(start * info.samplerate), int((start + 4) * info.samplerate)) if start is not None else (0, None)
    y, sr = sf.read(path, start=a, stop=b, dtype="float32", always_2d=True)
    y = y.mean(1)
    if simulate_room:
        y = room(y, sr, zlib.crc32(f"{path.name}@{start}".encode()))  # same clip, same room, every run
    buf = io.BytesIO(); sf.write(buf, y, sr, format="WAV"); return buf.getvalue()


def run(model, name, simulate_room=False):
    """Yield one result per clip."""
    for path, label, start in items(name):
        r = model.classify(clip_bytes(path, start, simulate_room), top_k=3)
        top = r["top"][0]
        yield {"file": str(path.relative_to(DATA)), "start": start, "label": label, "pred": top["label"],
               "p": top["p"], "top": r["top"], "ms": r["ms"], "sure": top["p"] >= NOT_SURE,
               "ok": None if label is None else top["label"] == label}


if __name__ == "__main__":
    from collections import Counter
    from model import SoundModel
    name, sim = (sys.argv[1] if len(sys.argv) > 1 else "us8k"), "--room" in sys.argv
    path = next((a[8:] for a in sys.argv if a.startswith("--model=")), str(Path(__file__).parent / "models/urbansound_m3e.pt"))
    m = SoundModel(path)
    res = list(run(m, name, sim))
    assert res, f"no clips for {name}: run the download in README first"
    sure = sum(r["sure"] for r in res)
    print(f"{SETS[name]}{' + classroom room' if sim else ''}: {len(res)} clips, {np.mean([r['ms'] for r in res]):.0f} ms each")
    print(f"sure (p >= {NOT_SURE}): {sure}/{len(res)}")
    if res[0]["label"] is None:
        print("guesses:", Counter(r["pred"] for r in res).most_common())
    else:
        print(f"accuracy {np.mean([r['ok'] for r in res]):.3f} | accuracy when sure "
              f"{np.mean([r['ok'] for r in res if r['sure']] or [0]):.3f}")
        for c in sorted({r["label"] for r in res}):
            rr = [r for r in res if r["label"] == c]
            print(f"  {c:17s} {sum(r['ok'] for r in rr)}/{len(rr)}")
        for r in res:
            if not r["ok"]:
                print(f"  miss {r['file']}{'' if r['start'] is None else '@' + str(r['start'])}: {r['pred']} {r['p']:.2f}")
