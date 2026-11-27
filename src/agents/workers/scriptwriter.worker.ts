import type { TaskError, WorkTask } from "../agent-types.ts";
import {
  generateScriptWithGemini,
  getGeminiApiKey,
  toGeminiTaskError,
  type GenerateScriptWithGeminiOptions,
} from "../gemini-client.ts";

export type WorkerBriefDuration = 15 | 30 | 45 | 60 | 180 | 300;

export type WorkerBriefTone =
  | "edukatif"
  | "santai"
  | "profesional"
  | "energik"
  | "storytelling";

export type WorkerBriefFormat = "voice" | "text";

export interface WorkerBriefInput {
  topic: string;
  durationSeconds: WorkerBriefDuration;
  tone: WorkerBriefTone;
  format: WorkerBriefFormat;
}

export interface ScriptHookOption {
  id: string;
  angle: string;
  text: string;
  estimatedSeconds: number;
}

export interface ScriptScene {
  sceneNumber: number;
  label: string;
  durationSeconds: number;
  narration: string;
  onScreenText: string;
  visualCue: string;
}

export type ScriptArtifactMode = "AI" | "DEMO";

export interface ScriptDraftArtifact {
  mode: ScriptArtifactMode;
  model?: string;
  modelUsed?: string;
  projectId: string;
  topic: string;
  durationSeconds: WorkerBriefDuration;
  tone: WorkerBriefTone;
  format: WorkerBriefFormat;
  hooks: readonly ScriptHookOption[];
  selectedHookId: string;
  scenes: readonly ScriptScene[];
  totalDurationSeconds: number;
  approved: boolean;
  outputRef: string;
}

export interface ScriptwriterWorkerInput {
  task: WorkTask;
  brief: WorkerBriefInput;
  isApproved: boolean;
  existingScript?: ScriptDraftArtifact;
  geminiOptions?: GenerateScriptWithGeminiOptions;
}

export interface ScriptwriterWorkerResult {
  nextStatus: "waiting_user" | "completed" | "failed";
  stepLabel: string;
  outputRef?: string;
  outputMessage?: string;
  transitionMessage: string;
  artifact?: ScriptDraftArtifact;
  error?: TaskError;
}

// TODO: connect to Albet AI Studio v5.0 (ai/director-client.ts)
export interface ScriptwriterV5Adapter {
  generateScript(
    input: ScriptwriterWorkerInput,
  ): ScriptDraftArtifact | Promise<ScriptDraftArtifact>;
}

interface SceneBlueprint {
  label: string;
  durationSeconds: number;
  buildNarration: (topic: string, tonePrefix: string, hookText: string) => string;
  buildOnScreenText: (topic: string, index: number) => string;
  visualCue: string;
}

const TONE_PREFIX: Record<WorkerBriefTone, string> = {
  edukatif: "Mari pahami secara ringkas:",
  santai: "Singkatnya begini,",
  profesional: "Secara strategis,",
  energik: "Langsung praktik sekarang!",
  storytelling: "Bayangkan situasi ini:",
};

const TONE_LABELS: Record<WorkerBriefTone, string> = {
  edukatif: "Edukatif",
  santai: "Santai",
  profesional: "Profesional",
  energik: "Energik",
  storytelling: "Storytelling",
};

const SCENE_BLUEPRINTS_BY_DURATION: Record<
  WorkerBriefDuration,
  readonly SceneBlueprint[]
> = {
  15: [
    {
      label: "Hook Pembuka",
      durationSeconds: 3,
      buildNarration: (_topic, _tonePrefix, hookText) => hookText,
      buildOnScreenText: (topic) => `HOOK: ${topic}`,
      visualCue: "Close-up judul utama dengan aksen neon kontras tinggi",
    },
    {
      label: "Inti Solusi",
      durationSeconds: 8,
      buildNarration: (topic, tonePrefix) =>
        `${tonePrefix} fokus pada satu langkah inti untuk mengeksekusi ${topic} secara konsisten.`,
      buildOnScreenText: (topic) => `Poin Inti: ${topic}`,
      visualCue: "Visual poin langkah utama dengan highlight teks sinkron",
    },
    {
      label: "CTA Penutup",
      durationSeconds: 4,
      buildNarration: (topic) =>
        `Simpan panduan singkat ${topic} ini dan mulai terapkan hari ini.`,
      buildOnScreenText: () => "Simpan & Terapkan Sekarang",
      visualCue: "End-card Albet AI Studio dengan tombol ajakan jelas",
    },
  ],
  30: [
    {
      label: "Hook Pembuka",
      durationSeconds: 4,
      buildNarration: (_topic, _tonePrefix, hookText) => hookText,
      buildOnScreenText: (topic) => `HOOK: ${topic}`,
      visualCue: "Opening frame dinamis dengan judul besar di tengah layar",
    },
    {
      label: "Masalah & Konteks",
      durationSeconds: 8,
      buildNarration: (topic, tonePrefix) =>
        `${tonePrefix} banyak orang gagal di ${topic} karena tidak memiliki struktur kerja yang terukur.`,
      buildOnScreenText: () => "Kesalahan Umum yang Sering Terjadi",
      visualCue: "Perbandingan singkat kondisi sebelum vs sesudah",
    },
    {
      label: "Langkah Inti",
      durationSeconds: 13,
      buildNarration: (topic) =>
        `Terapkan alur tiga tahap untuk ${topic}: tentukan target, eksekusi terarah, lalu evaluasi cepat.`,
      buildOnScreenText: (topic) => `3 Langkah ${topic}`,
      visualCue: "Daftar 3 poin berurutan dengan indikator progres visual",
    },
    {
      label: "CTA Penutup",
      durationSeconds: 5,
      buildNarration: (topic) =>
        `Bagikan video ${topic} ini ke tim Anda dan coba langkah pertamanya sekarang.`,
      buildOnScreenText: () => "Mulai Langkah Pertama Hari Ini",
      visualCue: "End-card ringkas dengan CTA dan identitas brand",
    },
  ],
  45: [
    {
      label: "Hook Pembuka",
      durationSeconds: 5,
      buildNarration: (_topic, _tonePrefix, hookText) => hookText,
      buildOnScreenText: (topic) => `HOOK: ${topic}`,
      visualCue: "Shot pembuka tajam dengan headline utama",
    },
    {
      label: "Konteks Masalah",
      durationSeconds: 9,
      buildNarration: (topic, tonePrefix) =>
        `${tonePrefix} tantangan terbesar dalam ${topic} adalah menjaga konsistensi hasil tanpa membuang waktu.`,
      buildOnScreenText: () => "Mengapa Banyak yang Terhambat?",
      visualCue: "Ilustrasi alur kerja yang tersendat vs terstruktur",
    },
    {
      label: "Poin Utama 1",
      durationSeconds: 12,
      buildNarration: (topic) =>
        `Langkah pertama untuk ${topic}: tetapkan metrik keberhasilan yang jelas sejak awal.`,
      buildOnScreenText: (_topic, idx) => `Bagian ${idx}: Tetapkan Target Jelas`,
      visualCue: "Kartu metrik utama dengan penekanan angka kunci",
    },
    {
      label: "Poin Utama 2",
      durationSeconds: 13,
      buildNarration: (topic) =>
        `Langkah kedua untuk ${topic}: bangun template berulang agar kualitas eksekusi selalu stabil.`,
      buildOnScreenText: (_topic, idx) => `Bagian ${idx}: Sistemasi Eksekusi`,
      visualCue: "Diagram alur langkah berulang yang mudah diikuti",
    },
    {
      label: "CTA Penutup",
      durationSeconds: 6,
      buildNarration: (topic) =>
        `Simpan ringkasan ${topic} ini dan tulis topik berikutnya yang ingin Anda bedah.`,
      buildOnScreenText: () => "Simpan & Komentar Topik Berikutnya",
      visualCue: "End-card Albet AI Studio dengan CTA komentar",
    },
  ],
  60: [
    {
      label: "Hook Pembuka",
      durationSeconds: 5,
      buildNarration: (_topic, _tonePrefix, hookText) => hookText,
      buildOnScreenText: (topic) => `HOOK: ${topic}`,
      visualCue: "Opening visual tegas dengan teks hook kontras tinggi",
    },
    {
      label: "Konteks Masalah",
      durationSeconds: 10,
      buildNarration: (topic, tonePrefix) =>
        `${tonePrefix} memahami akar masalah pada ${topic} akan menghemat separuh waktu produksi Anda.`,
      buildOnScreenText: () => "Akar Masalah yang Sering Terlewat",
      visualCue: "Split screen masalah umum dan dampaknya",
    },
    {
      label: "Poin Utama 1",
      durationSeconds: 13,
      buildNarration: (topic) =>
        `Pilar pertama ${topic}: susun kerangka brief yang spesifik agar arah eksekusi tidak melebar.`,
      buildOnScreenText: () => "Pilar 1: Brief Spesifik",
      visualCue: "Checklist brief terstruktur muncul bertahap",
    },
    {
      label: "Poin Utama 2",
      durationSeconds: 13,
      buildNarration: (topic) =>
        `Pilar kedua ${topic}: pecah eksekusi ke segmen berdurasi pasti supaya ritme tetap terjaga.`,
      buildOnScreenText: () => "Pilar 2: Ritme Segmen Terukur",
      visualCue: "Visual timeline bersegmen dengan penanda waktu",
    },
    {
      label: "Contoh & Bukti Singkat",
      durationSeconds: 12,
      buildNarration: (topic) =>
        `Dengan pola ini, tim dapat memvalidasi kualitas ${topic} sebelum dipublikasikan tanpa revisi berulang.`,
      buildOnScreenText: () => "Validasi Sebelum Publikasi",
      visualCue: "Ringkasan hasil validasi dan contoh penerapan nyata",
    },
    {
      label: "CTA Penutup",
      durationSeconds: 7,
      buildNarration: (topic) =>
        `Terapkan kerangka ${topic} ini di proyek Anda berikutnya dan ikuti untuk panduan lanjutan.`,
      buildOnScreenText: () => "Terapkan Sekarang · Albet AI Studio",
      visualCue: "End-card penutup dengan ajakan aksi utama",
    },
  ],
  180: [
    {
      label: "Hook Pembuka",
      durationSeconds: 10,
      buildNarration: (_topic, _tonePrefix, hookText) => hookText,
      buildOnScreenText: (topic) => `HOOK: ${topic}`,
      visualCue: "Opening YouTube berenergi dengan headline utama dan teaser hasil akhir",
    },
    {
      label: "Intro & Peta Pembahasan",
      durationSeconds: 15,
      buildNarration: (topic, tonePrefix) =>
        `${tonePrefix} dalam 3 menit ke depan kita akan membedah ${topic} secara bertahap mulai dari akar masalah, kerangka kerja, sampai contoh penerapannya.`,
      buildOnScreenText: () => "Peta Pembahasan: 5 Bab Praktis",
      visualCue: "Tampilan daftar isi bab animasi di sisi layar dengan penanda durasi",
    },
    {
      label: "Bab 1: Akar Masalah & Konteks",
      durationSeconds: 20,
      buildNarration: (topic) =>
        `Sebelum masuk ke teknik, pahami dulu mengapa banyak orang tersendat saat menjalankan ${topic}: arah brief kabur, urutan kerja acak, dan minim evaluasi terukur.`,
      buildOnScreenText: () => "Bab 1 · Akar Masalah Utama",
      visualCue: "Split screen perbandingan alur kerja acak vs sistem terstruktur",
    },
    {
      label: "Bab 2: Kerangka Strategi Utama",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Kunci keberhasilan ${topic} ada pada pemetaan tujuan yang spesifik. Tentukan audiens utama, pesan inti, serta indikator keberhasilan sebelum produksi dimulai.`,
      buildOnScreenText: () => "Bab 2 · Kerangka Strategi Inti",
      visualCue: "Diagram 3 pilar strategi muncul bertahap dengan highlight neon",
    },
    {
      label: "Bab 3: Langkah Praktis Bagian 1",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Masuk ke eksekusi tahap awal untuk ${topic}: pecah topik besar menjadi segmen pendek yang fokus pada satu ide per bagian agar penonton mudah mengikuti.`,
      buildOnScreenText: () => "Bab 3 · Pecah Topik ke Segmen",
      visualCue: "Visual storyboard bersegmen lengkap dengan catatan waktu per bab",
    },
    {
      label: "Bab 4: Langkah Praktis Bagian 2",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Tahap berikutnya dalam ${topic} adalah menjaga ritme visual dan narasi. Setiap perpindahan bab perlu transisi jelas agar retensi penonton YouTube tetap tinggi.`,
      buildOnScreenText: () => "Bab 4 · Jaga Ritme & Transisi",
      visualCue: "Grafik retensi penonton dipadukan dengan contoh pola transisi antar bab",
    },
    {
      label: "Bab 5: Studi Kasus & Contoh Nyata",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Mari lihat penerapan nyata ${topic}: ketika struktur ini dipakai secara konsisten, tim produksi memangkas waktu revisi dan menghasilkan kualitas yang stabil.`,
      buildOnScreenText: () => "Bab 5 · Studi Kasus Penerapan",
      visualCue: "Kartu studi kasus sebelum dan sesudah lengkap dengan metrik kunci",
    },
    {
      label: "Bab 6: Kesalahan Umum & Checklist",
      durationSeconds: 20,
      buildNarration: (topic) =>
        `Hindari kesalahan klasik pada ${topic} seperti intro terlalu bertele-tele atau melompati pengecekan kualitas. Pastikan durasi, teks layar, dan audio sinkron.`,
      buildOnScreenText: () => "Checklist Evaluasi Sebelum Rilis",
      visualCue: "Daftar periksa 3 poin dengan ikon centang hijau kontras tinggi",
    },
    {
      label: "Ringkasan & CTA Penutup",
      durationSeconds: 15,
      buildNarration: (topic) =>
        `Itulah panduan lengkap 3 menit tentang ${topic}. Simpan video ini sebagai referensi, tulis pertanyaan di komentar, dan subscribe untuk pembahasan mendalam berikutnya.`,
      buildOnScreenText: () => "Simpan, Komentar & Subscribe",
      visualCue: "End-screen YouTube Albet AI Studio dengan slot video rekomendasi",
    },
  ],
  300: [
    {
      label: "Hook Pembuka",
      durationSeconds: 12,
      buildNarration: (_topic, _tonePrefix, hookText) => hookText,
      buildOnScreenText: (topic) => `HOOK: ${topic}`,
      visualCue: "Cold open sinematik dengan headline besar dan preview hasil akhir",
    },
    {
      label: "Intro & Gambaran Besar",
      durationSeconds: 18,
      buildNarration: (topic, tonePrefix) =>
        `${tonePrefix} dalam panduan lengkap 5 menit ini kita akan membahas ${topic} dari fondasi sampai rencana aksi 7 hari yang siap langsung Anda terapkan.`,
      buildOnScreenText: () => "Panduan Lengkap 5 Menit · 9 Bab",
      visualCue: "Roadmap 9 bab YouTube dengan highlight bab aktif di bagian bawah layar",
    },
    {
      label: "Bab 1: Konteks & Urgensi Topik",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Mengapa ${topic} menjadi faktor penentu hari ini? Karena perubahan ritme audiens menuntut eksekusi yang rapi, konsisten, dan relevan sejak detik pertama.`,
      buildOnScreenText: () => "Bab 1 · Mengapa Ini Krusial",
      visualCue: "Infografik tren singkat dengan sorotan angka utama yang mudah dibaca",
    },
    {
      label: "Bab 2: Akar Hambatan yang Sering Terjadi",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Sebagian besar kegagalan dalam ${topic} muncul karena langsung melompat ke eksekusi tanpa validasi konsep dan struktur segmen yang jelas.`,
      buildOnScreenText: () => "Bab 2 · 3 Hambatan Terbesar",
      visualCue: "Visual 3 kartu masalah umum dengan indikator dampak ke waktu produksi",
    },
    {
      label: "Bab 3: Pilar Pertama — Fondasi & Riset",
      durationSeconds: 30,
      buildNarration: (topic) =>
        `Pilar pertama ${topic} adalah fondasi brief dan riset audiens. Kumpulkan pertanyaan nyata audiens lalu rangkum menjadi satu janji nilai yang kuat.`,
      buildOnScreenText: () => "Bab 3 · Pilar 1: Fondasi Brief",
      visualCue: "Tampilan lembar kerja brief terstruktur dengan sorotan kolom utama",
    },
    {
      label: "Bab 4: Pilar Kedua — Sistem & Alur Kerja",
      durationSeconds: 30,
      buildNarration: (topic) =>
        `Pilar kedua ${topic} adalah membangun alur kerja modular. Pisahkan tahap ideasi, penulisan naskah, penyusunan visual, dan peninjauan agar tidak saling menghambat.`,
      buildOnScreenText: () => "Bab 4 · Pilar 2: Alur Modular",
      visualCue: "Diagram alur produksi 4 tahap dengan indikator serah terima antar peran",
    },
    {
      label: "Bab 5: Pilar Ketiga — Optimasi & Retensi",
      durationSeconds: 30,
      buildNarration: (topic) =>
        `Pilar ketiga ${topic} berfokus pada retensi penonton. Sisipkan pemantik rasa ingin tahu di setiap transisi bab serta visual pendukung yang berganti ritmis.`,
      buildOnScreenText: () => "Bab 5 · Pilar 3: Strategi Retensi",
      visualCue: "Kurva retensi YouTube dengan penanda momen pattern-interrupt",
    },
    {
      label: "Bab 6: Demonstrasi & Alur Eksekusi",
      durationSeconds: 30,
      buildNarration: (topic) =>
        `Sekarang mari kita simulasikan langkah demi langkah ${topic}: mulai dari memilih 1 dari 3 alternatif hook, menyusun storyboard per scene, hingga sinkronisasi durasi.`,
      buildOnScreenText: () => "Bab 6 · Simulasi Eksekusi Nyata",
      visualCue: "Walkthrough layar storyboard dan timeline scene secara berurutan",
    },
    {
      label: "Bab 7: Studi Kasus & Analisis Hasil",
      durationSeconds: 30,
      buildNarration: (topic) =>
        `Pada studi kasus penerapan ${topic}, pendekatan terstruktur membantu menjaga konsistensi jadwal rilis sekaligus menurunkan tingkat revisi mendadak.`,
      buildOnScreenText: () => "Bab 7 · Analisis Studi Kasus",
      visualCue: "Perbandingan metrik sebelum vs sesudah dalam format kartu data bersih",
    },
    {
      label: "Bab 8: Kesalahan Fatal & Cara Menghindari",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Ada tiga jebakan umum di ${topic}: terlalu banyak pesan dalam satu scene, tidak ada visual anchor, dan melewatkan pemeriksaan QC akhir.`,
      buildOnScreenText: () => "Bab 8 · Hindari 3 Jebakan Ini",
      visualCue: "Daftar peringatan dengan kontras warna merah vs solusi hijau",
    },
    {
      label: "Bab 9: Rencana Aksi 7 Hari & Checklist",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Untuk langsung mempraktikkan ${topic}, mulai hari ini dengan membuat satu brief lengkap, kunci hook terbaik besok, dan lakukan evaluasi hasil di akhir minggu.`,
      buildOnScreenText: () => "Bab 9 · Rencana Aksi 7 Hari",
      visualCue: "Timeline mingguan 7 hari yang ringkas dengan checklist siap pakai",
    },
    {
      label: "Ringkasan Utama & CTA Penutup",
      durationSeconds: 20,
      buildNarration: (topic) =>
        `Tiga hal yang wajib Anda ingat tentang ${topic}: mulai dari brief tajam, jaga struktur bab, dan validasi sebelum publikasi. Like, subscribe, dan tulis topik lanjutan di kolom komentar.`,
      buildOnScreenText: () => "Ringkasan · Subscribe & Komentar",
      visualCue: "End-screen YouTube Albet AI Studio dengan 3 poin rangkuman dan CTA",
    },
  ],
};

function slugifyTopic(topic: string): string {
  const slug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return slug || "produksi";
}

export function getExpectedSceneCount(durationSeconds: WorkerBriefDuration): number {
  return SCENE_BLUEPRINTS_BY_DURATION[durationSeconds].length;
}

export function formatBriefDurationLabel(durationSeconds: number): string {
  if (durationSeconds >= 180 && durationSeconds % 60 === 0) {
    return `${durationSeconds / 60} menit`;
  }
  return `${durationSeconds} detik`;
}

export function buildHookAlternatives(
  brief: WorkerBriefInput,
): readonly ScriptHookOption[] {
  const hookSeconds = SCENE_BLUEPRINTS_BY_DURATION[brief.durationSeconds][0].durationSeconds;
  const topic = brief.topic.trim();
  const durationPhrase = formatBriefDurationLabel(brief.durationSeconds);

  return [
    {
      id: "hook_1_pertanyaan",
      angle: "Pertanyaan langsung",
      text: `Masih bingung cara menjalankan ${topic} dalam ${durationPhrase} secara terstruktur dan efektif?`,
      estimatedSeconds: hookSeconds,
    },
    {
      id: "hook_2_kontras",
      angle: "Kontras masalah",
      text: `Jangan lanjutkan ${topic} sebelum tahu satu pola kerja yang sering bikin hasil meleset.`,
      estimatedSeconds: hookSeconds,
    },
    {
      id: "hook_3_manfaat",
      angle: "Janji hasil cepat",
      text: `Ini kerangka lengkap ${topic} (${durationPhrase}) bergaya ${TONE_LABELS[brief.tone].toLowerCase()} yang bisa langsung dipakai.`,
      estimatedSeconds: hookSeconds,
    },
  ];
}

function buildOutputRef(
  mode: ScriptArtifactMode,
  projectId: string,
  slug: string,
  isApproved: boolean,
): string {
  const scheme = mode === "AI" ? "ai" : "demo";
  return isApproved
    ? `${scheme}://script/${projectId}/${slug}-approved.md`
    : `${scheme}://script/${projectId}/${slug}-draft.md`;
}

function buildDeterministicDemoResult(
  input: ScriptwriterWorkerInput,
): ScriptwriterWorkerResult {
  const { task, brief, isApproved } = input;
  const slug = slugifyTopic(brief.topic);
  const outputRef = buildOutputRef("DEMO", task.projectId, slug, isApproved);

  const hooks = buildHookAlternatives(brief);
  const primaryHook = hooks[0];
  const blueprints = SCENE_BLUEPRINTS_BY_DURATION[brief.durationSeconds];
  const tonePrefix = TONE_PREFIX[brief.tone];

  const scenes: ScriptScene[] = blueprints.map((blueprint, index) => ({
    sceneNumber: index + 1,
    label: blueprint.label,
    durationSeconds: blueprint.durationSeconds,
    narration: blueprint.buildNarration(brief.topic.trim(), tonePrefix, primaryHook.text),
    onScreenText: blueprint.buildOnScreenText(brief.topic.trim(), index + 1),
    visualCue:
      brief.format === "text"
        ? `${blueprint.visualCue} (fokus tipografi teks layar)`
        : `${blueprint.visualCue} (sinkron ritme narasi suara)`,
  }));

  const totalDurationSeconds = scenes.reduce(
    (total, scene) => total + scene.durationSeconds,
    0,
  );

  const artifact: ScriptDraftArtifact = {
    mode: "DEMO",
    projectId: task.projectId,
    topic: brief.topic.trim(),
    durationSeconds: brief.durationSeconds,
    tone: brief.tone,
    format: brief.format,
    hooks,
    selectedHookId: primaryHook.id,
    scenes,
    totalDurationSeconds,
    approved: isApproved,
    outputRef,
  };

  if (!isApproved) {
    return {
      nextStatus: "waiting_user",
      stepLabel: `DEMO: 3 alternatif hook & draf ${scenes.length} scene siap ditinjau CEO`,
      outputRef,
      outputMessage: `DEMO: Scriptwriter menghasilkan 3 alternatif hook dan ${scenes.length} scene (${totalDurationSeconds}d, gaya ${TONE_LABELS[brief.tone]}).`,
      transitionMessage:
        "DEMO: Draf 3 alternatif hook & naskah scene siap. Menunggu persetujuan CEO sebelum lanjut ke editing.",
      artifact,
    };
  }

  return {
    nextStatus: "completed",
    stepLabel: `DEMO: Hook & ${scenes.length} scene naskah final disetujui CEO`,
    outputRef,
    outputMessage: `DEMO: Naskah final (${hooks.length} alternatif hook, ${scenes.length} scene, ${totalDurationSeconds}d) terkunci.`,
    transitionMessage:
      "DEMO: Scriptwriter mengunci naskah final yang telah disetujui CEO.",
    artifact,
  };
}

export async function runScriptwriterWorker(
  input: ScriptwriterWorkerInput,
): Promise<ScriptwriterWorkerResult> {
  const { task, brief, isApproved, existingScript, geminiOptions } = input;
  const slug = slugifyTopic(brief.topic);

  if (isApproved && existingScript) {
    const modePrefix = existingScript.mode;
    const outputRef = buildOutputRef(
      existingScript.mode,
      task.projectId,
      slug,
      true,
    );
    const approvedArtifact: ScriptDraftArtifact = {
      ...existingScript,
      approved: true,
      outputRef,
    };

    return {
      nextStatus: "completed",
      stepLabel: `${modePrefix}: Hook & ${approvedArtifact.scenes.length} scene naskah final disetujui CEO`,
      outputRef,
      outputMessage: `${modePrefix}: Naskah final (${approvedArtifact.hooks.length} alternatif hook, ${approvedArtifact.scenes.length} scene, ${approvedArtifact.totalDurationSeconds}d) terkunci setelah persetujuan CEO.`,
      transitionMessage: `${modePrefix}: Scriptwriter mengunci 3 alternatif hook dan naskah final yang disetujui CEO.`,
      artifact: approvedArtifact,
    };
  }

  const resolvedApiKey =
    geminiOptions?.apiKey?.trim() || getGeminiApiKey(geminiOptions?.storage);

  if (!resolvedApiKey) {
    return buildDeterministicDemoResult(input);
  }

  try {
    const aiResult = await generateScriptWithGemini(brief, {
      ...geminiOptions,
      apiKey: resolvedApiKey,
    });
    const outputRef = buildOutputRef("AI", task.projectId, slug, isApproved);
    const primaryHook = aiResult.hooks[0];

    const modelUsed = aiResult.modelUsed;
    const artifact: ScriptDraftArtifact = {
      mode: "AI",
      model: modelUsed,
      modelUsed,
      projectId: task.projectId,
      topic: brief.topic.trim(),
      durationSeconds: brief.durationSeconds,
      tone: brief.tone,
      format: brief.format,
      hooks: aiResult.hooks,
      selectedHookId: primaryHook.id,
      scenes: aiResult.scenes,
      totalDurationSeconds: aiResult.totalDurationSeconds,
      approved: isApproved,
      outputRef,
    };

    if (!isApproved) {
      return {
        nextStatus: "waiting_user",
        stepLabel: `AI: 3 alternatif hook & draf ${aiResult.scenes.length} scene (${modelUsed}) siap ditinjau CEO`,
        outputRef,
        outputMessage: `AI (${modelUsed}): Scriptwriter menghasilkan 3 alternatif hook dan ${aiResult.scenes.length} scene (${aiResult.totalDurationSeconds}d, gaya ${TONE_LABELS[brief.tone]}).`,
        transitionMessage:
          `AI (${modelUsed}): Draf 3 alternatif hook & naskah scene dari Gemini siap. Menunggu persetujuan CEO sebelum lanjut ke editing.`,
        artifact,
      };
    }

    return {
      nextStatus: "completed",
      stepLabel: `AI: Hook & ${aiResult.scenes.length} scene naskah final (${modelUsed}) disetujui CEO`,
      outputRef,
      outputMessage: `AI (${modelUsed}): Naskah final (${aiResult.hooks.length} alternatif hook, ${aiResult.scenes.length} scene, ${aiResult.totalDurationSeconds}d) terkunci.`,
      transitionMessage:
        `AI (${modelUsed}): Scriptwriter mengunci naskah final dari Gemini yang telah disetujui CEO.`,
      artifact,
    };
  } catch (error) {
    const taskError = toGeminiTaskError(error, resolvedApiKey);
    return {
      nextStatus: "failed",
      stepLabel: `AI: Gagal menyusun naskah (${taskError.code})`,
      transitionMessage: `AI: Scriptwriter gagal menghasilkan naskah via Gemini API — ${taskError.message}`,
      error: taskError,
    };
  }
}
