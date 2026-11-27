import {
  isValidFoleySfxType,
  isValidSceneLayoutType,
  normalizeCinematicConfig,
  type CinematicProductionConfig,
  type FoleySfxType,
  type SceneLayoutType,
} from "./cinematic-types.ts";
import type { VoiceEmotion } from "./voice-emotion.ts";
import type {
  ScriptScene,
  VideoAspectRatio,
  WorkspaceMediaConfig,
} from "./workers/scriptwriter.worker.ts";

export interface AntiAiClicheRule {
  phrase: string;
  pattern: RegExp;
  replacement: string;
}

/**
 * 28 klise naskah khas AI berbahasa Indonesia yang membuat video terasa kaku/robotik.
 */
export const BANNED_AI_CLICHES: readonly AntiAiClicheRule[] = [
  {
    phrase: "di era digital saat ini",
    pattern: /\bdi era digital(?: yang serba cepat)? saat ini\b,?/gi,
    replacement: "Sekarang,",
  },
  {
    phrase: "di era modern saat ini",
    pattern: /\bdi era modern(?: ini| saat ini)?\b,?/gi,
    replacement: "Sekarang,",
  },
  {
    phrase: "di zaman sekarang ini",
    pattern: /\bdi zaman sekarang ini\b,?/gi,
    replacement: "Sekarang,",
  },
  {
    phrase: "dalam dunia yang semakin berkembang",
    pattern: /\bdalam dunia yang semakin berkembang(?: pesat)?\b,?/gi,
    replacement: "Di kondisi sekarang,",
  },
  {
    phrase: "selamat datang kembali di channel",
    pattern: /\bselamat datang kembali di channel(?: kami| kita| ini)?\b[!,.]?/gi,
    replacement: "Langsung saja,",
  },
  {
    phrase: "pada kesempatan kali ini",
    pattern: /\bpada kesempatan(?: kali)? ini\b,?/gi,
    replacement: "Kali ini,",
  },
  {
    phrase: "pada video kali ini kita akan membahas",
    pattern: /\bpada video kali ini[,]? kita akan membahas\b/gi,
    replacement: "Kita bedah langsung",
  },
  {
    phrase: "tanpa berlama-lama lagi",
    pattern: /\btanpa berlama[-\s]lama lagi\b,?/gi,
    replacement: "Langsung masuk,",
  },
  {
    phrase: "tidak dapat dipungkiri",
    pattern: /\btidak dapat dipungkiri(?: bahwa)?\b/gi,
    replacement: "Faktanya,",
  },
  {
    phrase: "tak dapat dipungkiri",
    pattern: /\btak dapat dipungkiri(?: bahwa)?\b/gi,
    replacement: "Faktanya,",
  },
  {
    phrase: "bukan rahasia lagi",
    pattern: /\bbukan rahasia lagi(?: bahwa)?\b,?/gi,
    replacement: "Jelas banget,",
  },
  {
    phrase: "seperti yang kita ketahui bersama",
    pattern: /\bseperti yang kita ketahui(?: bersama)?\b,?/gi,
    replacement: "Kamu pasti sering lihat,",
  },
  {
    phrase: "mari kita simak bersama",
    pattern: /\bmari kita simak(?: bersama| selengkapnya)?\b[!,.]?/gi,
    replacement: "Lihat polanya:",
  },
  {
    phrase: "mari kita telusuri lebih dalam",
    pattern: /\bmari kita telusuri lebih dalam\b[!,.]?/gi,
    replacement: "Ini bagian pentingnya:",
  },
  {
    phrase: "hal ini sangat penting untuk diperhatikan",
    pattern: /\bhal ini sangat penting untuk diperhatikan\b,?/gi,
    replacement: "Bagian ini krusial",
  },
  {
    phrase: "sangatlah penting bagi kita untuk",
    pattern: /\bsangatlah penting bagi kita untuk\b/gi,
    replacement: "Wajib buat kamu",
  },
  {
    phrase: "secara keseluruhan dapat disimpulkan",
    pattern: /\bsecara keseluruhan[,]? dapat disimpulkan(?: bahwa)?\b/gi,
    replacement: "Intinya,",
  },
  {
    phrase: "kesimpulannya adalah",
    pattern: /\bkesimpulannya adalah\b,?/gi,
    replacement: "Singkatnya,",
  },
  {
    phrase: "nah, itulah tadi",
    pattern: /\bnah,?\s+itulah tadi\b/gi,
    replacement: "Itu dia",
  },
  {
    phrase: "semoga bermanfaat bagi kita semua",
    pattern: /\bsemoga bermanfaat bagi kita semua\b[!,.]?/gi,
    replacement: "Coba terapkan hari ini.",
  },
  {
    phrase: "perlu diketahui bahwa",
    pattern: /\bperlu diketahui bahwa\b/gi,
    replacement: "Ingat,",
  },
  {
    phrase: "oleh karena itu marilah kita",
    pattern: /\boleh karena itu[,]?\s+marilah kita\b/gi,
    replacement: "Makanya, mulai",
  },
  {
    phrase: "tidak hanya itu saja",
    pattern: /\btidak hanya itu saja\b,?/gi,
    replacement: "Belum selesai,",
  },
  {
    phrase: "selain itu juga penting",
    pattern: /\bselain itu[,]?\s+juga penting\b/gi,
    replacement: "Ditambah lagi,",
  },
  {
    phrase: "menjadi kunci utama kesuksesan",
    pattern: /\bmenjadi kunci utama kesuksesan\b/gi,
    replacement: "jadi pembeda utama",
  },
  {
    phrase: "berikut adalah beberapa tips",
    pattern: /\bberikut adalah beberapa tips\b/gi,
    replacement: "Ini langkah langsungnya",
  },
  {
    phrase: "pernahkah anda bertanya-tanya",
    pattern: /\bpernahkah anda bertanya[-\s]tanya\b/gi,
    replacement: "Pernah kepikiran nggak",
  },
  {
    phrase: "jangan lupa untuk like comment dan subscribe",
    pattern: /\bjangan lupa untuk like[,]?\s*comment[,]?\s*dan subscribe\b/gi,
    replacement: "Simpan & ikuti untuk bahasan berikutnya",
  },
] as const;

export function detectAiCliches(text: string): string[] {
  const found: string[] = [];
  for (const rule of BANNED_AI_CLICHES) {
    rule.pattern.lastIndex = 0;
    if (rule.pattern.test(text)) {
      found.push(rule.phrase);
    }
  }
  return found;
}

export function sanitizeAntiAiText(text: string): {
  sanitized: string;
  removedCliches: string[];
  changed: boolean;
} {
  let working = text;
  const removedCliches: string[] = [];

  for (const rule of BANNED_AI_CLICHES) {
    rule.pattern.lastIndex = 0;
    if (rule.pattern.test(working)) {
      removedCliches.push(rule.phrase);
      rule.pattern.lastIndex = 0;
      working = working.replace(rule.pattern, rule.replacement);
    }
  }

  // Rapikan spasi ganda, tanda baca bertumpuk, dan kapitalisasi awal kalimat
  working = working
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/([,.;!?])\1+/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (working.length > 0) {
    working = working.charAt(0).toUpperCase() + working.slice(1);
  }

  return {
    sanitized: working,
    removedCliches,
    changed: removedCliches.length > 0 && working !== text,
  };
}

const SPOKEN_PHONETIC_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bAI\b/g, "A I"],
  [/\bCTA\b/g, "ajakan aksi"],
  [/\bUI\/UX\b/gi, "U I dan U X"],
  [/\bSEO\b/g, "S E O"],
  [/\bVPN\b/g, "V P N"],
  [/\bWi-?Fi\b/gi, "Waifai"],
  [/\bYouTube\b/gi, "Yutub"],
  [/\bTikTok\b/gi, "Tik-Tok"],
  [/\bworkflow\b/gi, "alur kerja"],
  [/\bfeedback\b/gi, "masukan"],
];

/**
 * Mengubah teks narasi tertulis menjadi versi lisan yang lebih natural untuk TTS
 * (mengurangi kesan kaku/robotik saat dibacakan).
 */
export function toSpokenTtsText(
  narration: string,
  emotion?: VoiceEmotion,
): string {
  const { sanitized } = sanitizeAntiAiText(narration);
  let spoken = sanitized;

  for (const [pattern, replacement] of SPOKEN_PHONETIC_REPLACEMENTS) {
    spoken = spoken.replace(pattern, replacement);
  }

  // Sisipkan jeda napas halus di sekitar tanda pisah panjang (—) atau titik dua (:)
  spoken = spoken.replace(/\s*—\s*/g, "... ").replace(/\s*:\s*/g, ": ");

  if (emotion === "curious" && !/[?!]$/.test(spoken) && spoken.length < 95) {
    spoken = `${spoken}?`;
  }

  return spoken.replace(/\s{2,}/g, " ").trim();
}

export function extractInfographicPoints(
  scene: Pick<ScriptScene, "narration" | "onScreenText" | "slidePoints">,
): string[] {
  if (Array.isArray(scene.slidePoints) && scene.slidePoints.length > 0) {
    return scene.slidePoints
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 4);
  }

  const cleaned = scene.narration.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return scene.onScreenText.trim() ? [scene.onScreenText.trim()] : [];
  }

  // Prioritas 1: pola daftar setelah titik dua (misal: "tentukan target, eksekusi terarah, lalu evaluasi cepat")
  const colonIdx = cleaned.indexOf(":");
  const listSource =
    colonIdx !== -1 && cleaned.length - colonIdx > 14
      ? cleaned.slice(colonIdx + 1)
      : cleaned;

  const rawSegments = listSource
    .split(/(?:[.;!?]\s+|,\s+(?:lalu|dan|serta|kemudian)\s+|,\s+)/i)
    .map((part) =>
      part
        .replace(/^(?:pertama|kedua|ketiga|keempat|lalu|dan|serta|kemudian)\s+/i, "")
        .replace(/[.!?]+$/, "")
        .trim(),
    )
    .filter((part) => part.length >= 6);

  const unique: string[] = [];
  for (const seg of rawSegments) {
    const capitalized = seg.charAt(0).toUpperCase() + seg.slice(1);
    const trimmed =
      capitalized.length > 68 ? `${capitalized.slice(0, 65).trimEnd()}…` : capitalized;
    if (!unique.includes(trimmed)) {
      unique.push(trimmed);
    }
    if (unique.length >= 4) {
      break;
    }
  }

  if (unique.length >= 2) {
    return unique;
  }

  // Fallback: pecah kalimat menjadi 2-3 kartu ringkas
  const words = cleaned.split(" ");
  if (words.length <= 8) {
    return [cleaned];
  }
  const chunkCount = words.length > 18 ? 3 : 2;
  const perChunk = Math.ceil(words.length / chunkCount);
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += perChunk) {
    const slice = words.slice(i, i + perChunk).join(" ").trim();
    if (slice) {
      chunks.push(slice.charAt(0).toUpperCase() + slice.slice(1));
    }
  }
  return chunks.slice(0, 4);
}

export function resolveSceneLayoutType(
  scene: Pick<ScriptScene, "label" | "narration" | "layoutType" | "slidePoints">,
  sceneIndex: number,
  totalScenes: number,
  aspectRatio: VideoAspectRatio = "9:16",
): SceneLayoutType {
  if (isValidSceneLayoutType(scene.layoutType)) {
    return scene.layoutType;
  }
  if (Array.isArray(scene.slidePoints) && scene.slidePoints.length >= 2) {
    return "infographic_slide";
  }

  const labelLower = scene.label.toLowerCase();
  if (
    sceneIndex > 0 &&
    sceneIndex < totalScenes - 1 &&
    (/\b(bab\s*\d|peta|roadmap|chapter)\b/i.test(labelLower) &&
      aspectRatio === "16:9")
  ) {
    return "chapter_bumper";
  }
  if (
    /\b(langkah|poin|pilar|checklist|tips|solusi|daftar|metrik|3\s+langkah)\b/i.test(
      labelLower,
    ) ||
    /:\s*[^,]+,\s*[^,]+/.test(scene.narration)
  ) {
    return "infographic_slide";
  }
  if (/\b(masalah|kesalahan|jebakan|bukti|studi kasus|catatan)\b/i.test(labelLower)) {
    return "notes_callout";
  }
  return "fullscreen";
}

export function resolveSceneFoleySfx(
  scene: Pick<ScriptScene, "label" | "sfxTrigger" | "layoutType" | "slidePoints" | "narration">,
  sceneIndex: number,
  totalScenes: number,
  aspectRatio: VideoAspectRatio = "9:16",
): FoleySfxType {
  if (isValidFoleySfxType(scene.sfxTrigger)) {
    return scene.sfxTrigger;
  }
  if (sceneIndex === 0) {
    return "sub_drop";
  }
  if (sceneIndex === totalScenes - 1) {
    return "tape_stop";
  }
  const layout = resolveSceneLayoutType(scene, sceneIndex, totalScenes, aspectRatio);
  if (layout === "infographic_slide") {
    return "soft_pop";
  }
  if (layout === "notes_callout") {
    return "marker_scribble";
  }
  if (layout === "chapter_bumper") {
    return "camera_shutter";
  }
  return "whoosh";
}

export function polishScenesAntiAi(scenes: readonly ScriptScene[]): {
  scenes: ScriptScene[];
  totalClichesFixed: number;
  affectedSceneNumbers: number[];
} {
  let totalClichesFixed = 0;
  const affectedSceneNumbers: number[] = [];

  const polished = scenes.map((scene) => {
    const nar = sanitizeAntiAiText(scene.narration);
    const ost = sanitizeAntiAiText(scene.onScreenText);
    const count = nar.removedCliches.length + ost.removedCliches.length;
    if (count > 0) {
      totalClichesFixed += count;
      affectedSceneNumbers.push(scene.sceneNumber);
      return {
        ...scene,
        narration: nar.sanitized || scene.narration,
        onScreenText: ost.sanitized || scene.onScreenText,
      };
    }
    return scene;
  });

  return { scenes: polished, totalClichesFixed, affectedSceneNumbers };
}

export interface HumanFeelReport {
  score: number;
  grade: "S" | "A" | "B" | "C";
  clicheCount: number;
  clichesFound: string[];
  strengths: string[];
  suggestions: string[];
}

export function calculateHumanFeelScore(input: {
  scenes: readonly ScriptScene[];
  mediaConfig: WorkspaceMediaConfig;
  readyAudioCount: number;
  cinematic?: Partial<CinematicProductionConfig>;
}): HumanFeelReport {
  const cinematic = normalizeCinematicConfig(
    input.cinematic ?? input.mediaConfig.cinematic,
  );
  const scenes = input.scenes;
  const clichesFoundSet = new Set<string>();
  let clicheCount = 0;

  for (const scene of scenes) {
    const found = [
      ...detectAiCliches(scene.narration),
      ...detectAiCliches(scene.onScreenText),
    ];
    clicheCount += found.length;
    for (const phrase of found) {
      clichesFoundSet.add(phrase);
    }
  }

  let score = 46;
  const strengths: string[] = [];
  const suggestions: string[] = [];

  // 1. Bahasa Bebas Klise AI (+14 / penalti hingga -18)
  if (clicheCount === 0) {
    score += 14;
    strengths.push("Naskah bebas klise AI");
  } else {
    score -= Math.min(18, clicheCount * 6);
    suggestions.push(
      `Hapus ${clicheCount} frasa klise AI agar gaya bicara terasa lebih manusiawi.`,
    );
  }

  // 2. Kualitas Audio Sinematik (+22 max)
  if (cinematic.studioVoiceEq) {
    score += 6;
    strengths.push("Studio Mic EQ aktif");
  } else {
    suggestions.push("Aktifkan Studio Voice EQ agar suara terdengar hangat & jernih.");
  }

  if (cinematic.foleySfxEnabled) {
    score += 5;
    strengths.push("6 Foley SFX transisi aktif");
  } else {
    suggestions.push("Aktifkan Foley SFX agar setiap potongan terasa hidup.");
  }

  if (cinematic.bgmPreset !== "none" && cinematic.bgmAutoDucking) {
    score += 5;
    strengths.push("BGM Auto-Ducking aktif");
  } else if (cinematic.bgmPreset !== "none") {
    score += 2;
    suggestions.push("Aktifkan BGM Auto-Ducking agar musik tidak menabrak suara.");
  }

  if (cinematic.jCutOverlapMs >= 80 || cinematic.roomToneEnabled) {
    score += 3;
  }

  if (scenes.length > 0 && input.readyAudioCount >= scenes.length) {
    score += 6;
    strengths.push("Seluruh scene punya trek audio penuh");
  } else if (input.readyAudioCount > 0) {
    score += 3;
    suggestions.push("Lengkapi audio seluruh scene agar warna suara konsisten.");
  } else {
    suggestions.push("Generate suara Gemini/Edge atau rekam suara untuk hasil maksimal.");
  }

  // 3. Visual Organik Anti-AI (+15 max)
  if (cinematic.handheldStrength >= 0.25 && cinematic.filmGrainStrength >= 0.15) {
    score += 6;
    strengths.push("Gerak Handheld + 35mm Film Grain");
  } else {
    suggestions.push("Aktifkan Handheld Drift & 35mm Grain agar visual tidak kaku.");
  }

  if (
    cinematic.subtitleStyle === "kinetic_marker" ||
    cinematic.subtitleStyle === "kinetic_glow"
  ) {
    score += 5;
    strengths.push("Kinetic Subtitle per kata");
  } else {
    score += 2;
  }

  const distinctLayouts = new Set(
    scenes.map((scene, idx) =>
      resolveSceneLayoutType(scene, idx, scenes.length, input.mediaConfig.aspectRatio),
    ),
  );
  if (distinctLayouts.size >= 2) {
    score += 4;
    strengths.push("Variasi layout visual anti-bosan");
  } else if (scenes.length >= 3) {
    suggestions.push("Variasikan layout (Infographic Slide / Notes Callout) antar scene.");
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const grade: HumanFeelReport["grade"] =
    clampedScore >= 90
      ? "S"
      : clampedScore >= 78
        ? "A"
        : clampedScore >= 62
          ? "B"
          : "C";

  return {
    score: clampedScore,
    grade,
    clicheCount,
    clichesFound: Array.from(clichesFoundSet),
    strengths,
    suggestions,
  };
}
