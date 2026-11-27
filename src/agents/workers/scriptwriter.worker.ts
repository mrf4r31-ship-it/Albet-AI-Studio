import type { WorkTask } from "../agent-types.ts";

export type WorkerBriefDuration = 15 | 30 | 45 | 60;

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

export interface ScriptDraftArtifact {
  mode: "DEMO";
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
}

export interface ScriptwriterWorkerResult {
  nextStatus: "waiting_user" | "completed";
  stepLabel: string;
  outputRef: string;
  outputMessage: string;
  transitionMessage: string;
  artifact: ScriptDraftArtifact;
}

// TODO: connect to Albet AI Studio v5.0 (ai/director-client.ts)
export interface ScriptwriterV5Adapter {
  generateScript(input: ScriptwriterWorkerInput): ScriptDraftArtifact;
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

export function buildHookAlternatives(
  brief: WorkerBriefInput,
): readonly ScriptHookOption[] {
  const hookSeconds = SCENE_BLUEPRINTS_BY_DURATION[brief.durationSeconds][0].durationSeconds;
  const topic = brief.topic.trim();

  return [
    {
      id: "hook_1_pertanyaan",
      angle: "Pertanyaan langsung",
      text: `Masih bingung cara menjalankan ${topic} dalam ${brief.durationSeconds} detik secara efektif?`,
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
      text: `Ini kerangka ringkas ${topic} bergaya ${TONE_LABELS[brief.tone].toLowerCase()} yang bisa langsung dipakai.`,
      estimatedSeconds: hookSeconds,
    },
  ];
}

export function runScriptwriterWorker(
  input: ScriptwriterWorkerInput,
): ScriptwriterWorkerResult {
  const { task, brief, isApproved, existingScript } = input;
  const slug = slugifyTopic(brief.topic);
  const outputRef = isApproved
    ? `demo://script/${task.projectId}/${slug}-approved.md`
    : `demo://script/${task.projectId}/${slug}-draft.md`;

  if (isApproved && existingScript) {
    const approvedArtifact: ScriptDraftArtifact = {
      ...existingScript,
      approved: true,
      outputRef,
    };

    return {
      nextStatus: "completed",
      stepLabel: `DEMO: Hook & ${approvedArtifact.scenes.length} scene naskah final disetujui CEO`,
      outputRef,
      outputMessage: `DEMO: Naskah final (${approvedArtifact.hooks.length} alternatif hook, ${approvedArtifact.scenes.length} scene, ${approvedArtifact.totalDurationSeconds}d) terkunci setelah persetujuan CEO.`,
      transitionMessage:
        "DEMO: Scriptwriter mengunci 3 alternatif hook dan naskah final yang disetujui CEO.",
      artifact: approvedArtifact,
    };
  }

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
