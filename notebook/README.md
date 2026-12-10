# Training notebooks

Each notebook ran in Google Colab on a T4 GPU, cells in order with every output kept. Long training runs were resumed from Drive checkpoints after Colab disconnects, so some execution counts jump. They download UrbanSound8K themselves and save checkpoints to Google Drive, so a disconnect loses nothing. Seed 42 throughout. The app does not need them: it only reads the exported weights.

| File | What it does | Colab |
|---|---|---|
| `1_model_comparison_M2.ipynb` | data exploration, baselines, WaveNet / CNN14 / ResNet18 configurations, augmentation ablation, 10-fold CV | [open](https://colab.research.google.com/drive/1rLls2BzzysEOd5wW1Y0smNtlNJk2xczI) |
| `2_cnn_finetune_M3.ipynb` | ResNet18/34, EfficientNet-B0, CNN14 with mixup; ensemble search | [open](https://colab.research.google.com/drive/10SaMLGcV3-gCrd4A2eY_OTLtXcBd3Hu6) |
| `3_ast_beats_M3b.ipynb` | AST and BEATs fine-tuning, clean (model 3b) | [open](https://colab.research.google.com/drive/1YvWnaMC9JC-JPunNvo_g9jU7F5GvX4_0) |
| `4_ast_room_continue_M3c.ipynb` | 3b continued with room effects (3c) | [open](https://colab.research.google.com/drive/1krM-S2lFDiF3AYXX5ogzHsKBuU3eNRcv) |
| `5_ast_room_fresh_and_soup_M3d.ipynb` | fresh AST with room effects (3d); last cell averages 3c and 3d into the deployed model (3e) | [open](https://colab.research.google.com/drive/1OdkMhcR9zKcb1gcurXVWNpiTAffW-fMy) |

Order: 1, 2, 3, then 4 and 5 (both start from files 3 saved; 5's last cell needs 4's output).
