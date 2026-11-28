"""Everyday sounds the ten-class model cannot name (snaps, claps, typing, footsteps, knocks...).

A second, off-the-shelf AST trained on AudioSet's 527 labels listens to the same clip. When it is
more sure of an everyday sound than of anything that maps to the ten city classes, the app shows
that sound instead. The ten-class answer is left untouched, so the parity test is not affected.
"""
import os
from pathlib import Path

import numpy as np
import torch

PATH = Path(__file__).parent / "models" / "audioset_ast.pt"
FRAMES, MEAN, STD = 1024, -4.2677393, 4.5689974
MIN_P = 0.2  # below this AudioSet is not sure of anything
# fan hum in air-conditioner clips scores up to 0.39 as a snap or tap, so those two need more
STRICT = {"Finger snapping": 0.45, "Thump or tap": 0.45}

# shown name -> AudioSet labels
EVERYDAY = {
    "Finger snapping": ["Finger snapping"],
    "Clapping": ["Clapping", "Hands"],
    "Keyboard typing": ["Typing", "Computer keyboard", "Typewriter", "Clickety-clack"],
    "Footsteps": ["Walk, footsteps"],
    "Knocking": ["Knock", "Door"],
    "Thump or tap": ["Thump, thud", "Tap"],
    "Clicking": ["Clicking"],
    "Coughing": ["Cough"],
    "Laughing": ["Laughter"],
    "Whistling": ["Whistling", "Whistle"],
    "Writing": ["Writing"],
    "Alarm clock": ["Alarm clock"],
}
# AudioSet labels that mean one of the ten city classes: if these win, the ten-class answer stands
CITY = ["Dog", "Bark", "Siren", "Police car (siren)", "Ambulance (siren)", "Fire engine, fire truck (siren)",
        "Civil defense siren", "Vehicle horn, car horn, honking", "Air horn, truck horn", "Jackhammer", "Drill",
        "Power tool", "Air conditioning", "Mechanical fan", "Idling", "Engine", "Gunshot, gunfire",
        "Machine gun", "Children playing", "Music", "Traffic noise, roadway noise", "Vehicle"]


class Everyday:
    def __init__(self, device):
        from transformers import ASTConfig, ASTForAudioClassification
        b = torch.load(PATH, map_location="cpu", weights_only=False)
        self.labels = b["labels"]
        self.net = ASTForAudioClassification(ASTConfig(num_labels=len(self.labels)))
        self.net.load_state_dict({k: v.float() for k, v in b["state_dict"].items()})
        self.device = device
        self.net.eval().to(device)
        ix = {l: i for i, l in enumerate(self.labels)}
        self.groups = {name: [ix[l] for l in ls] for name, ls in EVERYDAY.items()}
        self.city = [ix[l] for l in CITY]

    def listen(self, y16, fbank):
        """y16: mono 16 kHz audio. Returns {'label', 'p'} or None when a city sound (or nothing) wins."""
        x = (fbank(y16[:16000 * 10], 16000, FRAMES) - MEAN) / (STD * 2)
        with torch.inference_mode():
            s = torch.sigmoid(self.net(input_values=x[None].to(self.device)).logits)[0].cpu().numpy()
        name, p = max(((n, float(s[i].max())) for n, i in self.groups.items()), key=lambda t: t[1])
        if p < STRICT.get(name, MIN_P) or p <= float(s[self.city].max()):
            return None
        return {"label": name, "p": round(p, 3)}


def load(device):
    """None when the AudioSet file is missing or SOUNDLAB_EVERYDAY=0: the app then works exactly as before."""
    if os.environ.get("SOUNDLAB_EVERYDAY") == "0" or not PATH.exists():
        return None
    return Everyday(device)
