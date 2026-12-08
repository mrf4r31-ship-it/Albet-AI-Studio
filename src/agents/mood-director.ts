import type { FoleySfxType } from "./cinematic-types.ts";
import type {
  CameraMotionPreset,
  MotionOverlayPreset,
  TextAnimationPreset,
  TransitionOutPreset,
} from "./workers/animator.worker.ts";
import type {
  ScriptScene,
  WorkerBriefFormat,
  WorkerBriefTone,
} from "./workers/scriptwriter.worker.ts";
import { resolveSceneVoiceEmotion } from "./voice-emotion.ts";

export const SCENE_MOOD_VALUES = [
  "hook_shock",
  "insight_data",
  "story_emotional",
  "solution_action",
] as const;
export type SceneMood = (typeof SCENE_MOOD_VALUES)[number];

export const ENERGY_LEVEL_VALUES = ["low", "medium", "high"] as const;
export type EnergyLevel = (typeof ENERGY_LEVEL_VALUES)[number];

export type MoodAccentIcon =
  | "warning_exclamation"
  | "insight_spark"
  | "check_arrow_up"
  | "none";

export type MoodCalloutStyle =
  | "warning_badge"
  | "keyword_callout_card"
  | "ambient_motion_layer"
  | "highlighter_badge";

export interface MoodMotionGraphicsSpec {
  mood: SceneMood;
  energy: EnergyLevel;
  calloutStyle: MoodCalloutStyle;
  accentIcon: MoodAccentIcon;
  accentPrimary: string;
  accentSecondary: string;
  /** Kata kunci / angka yang disorot pada Keyword Callout Card atau Stabilo Highlight */
  calloutText: string;
  /** Garis bawah beranimasi untuk mood insight_data */
  animatedUnderline: boolean;
  /** Stabilo highlight pada poin utama untuk solution_action */
  highlighterMark: boolean;
  /** Partikel cahaya melayang pelan + vignette gelap untuk story_emotional */
  ambientParticles: boolean;
  ambientDarkVignette: boolean;
  /** Hindari pop-up mendadak saat story_emotional */
  avoidSuddenPopup: boolean;
  /** Micro camera shake halus untuk hook_shock */
  cameraShake: boolean;
}

export interface SceneMoodMeta {
  id: SceneMood;
  label: string;
  shortLabel: string;
  badgeText: string;
  defaultEnergy: EnergyLevel;
  transitionDurationSec: number;
  accentPrimary: string;
  accentSecondary: string;
  description: string;
}

export const SCENE_MOOD_META: Record<SceneMood, SceneMoodMeta> = {
  hook_shock: {
    id: "hook_shock",
    label: "Hook / Shock (Tegang & Kejutan)",
    shortLabel: "Hook / Shock",
    badgeText: "HOOK · SHOCK",
    defaultEnergy: "high",
    transitionDurationSec: 0.2,
    accentPrimary: "#FACC15",
    accentSecondary: "#EF4444",
    description:
      "Kalimat pembuka tajam, fakta mengejutkan, bahaya, atau masalah krusial. Transisi cepat 0.2d (zoom_punch / micro_glitch) + aksen warning kuning-merah.",
  },
  insight_data: {
    id: "insight_data",
    label: "Insight / Data (Logis & Fakta)",
    shortLabel: "Insight / Data",
    badgeText: "INSIGHT · DATA",
    defaultEnergy: "medium",
    transitionDurationSec: 0.35,
    accentPrimary: "#00E5FF",
    accentSecondary: "#3B82F6",
    description:
      "Penjelasan logis, tips, angka, perbandingan, atau langkah terstruktur. Transisi 0.35d (whip_pan / diagonal_wipe) + Keyword Callout Card cyan-biru.",
  },
  story_emotional: {
    id: "story_emotional",
    label: "Story / Emosional (Refleksi & Tenang)",
    shortLabel: "Story / Emosional",
    badgeText: "STORY · EMOTIONAL",
    defaultEnergy: "low",
    transitionDurationSec: 0.6,
    accentPrimary: "#C4B5FD",
    accentSecondary: "#FDE68A",
    description:
      "Cerita, analogi, refleksi, atau penutup mendalam. Transisi lembut 0.6d (light_flash / crossfade) + Slow Ken Burns & Ambient Motion Layer.",
  },
  solution_action: {
    id: "solution_action",
    label: "Solution / Action (Solusi & CTA)",
    shortLabel: "Solution / Action",
    badgeText: "SOLUTION · ACTION",
    defaultEnergy: "high",
    transitionDurationSec: 0.32,
    accentPrimary: "#14B8A6",
    accentSecondary: "#38BDF8",
    description:
      "Solusi, trik jitu, pencapaian, atau ajakan bertindak (CTA). Transisi cerah (diagonal_wipe / slide_up) + ikon ceklis/panah naik & highlight stabilo.",
  },
};

export const SCENE_MOOD_OPTIONS: readonly SceneMoodMeta[] = [
  SCENE_MOOD_META.hook_shock,
  SCENE_MOOD_META.insight_data,
  SCENE_MOOD_META.story_emotional,
  SCENE_MOOD_META.solution_action,
];

export const ENERGY_LEVEL_LABELS: Record<EnergyLevel, string> = {
  low: "Rendah",
  medium: "Sedang",
  high: "Tinggi",
};

const SCENE_MOOD_SET = new Set<string>(SCENE_MOOD_VALUES);
const ENERGY_LEVEL_SET = new Set<string>(ENERGY_LEVEL_VALUES);

export function isValidSceneMood(value: unknown): value is SceneMood {
  return typeof value === "string" && SCENE_MOOD_SET.has(value);
}

export function isValidEnergyLevel(value: unknown): value is EnergyLevel {
  return typeof value === "string" && ENERGY_LEVEL_SET.has(value);
}

export function getSceneMoodMeta(mood: SceneMood): SceneMoodMeta {
  return SCENE_MOOD_META[mood];
}

export function getEnergyLevelLabel(energy: EnergyLevel): string {
  return ENERGY_LEVEL_LABELS[energy];
}

// Kata kunci klasifikasi konteks Bahasa Indonesia & Inggris
const HOOK_SHOCK_REGEX =
  /\b(bahaya|awas|peringatan|warning|jebakan|kesalahan\s+fatal|salah\s+besar|gagal|hancur|rugi|bocor|krisis|terancam|jangan\s+pernah|stop\s+lakukan|fakta\s+mengejutkan|mengejutkan|shock|kaget|parah|fatal|mencekam|horor|misteri|teror|kontras|masalah\s+krusial|hambatan\s+terbesar|plot\s*twist|ludes|bangkrut|jebakan)\b/i;

const INSIGHT_DATA_REGEX =
  /\b(data|angka|persen|statistik|riset|studi\s+kasus|perbandingan|dibanding|vs|langkah|tahap|pilar|tips|strategi|kerangka|metrik|diagram|grafik|sistem|struktur|checklist|alur|pola|fakta|alasan|mengapa|kenapa|bagaimana|cara\s+kerja|poin\s+utama|bab\s+\d+|bagian\s+\d+|analisis|rumus|metode)\b/i;

const STORY_EMOTIONAL_REGEX =
  /\b(bayangkan|kisah|cerita|analogi|refleksi|renungkan|pernahkah|pernah\s+nggak|ingatkah|suatu\s+hari|malam\s+itu|perjalanan|pengalaman|perasaan|hati|tenang|damai|sunyi|rindu|haru|pesan\s+moral|makna\s+hidup|hidup\s+ini|sendiri|lelah|burnout|overthinking|kesimpulan\s+mendalam|pelajaran\s+berharga)\b/i;

const SOLUTION_ACTION_REGEX =
  /\b(solusi|trik\s+jitu|kunci\s+utama|kunci\s+sukses|berhasil|pencapaian|terbukti|hasil\s+nyata|mulai\s+sekarang|mulai\s+hari\s+ini|terapkan|praktikkan|coba\s+sekarang|simpan|bagikan|subscribe|komentar|ikuti|follow|klik|cta|rencana\s+aksi|langkah\s+pertama|berubah|hemat|cuan|menang|sukses|tuntas|siap\s+jalan)\b/i;

const NUMBER_DATA_REGEX = /\b\d+(?:[.,]\d+)?\s*(?:%|persen|x|kali|juta|ribu|miliar|menit|detik|hari|jam|tahun|langkah|tahap|pilar|cara)\b/i;

export interface MoodClassificationInput {
  sceneNumber: number;
  label: string;
  narration: string;
  onScreenText: string;
  visualCue?: string;
  voiceEmotion?: ScriptScene["voiceEmotion"];
  scene_mood?: SceneMood;
  energy_level?: EnergyLevel;
}

export interface SceneMoodClassification {
  scene_mood: SceneMood;
  energy_level: EnergyLevel;
  confidenceReason: string;
}

/**
 * Mengklasifikasikan mood/tema dan energy_level secara otomatis per scene
 * berdasarkan teks narasi, label, onScreenText, posisi kurva dinamika, dan tone.
 * Jika scene sudah memiliki `scene_mood` / `energy_level` eksplisit (hasil LLM atau override user),
 * nilai tersebut dihormati.
 */
export function classifySceneMood(
  scene: MoodClassificationInput,
  sceneIndex: number,
  totalScenes: number,
  options: {
    tone?: WorkerBriefTone;
    respectExplicit?: boolean;
  } = {},
): SceneMoodClassification {
  const respectExplicit = options.respectExplicit !== false;
  const tone = options.tone ?? "edukatif";
  const isFirst = sceneIndex === 0;
  const isLast = totalScenes > 1 && sceneIndex === totalScenes - 1;

  if (respectExplicit && isValidSceneMood(scene.scene_mood)) {
    const explicitEnergy = isValidEnergyLevel(scene.energy_level)
      ? scene.energy_level
      : resolveDefaultEnergyForMood(scene.scene_mood, sceneIndex, totalScenes);
    return {
      scene_mood: scene.scene_mood,
      energy_level: explicitEnergy,
      confidenceReason: "Menggunakan klasifikasi mood eksplisit scene.",
    };
  }

  const labelText = (scene.label || "").toLowerCase();
  const narrationText = (scene.narration || "").toLowerCase();
  const screenText = (scene.onScreenText || "").toLowerCase();
  const combined = `${labelText} ${screenText} ${narrationText} ${(scene.visualCue || "").toLowerCase()}`;
  const emotion = resolveSceneVoiceEmotion(
    {
      label: scene.label,
      narration: scene.narration,
      onScreenText: scene.onScreenText,
      voiceEmotion: scene.voiceEmotion,
    },
    tone,
  );

  // Hitung skor tiap mood secara kontekstual (tidak pernah acak)
  const scores: Record<SceneMood, number> = {
    hook_shock: 0,
    insight_data: 0,
    story_emotional: 0,
    solution_action: 0,
  };

  // 1. Kurva dinamika posisi scene
  if (isFirst) {
    scores.hook_shock += 4.5;
  }
  if (isLast) {
    if (
      /\b(cta|simpan|komentar|subscribe|ikuti|terapkan|mulai|aksi|bagikan)\b/i.test(
        combined,
      )
    ) {
      scores.solution_action += 4.0;
    } else if (
      tone === "storytelling" ||
      emotion === "empathetic" ||
      STORY_EMOTIONAL_REGEX.test(combined)
    ) {
      scores.story_emotional += 4.2;
    } else {
      scores.solution_action += 3.0;
    }
  }

  // 2. Pencocokan pola semantik & angka
  if (HOOK_SHOCK_REGEX.test(combined)) {
    scores.hook_shock += 3.6;
  }
  if (/[!?]{2,}|!\s*$/.test(scene.onScreenText || "")) {
    scores.hook_shock += 1.0;
  }
  if (/\b(masalah|hambatan|kesalahan|jebakan|akar\s+masalah)\b/i.test(labelText)) {
    scores.hook_shock += 2.6;
  }

  if (INSIGHT_DATA_REGEX.test(combined)) {
    scores.insight_data += 3.4;
  }
  if (NUMBER_DATA_REGEX.test(combined)) {
    scores.insight_data += 2.4;
  }
  if (/\b(pilar|langkah|bab|poin|data|bukti|fakta|studi\s+kasus|checklist)\b/i.test(labelText)) {
    scores.insight_data += 2.2;
  }

  if (STORY_EMOTIONAL_REGEX.test(combined)) {
    scores.story_emotional += 3.6;
  }
  if (tone === "storytelling") {
    scores.story_emotional += isFirst ? 0.4 : 2.1;
  }
  if (emotion === "empathetic") {
    scores.story_emotional += 2.0;
  }

  if (SOLUTION_ACTION_REGEX.test(combined)) {
    scores.solution_action += 3.5;
  }
  if (/\b(solusi|inti\s+solusi|cta|penutup|aksi|trik|kunci|hasil)\b/i.test(labelText)) {
    scores.solution_action += 2.5;
  }

  // 3. Pengaruh emosi suara
  if (emotion === "curious" && isFirst) {
    scores.hook_shock += 1.5;
  } else if (emotion === "authoritative") {
    scores.insight_data += 1.1;
  } else if (emotion === "enthusiastic") {
    scores.solution_action += 1.3;
  }

  // Pilih mood dengan skor tertinggi secara deterministik
  let bestMood: SceneMood = isFirst
    ? "hook_shock"
    : isLast
      ? "solution_action"
      : "insight_data";
  let bestScore = scores[bestMood];

  for (const candidate of SCENE_MOOD_VALUES) {
    if (scores[candidate] > bestScore) {
      bestScore = scores[candidate];
      bestMood = candidate;
    }
  }

  // Fallback jika semua skor sangat rendah di tengah video
  if (bestScore < 1.0 && !isFirst && !isLast) {
    if (tone === "storytelling" || tone === "santai") {
      bestMood = "story_emotional";
    } else if (tone === "energik") {
      bestMood = "solution_action";
    } else {
      bestMood = "insight_data";
    }
  }

  const energy =
    respectExplicit && isValidEnergyLevel(scene.energy_level)
      ? scene.energy_level
      : resolveDefaultEnergyForMood(bestMood, sceneIndex, totalScenes, combined);

  const reasonMap: Record<SceneMood, string> = {
    hook_shock: isFirst
      ? "Scene 1 (Intro/Hook) dikunci berenergi tinggi untuk menghentikan scroll."
      : "Terdeteksi konflik/peringatan/fakta mengejutkan dalam narasi.",
    insight_data:
      "Narasi memuat struktur logis, angka, langkah, atau perbandingan informatif.",
    story_emotional:
      "Narasi bernuansa cerita, analogi, atau refleksi emosional yang tenang.",
    solution_action: isLast
      ? "Scene penutup/CTA mendorong aksi nyata dengan resolusi tuntas."
      : "Narasi menyampaikan solusi konkret, trik jitu, atau pencapaian.",
  };

  return {
    scene_mood: bestMood,
    energy_level: energy,
    confidenceReason: reasonMap[bestMood],
  };
}

/**
 * Menentukan energy_level mengikuti mood & kurva dinamika video:
 * - Scene 1 (Intro/Hook) SELALU berenergi tinggi (`high`)
 * - Bagian tengah bervariasi mengikuti mood narasi (`low` | `medium` | `high`)
 * - Penutup elegan mengikuti bobot emosional/CTA
 */
export function resolveDefaultEnergyForMood(
  mood: SceneMood,
  sceneIndex: number,
  totalScenes: number,
  combinedText = "",
): EnergyLevel {
  if (sceneIndex === 0) {
    return "high";
  }
  const isLast = totalScenes > 1 && sceneIndex === totalScenes - 1;
  switch (mood) {
    case "hook_shock":
      return "high";
    case "insight_data":
      return "medium";
    case "story_emotional":
      return "low";
    case "solution_action":
      if (isLast && /\b(refleksi|tenang|renungkan)\b/i.test(combinedText)) {
        return "medium";
      }
      return isLast || /\b(sekarang|langsung|terapkan|mulai|berhasil|cuan|menang)\b/i.test(combinedText)
        ? "high"
        : "medium";
  }
}

/**
 * Mengekstrak kata kunci / angka paling kontras dari narasi atau onScreenText
 * untuk ditampilkan di Keyword Callout Card (insight_data) atau Highlighter Badge (solution_action).
 */
export function extractMoodCalloutKeyword(
  scene: Pick<ScriptScene, "narration" | "onScreenText" | "label">,
  mood: SceneMood,
): string {
  const narration = (scene.narration || "").trim();
  const onScreen = (scene.onScreenText || "").trim();

  if (mood === "story_emotional") {
    return "";
  }

  // 1. Prioritaskan angka/persentase/metrik kontras untuk insight_data
  if (mood === "insight_data") {
    const numMatch = `${onScreen} ${narration}`.match(
      /\b\d+(?:[.,]\d+)?\s*(?:%|persen|x|kali|juta|ribu|miliar|menit|detik|hari|tahap|pilar|langkah|cara)\b/i,
    );
    if (numMatch?.[0]) {
      return numMatch[0].trim().toUpperCase().slice(0, 22);
    }
  }

  // 2. Gunakan frasa pendek dari onScreenText (maks 3 kata) agar selalu tajam & hemat ruang Safe Zone
  const cleanedScreen = onScreen
    .replace(/^(hook|bab\s*\d+|bagian\s*\d+|pilar\s*\d+)\s*[:·\-–—]\s*/i, "")
    .replace(/[^\p{L}\p{N}\s%+/#-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleanedScreen) {
    const words = cleanedScreen.split(" ").filter(Boolean);
    if (words.length >= 1) {
      return words.slice(0, 3).join(" ").slice(0, 24);
    }
  }

  // 3. Fallback kata penting dari narasi
  const stopWords = new Set([
    "yang",
    "dan",
    "di",
    "ke",
    "dari",
    "untuk",
    "pada",
    "dengan",
    "adalah",
    "ini",
    "itu",
    "atau",
    "jika",
    "kalau",
    "akan",
    "bisa",
    "agar",
    "tidak",
    "dalam",
    "saat",
    "ketika",
    "kamu",
    "anda",
    "kita",
  ]);
  const narrWords = narration
    .replace(/[^\p{L}\p{N}\s%]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stopWords.has(w.toLowerCase()));

  if (narrWords.length > 0) {
    return narrWords.slice(0, 2).join(" ").slice(0, 22);
  }

  switch (mood) {
    case "hook_shock":
      return "PERHATIAN!";
    case "insight_data":
      return "POIN KUNCI";
    case "solution_action":
      return "AKSI NYATA";
  }
}

export function buildMoodMotionGraphicsSpec(
  scene: Pick<ScriptScene, "narration" | "onScreenText" | "label">,
  mood: SceneMood,
  energy: EnergyLevel,
): MoodMotionGraphicsSpec {
  const meta = SCENE_MOOD_META[mood];
  const calloutText = extractMoodCalloutKeyword(scene, mood);

  switch (mood) {
    case "hook_shock":
      return {
        mood,
        energy,
        calloutStyle: "warning_badge",
        accentIcon: "warning_exclamation",
        accentPrimary: meta.accentPrimary,
        accentSecondary: meta.accentSecondary,
        calloutText: calloutText || "PERHATIAN!",
        animatedUnderline: false,
        highlighterMark: false,
        ambientParticles: false,
        ambientDarkVignette: false,
        avoidSuddenPopup: false,
        cameraShake: true,
      };
    case "insight_data":
      return {
        mood,
        energy,
        calloutStyle: "keyword_callout_card",
        accentIcon: "insight_spark",
        accentPrimary: meta.accentPrimary,
        accentSecondary: meta.accentSecondary,
        calloutText: calloutText || "INSIGHT DATA",
        animatedUnderline: true,
        highlighterMark: false,
        ambientParticles: false,
        ambientDarkVignette: false,
        avoidSuddenPopup: false,
        cameraShake: false,
      };
    case "story_emotional":
      return {
        mood,
        energy,
        calloutStyle: "ambient_motion_layer",
        accentIcon: "none",
        accentPrimary: meta.accentPrimary,
        accentSecondary: meta.accentSecondary,
        calloutText: "",
        animatedUnderline: false,
        highlighterMark: false,
        ambientParticles: true,
        ambientDarkVignette: true,
        avoidSuddenPopup: true,
        cameraShake: false,
      };
    case "solution_action":
      return {
        mood,
        energy,
        calloutStyle: "highlighter_badge",
        accentIcon: "check_arrow_up",
        accentPrimary: meta.accentPrimary,
        accentSecondary: meta.accentSecondary,
        calloutText: calloutText || "SOLUSI JITU",
        animatedUnderline: false,
        highlighterMark: true,
        ambientParticles: false,
        ambientDarkVignette: false,
        avoidSuddenPopup: false,
        cameraShake: false,
      };
  }
}

export interface MoodDirectedMotionChoice {
  scene_mood: SceneMood;
  energy_level: EnergyLevel;
  cameraMotion: CameraMotionPreset;
  textAnimation: TextAnimationPreset;
  transitionOut: TransitionOutPreset;
  transitionDurationSec: number;
  motionOverlay: MotionOverlayPreset;
  recommendedSfx: FoleySfxType;
  moodGraphics: MoodMotionGraphicsSpec;
  rationale: string;
}

const MOOD_TRANSITION_POOLS: Record<SceneMood, readonly TransitionOutPreset[]> = {
  hook_shock: ["zoom_punch", "micro_glitch"],
  insight_data: ["whip_pan", "diagonal_wipe", "whip_pan_right"],
  story_emotional: ["light_flash", "crossfade"],
  solution_action: ["diagonal_wipe", "slide_up"],
};

const MOOD_CAMERA_POOLS: Record<SceneMood, readonly CameraMotionPreset[]> = {
  hook_shock: ["fast-zoom-shake", "pulse"],
  insight_data: ["pan-right", "pan-left", "ken-burns-in"],
  story_emotional: ["slow-ken-burns", "ken-burns-out"],
  solution_action: ["ken-burns-in", "pan-right", "ken-burns-out"],
};

export function getTransitionDurationForPreset(
  transition: TransitionOutPreset,
  mood?: SceneMood,
): number {
  switch (transition) {
    case "zoom_punch":
    case "micro_glitch":
      return 0.2;
    case "whip_pan":
    case "whip_pan_right":
      return 0.35;
    case "diagonal_wipe":
      return mood === "solution_action" ? 0.32 : 0.35;
    case "slide_up":
      return 0.32;
    case "light_flash":
    case "crossfade":
      return 0.6;
    case "flash-cut":
      return 0.22;
    case "slide-left":
    case "zoom-blur":
      return 0.38;
  }
}

/**
 * Memilih paket animasi, transisi, kamera, overlay, dan motion graphics yang selaras
 * dengan mood & energy_level scene sambil menerapkan Pacing Engine anti-repetisi dan kurva dinamika.
 */
export function resolveMoodDirectedMotion(input: {
  scene: MoodClassificationInput;
  sceneIndex: number;
  totalScenes: number;
  tone?: WorkerBriefTone;
  format?: WorkerBriefFormat;
  previous?: {
    scene_mood?: SceneMood;
    transitionOut?: TransitionOutPreset;
    cameraMotion?: CameraMotionPreset;
  };
  overrideMood?: SceneMood;
  overrideEnergy?: EnergyLevel;
}): MoodDirectedMotionChoice {
  const {
    scene,
    sceneIndex,
    totalScenes,
    tone = "edukatif",
    format = "voice",
    previous,
    overrideMood,
    overrideEnergy,
  } = input;

  const isFirst = sceneIndex === 0;
  const isLast = totalScenes > 1 && sceneIndex === totalScenes - 1;

  const classified = classifySceneMood(
    {
      ...scene,
      ...(overrideMood ? { scene_mood: overrideMood } : {}),
      ...(overrideEnergy ? { energy_level: overrideEnergy } : {}),
    },
    sceneIndex,
    totalScenes,
    { tone, respectExplicit: true },
  );

  const mood = classified.scene_mood;
  // Kurva dinamika: Scene 1 selalu berenergi tinggi kecuali user secara eksplisit memilih energy override.
  const energy: EnergyLevel =
    isFirst && !overrideEnergy ? "high" : classified.energy_level;

  const transitionPool = MOOD_TRANSITION_POOLS[mood];
  const cameraPool = MOOD_CAMERA_POOLS[mood];

  // Aturan Anti-Repetisi Transisi:
  // Jika scene sebelumnya memiliki mood atau transisi yang sama, WAJIB ganti jenis/arah transisi!
  let transitionOut: TransitionOutPreset;
  if (isLast) {
    // Scene penutup: transisi terasa tuntas & elegan
    transitionOut =
      previous?.transitionOut === "crossfade" ? "light_flash" : "crossfade";
  } else {
    let pickIdx = sceneIndex % transitionPool.length;
    transitionOut = transitionPool[pickIdx];
    if (
      previous?.transitionOut === transitionOut ||
      (previous?.scene_mood === mood && previous?.transitionOut === transitionOut)
    ) {
      const alt = transitionPool.find((item) => item !== previous.transitionOut);
      if (alt) {
        transitionOut = alt;
      }
    }
  }

  // Aturan Anti-Repetisi Kamera + Kurva Dinamika Penutup:
  let cameraMotion: CameraMotionPreset;
  if (isLast) {
    cameraMotion =
      mood === "story_emotional" ? "slow-ken-burns" : "ken-burns-out";
  } else if (isFirst && mood === "hook_shock") {
    cameraMotion = "fast-zoom-shake";
  } else {
    cameraMotion = cameraPool[sceneIndex % cameraPool.length];
    if (previous?.cameraMotion === cameraMotion) {
      const altCam = cameraPool.find((item) => item !== previous.cameraMotion);
      if (altCam) {
        cameraMotion = altCam;
      }
    }
  }

  // Pemetaan animasi teks, overlay, & SFX berdasarkan mood
  let textAnimation: TextAnimationPreset;
  let motionOverlay: MotionOverlayPreset;
  let recommendedSfx: FoleySfxType;

  switch (mood) {
    case "hook_shock":
      textAnimation = sceneIndex % 2 === 0 ? "pop-bounce" : "glitch-in";
      motionOverlay = "spotlight-glow";
      recommendedSfx = isFirst ? "riser_impact" : "sub_drop";
      break;
    case "insight_data":
      textAnimation =
        format === "text" || sceneIndex % 2 === 1 ? "typewriter" : "slide-up";
      motionOverlay = "tech-grid";
      recommendedSfx = "soft_pop";
      break;
    case "story_emotional":
      textAnimation = "fade-scale";
      motionOverlay = "floating-particles";
      recommendedSfx = isLast ? "sparkle_chime" : "none";
      break;
    case "solution_action":
      textAnimation = isLast ? "pop-bounce" : "slide-up";
      motionOverlay = "spotlight-glow";
      recommendedSfx = isLast ? "sparkle_chime" : "soft_pop";
      break;
  }

  const transitionDurationSec = getTransitionDurationForPreset(
    transitionOut,
    mood,
  );
  const moodGraphics = buildMoodMotionGraphicsSpec(scene, mood, energy);

  const moodMeta = SCENE_MOOD_META[mood];
  const antiRepeatNote =
    previous?.scene_mood === mood
      ? ` · variasi anti-repetisi (${transitionOut})`
      : "";
  const curveNote = isFirst
    ? " · energi tinggi pembuka"
    : isLast
      ? " · penutup elegan & tuntas"
      : "";

  return {
    scene_mood: mood,
    energy_level: energy,
    cameraMotion,
    textAnimation,
    transitionOut,
    transitionDurationSec,
    motionOverlay,
    recommendedSfx,
    moodGraphics,
    rationale: `${moodMeta.shortLabel} (Energi ${ENERGY_LEVEL_LABELS[energy]}): ${classified.confidenceReason}${antiRepeatNote}${curveNote}`,
  };
}
