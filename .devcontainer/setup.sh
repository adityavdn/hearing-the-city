#!/usr/bin/env bash
# One-time setup for GitHub Codespaces: CPU PyTorch (no CUDA download), requirements, model.
set -euo pipefail
pip install --no-cache-dir torch==2.15.0 torchvision==0.29.2 torchaudio==2.11.1 --index-url https://download.pytorch.org/whl/cpu
pip install --no-cache-dir -r requirements.txt
mkdir -p models
[ -f models/urbansound_m3e.pt ] || curl -fL -o models/urbansound_m3e.pt \
  https://github.com/adityavdn/urbansound-sound-lab/releases/download/v1.0/urbansound_m3e.pt
echo "000053c3126c4f4698663aa106fd6da8c3f566d452b6c4c5ae5eea05b6e9fb18  models/urbansound_m3e.pt" | sha256sum -c -
