# Sound Lab

Deep Learning, Milestone 3. A local Flask app that names ten city sounds (UrbanSound8K) from four seconds of audio, on the Apple GPU when there is one (CPU otherwise).

## Run in the browser (GitHub Codespaces)

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/adityavdn/urbansound-sound-lab)

Click the badge, then **Create codespace**. The first start installs everything and downloads the model (a few minutes), then starts the app and opens it. If no tab opens, use the **Ports** panel and open port 5050. Open it in its own browser tab so the microphone works. It runs on the CPU of the codespace (about 2 s per clip on the default 2-core machine). VS Code may ask whether you trust the folder; the app starts either way.

## Get the model

Model files are not in git (over GitHub's 100 MB limit). Download the app model (171 MB) once, before the first run:

```bash
mkdir -p models
curl -L -o models/urbansound_m3e.pt https://github.com/adityavdn/urbansound-sound-lab/releases/download/v1.0/urbansound_m3e.pt
```

## Run

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python app.py
```

Checks (parity with the notebook, invalid inputs, CPU time for one prediction). Parity uses fold-10 clips from `data/us8k_fold10` when present, otherwise the sample clips:

```bash
SOUNDLAB_DEVICE=cpu .venv/bin/python tests/test_inference.py
```

Open http://127.0.0.1:5050 (port 5000 is taken by AirPlay on macOS; set `PORT` to change it).

The app loads `models/urbansound_m3e.pt` (Audio Spectrogram Transformer trained to survive speakers, room echo and noise; fold 10 test: 90.4% accuracy, macro F1 0.912). If missing it falls back to `urbansound_m3c.pt`, `urbansound_m3b.pt` (90.8% / 0.913, clean-trained), `urbansound_m3.pt` (CNN ensemble, 89.3% / 0.902), then `urbansound_resnet18.pt` (Milestone 2). `SOUNDLAB_MODEL=<path>` overrides all of them.

The CNN14 member needs `~/panns_data/class_labels_indices.csv`, which `panns-inference` expects on import.

## Test bench

`/bench` runs whole test sets through the model live (no sound plays) and lists every mistake with a player. `bench.py` is the same from the command line. Results and the classroom demo plan: [CLASSROOM.md](CLASSROOM.md). Test clips go in `data/` (not in git; sources in CLASSROOM.md).

## What is where

- `app.py`: routes. `GET /`, `GET /api/model` (the model card), `POST /api/classify` (form field `audio`, up to 20 MB, wav/flac/ogg/mp3/aiff).
- `model.py`: loads the bundle, builds each network, resamples, cuts 4 s windows, averages time-shift TTA and ensemble members.
- `templates/index.html`, `static/css/app.css`: the page.
- `static/js/plate.js`: the Chladni plate in the hero. Sand slides toward the still lines of `a·cos(nπx)cos(mπy) − b·cos(mπx)cos(nπy)`; each class has its own (n, m, a, b).
- `static/js/audio.js`: microphone capture (AudioWorklet, rolling 4 s buffer, WAV encoding).
- `static/js/app.js`: tabs, classify calls, result rendering, model card, GSAP and Lenis motion.
- `static/samples/`: one held-out clip per class (fold 9).

## Model

Trained in Colab (`DL_Milestone3_FineTune_v2.ipynb` for the CNNs, `DL_Milestone3b_AST_BEATs_v2.ipynb` for AST and BEATs, `DL_Milestone3c_AST_room.ipynb` and `DL_Milestone3d_AST_room_fresh.ipynb` for the room-trained models; the last cell of 3d averages 3c and 3d into 3e): folds 1–8 train, fold 9 selects (macro F1), fold 10 tests (scored once per model version). Every number on the page is read from the saved bundle.

Data: UrbanSound8K, Salamon, Jacoby and Bello, 2014.

Sample clips in `static/samples/` come from UrbanSound8K (CC BY-NC 3.0), non-commercial use only. GSAP and Lenis in `static/vendor/` keep their own licences.

Testing report: `report/Milestone3_App_Testing.docx`.
