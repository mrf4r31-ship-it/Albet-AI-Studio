---
name: audio-engineer
description: Menghasilkan Voice Over manusia natural via edge-tts, mengekstrak word_timestamps via faster-whisper, memasang SFX presisi, BGM ducking -18dB, dan normalisasi akhir -14 LUFS via FFmpeg.
---

# Voice & Sound Engineer — Albet AI Studio

## Alur Kerja Audio
1. **Voice Over (`edge-tts`):** Sintesis narasi memakai `id-ID-ArdiNeural` atau `id-ID-GadisNeural` (dengan fallback aman bila jaringan/CLI tidak tersedia).
2. **Word Timestamps (`faster-whisper`):** Ekstrak waktu mulai & selesai per kata ke `blueprint.json -> audio.word_timestamps[]` (fallback proporsional berbasis suku kata bila model lokal belum terpasang).
3. **SFX Placement:** Pasang aset lokal dari `assets/sfx/` (`whoosh_fast.wav`, `pop_chart.wav`, `bass_impact.wav`, `riser_tension.wav`, `marker_draw.wav`) tepat pada frame transisi adegan.
4. **BGM Ducking & Mastering (`FFmpeg`):**
   - Turunkan volume BGM sebesar `-18 dB` (`sidechaincompress` / volume ducking) saat vokal aktif.
   - Terapkan normalisasi loudness akhir standar platform sosial media `-14 LUFS` (`loudnorm=I=-14:TP=-1.5:LRA=11`).
