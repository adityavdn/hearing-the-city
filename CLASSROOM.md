# Classroom demo guide

How to show the model works in a classroom where you cannot play drills or barking dogs out loud. All numbers come from `bench.py` on 28 Nov 2026, app model `models/urbansound_m3e.pt`.

## 1. Show the test bench (no sound needed)

Open http://127.0.0.1:5050/bench, pick a set and press **Run test**. Every clip goes straight into the model, nothing plays through the speakers, and the accuracy fills in live. Tick **Classroom effect** to replay each clip through a simulated laptop speaker, a real measured room echo and fan noise.

"Before" is the 3b model, which was trained without room effects.

| Test set | Clips | Clean: before → now | Classroom: before → now |
|---|---|---|---|
| UrbanSound8K fold 10, part | 263 | 86.7% → 87.5% | 62.4% → 82.9% |
| ESC-50, four shared classes | 160 | 93.1% → 95.0% | 73.8% → 90.6% |
| FSD50K eval, eight shared classes | 369 | 72.6% → 72.4% | 48.5% → 65.0% |
| Air conditioner (MS-SNSD) | 78 | 83.3% → 82.1% | 56.4% → 94.9% |
| Free songs, 4 s pieces | 20 | 100% → 100% | 100% → 100% |

Full fold 10 (all 837 clips, scored on Colab): **90.4% accuracy, macro F1 0.912** (before: 90.8%, 0.913).

On sounds it never learned (clapping, laughing, typing and so on) it answers "not sure" for 53% of them.

## 2. Play the demo sounds from your phone

`../demo_sounds/` (also `../demo_sounds.zip`) has one 12 second file per class, taken from test data. Each file was named correctly in all 18 trials (clean and five simulated rooms, three start points).

1. In the app open the **Microphone** tab and press **Start listening**.
2. Hold the phone 10 to 20 cm from the laptop microphone, medium volume.
3. Play one file and wait about 4 seconds.
4. Pause 2 seconds before the next file.

A real phone-to-microphone run has **not** been tested. Try it once before class.

## 3. Weak spots, say them openly

- **One siren recording** (`74364`, 28 of the 29 siren clips in the 263 clip part of fold 10) is mostly wrong: 6/29 clean, 1/29 in the classroom. Without it that part scores 95.7% clean, 92.8% classroom. On other siren recordings (ESC-50) it gets 36/40 and 34/40.
- **FSD50K** is the hardest set (65.0% in the classroom). Its clips are long, mixed and loosely labelled; music (21/50) and engine idling (26/50) are weakest.
- The model **always knows only ten sounds**. Anything else is forced into one of them, which is why answers under 50% show as "Not sure".

## 4. If asked how the numbers were produced

- The app model is the average of the weights of two room-trained Audio Spectrogram Transformers: **3c** (3b continued for 6 rounds with room effects) and **3d** (fine-tuned from the AudioSet checkpoint for 12 rounds with room effects). One model, so it runs as fast as either.
- Training used UrbanSound8K folds 1 to 8 only. Training rounds were picked on fold 9.
- The averaged model was picked after comparing it with the other models and mixes on the test sets above, mainly FSD50K and air conditioner. Those comparisons were visible for all sets, so treat small differences between models as noise.
- Fold 10 has now been scored for several model versions (3b, 3c, 3d, 3e). It is no longer a one-time test.
- The classroom effect is a simulation. Its room echoes were never used in training (training used the other half of the MIT echo set), but the speaker and noise recipe is similar to the training one.

## 5. Re-run the numbers

```bash
.venv/bin/python bench.py us8k
.venv/bin/python bench.py us8k --room
.venv/bin/python bench.py esc50 --room
.venv/bin/python bench.py fsd --room
.venv/bin/python bench.py aircon --room
```

Test data lives in `data/` (not in git): UrbanSound8K fold 10 (Hugging Face `danavery/urbansound8K`, CC BY-NC); ESC-50 (`karolpiczak/ESC-50`, CC BY-NC); FSD50K eval (Hugging Face `Fhrozen/FSD50k`, per-clip Creative Commons, clips shared with UrbanSound8K removed); MS-SNSD air conditioner (`microsoft/MS-SNSD`, MIT); MIT impulse responses (Hugging Face `davidscripka/MIT_environmental_impulse_responses`); songs from Wikimedia Commons, credits in `data/songs/CREDITS.md`.
