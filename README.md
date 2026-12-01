# Albet AI Studio

**Albet AI Studio** adalah dasbor orkestrasi produksi konten AI dan Auto-Publish Sosmed bergaya *isometric dark-neon* yang menggabungkan frontend kreatif interaktif (React 19 + Canvas Renderer + Multi-Provider AI) dengan arsitektur **v1.1 Autonomous Content Pipeline** (kontrak data tunggal `workspace/blueprint.json`, 10 pedoman `SKILL.md`, Dual Rendering Engine, serta scheduler Auto-Publish WIB).

## Fitur Utama
- **Deterministic State Machine & Single Source of Truth:** Validasi transisi tugas ketat (`src/agents/task-state-machine.ts`, `task-store.ts`, `task-orchestrator.ts`) dan kontrak data tunggal `contracts/blueprint.schema.json` -> `workspace/blueprint.json`.
- **10 Pedoman Karyawan AI (`.agents/skills/*/SKILL.md`):** AI Creative Director + 9 divisi (Viral Researcher, Retention Scriptwriter, Reference Style Analyst, Multi-Style Visual Director, Thumbnail Designer, Voice & Sound Engineer, Auto-Cut & Video Assembler, QC Vision Inspector, dan Social Publisher).
- **2-Gate CEO Approval & Targeted Revision (`v1.0 → v1.1`):** Persetujuan naskah (Gate 1) & video final (Gate 2), atau mode **Auto-Pilot**, plus revisi spesifik per divisi (`script`, `personal_cut`, `visual_motion`, `audio_sfx`) tanpa mengulang divisi lain.
- **Anti-Klise AI Copy Guardrail:** Validasi otomatis naskah dan caption agar selalu memakai pernyataan langsung yang ekspresif dan bebas pola antitesis klise AI.
- **Dual Rendering Engine + Browser Studio:** Mendukung renderer browser interaktif (`VideoPreviewPlayer.tsx`, `ThumbnailLab.tsx`, `StoryboardEditor.tsx`), **HyperFrames** (`hyperframes-studio/`), dan **Remotion** (`remotion-studio/`).
- **Auto-Publish & Jadwal Sosmed (WIB):** Mendukung **YouTube Data API v3**, **Instagram Graph API**, **TikTok Content Posting API**, **Webhook / n8n / Agregator** (`AUTOPUBLISH_WEBHOOK_URL`), dan **Antrean Lokal** (`workspace/publish_queue.json`) dengan slot *prime-time* WIB (`12:00`, `18:30`, `20:00`).

## Struktur Proyek
```text
.
├── .agents/skills/          # 10 file pedoman SKILL.md (Creative Director + 9 Karyawan AI)
├── api/                     # Middleware lokal Edge Neural TTS (/api/tts)
├── assets/
│   ├── sfx/                 # 5 aset SFX .wav tergenerate otomatis
│   └── bgm/                 # BGM ambient .wav (-18dB ducking ready)
├── backend/
│   ├── server.py            # FastAPI server + fallback HTTP stdlib (port 8000)
│   ├── pipeline.py          # Pipeline produksi 9 karyawan AI + QC auto-heal
│   ├── scheduler.py         # Auto-Publish YouTube/IG/TikTok/Webhook + antrean WIB
│   ├── generate_sfx.py      # Generator 5 SFX + 1 BGM .wav (Python stdlib)
│   ├── requirements.txt     # Dependensi Python opsional
│   └── .env.example         # Template kredensial API backend (jangan commit .env)
├── contracts/               # blueprint.schema.json, blueprint.example.json, style_dna.example.json
├── hyperframes-studio/      # Engine komposisi HTML5 frame-akurat (window.__seekToTime)
├── remotion-studio/         # Engine komposisi React Remotion 6 kategori style video
├── input/ · output/ · workspace/
└── src/
    ├── agents/              # State machine, orchestrator, AI clients, & studio-api-client.ts
    └── features/office/     # OfficeDashboard, AutoPublishHub, VideoPreviewPlayer, ThumbnailLab, dll.
```

## Menjalankan Proyek

### 1. Frontend (Vite + React 19)
```bash
npm install
npm run dev
```

### 2. Backend Pipeline & Auto-Publish API (`http://localhost:8000`)
Salin `backend/.env.example` menjadi `.env` di root proyek jika ingin mengisi kredensial Gemini / YouTube / Instagram / TikTok / Webhook.

- **Tanpa instal paket tambahan (langsung jalan via Python bawaan):**
  ```bash
  python -m backend.server
  ```
- **Dengan FastAPI + Uvicorn (direkomendasikan untuk produksi):**
  ```bash
  pip install -r backend/requirements.txt
  uvicorn backend.server:app --reload
  ```

> **Catatan FFmpeg:** Untuk ekspor `output/master_vX_Y.mp4` di backend, `silenceremove` video pribadi, ducking BGM `-18 dB`, dan normalisasi `-14 LUFS`, pastikan **FFmpeg** terpasang di PATH (mis. `winget install Gyan.FFmpeg`). Jika belum terpasang, dashboard tetap berjalan penuh lewat renderer browser & antrean lokal.

## Verifikasi & Pengujian
```bash
python backend/generate_sfx.py
node --test "src/**/*.test.ts" "api/*.test.ts"
npm run build
```
