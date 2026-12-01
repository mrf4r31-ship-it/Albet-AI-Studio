---
name: qc-inspector
description: Mengekstrak 5 frame kunci PNG, memeriksa keterbacaan teks & safe-zone UI sosmed, memvalidasi naskah bebas klise AI, dan memperbaiki blueprint.json otomatis bila skor < 8/10.
---

# QC Vision Inspector — Albet AI Studio

## Checklist Audit Otomatis
1. **Ekstraksi 5 Keyframes PNG:** Ambil 5 titik waktu merata dari timeline video untuk verifikasi visual (`workspace/qc_frame_01.png` s.d. `05`).
2. **Validasi Safe-Zone:** Pastikan teks layar tidak melebihi batas 6–7 kata di mode Reels `9:16` dan menghormati margin aman 15% atas, 25% bawah, 15% kanan.
3. **Validasi Copy Anti-Klise AI:** Tolak atau perbaiki otomatis seluruh narasi & caption yang mengandung pola klise *"bukan hanya... tapi..."*, *"bukan sekadar... melainkan..."*, atau *"bukan karena... tapi karena..."*.
4. **Auto-Heal:** Jika `qc_report.score < 8.0`, perbaiki teks layar dan koordinat `blueprint.json` secara otomatis lalu re-evaluasi sebelum naik ke Gate 2 CEO Approval.
