# Albet AI Studio

**Albet AI Studio** adalah dasbor orkestrasi produksi konten AI bergaya *isometric dark-neon* yang dirancang dengan arsitektur *deterministic state-driven* untuk mengelola alur kerja tim konten AI secara terukur, transparan, dan hemat token.

![Albet AI Studio Preview](./docs/preview.png)

## Fitur Utama
- **Deterministic State Machine (`task-state-machine.ts`):** Validasi transisi status tugas secara ketat (`queued -> ready -> running -> waiting_user -> completed / failed / cancelled`) dan menolak transisi ilegal.
- **4-Worker Content Pipeline:** Alur produksi berurutan yang melibatkan **Manager**, **Scriptwriter** (3 opsi *hook* & *scene* naskah), **Video Editor** (penyusunan *timeline* & *mock preview*), dan **Quality Control** (validasi durasi & kelengkapan *scene*).
- **Human-in-the-Loop Approval:** Titik persetujuan CEO sebelum naskah masuk ke tahap penyuntingan video, lengkap dengan **Employee Detail Drawer** untuk meninjau artefak tiap peran.
- **Interactive Isometric Office:** Kontrol *zoom in/out*, *fit to view*, *pan/scroll* halus, tombol **Kurangi Animasi** (`prefers-reduced-motion`), serta *tab switcher* responsif untuk tablet dan *mobile*.
- **Real-Time Telemetry:** 4 kartu KPI dinamis, **AI Workforce Monitor**, dan **Activity Feed** kronologis dengan sanitasi otomatis untuk mencegah kebocoran kredensial pada log.

## Tech Stack
- **Frontend:** React 19, TypeScript, Vite
- **Styling:** Tailwind CSS v4, Lucide Icons
- **State & Architecture:** Custom Reactive Store (`useSyncExternalStore`), Deterministic State Machine, Node.js Native Test Runner (`node --test`)

## Struktur Proyek
```text
src/
├── agents/
│   ├── agent-types.ts            # Kontrak tipe data inti (WorkTask, TaskEvent, EmployeeRole)
│   ├── task-state-machine.ts     # Validasi & aturan transisi status baku
│   ├── task-store.ts             # Single source of truth untuk seluruh tugas
│   ├── task-event-log.ts         # Pencatatan event kronologis + sanitasi metadata
│   ├── task-orchestrator.ts      # Pemecahan brief menjadi task graph & runner deterministik
│   └── workers/                  # Modul worker (Scriptwriter, Video Editor, Quality Control)
└── features/
    └── office/
        ├── OfficeDashboard.tsx   # Layout utama, peta kantor isometrik, & KPI
        ├── CeoCommandCenter.tsx  # Form brief produksi & kontrol alur
        ├── ActivityFeed.tsx      # Stream event real-time
        └── EmployeeDetailDrawer.tsx # Detail artefak, log, & aksi valid per peran