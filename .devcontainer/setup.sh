#!/usr/bin/env bash
# One-time setup for GitHub Codespaces: CPU PyTorch (no CUDA download), requirements, both models.
set -euo pipefail
pip install --no-cache-dir torch==2.15.0 torchvision==0.29.2 torchaudio==2.11.1 --index-url https://download.pytorch.org/whl/cpu
pip install --no-cache-dir -r requirements.txt
mkdir -p models
R=https://github.com/adityavdn/hearing-the-city/releases/download
[ -f models/urbansound_m3e.pt ] || curl -fL -o models/urbansound_m3e.pt $R/v1.0/urbansound_m3e.pt
[ -f models/audioset_ast.pt ] || curl -fL -o models/audioset_ast.pt $R/v1.1/audioset_ast.pt
sha256sum -c - <<'SUMS'
000053c3126c4f4698663aa106fd6da8c3f566d452b6c4c5ae5eea05b6e9fb18  models/urbansound_m3e.pt
22355fb02e091995e48bddac4a565bf6e8de0e41c68b556ddc8457c31bdb8d44  models/audioset_ast.pt
SUMS
