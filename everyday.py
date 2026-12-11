"""Everyday sounds the ten-class model cannot name (snaps, claps, typing, footsteps, knocks...).

A second, off-the-shelf AST trained on AudioSet's 527 labels listens to the same clip. About 200 of
those labels are small everyday noises (snaps, claps, typing, footsteps, knocks, coughs, taps, clicks,
water, doors, paper...). When one of them beats everything else the model knows (speech,
animals, vehicles, music, tools...), the app shows that noise instead.
The ten-class answer is left untouched, so the parity test is not affected.
"""
import os
from pathlib import Path

import numpy as np
import torch

PATH = Path(__file__).parent / "models" / "audioset_ast.pt"
FRAMES, MEAN, STD = 1024, -4.2677393, 4.5689974
MIN_P = 0.3  # below this AudioSet is not sure of anything
# labels that fire on fan hum, drills and engines in the city clips need more evidence
STRICT = {"Finger snapping": 0.45, "Thump, thud": 0.45, "Tap": 0.45, "Snoring": 0.45}


def _r(a, b):
    return set(range(a, b + 1))


# AudioSet label indices that count as small everyday noises: body sounds, hands, household and
# office sounds, doors, taps, liquids, paper, impacts, beeps and clicks
EVERYDAY = (_r(16, 26) | _r(38, 63) | {15, 37, 40, 66, 67, 135, 398, 419, 434} | _r(354, 395) | _r(405, 411)
            | _r(414, 417) | _r(421, 423) | _r(437, 461) | _r(465, 499))
# generic scene labels (rooms, noise, silence) never win or block anything
IGNORED = _r(500, 526)
SPEECH = 0  # AudioSet index of "Speech"
SHOWN = {"Walk, footsteps": "Footsteps", "Computer keyboard": "Keyboard typing", "Typing": "Keyboard typing",
         "Throat clearing": "Coughing or throat clearing", "Cough": "Coughing", "Knock": "Knocking"}


class Everyday:
    def __init__(self, device):
        from transformers import ASTConfig, ASTForAudioClassification
        b = torch.load(PATH, map_location="cpu", weights_only=True)
        self.labels = b["labels"]
        self.net = ASTForAudioClassification(ASTConfig(num_labels=len(self.labels)))
        self.net.load_state_dict({k: v.float() for k, v in b["state_dict"].items()})
        self.device = device
        self.net.eval().to(device)
        self.ours = np.array(sorted(EVERYDAY))
        self.rest = np.array([i for i in range(len(self.labels)) if i not in EVERYDAY and i not in IGNORED])

    def listen(self, y16, fbank):
        """y16: mono 16 kHz audio. Returns {'label', 'p'}, or None when something else (a city sound,
        speech, an animal, music...) is the stronger answer or nothing is clear."""
        return self.hear(y16, fbank)[0]

    def hear(self, y16, fbank):
        """listen() plus the AudioSet 'Speech' score. UrbanSound8K has no speech class, so voices land in
        children_playing; the page uses this score to say 'People talking' on live mic input."""
        x = (fbank(y16[:16000 * 10], 16000, FRAMES) - MEAN) / (STD * 2)
        with torch.inference_mode():
            s = torch.sigmoid(self.net(input_values=x[None].to(self.device)).logits)[0].cpu().numpy()
        j = int(self.ours[s[self.ours].argmax()])
        name, p = self.labels[j], float(s[j])
        speech = round(float(s[SPEECH]), 3)
        if p < STRICT.get(name, MIN_P) or p <= float(s[self.rest].max()):
            return None, speech
        return {"label": SHOWN.get(name, name.split(",")[0]), "p": round(p, 3)}, speech


def load(device):
    """None when the AudioSet file is missing or SOUNDLAB_EVERYDAY=0: the app then works exactly as before."""
    if os.environ.get("SOUNDLAB_EVERYDAY") == "0" or not PATH.exists():
        return None
    return Everyday(device)
