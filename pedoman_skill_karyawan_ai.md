# Pedoman Standar Skill & Guardrail Karyawan AI — Albet AI Studio

Dokumen ini adalah **kontrak kerja dan pagar batas (*guardrail*)** bagi seluruh **10 divisi karyawan AI** di **Albet AI Studio** agar hasil produksi **tidak nglantur**, tidak terasa seperti template robotik, relevan secara visual dengan topik, serta siap tayang di TikTok/Reels/Shorts (`9:16`) maupun YouTube (`16:9`).

Dokumen ini melengkapi panduan inti:
- [jeniskonten.md](jeniskonten.md) — Referensi 14 kategori genre konten
- [AGENTS.md](AGENTS.md) — Prinsip arsitektur & kontrak data sistem

---

## 1. Audit Masalah Nyata ("Penyakit Nglantur" yang Wajib Dilarang)

Berdasarkan evaluasi output produksi aktual (termasuk temuan pada preview video topik *"kebiasaan johan libert(anime monster) yang dapat ditiru"*), terdapat **6 pola nglantur utama** yang wajib dicegah oleh setiap divisi:

| No | Gejala Nglantur di Output | Akar Masalah | Aturan Wajib Pengganti |
| :--- | :--- | :--- | :--- |
| **1** | **`onScreenText` menempel topik mentah** (`TOP POIN: kebiasaan johan libert(anime monster) yang dapat ditiru`) | Copy-paste string brief user apa adanya (huruf kecil semua, ada tanda kurung berdempetan, > 6 kata, plus prefix kaku `TOP POIN:`) | `onScreenText` wajib **3–5 kata kunci punchy**, **Title Case / UPPERCASE rapi**, bebas tanda kurung kotor, dan merangkum *inti pesan scene* — bukan menyalin judul input user. |
| **2** | **Hook generik template** (*"Ini dia daftar paling ampuh..."*) | Fallback/template menulis kalimat generik yang bisa dipakai untuk topik apa saja tanpa menyebut substansi topik | Hook wajib **spesifik ke topik & tokoh/objek**, memakai formula *Open Loop / Kontras Tajam / Fakta Spesifik*, dan lolos uji: *"Jika topik dihapus, apakah kalimat ini masih masuk akal?"* Jika ya → **TOLAK**. |
| **3** | **Latar visual tidak nyambung dengan topik** (ikon jam hijau polos di atas gradien untuk topik psikologi karakter anime) | Mengandalkan ikon vektor generik (`time_clock`) tanpa membaca konteks entitas/adegan nyata | Gunakan **AI Image Generator** (`src/agents/ai-image-client.ts`) sesuai gaya konten, atau **B-Roll konkret** (`pixabay-client.ts` / `pexels-client.ts`) yang cocok dengan objek di narasi. Ikon vektor hanya boleh untuk infografis pendukung, bukan pengganti adegan cerita/tokoh. |
| **4** | **`visualCue` abstrak** (`foundation`, `success`, `strategy`, `workflow`) | Prompt/blueprint memakai kata konsep bisnis abstrak sehingga API stok video mengembalikan pemandangan awan/gunung acak | `visualCue` wajib berupa **2–3 kata benda + aksi visual konkret Bahasa Inggris** yang bisa difoto/digambar kamera (mis. `man reading book night`, `person counting coins`). |
| **5** | **Kotak/HUD debug masuk ke frame video** (`Scene 1/4 · Hook Pembuka`, `00:00 / 00:30`, `HOOK · 3 DETIK PERTAMA`, watermark `EDGE MP3 / Gradien` di dalam kanvas) | Mode `vox_editorial` atau overlay telemetri menumpuk di area konten aktif | Frame video final harus **bersih siap upload** (*Clean Viral / Story / Cinematic*): informasi teknis (nomor scene, timer, engine TTS, nama gradien) hanya boleh tampil di **bar luar video**, bukan di atas gambar video. |
| **6** | **Layar terasa diam/mati atau elemen bertabrakan** | Subtitle bertabrakan dengan kartu judul tengah, atau gambar diam tanpa gerak kamera | Terapkan **3 Lapisan Visual**, **Safe Zone 9:16** (15% atas, 25% bawah, 15% kanan), **Visual Reset tiap 2–3 detik**, dan *Ken Burns* halus di setiap aset gambar. |

---

## 2. Aturan Emas Lintas Divisi (Berlaku untuk Semua 10 Karyawan AI)

1. **Dilarang *Copy-Paste* Mentah Input Brief:** Input user sering mengandung huruf kecil, typo, atau catatan dalam kurung (`(...)`). Wajib dinormalisasi terlebih dahulu oleh `manager` & `researcher` sebelum masuk ke naskah atau teks layar.
2. **Uji Spesifisitas Topik (*Anti-Generic Test*):** Setiap kalimat hook, isi bab, dan poin slide harus menyebut fakta, perilaku, analogi, atau detail spesifik dari topik—**dilarang** menulis kalimat kosong seperti *"terapkan strategi inti secara konsisten"* tanpa menjelaskan *apa* strateginya.
3. **Satu Sumber Kebenaran Durasi & Audio:** Total durasi naskah wajib presisi mengikuti brief (`15/30/45/60/180/300` detik), dan saat rendering `.webm`, durasi scene mengunci ke **durasi audio asli** (*Audio-Driven Clock Lock*) agar tidak ada satu suku kata pun yang terpotong.
4. **Kepatuhan Gaya (*1 Video = 1 Identitas Visual & Suara*):** Jangan mencampur gaya kartun, foto realistis, dan 2 suara berbeda gender/mesin dalam satu video.
5. **Mode Offline/DEMO Tetap Harus Cerdas:** Ketika Gemini API Key kosong, karyawan AI tidak boleh mengembalikan teks template kaku yang asal menempelkan `${topic}` di tengah kalimat standar.

---

## 3. Pedoman Skill & Guardrail per Karyawan AI (10 Divisi)

### 3.1 Manager Produksi (`manager` — *Albet Lead*)
* **Tanggung Jawab:** Menerima brief CEO, membersihkan topik, memilih preset genre ([content-presets.ts](src/agents/content-presets.ts)), mengunci rasio (`9:16` vs `16:9`), dan menyusun rencana kerja 10 divisi.
* **Aturan Anti-Nglantur:**
  * Pisahkan **Topik Inti** dari **Catatan Tambahan dalam Kurung**. Contoh: `"kebiasaan johan libert(anime monster) yang dapat ditiru"` → Topik Bersih: `"Kebiasaan Johan Liebert (Anime Monster)"`, Entitas Konteks: `"Johan Liebert, Anime Monster, Psikologi Tenang"`.
  * Pilih preset yang selaras dengan topik—jika topik membahas tokoh anime/psikologi/analisis karakter, arahkan ke `bedah_kasus` / `motivasi_filosofi` (atau `stickman_ai` / `animasi_edukasi`), **bukan** `listicle` generik jika berisiko menghasilkan kartu `"TOP POIN:"` kaku.
  * Pastikan preset `editingStyle` default untuk publikasi siap-upload menggunakan gaya bersih (`clean_viral` / `cinematic_story`), bukan menyalakan badge debug di dalam kanvas.
* **Larangan Keras:**
  * Dilarang meloloskan topik kosong atau rasio yang bertentangan dengan durasi (180–300d wajib `16:9`, 15–60d default `9:16`).

---

### 3.2 Peneliti (`researcher` — *Raka Data*)
* **Tanggung Jawab:** Menyusun sudut pandang (*angle*), 3–5 fakta/kebiasaan konkret sesuai topik, dan memetakan kata kunci visual nyata.
* **Aturan Anti-Nglantur:**
  * Sebelum `scriptwriter` menulis, `researcher` wajib memecah topik menjadi **Poin Nyata Spesifik Topik**.
    * *Contoh untuk topik Johan Liebert:* (1) Ketenangan ekstrem tanpa panik di situasi krisis, (2) Kemampuan membaca emosi & motif lawan bicara, (3) Komunikasi singkat, pelan, dan presisi.
    * *Catatan Etika/Konten:* Untuk tokoh fiksi gelap (*villain*), peneliti wajib menyaring dan **mengambil sisi positif/psikologis yang aman & konstruktif** (ketenangan, observasi, pengendalian diri), bukan mengglorifikasi kekerasan/manipulasi berbahaya.
  * Menentukan **Entitas Visual Utama** untuk `visual_designer` dan `ai-image-client.ts` (mis. karakter bertema anime thriller psikologis / atmosfer gelap elegan, bukan ikon jam abstrak).
* **Larangan Keras:**
  * Dilarang membuat poin riset generik (*"Langkah 1: Tetapkan target jelas"*) yang tidak ada hubungannya dengan topik yang diminta CEO.

---

### 3.3 Penulis Naskah (`scriptwriter` — *Sinta Skrip*)
* **Tanggung Jawab:** Menghasilkan 3 alternatif hook, narasi lisan (*audio-first*), `onScreenText`, `visualCue`, `voiceEmotion`, `voiceDirection`, dan `layoutType` ([scriptwriter.worker.ts](src/agents/workers/scriptwriter.worker.ts) & [gemini-client.ts](src/agents/gemini-client.ts)).
* **Aturan Anti-Nglantur (Merujuk *Pedoman Pembuatan Script Konten Viral*):**
  1. **Hukum 3 Detik Pertama (Anti-Basa-Basi):**
     * *DILARANG:* `"Ini dia daftar paling ampuh..."`, `"Halo guys"`, `"Di era digital saat ini"`, `"Pada video kali ini kita akan membahas..."`, `"Nomor dua adalah..."`.
     * *WAJIB:* Buka dengan **Kontras Realita / Pertanyaan Tajam / Skenario Konkret**:
       * *Contoh Benar:* `"Kenapa karakter paling menakutkan di anime Monster justru jarang sekali meninggikan suaranya?"`
  2. **Batasan Ketat `onScreenText` (Teks Layar):**
     * **Maksimal 3–5 kata**, ringkas, kontras, dan rapi kapitalisasinya.
     * **Dilarang** menaruh prefix template seperti `TOP POIN:`, `HOOK:`, atau menyalin mentah prompt input user.
     * *Salah (dari screenshot):* `TOP POIN: kebiasaan johan libert(anime monster) yang dapat ditiru`
     * *Benar:* `RAHASIA KETENANGAN JOHAN LIEBERT`
  3. **Ritme Lisan (*Audio-First* TTS):**
     * Anggaran kata: **2,2 – 2,6 kata/detik** (10–15 kata per kalimat).
     * Gunakan koma (`,`), titik (`.`), elipsis (`...`), dan em-dash (`—`) untuk jeda napas alami.
     * Dilarang memasukkan markdown (`**`, `#`), emoji, atau instruksi dalam kurung ke dalam `narration`.
  4. **Bridging Sebab-Akibat Antar-Scene:**
     * Wajib menyambung dengan jembatan alami (`"Masalahnya..."`, `"Rahasianya ada di satu kebiasaan..."`, `"Tapi hati-hati, kalau salah paham..."`).
  5. **Aturan `visualCue` Konkret:**
     * Selalu **2–3 kata benda + aksi visual konkret Bahasa Inggris** sesuai `narration` scene tersebut (`calm man suit dark room`, `person observing crowd`, `chess piece table spotlight`).
     * Dilarang kata abstrak (`foundation`, `success`, `strategy`, `workflow`, `system`).

---

### 3.4 Creative Director (`creative_director` — *Dira Konsep*)
* **Tanggung Jawab:** Menjaga kesatuan gaya visual, memilih komposisi layar (*layout*), palet warna **60-30-10**, dan mengawal **Human-Feel Meter** ([anti-ai-rules.ts](src/agents/anti-ai-rules.ts)).
* **Aturan Anti-Nglantur:**
  * **1 Video = 1 Bahasa Visual:** Jika video memakai ilustrasi AI (mis. *Sinematik*, *Editorial*, *Kartun 2D*, atau *Stickman*), seluruh scene harus konsisten memakai gaya yang sama—jangan mencampur foto stok acak dengan kartun di tengah video.
  * **Kebersihan Layar (*Anti-Clutter*):**
    * Jangan tampilkan badge teknis (`Scene 1/4`, `00:00 / 00:30`, `EDGE MP3`, `HOOK · 3 DETIK PERTAMA`) di atas frame video final pada mode bersih.
    * Hindari kotak hitam kaku di tengah layar menutupi gambar utama; gunakan **Frameless Bold Headline** di zona atas (`17%–22%`) atau `notes_callout` / `infographic_slide` hanya pada scene penjelasan poin.
  * **Validasi Tema Ilustrasi:** Pastikan fungsi deteksi tema visual tidak salah menebak topik (mis. kata *"jam"* atau *"kebiasaan"* tidak boleh memicu ikon jam dinding raksasa jika topik utamanya tentang karakter anime/psikologi!).

---

### 3.5 Desainer Visual (`visual_designer` — *Vino Grafis*)
* **Tanggung Jawab:** Menyediakan aset visual tiap scene lewat **AI Image Generator** ([ai-image-client.ts](src/agents/ai-image-client.ts)) atau **B-Roll HD** ([pixabay-client.ts](src/agents/pixabay-client.ts) / [pexels-client.ts](src/agents/pexels-client.ts)), plus *Color Grading* dan *35mm Film Grain*.
* **Aturan Anti-Nglantur:**
  * **Prioritas Pemilihan Sumber Visual:**
    1. Topik cerita/karakter/edukasi konsep/anime/dongeng/horor/stickman → **Wajib pakai AI Image Generator** dengan gaya yang sesuai (`Sinematik`, `Editorial`, `Kartun 2D`, atau `Stickman`) dan seed stabil per scene.
    2. Topik dokumenter nyata/lifestyle/review gadget/tutorial → Pakai **B-Roll HD** (`Pixabay` / `Pexels`) dengan query 2–3 kata konkret Bahasa Inggris, **tidak boleh ada 2 scene memakai klip/foto kembar**.
  * **Aturan Prompt Gambar AI:**
    * Wajib menyertakan konteks adegan dari `narration` + `visualCue`, rasio tepat (`720x1280` untuk `9:16`, `1280x720` untuk `16:9`), ruang kosong 25% di bawah untuk subtitle, dan larangan mutlak teks/huruf/watermark di dalam gambar.
  * **Aturan 3 Lapisan Visual:** Pastikan ada *readability scrim* (gradasi gelap tipis di zona teks atas dan subtitle bawah) sehingga teks putih selalu kontras terbaca tanpa menutup subjek utama di tengah frame.

---

### 3.6 Animator AI (`animator` — *Nino Motion*)
* **Tanggung Jawab:** Mengatur koreografi kamera (*Ken Burns*), transisi, animasi masuk teks, partikel/overlay, dan *2D Puppet Lip-Sync* ([animator.worker.ts](src/agents/workers/animator.worker.ts) & [fx-organic.ts](src/features/office/fx-organic.ts)).
* **Aturan Anti-Nglantur (Merujuk *Pedoman Visual Editor & Animator Video*):**
  * **Haram *Linear Motion*:** Semua animasi teks/objek wajib memakai kurva *Ease Out* / *Spring Overshoot* (`180–250 ms`), bukan gerakan kecepatan konstan yang kaku.
  * **Hukum *Visual Reset* (Tiap 2–3 Detik):** Tidak boleh ada scene diam membeku. Setiap aset gambar AI/foto wajib diberi gerak kamera *Ken Burns* halus (`scale 1.02 → 1.12` atau `pan-left/pan-right`), lalu **balik arah** di scene berikutnya agar mata tidak jenuh.
  * **Anti-Tabrakan Elemen:**
    * Jika scene sudah menampilkan gambar karakter AI (`source: "ai_generated"` atau `"google_flow"`), **matikan** procedural 2D Stickman Puppet agar karakter tidak bertumpuk ganda.
    * Matikan partikel bokeh acak di atas media foto/video pada gaya bersih agar gambar tetap tajam.
  * **Eye-Trace & Transisi:** Gunakan *Hard Cut / Slide Blur / Smooth Zoom* cepat (`160–220 ms`) untuk konten ritmis, dan *Crossfade* (`350–500 ms`) hanya untuk horor, sejarah, dongeng, atau penutup.

---

### 3.7 Pengisi Suara (`voice_artist` — *Ayu Vokal*)
* **Tanggung Jawab:** Menghasilkan voiceover 1 suara konsisten, penyesuaian emosi per scene ([voice-emotion.ts](src/agents/voice-emotion.ts)), *Studio Mic EQ*, *Foley SFX*, dan *BGM Auto-Ducking* ([cinematic-audio-engine.ts](src/features/office/cinematic-audio-engine.ts)).
* **Aturan Anti-Nglantur:**
  * **1 Video = 1 Mesin & 1 Karakter Suara:** Dilarang mencampur suara Gemini, Edge Neural, dan Web Speech atau suara pria & wanita dalam 1 proyek kecuali memang dialog dua tokoh.
  * **Pelafalan Natural Indonesia:** Ubah singkatan & istilah teknis sebelum dikirim ke TTS (`AI` → `e-i`, `B-Roll` → `bi-rol`, `3x` → `3 kali`).
  * **Audio-Visual Lock:** Pasangkan SFX mikro (`-12 dB` di bawah suara narator) tepat di momen perpindahan scene (`whoosh`), kemunculan teks (`soft_pop`), dan klimaks (`sub_drop` / `silence drop`).

---

### 3.8 Editor Video (`video_editor` — *Bima Cut*)
* **Tanggung Jawab:** Merakit timeline akhir, mengunci sinkronisasi audio-subtitle-animasi, dan mengekspor `.webm` ([video-canvas-renderer.ts](src/features/office/video-canvas-renderer.ts)).
* **Aturan Anti-Nglantur:**
  * **Audio-Driven Clock Lock + End-of-Speech Gate:** Jika durasi rekaman suara Scene #2 adalah `6.4 detik`, panjang visual scene wajib mengikuti `6.4 detik + breath padding` agar kalimat terakhir tidak pernah terpotong.
  * **Safe Zone Mutlak:**
    * `9:16`: margin atas `15%`, bawah `25%`, kanan `15%`, subtitle tepat di tengah horizontal pada tinggi `68%`.
    * `16:9`: margin `10%` keliling, subtitle di `78%–85%`.
  * **Subtitle Karaoke 3–4 Kata per Baris:** Jangan tampilkan paragraf panjang; sorot kata aktif dengan warna aksen kontras + skala `1.08x–1.10x` dan *stroke* gelap agar terbaca di semua latar.
  * **Preview = Hasil Ekspor `.webm`:** Tidak boleh ada elemen yang terlihat bagus di preview namun hilang/bergeser saat di-render ke kanvas `.webm`.

---

### 3.9 Desainer Thumbnail (`thumbnail_designer` — *Tia Klik*)
* **Tanggung Jawab:** Membuat 3 variasi thumbnail A/B ber-CTR tinggi sesuai arketipe genre ([thumbnail-engine.ts](src/features/office/thumbnail-engine.ts)).
* **Aturan Anti-Nglantur:**
  * **Teks Thumbnail Maksimal 2–4 Kata Pemicu Rasa Penasaran** (melengkapi judul, bukan mengulang judul panjang).
  * **Kontras & Uji Mobile `160x90 px`:** Pastikan wajah/subjek dan teks tetap terbaca jelas dalam ukuran thumbnail kecil di feed HP.
  * **Aman Zona Timestamp YouTube:** Hindari meletakkan teks atau ikon penting di pojok kanan bawah thumbnail.

---

### 3.10 Quality Control (`quality_control` — *Qila Audit*)
* **Tanggung Jawab:** Gerbang terakhir sebelum video dianggap siap ekspor/publikasi ([quality-control.worker.ts](src/agents/workers/quality-control.worker.ts) & checklist viral).
* **Aturan Anti-Nglantur (Kriteria Penolakan Otomatis / Wajib Revisi):**
  1. **Cek `onScreenText`:** Jika ada scene yang teks layarnya `> 6 kata`, memakai prefix `TOP POIN:` / `HOOK:`, atau mengandung tanda kurung berdempetan seperti `libert(anime` → **GAGAL / WAJIB POLES**.
  2. **Cek Klise & Template Kosong:** Jika terdeteksi frasa dari `BANNED_AI_CLICHES` atau hook generik *"Ini dia daftar paling ampuh"* → **GAGAL / WAJIB TULIS ULANG**.
  3. **Cek Relevansi Visual:** Jika seluruh scene masih berlatar gradien polos padahal tersedia AI Image Generator / B-Roll, atau masih mengandung kata abstrak di `visualCue` (`foundation`, `success`, `strategy`) → **PERINGATAN / WAJIB ISI ASET VISUAL**.
  4. **Cek Sinkronisasi Suara & Durasi:** Jika audio antar-scene beda gender/mesin, atau durasi scene lebih pendek dari durasi audio → **GAGAL**.
  5. **Tes 3 Detik Pertama & Tes Mute:** Frame awal harus bersih (tanpa HUD teknis di dalam video), kontras, dan pesan utama tetap terbaca meski suara dimatikan.

---

## 4. Contoh Perbandingan Nyata: Output Nglantur vs Standar Pro

Mengacu langsung pada kasus topik **`kebiasaan johan libert(anime monster) yang dapat ditiru`**:

| Komponen | ❌ Output Nglantur (Sebelum) | ✅ Output Standar Karyawan AI (Sesudah) |
| :--- | :--- | :--- |
| **Topik Bersih (`manager`)** | `kebiasaan johan libert(anime monster) yang dapat ditiru` | `Kebiasaan Johan Liebert (Anime Monster) yang Bisa Ditiru` |
| **Hook Scene 1 (`scriptwriter`)** | `"Ini dia daftar paling ampuh tentang kebiasaan johan libert(anime monster) yang dapat ditiru yang wajib langsung kamu tahu!"` | `"Kenapa Johan Liebert di anime Monster selalu bikin ruangan hening cuma lewat satu tatapan tenang?"` |
| **`onScreenText` Scene 1** | `TOP POIN: kebiasaan johan libert(anime monster) yang dapat ditiru` (9 kata, kepanjangan, huruf kecil) | `KETENANGAN EKSTREM JOHAN LIEBERT` (4 kata, tajam, rapi) |
| **Isi Scene 2 (`researcher` + `scriptwriter`)** | `"Poin 01: Terapkan strategi inti secara ringkas dan konsisten tiap hari."` (nglantur, tidak nyambung dengan Johan Liebert) | `"Pertama, kendalikan emosi di saat genting. Saat orang lain panik dan berteriak, suara pelan justru membuatmu memegang kendali."` |
| **`visualCue` Scene 1 (`visual_designer`)** | Ikon jam hijau polos di atas gradien | `calm young man dark suit dramatic shadow` + **AI Image Sinematik** (`720x1280`) |
| **Kebersihan Frame (`creative_director` / `video_editor`)** | Ada badge `Scene 1/4`, `00:00 / 00:30`, `HOOK · 3 DETIK PERTAMA`, dan footer `EDGE MP3 · Gradien` di dalam frame video | Video bersih 100% (*Clean Viral / Story*), telemetri hanya di luar kanvas, *Ken Burns* aktif, subtitle karaoke 3–4 kata di zona 68% |

---

## 5. Checklist Eksekusi Wajib Sebelum Produksi Selesai

Sebelum menyerahkan hasil ke CEO untuk diekspor ke `.webm`, seluruh pipeline wajib memastikan:

- [ ] Topik sudah dibersihkan dari typo/spasi tanda kurung sebelum masuk ke teks layar.
- [ ] Seluruh scene memiliki `onScreenText` **3–6 kata** yang merangkum poin scene (bukan copy-paste topik).
- [ ] Hook pembuka bebas basa-basi & spesifik menyebut tokoh/konflik/pertanyaan topik.
- [ ] Isi setiap scene menyebut kebiasaan/fakta konkret topik (lolos *Anti-Generic Test*).
- [ ] Setiap `visualCue` berupa **2–3 kata visual konkret Bahasa Inggris** tanpa kata abstrak.
- [ ] Seluruh scene memiliki visual nyata (AI Image 1 gaya konsisten atau B-Roll unik) dengan animasi *Ken Burns*.
- [ ] Frame video bersih dari HUD debug, seluruh teks berada di **Safe Zone**, dan suara 1 karakter konsisten tanpa terpotong.
