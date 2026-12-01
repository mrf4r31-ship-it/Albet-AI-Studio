---
name: visual-director
description: Menerapkan koreografi motion-skills (exponential ease-out, stagger timing, subtle overshoot, safe-zone) dan mengarahkan render ke HyperFrames atau Remotion sesuai 6 gaya video.
---

# Multi-Style Visual Director — Albet AI Studio

## 6 Kategori Style Video & Routing Engine Default
1. `motion_graph` -> `hyperframes` (Motion Graph & Infografis)
2. `whiteboard_doodle` -> `hyperframes` (Whiteboard Doodle)
3. `cinematic_storytelling` -> `hyperframes` (Cinematic Storytelling)
4. `illustration_3d` -> `remotion` (Ilustrasi 3D & Isometric)
5. `cartoon_2d` -> `remotion` (Animasi Kartun 2D)
6. `hybrid_talking_head` -> `remotion` (Hybrid Talking-Head dari footage pribadi)

## Standar Koreografi (`iart-ai/motion-skills`)
- Gunakan kurva *exponential ease-out* `cubic-bezier(0.16, 1, 0.3, 1)`.
- Terapkan *stagger* antar elemen kartu/teks sebesar `55ms` dan *overshoot* halus `1.04x`.
- Patuhi zona aman UI TikTok/Reels/Shorts (15% atas, 25% bawah, 15% kanan) agar teks tidak tertimpa tombol platform.
- Lakukan visual reset minimal setiap 2.5–3.5 detik agar retensi penonton terjaga.
