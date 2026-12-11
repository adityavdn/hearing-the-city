"""Loads the trained UrbanSound8K model bundle and classifies audio on CPU.

Works with every bundle format:
- Milestone 3b (urbansound_m3b.pt): Audio Spectrogram Transformer, same "members" layout
- Milestone 3 (urbansound_m3.pt): {"members": [{arch, input, state_dict}, ...], ...}, an ensemble
- Milestone 2 (urbansound_resnet18.pt): one ResNet18 {"state_dict", "MU", "SD", ...}
"""
import io
import os
import threading
import time

import librosa
import numpy as np
import soundfile as sf
import torch
import torch.nn as nn
import torchvision

import everyday

torch.set_num_threads(max(1, (os.cpu_count() or 2) // 2))
# Apple GPU when there is one: same answers as the CPU, about 3x faster. SOUNDLAB_DEVICE=cpu forces the CPU.
DEVICE = os.environ.get("SOUNDLAB_DEVICE") or ("mps" if torch.backends.mps.is_available() else "cpu")
GPU_LOCK = threading.Lock()  # Flask answers requests in threads; the Apple GPU backend is not safe to share

WINDOW_S = 4.0       # the model was trained on 4 s clips
HOP_S = 2.0          # longer uploads are cut into 4 s windows, 2 s apart
LONG_S = 30.0        # fast mode: files longer than this use windows 4 s apart
MIN_RMS_DB = -50.0   # quieter than this counts as silence


class SpecNet(nn.Module):
    """ImageNet backbone on a 1-channel log-mel image (channel repeated 3x)."""

    def __init__(self, arch, n_classes):
        super().__init__()
        self.net = getattr(torchvision.models, arch)(weights=None)
        if arch.startswith("resnet"):
            self.net.fc = nn.Linear(self.net.fc.in_features, n_classes)
        else:
            self.net.classifier[-1] = nn.Linear(self.net.classifier[-1].in_features, n_classes)

    def forward(self, x):
        return self.net(x.repeat(1, 3, 1, 1))


class SoundCNN14(nn.Module):
    """PANNs CNN14 with a 10-class head, as trained in the Milestone 3 notebook."""

    def __init__(self, cnn14_kw, n_classes):
        super().__init__()
        from panns_inference.models import Cnn14  # imported lazily: only needed if CNN14 is in the ensemble
        self.net = Cnn14(**cnn14_kw)
        self.head = nn.Sequential(nn.Dropout(0.3), nn.Linear(2048, n_classes))

    def forward(self, x):
        return self.head(self.net(x.squeeze(1).float())["embedding"])


class SoundAST(nn.Module):
    """Audio Spectrogram Transformer with a 10-class head, cropped to 4 s, as trained in the 3b notebook."""

    def __init__(self, n_classes, frames):
        super().__init__()
        from transformers import ASTConfig, ASTForAudioClassification  # lazy: only needed for the AST bundle
        # built from the config alone (nothing is downloaded); the weights come from the bundle
        self.m = ASTForAudioClassification(ASTConfig(max_length=frames, num_labels=n_classes))

    def forward(self, fbank):
        return self.m(input_values=fbank).logits


def ast_fbank(wave, sr, frames):
    """One 4 s wave -> (frames, 128) Kaldi filterbank, AST's input before normalisation."""
    from torchaudio.compliance import kaldi
    w = torch.from_numpy(np.ascontiguousarray(wave, dtype=np.float32))
    f = kaldi.fbank((w - w.mean()).unsqueeze(0), htk_compat=True, sample_frequency=sr, use_energy=False,
                    window_type="hanning", num_mel_bins=128, dither=0.0, frame_shift=10)
    return f[:frames] if len(f) >= frames else nn.functional.pad(f, (0, 0, 0, frames - len(f)))


class SoundModel:
    def __init__(self, path):
        b = torch.load(path, map_location="cpu", weights_only=True)
        if "members" not in b:  # Milestone 2 single-model bundle
            b["members"] = [{"name": b.get("config", "resnet18"), "arch": "resnet18",
                             "input": "logmel22", "state_dict": b["state_dict"]}]
            b.setdefault("TTA_SHIFTS", (0,))
        self.meta = b
        self.classes = b["CLASSES"]
        self.sr, self.n_mels = b.get("SR", 22050), b.get("N_MELS", 128)
        self.n_fft, self.hop = b.get("N_FFT", 2048), b.get("HOP", 512)
        self.mu, self.sd = b.get("MU", 0.0), b.get("SD", 1.0)
        self.sr16 = b.get("SR16", 16000)
        self.shifts = tuple(b.get("TTA_SHIFTS", (0,)))
        self.members = []
        for m in b["members"]:
            kind = m["input"]
            if m["arch"] == "ast":
                net, kind = SoundAST(len(self.classes), b["AST_FRAMES"]), "ast"
            elif m["arch"] == "cnn14":
                net = SoundCNN14(b["CNN14_KW"], len(self.classes))
            else:
                net = SpecNet(m["arch"], len(self.classes))
            net.load_state_dict({k: v.float() for k, v in m["state_dict"].items()})
            self.members.append((m["name"], kind, net.eval().to(DEVICE)))
        self.everyday = everyday.load(DEVICE)  # optional second model for snaps, claps, typing, footsteps...

    # ---------- features ----------
    def logmel(self, y):
        n = int(self.sr * WINDOW_S)
        y = y[:n] if len(y) >= n else np.pad(y, (0, n - len(y)))
        S = librosa.feature.melspectrogram(y=y, sr=self.sr, n_fft=self.n_fft, hop_length=self.hop, n_mels=self.n_mels)
        return librosa.power_to_db(S, ref=1.0, top_db=80.0).astype(np.float32)

    def _member_probs(self, kind, net, y22, y16, shifts):
        if kind in ("wave16", "ast"):
            n = int(self.sr16 * WINDOW_S)
            w = y16[:n] if len(y16) >= n else np.pad(y16, (0, n - len(y16)))
            xs = [np.roll(w, s * 186) for s in shifts]
            if kind == "ast":
                b = self.meta
                f = torch.stack([ast_fbank(v, self.sr16, b["AST_FRAMES"]) for v in xs])
                x = (f - b["AST_MEAN"]) / (b["AST_STD"] * 2)
            else:
                x = torch.from_numpy(np.stack(xs).astype(np.float32))[:, None]
        else:
            m = (self.logmel(y22) - self.mu) / self.sd
            x = torch.from_numpy(np.stack([np.roll(m, s, axis=1) for s in shifts]))[:, None]
        with GPU_LOCK, torch.inference_mode():
            return torch.softmax(net(x.to(DEVICE)), 1).mean(0).cpu().numpy()

    def probs_batch(self, segs16, shifts, chunk=48):
        """AST-only bundles: every window x every shift in a few big GPU passes instead of one pass per
        window. Same maths as probs_window, so the same answers; long uploads run several times faster."""
        b, n = self.meta, int(self.sr16 * WINDOW_S)
        f = torch.stack([ast_fbank(np.roll(np.pad(w[:n], (0, max(0, n - len(w)))), s * 186), self.sr16, b["AST_FRAMES"])
                         for w in segs16 for s in shifts])
        x = (f - b["AST_MEAN"]) / (b["AST_STD"] * 2)
        out = []
        for _, _, net in self.members:
            with GPU_LOCK, torch.inference_mode():
                p = torch.cat([torch.softmax(net(x[i:i + chunk].to(DEVICE)), 1).cpu() for i in range(0, len(x), chunk)])
            out.append(p.numpy().reshape(len(segs16), len(shifts), -1).mean(1))
        return np.mean(out, 0)

    def probs_window(self, y22, y16, shifts=None):
        return np.mean([self._member_probs(k, n, y22, y16, shifts or self.shifts) for _, k, n in self.members], 0)

    # ---------- public ----------
    def classify(self, audio_bytes, top_k=10, fast=False):
        """Classify one uploaded/recorded file. Returns a JSON-ready dict.
        fast=True (every request from the web page) skips the time-shift averaging, about 3x faster
        (fold-10 accuracy 86.3% vs 87.5% on the 263 local test clips), and steps 4 s between windows on
        files longer than 30 s. The bench, the tests and the report numbers use the full setting."""
        t0 = time.perf_counter()
        y, sr = sf.read(io.BytesIO(audio_bytes), dtype="float32", always_2d=True)
        y = y.mean(1)
        if len(y) == 0:
            raise ValueError("The audio file is empty.")
        y22 = librosa.resample(y, orig_sr=sr, target_sr=self.sr) if sr != self.sr else y
        need16 = any(k in ("wave16", "ast") for _, k, _ in self.members)
        y16 = librosa.resample(y, orig_sr=sr, target_sr=self.sr16) if need16 else None
        duration = len(y) / sr
        rms_db = float(20 * np.log10(np.sqrt(np.mean(y ** 2)) + 1e-9))

        # Slide 4 s windows over long audio; one window for short audio
        win, hop = int(WINDOW_S * self.sr), int((WINDOW_S if fast and duration > LONG_S else HOP_S) * self.sr)
        starts = list(range(0, max(1, len(y22) - win + 1), hop)) or [0]
        shifts = (0,) if fast else self.shifts
        seg16 = lambda s: y16[int(s / self.sr * self.sr16):int(s / self.sr * self.sr16) + int(WINDOW_S * self.sr16)]
        if all(k == "ast" for _, k, _ in self.members):
            all_p = list(self.probs_batch([seg16(s) for s in starts], shifts))
        else:
            all_p = [self.probs_window(y22[s:s + win], seg16(s) if need16 else None, shifts) for s in starts]
        timeline = [{"t": round(s / self.sr, 2), "label": self.classes[int(p.argmax())], "p": round(float(p.max()), 3)}
                    for s, p in zip(starts, all_p)]
        p = np.mean(all_p, 0)
        order = p.argsort()[::-1][:top_k]
        if any(k == "ast" for _, k, _ in self.members):  # show the picture the network really reads
            first = y16[:int(self.sr16 * WINDOW_S)]
            first = np.pad(first, (0, max(0, int(self.sr16 * WINDOW_S) - len(first))))
            mel = ast_fbank(first, self.sr16, self.meta["AST_FRAMES"]).numpy().T
        else:
            mel = self.logmel(y22[:win])
        everyday_hit, speech = self._everyday(y, sr, y16)  # before the clock stops, so the page shows the full time
        return {
            "top": [{"label": self.classes[i], "p": round(float(p[i]), 4)} for i in order],
            "silent": rms_db < MIN_RMS_DB,
            "rms_db": round(rms_db, 1),
            "duration_s": round(duration, 2),
            "windows": len(starts),
            "timeline": timeline if len(starts) > 1 else [],
            "mel": _shrink(mel),
            "ms": round((time.perf_counter() - t0) * 1000),
            "device": DEVICE,
            "everyday": everyday_hit,
            "speech": speech,  # AudioSet Speech score (None without the everyday model); used only for mic input
        }

    def _everyday(self, y, sr, y16):
        if self.everyday is None:
            return None, None
        if y16 is None:
            y16 = librosa.resample(y, orig_sr=sr, target_sr=self.sr16) if sr != self.sr16 else y
        with GPU_LOCK:
            return self.everyday.hear(y16, ast_fbank)

    def card(self):
        """Model facts for the 'About the model' section (only what the bundle really holds)."""
        b = self.meta
        return {
            "members": [{"name": n, "input": k} for n, k, _ in self.members],
            "classes": self.classes,
            "val": b.get("val"),
            "val_acc": b.get("val_acc"),
            "test_acc": b.get("test_acc"),
            "test_f1": b.get("test_f1"),
            "singles": b.get("singles"),
            "test_cm": b.get("test_cm"),
            "per_class_f1": {c: round(b["test_report"][c]["f1-score"], 3) for c in self.classes} if b.get("test_report") else None,
            "tta_shifts": list(self.shifts),
            "device": DEVICE,
        }


def _shrink(mel, rows=64, cols=86):
    """Downsample the log-mel to a small 0-1 grid the browser can paint."""
    r = np.linspace(0, mel.shape[0], rows + 1).astype(int)
    c = np.linspace(0, mel.shape[1], cols + 1).astype(int)
    m = np.array([[mel[r[i]:r[i + 1], c[j]:c[j + 1]].mean() for j in range(cols)] for i in range(rows)])
    m = (m - m.min()) / (m.max() - m.min() + 1e-9)
    return np.round(m[::-1], 3).tolist()  # low frequencies at the bottom
