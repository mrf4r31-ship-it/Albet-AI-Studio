# Panduan Eksekusi Bertahap — Albet AI Studio (Antigravity / VS Code)

Panduan ini dirancang untuk mengeksekusi **Albet AI Studio** secara bertahap agar cepat jadi dan hemat kuota token **Gemini Pro**.

## Aturan Main Sebelum Mulai

1. **Simpan `AGENTS.md`** di root folder proyek **Albet AI Studio**.
2. **1 Sesi = 1 Chat Baru.** Jangan lanjutkan chat lama ke fase berikutnya agar history token tidak membengkak.
3. **Pembagian Model:**
   * Gunakan **Model Ringan (Flash)** untuk Sesi 1 (UI Shell) dan Sesi 6 (CSS/Polish).
   * Gunakan **Gemini Pro** khusus untuk Sesi 2, 3, 4, dan 5 (State Machine, Orchestrator, Worker, Integrasi).
4. **Cek Error Mandiri:** Jalankan `npx tsc --noEmit` atau `npm run build` di terminal sendiri. Jika error, salin **hanya 5–10 baris pesan error utamanya** ke chat.
5. **Commit Git di Akhir Setiap Sesi:** Jika agent salah arah, lakukan `git reset --hard` daripada menghabiskan token untuk memperbaiki loop error.

## Sesi 1 (D0): Shell Dashboard & Kantor Statis

* **Model disarankan:** Flash / Model Cepat
* **Tujuan:** Layout responsif dengan branding **Albet AI Studio** + gambar background kantor isometrik dengan overlay posisi 8 meja (belum perlu animasi sprite).
* **Persiapan:** Taruh gambar referensi kantor (misal `office-bg.png`) di `src/assets/pixel-office/`.

**Prompt Siap Pakai:**

> Baca `@AGENTS.md`. Kita masuk tahap D0 (UI Shell) untuk **Albet AI Studio**.
> Buat file:
>
> 1. `src/features/office/OfficeNavigation.tsx` (Sidebar kiri dengan logo/judul "Albet AI Studio" yang bisa diciutkan + Topbar dengan status sistem, notifikasi, profil).
> 2. `src/features/office/PixelOfficeScene.tsx` (Menampilkan gambar background `office-bg.png` dengan 8 overlay badge interaktif di koordinat persentase untuk meja: Research, Scriptwriting, Creative Studio, Visual Design, Audio Studio, Video Editing, Thumbnail Lab, Quality Control).
> 3. `src/features/office/OfficeDashboard.tsx` (Layout hybrid 1600x900: 4 kartu KPI berlabel `DEMO`, area kantor 68% di tengah, placeholder panel kanan `AI Workforce Monitor` 32%, dan panel bawah untuk Command Center & Activity Feed).
> 4. `src/features/office/office.css` (Tema dark neon navy sesuai `@AGENTS.md`, responsif tablet/mobile).
>
> Gunakan data mock statis sementara. Jangan buat state machine atau animasi berat dulu.

**Verifikasi & Commit:**
* Jalankan `npm run dev` dan cek tampilan di desktop & mobile.
* `git add . && git commit -m "feat(office): D0 Albet AI Studio shell and static pixel office"`

## Sesi 2 (D1): Data Model, State Machine & Event Log

* **Model disarankan:** **Gemini Pro** (Buka chat baru)
* **Tujuan:** Fondasi *single source of truth* yang teruji unit test.

**Prompt Siap Pakai:**

> Baca `@AGENTS.md` bagian 4. Kita masuk tahap D1 (Core Task Engine) untuk **Albet AI Studio**.
> Sebelum menulis kode, tampilkan rencana struktur tipe dan fungsi dalam maksimal 8 bullet. Setelah saya setujui, buat file berikut:
>
> 1. `src/agents/agent-types.ts` & `src/agents/task-schema.ts`
> 2. `src/agents/task-state-machine.ts` (Fungsi transisi status yang menolak transisi ilegal).
> 3. `src/agents/task-event-log.ts` (Append-only log, filterable by taskId/projectId, tanpa menyimpan secret).
> 4. `src/agents/task-store.ts` (Store reaktif untuk menyimpan tasks, projects, dan status terakhir tiap role).
> 5. 1 file unit test untuk `task-state-machine.ts`.
>
> Jangan ubah file UI apa pun di sesi ini.

**Verifikasi & Commit:**
* Jalankan unit test (`npm test`) dan `npx tsc --noEmit`.
* `git add . && git commit -m "feat(agents): D1 task schema, state machine, store, and event log"`

## Sesi 3 (D2): CEO Command Center & Task Orchestrator

* **Model disarankan:** **Gemini Pro** (Buka chat baru)
* **Tujuan:** Form brief membuat task graph nyata dengan dependensi dan approval gate.

**Prompt Siap Pakai:**

> Baca `@AGENTS.md`, `@src/agents/task-store.ts`, dan `@src/agents/task-state-machine.ts`. Kita masuk tahap D2.
> Buat:
>
> 1. `src/agents/task-orchestrator.ts`:
>    * Menerima `ProductionBrief` (topik, durasi 15/30/45/60, gaya, format voice/text, CTA).
>    * Membuat task graph berurutan dengan `dependsOn` untuk 4 peran inti MVP dulu: `manager` -> `scriptwriter` -> `video_editor` -> `quality_control`.
>    * Mendukung `waiting_user` (approval gate setelah scriptwriter menghasilkan 3 hook).
>    * Sertakan fungsi `approveTask`, `retryTask`, dan `cancelTask`.
> 2. `src/features/office/CeoCommandCenter.tsx`:
>    * Form brief ringkas + tombol "Mulai Produksi" yang memanggil orchestrator.
>
> Untuk sesi ini gunakan runner simulasi deterministik (berbasis langkah nyata, bukan random progress) agar alur bisa dites end-to-end.

**Verifikasi & Commit:**
* Tes submit brief di UI/console dan pastikan task masuk ke `task-store.ts` dengan urutan `dependsOn` yang benar.
* `git add . && git commit -m "feat(orchestrator): D2 CEO command center and task graph orchestrator"`

## Sesi 4 (D3): Integrasi 4 Worker Inti ke Modul Inti v5.0

* **Model disarankan:** **Gemini Pro** (Buka chat baru)
* **Aturan Hemat Token:** Kerjakan **1 prompt = 1 worker** jika modul inti v5.0 cukup kompleks.

**Prompt Siap Pakai (Ulangi pola ini per worker):**

> Baca `@AGENTS.md`, `@src/agents/task-orchestrator.ts`, dan `@src/ai/director-client.ts` (sesuaikan path inti v5.0 milikmu).
> Buat `src/agents/workers/scriptwriter.worker.ts` sebagai modul adapter biasa (bukan Web Worker):
>
> * Memanggil AI Director v5.0 (dengan fallback offline jika provider tidak tersedia).
> * Menghasilkan 3 hook, naskah sesuai durasi target, dan scene draft sesuai schema proyek Albet AI Studio v5.0.
> * Mengirim event progres nyata ke `task-event-log.ts` dan menyimpan hasil ke `outputRefs`.
> * Setelah selesai, ubah status ke `waiting_user` agar CEO memilih hook.
>
> Hanya buat/ubah file worker ini dan daftarkan di orchestrator.

*Urutan pengerjaan di Sesi 4:*
1. `scriptwriter.worker.ts`
2. `video-editor.worker.ts` (sambungkan ke preview/timeline v5.0, ekspor hanya setelah approval)
3. `quality-control.worker.ts` (validasi deterministik: durasi, scene visual, safe area, audio, ukuran file > 0)
4. *(Opsional setelah 3 di atas stabil)* Tambahkan `researcher`, `creative-director`, `visual-designer`, `voice-artist`, dan `thumbnail-designer`.

**Verifikasi & Commit:**
* `git add . && git commit -m "feat(workers): D3 core MVP workers connected to Albet AI Studio v5.0"`

## Sesi 5 (D4): Panel Monitoring Interaktif & Activity Feed

* **Model disarankan:** **Gemini Pro** (Buka chat baru)
* **Tujuan:** Menghubungkan semua komponen UI ke `task-store.ts` (hapus data mock `DEMO` pada status karyawan).

**Prompt Siap Pakai:**

> Baca `@AGENTS.md`, `@src/agents/task-store.ts`, `@src/agents/task-event-log.ts`, `@src/features/office/OfficeDashboard.tsx`, dan `@src/features/office/PixelOfficeScene.tsx`.
> Kita masuk tahap D4:
>
> 1. Buat `src/features/office/EmployeeCard.tsx` dan `src/features/office/EmployeeRoster.tsx` (panel kanan dengan filter status: All, Working, Waiting, Blocked, Failed, Completed).
> 2. Buat `src/features/office/EmployeeDetailDrawer.tsx` (terbuka saat meja di kantor atau kartu karyawan diklik; tampilkan status, output terbaru, riwayat event, dan tombol Approve / Retry / Cancel sesuai status task yang valid).
> 3. Buat `src/features/office/ActivityFeed.tsx` yang membaca langsung dari `task-event-log.ts` (item bisa diklik untuk membuka drawer task terkait).
> 4. Sambungkan badge meja di `PixelOfficeScene.tsx` dan 4 kartu KPI di `OfficeDashboard.tsx` ke `task-store.ts`.

**Verifikasi & Commit:**
* Uji klik meja di kantor -> drawer terbuka -> klik Approve -> status berubah serentak di kantor, panel kanan, KPI, dan Activity Feed.
* `git add . && git commit -m "feat(monitoring): D4 live workforce monitor, detail drawer, and activity feed"`

## Sesi 6 (D5): Interaksi Kantor, Aksesibilitas & Polish

* **Model disarankan:** Flash / Model Cepat (Buka chat baru)
* **Tujuan:** Zoom/pan, reduced motion, halaman Produksi, dan tes akhir.

**Prompt Siap Pakai:**

> Baca `@AGENTS.md` bagian 5 dan `@src/features/office/PixelOfficeScene.tsx`.
> Kita masuk tahap D5 (Polish & QA) untuk **Albet AI Studio**:
>
> 1. Tambahkan kontrol `Zoom In`, `Zoom Out`, `Fit to View`, dan `Toggle Animasi` pada `PixelOfficeScene.tsx`.
> 2. Hormati `prefers-reduced-motion` di `office.css` dan hentikan animasi indikator `running` saat `document.hidden === true`.
> 3. Buat `src/features/office/ProductionOverview.tsx` (daftar project dengan filter status dan tombol "Buka Editor" yang mengarah ke workspace Editor v5.0).
> 4. Pastikan seluruh kartu karyawan dan tombol aksi dapat dinavigasi menggunakan keyboard (Tab/Enter/Esc).

**Verifikasi & Commit:**
* Jalankan `npm run build` dan uji alur lengkap: Brief -> Task Berjalan -> Approve Hook -> Buka Editor.
* `git add . && git commit -m "feat(office): D5 zoom/pan, accessibility, production overview, and polish"`