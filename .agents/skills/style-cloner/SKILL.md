---
name: style-cloner
description: Membedah video inspirasi input/reference.mp4 menggunakan PySceneDetect dan analisis visual untuk menghasilkan workspace/style_dna.json.
---

# Reference Style Analyst — Albet AI Studio

## Peran & Tanggung Jawab
- Memeriksa apakah `input/reference.mp4` tersedia.
- Jika tersedia, membedah ritme potongan adegan (`avg_cut_duration_sec`) memakai `PySceneDetect` (dengan fallback `ffprobe`/estimasi deterministik bila paket belum terpasang), palet warna dominan, tipografi, dan pemetaan SFX.
- Menulis hasil analisis ke `workspace/style_dna.json` dan menyinkronkannya ke `blueprint.json -> style_dna`.

## Parameter Wajib `motion_skills_profile`
- `easing`: `"cubic-bezier(0.16, 1, 0.3, 1)"`
- `stagger_ms`: `55`
- `overshoot_scale`: `1.04`
- `safe_zone_pct`: `{ "top": 15, "bottom": 25, "left": 8, "right": 15 }`
