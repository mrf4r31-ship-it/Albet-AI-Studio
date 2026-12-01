---
name: video-assembler
description: Melakukan auto-cut jeda hening (> 0.35 dtk) + auto-zoom punch-in 108% pada personal footage, menggabungkan layer animasi + audio -14 LUFS, dan mengekspor output/master_vX_Y.mp4.
---

# Auto-Cut & Video Assembler — Albet AI Studio

## Alur Kerja Perakitan Video
1. **Personal Footage Auto-Cut (Mode `hybrid_personal`):**
   - Jika `input/personal_footage.mp4` tersedia, potong otomatis jeda hening `> 0.35` detik dengan FFmpeg `silenceremove=stop_periods=-1:stop_duration=0.35:stop_threshold=-38dB`.
   - Tambahkan efek `auto-zoom punch-in 108%` secara ritmis di setiap transisi kalimat kunci.
2. **Rendering Layer Visual:**
   - Jalankan `hyperframes-studio/` atau `remotion-studio/` sesuai `config.render_engine`.
3. **Final Muxing:**
   - Gabungkan track video + audio master `-14 LUFS` menjadi `output/master_v{major}_{minor}.mp4` dengan codec H.264 (`yuv420p`, `faststart`) siap unggah ke YouTube, TikTok, dan Instagram Reels.
