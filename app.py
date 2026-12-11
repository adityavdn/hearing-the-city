"""Sound Lab: a local Flask app that names everyday city sounds (UrbanSound8K, 10 classes).

Run:  .venv/bin/python app.py   then open http://127.0.0.1:5050
"""
import hashlib
import json
import logging
import os
from pathlib import Path

from flask import Flask, Response, jsonify, render_template, request, send_from_directory, stream_with_context

import bench
from model import SoundModel

ROOT = Path(__file__).parent
MODEL_FILES = [f for f in (os.environ.get("SOUNDLAB_MODEL"), "models/urbansound_m3e.pt",  # first found wins
                           "models/urbansound_m3c.pt",
                           "models/urbansound_m3b.pt",
                           "models/urbansound_m3.pt", "models/urbansound_resnet18.pt") if f]
MAX_UPLOAD_MB = 20
ALLOWED = {".wav", ".flac", ".ogg", ".mp3", ".aiff", ".aif"}

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("soundlab")

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_MB * 1024 * 1024


def load_model():
    for rel in MODEL_FILES:
        p = ROOT / rel
        if p.exists():
            log.info("Loading model %s", p)
            return SoundModel(str(p)), rel
    raise SystemExit(f"No model found. Put one of {MODEL_FILES} in {ROOT / 'models'}.")


MODEL, MODEL_FILE = load_model()
SAMPLES = sorted(p.stem for p in (ROOT / "static" / "samples").glob("*.wav") if p.stem in MODEL.classes)  # one chip per class only
# The sample chips always send the same bytes, so their answers are worked out once at start-up with the
# full setting (identical to the bench) and served instantly; this also warms up the model.
SAMPLE_ANSWERS = {hashlib.sha1(b).hexdigest(): MODEL.classify(b) for b in
                  ((ROOT / "static" / "samples" / f"{n}.wav").read_bytes() for n in SAMPLES)}


@app.get("/")
def index():
    return render_template("index.html", classes=MODEL.classes, samples=SAMPLES)


@app.get("/api/model")
def model_card():
    return jsonify({**MODEL.card(), "file": MODEL_FILE})


@app.post("/api/classify")
def classify():
    f = request.files.get("audio")
    if f is None:
        return jsonify(error="Send an audio file in the 'audio' field."), 400
    ext = Path(f.filename or "clip.wav").suffix.lower()
    if ext not in ALLOWED:
        return jsonify(error=f"Unsupported file type {ext or '(none)'}. Use WAV, FLAC, OGG, MP3 or AIFF."), 415
    data = f.read()
    if not data:
        return jsonify(error="That file is empty. Choose a recording with sound in it."), 422
    try:
        known = SAMPLE_ANSWERS.get(hashlib.sha1(data).hexdigest())
        if known:
            return jsonify({**known, "ms": 0, "precomputed": True})
        return jsonify(MODEL.classify(data, fast=request.form.get("fast") == "1"))
    except Exception as e:  # a corrupt or unreadable file should not crash the server
        log.exception("classify failed for %s (%d bytes)", f.filename, len(data))
        return jsonify(error=f"Could not read that file as audio ({type(e).__name__}). It may be damaged; try another WAV, FLAC, OGG or MP3."), 422


@app.get("/samples/<name>.wav")
def sample(name):
    if name not in SAMPLES:
        return jsonify(error="No such sample."), 404
    return send_from_directory(ROOT / "static" / "samples", f"{name}.wav", mimetype="audio/wav")


@app.get("/bench")
def bench_page():
    return render_template("bench.html", sets={k: (v, len(bench.items(k))) for k, v in bench.SETS.items()},
                           not_sure=bench.NOT_SURE)


@app.get("/api/bench/<name>")
def bench_run(name):
    if name not in bench.SETS:
        return jsonify(error="No such test set."), 404
    sim = request.args.get("room") == "1"
    lines = (json.dumps(r) + "\n" for r in bench.run(MODEL, name, sim))
    return Response(stream_with_context(lines), mimetype="application/x-ndjson")


@app.get("/bench/clip/<path:rel>")
def bench_clip(rel):
    """Play a test clip (or the 4 s piece of a song) the bench used, with the room effect if asked."""
    path = (bench.DATA / rel).resolve()
    if bench.DATA.resolve() not in path.parents or not path.is_file():
        return jsonify(error="No such clip."), 404
    start = request.args.get("start", type=float)
    return Response(bench.clip_bytes(path, start, request.args.get("room") == "1"), mimetype="audio/wav")


@app.errorhandler(413)
def too_big(_):
    return jsonify(error=f"File is over {MAX_UPLOAD_MB} MB."), 413


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", 5050)), debug=False)
