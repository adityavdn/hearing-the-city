"""Operating-point analysis for the "not sure" threshold (open-set test).

Known sounds: UrbanSound8K fold-10 part in data/us8k_fold10 (263 clips, labels known).
Unknown sounds: ESC-50 classes the model never learned, in data/esc50/unknown.
For each threshold t on the top probability it reports: share of known clips answered (coverage),
accuracy on those answered, and share of unknown clips correctly refused. Writes docs/open_set.csv.
Run: SOUNDLAB_EVERYDAY=0 python tools/open_set.py [--room]
"""
import csv
import os
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("SOUNDLAB_EVERYDAY", "0")
import bench  # noqa: E402
from model import SoundModel  # noqa: E402

room = "--room" in sys.argv
m = SoundModel(str(ROOT / "models" / "urbansound_m3e.pt"))
known = list(bench.run(m, "us8k", room))
unknown = list(bench.run(m, "unknown", room))
kp, ok = np.array([r["p"] for r in known]), np.array([r["ok"] for r in known])
up = np.array([r["p"] for r in unknown])
rows = []
for t in np.round(np.arange(0.0, 0.96, 0.05), 2):
    ans = kp >= t
    rows.append({"threshold": t, "known_n": len(kp), "coverage": round(ans.mean(), 3),
                 "acc_answered": round(ok[ans].mean(), 3) if ans.any() else None,
                 "unknown_n": len(up), "unknown_refused": round((up < t).mean(), 3)})
out = ROOT / "docs" / f"open_set{'_room' if room else ''}.csv"
with open(out, "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=rows[0].keys()); w.writeheader(); w.writerows(rows)
for r in rows:
    print(r)
print("wrote", out)
