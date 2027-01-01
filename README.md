# Hearing the City

A deep-learning app that listens to a four-second clip and names the city sound in it: air conditioner, car horn, children playing, dog bark, drilling, engine idling, gun shot, jackhammer, siren or street music. It runs offline on a laptop CPU, from the microphone, an uploaded file or the built-in sample clips. A second, optional model names small everyday noises the city model was never taught (finger snaps, claps, typing, footsteps, knocks).

Individual project for CMP020L016 Deep Learning Applications (MSc Data Science, University of Roehampton). Author: Aditya Vardhan Sivalanka, who did every role (data, modelling, application, testing, report).

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/adityavdn/hearing-the-city)

![Sound Lab home page](docs/hero.png)

## Links

- Video (11 min): https://youtu.be/J5nj4Irj52M
- Report (IEEE, PDF): [report/Milestone4_IEEE_Report_A00091352.pdf](report/Milestone4_IEEE_Report_A00091352.pdf)
- Training notebook (Colab): https://colab.research.google.com/drive/1OdkMhcR9zKcb1gcurXVWNpiTAffW-fMy
- All notebooks: [notebook/](notebook/)
- Submission (report and links): [submission/](submission/)
- Report source (LaTeX, figures): [report/source/](report/source/)
- Simple explainer: [report/Hearing_the_City_Explained.pdf](report/Hearing_the_City_Explained.pdf)
- Milestone 1 slides: [milestone1/](milestone1/) · Milestone 2 walkthroughs: [milestone2/](milestone2/) · Milestone 3 testing report: [report/Milestone3_App_Testing.pdf](report/Milestone3_App_Testing.pdf)
- Video script, captions, thumbnail and demo clips: [video/](video/) · full video file: [release m4-video](https://github.com/adityavdn/hearing-the-city/releases/tag/m4-video)

## Quick start

Python 3.13, macOS or Linux. These are the exact commands; they were run in a fresh clone.

```bash
git clone https://github.com/adityavdn/hearing-the-city
cd hearing-the-city
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
mkdir -p models
curl -L -o models/urbansound_m3e.pt https://github.com/adityavdn/hearing-the-city/releases/download/v1.0/urbansound_m3e.pt
curl -L -o models/audioset_ast.pt   https://github.com/adityavdn/hearing-the-city/releases/download/v1.1/audioset_ast.pt   # optional
.venv/bin/python app.py          # open http://127.0.0.1:5050
```

After the two downloads nothing else touches the network: the transformer is rebuilt from its saved settings, not fetched. To prove it, run with the network off or with `HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1`. Without `audioset_ast.pt` the app names the ten city classes only. macOS keeps port 5000 for AirPlay, so the app uses 5050; set `PORT` to change it. `SOUNDLAB_DEVICE=cpu` forces the CPU on a Mac with an Apple GPU.

No install at all: click the Codespaces badge, then **Create codespace**. The first start installs everything, downloads both models and opens the app on port 5050.

## Model

| | |
|---|---|
| Architecture | Audio Spectrogram Transformer (AST), 85.6 M parameters |
| Pretrained weights | `MIT/ast-finetuned-audioset-10-10-0.4593` (AudioSet) |
| Training | all layers fine-tuned; AdamW, one-cycle LR (2e-5 body, 2e-4 head), label smoothing 0.05, mixup 0.4, batch 16 x 2 accumulation, seed 42 |
| Augmentation | time shift, gain, noise; plus a room effect (speaker band-pass, measured room echo, fan/white noise) on random clips |
| Final model | average of the weights of two room-trained runs (a "model soup"), so it costs one network |
| Input | 16 kHz mono, 4 s windows (2 s hop for longer files), 128-band Kaldi filterbank, 400 frames |
| Inference | softmax averaged over three time shifts; top probability under 0.5 is shown as "Not sure" |
| Settings | [`model/config.json`](model/config.json) and [`model/classes.json`](model/classes.json), written from the weights file by `tools/export_artifacts.py` |

## Results

All on the official UrbanSound8K folds: 1-8 train, 9 chooses, 10 tests. Decision = arg max unless stated.

| Metric | Value | Split | n | Threshold |
|---|---|---|---|---|
| Accuracy | **90.4%** | fold 10 (test) | 837 | arg max |
| Macro F1 | **0.912** | fold 10 (test) | 837 | arg max |
| Accuracy / macro F1 | 91.8% / 0.928 | fold 9 (validation) | 816 | arg max |
| Accuracy through a simulated classroom | 62.4% (clean-trained) to **82.9%** | part of fold 10 | 263 | arg max |
| Known clips answered / accuracy on them | 91.6% / 90.9% | part of fold 10 | 263 | 0.5 |
| Unknown sounds refused ("Not sure") | 52.5% | ESC-50, other classes | 80 | 0.5 |
| Notebook vs app, largest probability gap | 0.00005 | fold 10 | 3 clips | - |
| Time for one 4 s clip | 336 ms median | Apple M3 CPU, 4 threads | 10 runs | - |

Weakest class: siren (F1 0.823, recall 0.699). The full threshold sweep is in [`docs/open_set.csv`](docs/open_set.csv) (clean) and [`docs/open_set_room.csv`](docs/open_set_room.csv) (simulated classroom).

![Accuracy per test set, clean and through the simulated classroom](docs/bench.png)

## Baselines

Same folds, macro F1 on fold 10 (test, n = 837):

| Model | Macro F1 |
|---|---|
| Majority class | 0.021 |
| Mel-band statistics + logistic regression | 0.526 |
| MFCC + random forest | 0.748 |
| ResNet18 on log-mel, fine-tuned with augmentation | 0.884 |
| ResNet18 + ResNet34 + CNN14 ensemble | 0.902 |
| **AST soup (this app)** | **0.912** |

## Artefacts

| Path | What it is |
|---|---|
| `app.py` | Flask routes: `/`, `POST /api/classify`, `/api/model`, `/bench` |
| `model.py` | loads the weights, prepares audio, runs the network |
| `everyday.py` | optional AudioSet model for small everyday noises |
| `model/config.json`, `model/classes.json` | every setting the app reads, and the class order |
| `notebook/` | the five training notebooks, with the outputs of the real runs kept; Colab links in [`notebook/README.md`](notebook/README.md) |
| `tests/` | parity, invalid-input and timing tests |
| `bench.py` | scores a whole folder of clips, clean or through the simulated classroom |
| `tools/` | export of the settings files and the threshold sweep |
| `static/`, `templates/` | the web page |
| `report/` | Milestone 3 report, `Milestone4_IEEE_Report_A00091352.pdf` (final IEEE report), and `Hearing_the_City_Explained.pdf` (the whole project in simple English) |

Weights (171 MB) are a [GitHub release](https://github.com/adityavdn/hearing-the-city/releases), not committed. Datasets are not committed; the notebooks download them.

## Tests

```bash
SOUNDLAB_DEVICE=cpu .venv/bin/python tests/test_inference.py   # notebook parity, invalid inputs, CPU time
SOUNDLAB_DEVICE=cpu .venv/bin/python tests/test_everyday.py    # everyday-sound model (needs audioset_ast.pt)
.venv/bin/python bench.py us8k --room                          # a whole test set; clips go under data/
.venv/bin/python bench.py own                                  # your own recordings in data/own/<class>/
```

`test_inference.py` checks that the app gives the notebook's probabilities on three fold-10 clips (in a clone without `data/` it uses the matching sample clips in `static/samples/` instead), that a missing file, a text file, an empty WAV and a corrupt WAV each get an error message and not a crash, and how long one clip takes. Test sets and the classroom plan are in [CLASSROOM.md](CLASSROOM.md).

## Limitations and a failure case

- Ten classes only. A softmax always picks one, so other sounds get forced into a class; the 0.5 threshold catches about half of them.
- Fold 10 was scored for four model versions, so it is no longer a single-use test set.
- The classroom is simulated (speaker filter, measured echo, fan noise), not recorded.
- **Failure case.** Fold-10 siren recording 74364: only 5 of its 28 clips are called siren; 18 are called dog bark (every siren-to-dog-bark error on fold 10). The siren is faint and in the background; birdsong is the loudest event (the AudioSet model ranks bird labels first on every clip checked). The ten-class model has no bird class, and its training sirens are loud wails. Remedies: train with background sirens, add an "other" class, or raise the threshold.
- The sample clips in `static/samples/` are one clip per class held out from training, there so a visitor can hear each class without uploading anything.

## Data protection

Audio is processed in memory for one request and never written to disk or sent anywhere. No accounts, no logs of audio, no analytics. Do not point it at people without their knowledge; it is for teaching and demonstrations, not for safety, security or emergency use.

## Credits

- UrbanSound8K: Salamon, Jacoby and Bello (2014), CC BY-NC 3.0. The model and the sample clips are for non-commercial use.
- Demo clips in `video/demo_clips/`: clips 1 and 3 from ESC-50 (Piczak, 2015), CC BY-NC; clip 2 from UrbanSound8K.
- AST: Gong, Chung and Glass (2021); AudioSet checkpoint `MIT/ast-finetuned-audioset-10-10-0.4593`, BSD-3-Clause, loaded through Hugging Face `transformers`.
- Test sets: ESC-50 (Piczak, 2015, CC BY-NC), FSD50K (Fonseca et al., 2022), MS-SNSD (Reddy et al., 2019, MIT); room echoes from Traer and McDermott (2016).
- PANNs CNN14 (Kong et al., 2020) and torchvision ResNets were used in the comparison notebooks.
- GSAP and Lenis in `static/vendor/` keep their own licences.
- AI tools: Claude (Anthropic) helped write and debug code and draft text; the web page's paintings and engraving are AI-generated (GPT Image, through vidIQ). Every result was re-run and checked by the author; the report's appendix lists each use.

## Roadmap

- [x] Milestone 2: model comparison (`notebook/1_model_comparison_M2.ipynb`).
- [x] Milestone 3: the application and its testing (`report/`).
- [x] Milestone 4: final portfolio, threshold analysis, failure analysis, settings files, this README.
