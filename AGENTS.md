# AGENTS.md — Albet AI Studio (Dashboard Addendum v5.0)

Dokumen ini adalah panduan wajib bagi AI coding agent. Patuhi aturan di bawah ini untuk menjaga konsistensi arsitektur dan menghemat konteks/token.

## 1. Konteks Proyek
- **Nama Produk:** **Albet AI Studio**
- **Konsep:** Lapisan dashboard operasional (Dark Neon Pixel-Art Isometric Office + Hybrid CEO Dashboard) di atas mesin produksi inti **Albet AI Studio v5.0**.
- **Identitas Brand di UI:** Gunakan nama **Albet AI Studio** untuk logo sidebar, header/workspace default, dan teks aksen pada ruang kantor virtual.
- **Bahasa UI:** Indonesia.
- **Target Viewport:** Desktop-first (1440–1600 × 900 px), responsif untuk tablet (drawer) dan mobile (tabs).
- **Aturan Integrasi:** Dashboard **tidak boleh** membuat editor video duplikat. Semua aksi edit/export harus memanggil modul inti v5.0 (`ai/director-client.ts`, `audio/*`, `render/*`, `export/*`, `features/thumbnail`).

## 2. Prinsip Arsitektur (WAJIB)
1. **Satu Sumber Kebenaran:** Status karakter di kantor, Workforce Monitor, KPI, dan Activity Feed harus berasal dari `task-store.ts` & `task-event-log.ts` yang sama.
2. **Bukan 8 Agen LLM:** File di `src/agents/workers/*.worker.ts` adalah modul adapter/fungsi biasa (bukan Web Worker browser dan bukan 8 LLM terpisah). Gunakan kode deterministik untuk validasi/QC.
3. **Progres Jujur:** Dilarang membuat progress bar palsu, timer dekoratif, atau animasi yang memalsukan aktivitas. Jika provider tidak memberi progres, tampilkan label tahap (`Menunggu respons provider`).
4. **Keamanan:** Dilarang menyimpan atau menampilkan API key, secret, atau data sensitif di UI maupun `TaskEvent`.
5. **Kontrol Nyata:** Jangan tampilkan tombol `Pause/Resume` jika worker tidak benar-benar mendukungnya.

## 3. Struktur Folder Target
```text
src/
├── features/office/
│   ├── OfficeDashboard.tsx       # Layout utama hybrid Albet AI Studio
│   ├── OfficeNavigation.tsx      # Sidebar + Topbar (Branding Albet AI Studio)
│   ├── PixelOfficeScene.tsx      # Area kantor isometrik (background + overlay interaktif)
│   ├── EmployeeRoster.tsx        # Panel Workforce Monitor kanan
│   ├── EmployeeCard.tsx          # Kartu status karyawan
│   ├── EmployeeDetailDrawer.tsx  # Drawer detail + riwayat + aksi
│   ├── CeoCommandCenter.tsx      # Input brief & shortcut
│   ├── ActivityFeed.tsx          # Log kronologis event nyata
│   ├── ProductionOverview.tsx    # Daftar project & filter
│   └── office.css
├── agents/
│   ├── agent-types.ts
│   ├── task-schema.ts
│   ├── task-state-machine.ts
│   ├── task-store.ts
│   ├── task-orchestrator.ts
│   ├── task-event-log.ts
│   └── workers/
│       ├── researcher.worker.ts
│       ├── scriptwriter.worker.ts
│       ├── creative-director.worker.ts
│       ├── visual-designer.worker.ts
│       ├── voice-artist.worker.ts
│       ├── video-editor.worker.ts
│       ├── thumbnail-designer.worker.ts
│       └── quality-control.worker.ts
└── assets/pixel-office/
```

## 4. Kontrak Data & State Machine
- **TaskStatus:** `"queued" | "ready" | "running" | "waiting_user" | "blocked" | "failed" | "cancelled" | "completed"`
- **EmployeeRole:** `"manager" | "researcher" | "scriptwriter" | "creative_director" | "visual_designer" | "voice_artist" | "video_editor" | "thumbnail_designer" | "quality_control"`
- **Transisi Valid:**
  - `queued` -> `ready` | `cancelled`
  - `ready` -> `running` | `blocked` | `cancelled`
  - `running` -> `waiting_user` | `completed` | `failed` | `cancelled`
  - `waiting_user` -> `ready` | `cancelled`
  - `blocked` -> `ready` | `cancelled`
  - `failed` -> `ready` (hanya jika `error.retryable === true`)
- **Model Utama:**
  - `WorkTask`: `{ id, projectId, parentTaskId?, role, title, status, createdAt, startedAt?, finishedAt?, dependsOn: string[], progress?: { completedSteps, totalSteps, label }, currentStep?, outputRefs: string[], error?: { code, message, retryable }, attempt }`
  - `TaskEvent`: `{ id, taskId, timestamp, type: "status"|"progress"|"output"|"warning"|"error"|"approval", message, metadata? }`

## 5. Arahan Visual & Aksesibilitas
- **Tema:** Dark Neon Office (latar navy sangat gelap, kartu gelap dengan border tipis kontras tinggi, aksen neon ungu/biru hanya pada logo Albet AI Studio, fokus, dan tombol utama).
- **Warna Status:** Hijau (aktif/selesai), Kuning (menunggu/peringatan), Merah (error/blocked), Ungu/Abu (idle/standby). Selalu sertakan label teks/ikon, jangan hanya warna.
- **Performa:** Hormati `prefers-reduced-motion`, sediakan toggle matikan animasi, dan hentikan animasi saat tab tidak aktif.
- **Data Mock:** Semua data dummy saat development WAJIB diberi label `DEMO`.

## 6. Aturan Kerja Agent (Hemat Token)
1. **Jangan memindai seluruh repo** jika user sudah menyebut file dengan `@file`.
2. **Jangan menulis ulang seluruh file** jika hanya mengedit sebagian kecil; berikan perubahan yang terfokus.
3. **Jangan melakukan refactoring** pada file di luar ruang lingkup prompt saat ini.
4. **Rencanakan dulu:** Untuk perubahan logika inti (orchestrator/state machine), tulis ringkasan rencana maksimal 10 poin jika diminta sebelum menulis kode.
5. **Validasi lokal:** Jangan menebak tipe data modul v5.0; jika interface v5.0 belum ada, buat adapter interface sementara yang jelas dengan komentar `// TODO: connect to Albet AI Studio v5.0`.