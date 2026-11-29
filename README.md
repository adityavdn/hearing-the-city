# Hearing the City

A deep-learning app that listens for four seconds and tells you what it heard: a siren, a dog barking, a jackhammer, a car horn, or one of six other city sounds. A second model picks out the small everyday noises the city model was never taught: finger snaps, claps, typing, footsteps, knocks, coughs, door sounds, water, paper and about 200 more. It runs live from the microphone, on an uploaded file, or on the built-in sample clips.

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/adityavdn/hearing-the-city)

![Sound Lab home page](docs/hero.png)

## Results

| | |
|---|---|
| Model | Audio Spectrogram Transformer (AST), fine-tuned from AudioSet |
| Held-out test (UrbanSound8K fold 10, 837 clips) | **90.4% accuracy, macro F1 0.912** |
| Played through a simulated classroom (speaker, room echo, fan noise) | 62.4% → **82.9%** after room-effect training |
| Notebook vs app parity | same probabilities to 3 decimal places |
| Time for one 4 s clip | about 340 ms on a laptop CPU |
| Everyday sounds (80 ESC-50 clips of coughs, knocks, typing, steps, claps, alarms, clicks, laughs) | 54 named; 0 false alarms on 423 city clips |

![Accuracy per test set, clean and through the simulated classroom](docs/bench.png)

## Try it

**In the browser, nothing to install:** click the Codespaces badge above, then **Create codespace**. The first start installs everything and downloads both models (a few minutes), then opens the app. If no tab opens, open port 5050 from the **Ports** panel. Open it in its own browser tab so the microphone works. On the free 2-core machine one clip takes about 2 s.

**On your own computer** (Python 3.13):

```bash
git clone https://github.com/adityavdn/hearing-the-city
cd hearing-the-city
mkdir -p models
curl -L -o models/urbansound_m3e.pt https://github.com/adityavdn/hearing-the-city/releases/download/v1.0/urbansound_m3e.pt
curl -L -o models/audioset_ast.pt   https://github.com/adityavdn/hearing-the-city/releases/download/v1.1/audioset_ast.pt
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python app.py          # open http://127.0.0.1:5050
```

The everyday-sound model is optional: without `audioset_ast.pt` the app names the ten city classes only. Port 5000 is taken by AirPlay on macOS, so the app uses 5050; set `PORT` to change it.

## How it works

![System design](docs/architecture.png)

1. The browser records four seconds from the microphone (or takes a file) and sends it to Flask.
2. The audio is resampled to 16 kHz, cut into 4 s windows and turned into a 128-band Kaldi filterbank.
3. The fine-tuned AST scores each window three times with small time shifts and averages the answers.
4. The AudioSet AST (527 sound types) listens to the same clip. If it is surer of an everyday noise than of anything else it knows (speech, animals, vehicles, music, tools), the page shows that noise instead.
5. Answers under 50% are shown as "Not sure", because a softmax always spreads its probability over the ten classes.

![A result: class, confidence, all ten scores and the spectrogram the network read](docs/result.png)

The model was trained in Google Colab: folds 1–8 to train, fold 9 to pick the epoch, fold 10 to test. To make it survive a classroom, 60% of training clips were played through random small-speaker filters, measured room echoes and background noise. The final model averages the weights of two such runs (a "model soup"), so it is as fast as one network. Everything the app needs (class order, sample rate, normalisation constants and weights) lives in one exported file, so the app and the notebook cannot drift apart.

## Tests

```bash
SOUNDLAB_DEVICE=cpu .venv/bin/python tests/test_inference.py   # notebook parity, invalid inputs, CPU time
SOUNDLAB_DEVICE=cpu .venv/bin/python tests/test_everyday.py    # everyday-sound model
.venv/bin/python bench.py esc50 --room                         # a whole test set; clips go under data/
```

The `/bench` page streams whole test sets through the app and lists every mistake with a player. Test sets and the classroom demo plan are in [CLASSROOM.md](CLASSROOM.md).

## What is where

| Path | What it does |
|---|---|
| `app.py` | Flask routes: `/`, `POST /api/classify`, `/api/model`, `/bench` |
| `model.py` | loads the exported model, prepares audio, runs the network |
| `everyday.py` | the AudioSet model for small everyday noises |
| `static/js/` | microphone capture, results, one scroll that drives the camera (`street.js`) and the three.js street (`world.js`) |
| `tests/`, `bench.py` | parity, invalid-input, timing and whole-folder checks |
| `report/` | Milestone 3 report: export, design, interface and testing evidence |

## Project roadmap

This project is built across the Deep Learning Applications module (MSc Data Science, University of Roehampton).

- [x] **Milestone 3: the application and its testing.** Exported model, Flask app, parity and invalid-input tests, CPU timing, unseen inputs. Report in [`report/`](report/).
- [ ] **Milestone 4:** coming next, in this repository.

## Credits and licences

- UrbanSound8K: Salamon, Jacoby and Bello (2014), CC BY-NC 3.0. The model and the sample clips are for non-commercial use.
- AST: Gong, Chung and Glass (2021). AudioSet checkpoint `MIT/ast-finetuned-audioset-10-10-0.4593`, BSD-3-Clause.
- `static/samples/everyday/`: three ESC-50 clips (CC BY-NC). Test sets: ESC-50 (Piczak, 2015), FSD50K (Fonseca et al., 2022), MS-SNSD (Reddy et al., 2019); room echoes from Traer and McDermott (2016).
- Photographs in `static/img/` (resized to 3840 px, graded on screen), via Wikimedia Commons: [Jakarta](https://commons.wikimedia.org/wiki/File:City_activity_Jakarta_(Unsplash).jpg) by Bagus Ghufron (CC0); [Tokyo](https://commons.wikimedia.org/wiki/File:Tokyo_Tower,_Minato_City.jpg) by David Kernan ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)); [Tverskaya Street, Moscow](https://commons.wikimedia.org/wiki/File:Moscow,_Tverskaya_Street,_Night_Moscow,_Moscow_City_Day,_Russia.jpg) by Vyacheslav Argenberg (CC BY 4.0); [Padua](https://commons.wikimedia.org/wiki/File:Deserted_road_Padua_(Unsplash).jpg) by Riccardo Pallaoro (CC0).
- GSAP and three.js (MIT) in `static/vendor/` keep their own licences.

Built by Aditya Vardhan Sivalanka.
