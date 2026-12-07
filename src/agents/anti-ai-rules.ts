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
    pattern: /\bjangan lupa(?: untuk)? like[,]?\s*(?:comment|komen)?[,]?\s*dan subscribe\b[!,.]?/gi,
    replacement: "Menurut kamu gimana? Tulis di komentar!",
  },
  {
    phrase: "halo guys kembali lagi",
    pattern: /\bhalo\s+(?:guys|teman-teman|sobat)[!,.]?\s*(?:kembali lagi(?: bersama| di)?)?\b/gi,
    replacement: "Perhatikan ini baik-baik:",
  },
  {
    phrase: "selanjutnya kita akan membahas",
    pattern: /\bselanjutnya[,]?\s+kita akan membahas\b/gi,
    replacement: "Namun, itu baru awalnya — lihat",
  },
  {
    phrase: "nomor dua adalah",
    pattern: /\bnomor (?:dua|tiga|empat) adalah\b/gi,
    replacement: "Masalahnya, bagian ini sering bikin gagal:",
  },
  {
    phrase: "di dunia yang serba cepat",
    pattern: /\bdi dunia yang serba cepat(?: ini| saat ini)?\b,?/gi,
    replacement: "Sekarang,",
  },
  {
    phrase: "tidak bisa dipungkiri",
    pattern: /\btidak bisa dipungkiri(?: bahwa)?\b/gi,
    replacement: "Faktanya,",
  },
  {
    phrase: "hal ini dikarenakan",
    pattern: /\bhal ini dikarenakan\b/gi,
    replacement: "Alasannya sederhana:",
  },
  {
    phrase: "mari kita bahas lebih lanjut",
    pattern: /\bmari kita bahas(?: lebih lanjut| bersama| satu per satu)?\b[!,.]?/gi,
    replacement: "Lihat langsung polanya:",
  },
  {
    phrase: "sebagai penutup",
    pattern: /\bsebagai penutup[,]?\b/gi,
    replacement: "Intinya,",
  },
  {
    phrase: "itulah beberapa",
    pattern: /\bitulah beberapa\b/gi,
    replacement: "Itu dia",
  },
  {
    phrase: "poin berikutnya adalah",
    pattern: /\b(?:poin|langkah)\s+berikutnya\s+adalah\b/gi,
    replacement: "Yang bikin beda justru ini:",
  },
  {
    phrase: "bukan hanya tapi juga",
    pattern: /\b(?:ini\s+)?bukan\s+(?:hanya|cuma|sekadar|sekedar)\s+([^,.!?]+?),\s*(?:tapi|tetapi|melainkan)\s+(?:juga\s+)?/gi,
    replacement: "Fokus utamanya langsung di ",
  },
  {
    phrase: "bukan karena melainkan karena",
    pattern: /\bbukan\s+karena\s+([^,.!?]+?),\s*(?:tapi|tetapi|melainkan)\s+karena\s+/gi,
    replacement: "Penyebab utamanya karena ",
  },
  {
    phrase: "bukan tentang melainkan tentang",
    pattern: /\bbukan\s+tentang\s+([^,.!?]+?),\s*(?:tapi|tetapi|melainkan)\s+tentang\s+/gi,
    replacement: "Intinya soal ",
  },
  {
    phrase: "menavigasi tantangan",
    pattern: /\bmenavigasi\s+tantangan(?:\s+ini)?\b/gi,
    replacement: "menghadapi masalah ini",
  },
  {
    phrase: "membuka potensi penuh",
    pattern: /\bmembuka\s+potensi\s+penuh\b/gi,
    replacement: "memaksimalkan hasil",
  },
  {
    phrase: "menyelami lebih dalam",
    pattern: /\bmenyelami\s+lebih\s+dalam\b/gi,
    replacement: "membedah langsung",
  },
  {
    phrase: "mengubah permainan / game-changer",
    pattern: /\b(?:mengubah\s+permainan|game[-\s]?changer)\b/gi,
    replacement: "bikin hasilnya beda jauh",
  },
  {
    phrase: "pada akhirnya semua kembali kepada",
    pattern: /\bpada\s+akhirnya[,]?\s+semua\s+kembali\s+kepada\b/gi,
    replacement: "Keputusannya ada di tangan",
  },
  {
    phrase: "mengakselerasi transformasi",
    pattern: /\bmengakselerasi\s+transformasi\b/gi,
    replacement: "mempercepat perubahan",
  },
  {
    phrase: "di tengah gempuran",
    pattern: /\bdi\s+tengah\s+gempuran\b/gi,
    replacement: "saat berhadapan dengan",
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
  [/\bAPI\b/g, "A P I"],
  [/\bCTA\b/g, "ajakan aksi"],
  [/\bUI\/UX\b/gi, "U I dan U X"],
  [/\bUI\b/g, "U I"],
  [/\bUX\b/g, "U X"],
  [/\bSEO\b/g, "S E O"],
  [/\bVPN\b/g, "V P N"],
  [/\bLLM\b/g, "L L M"],
  [/\bCTR\b/g, "C T R"],
  [/\bROI\b/g, "R O I"],
  [/\bKPI\b/g, "K P I"],
  [/\bUGC\b/g, "U G C"],
  [/\bUMKM\b/g, "U M K M"],
  [/\bFYP\b/g, "F Y P"],
  [/\bPOV\b/g, "P O V"],
  [/\bWi-?Fi\b/gi, "Waifai"],
  [/\bYouTube\b/gi, "Yutub"],
  [/\bTikTok\b/gi, "Tik-Tok"],
  [/\bChatGPT\b/gi, "Cet G P T"],
  [/\bB-?Roll\b/gi, "bi-rol"],
  [/\bShorts\b/g, "Syorts"],
  [/\bReels\b/g, "Rils"],
  [/\bWhatsApp\b/gi, "Watsap"],
  [/\bworkflow\b/gi, "alur kerja"],
  [/\bfeedback\b/gi, "masukan"],
  [/\b(\d+)\s*[xX]\b/g, "$1 kali"],
];

const STRUCTURAL_LABEL_PREFIX_PATTERN =
  /^(?:hook(?:\s+pembuka)?|top\s*poin|narasi|voice\s*over|voiceover|vo|dialog|scene\s*\d+|adegan\s*\d+|bab\s*\d+|bagian\s*\d+|poin\s*\d+|pilar\s*\d+|langkah\s*\d+|intro(?:\s*&\s*[^:]+)?|pembuka|penutup|kesimpulan|ringkasan(?:\s*&\s*cta(?:\s+penutup)?)?|cta(?:\s+penutup)?|judul|teks(?:\s+layar)?|screen\s*text|studi\s+kasus|kontras(?:\s+masalah)?|akar\s+masalah|solusi(?:\s+terarah)?|empati\s*&\s*refleksi\s+diri|pergeseran\s+sudut\s+pandang|realita\s+pahit(?:\s*\/\s*tamparan\s+halus)?|aksi\s+nyata\s+hari\s+ini)\s*[:\-–—]\s*/i;

const STAGE_DIRECTION_PATTERN =
  /\[[^\]]{2,80}\]|\((?:tersenyum|berbisik|tertawa|terkejut|nada\s+[^)]*|jeda\s*[^)]*|musik\s*[^)]*|sfx\s*[^)]*|vo\s*[:-]?[^)]*|voice\s*over\s*[^)]*|kamera\s*[^)]*|ekspresi\s*[^)]*|instruksi\s*[^)]*)\)/gi;

function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripLeadingStructuralLabel(text: string, sceneLabel?: string): string {
  let working = text.trim();
  for (let pass = 0; pass < 3; pass += 1) {
    const before = working;
    working = working.replace(STRUCTURAL_LABEL_PREFIX_PATTERN, "").trim();
    if (sceneLabel && sceneLabel.trim().length >= 2) {
      const labelRe = new RegExp(
        `^${escapeRegexLiteral(sceneLabel.trim())}\\s*[:\\-–—]\\s*`,
        "i",
      );
      working = working.replace(labelRe, "").trim();
    }
    if (working === before) {
      break;
    }
  }
  return working;
}

/**
 * Membersihkan narasi dari awalan label struktural ("HOOK:", "Empati & Refleksi Diri:", dll.),
 * instruksi panggung dalam kurung, dan frasa klise AI sebelum disimpan atau dibacakan TTS.
 */
export function sanitizeNarration(text: string, sceneLabel?: string): string {
  let working = text.replace(STAGE_DIRECTION_PATTERN, " ").replace(/\s{2,}/g, " ").trim();
  working = stripLeadingStructuralLabel(working, sceneLabel);
  const { sanitized } = sanitizeAntiAiText(working);
  const cleaned = sanitized || working;
  if (!cleaned) {
    return "";
  }
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Membersihkan teks layar (onScreenText) dari awalan "HOOK:", "TOP POIN:", label scene,
 * memperbaiki spasi tanda kurung, dan memadatkannya ke maksimal `maxWords` kata (default 5).
 */
export function sanitizeOnScreenText(
  text: string,
  sceneLabel?: string,
  maxWords = 5,
): string {
  let working = text
    .replace(/\[[^\]]{1,80}\]/g, " ")
    .replace(/([A-Za-z0-9])\(/g, "$1 (")
    .replace(/\s{2,}/g, " ")
    .trim();
  working = stripLeadingStructuralLabel(working, sceneLabel);
  const { sanitized } = sanitizeAntiAiText(working);
  const cleaned = (sanitized || working).replace(/^[:\-–—·•\s]+|[:,\s]+$/g, "").trim();
  return compactSafeZoneOnScreenText(cleaned, maxWords);
}

export function compactSafeZoneOnScreenText(
  text: string,
  maxWords = 6,
): string {
  const words = text
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  if (words.length <= maxWords) {
    return words.join(" ");
  }
  return words.slice(0, maxWords).join(" ");
}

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
  safeZoneFixedCount: number;
  layoutDiversified: boolean;
} {
  let totalClichesFixed = 0;
  let safeZoneFixedCount = 0;
  const affectedSet = new Set<number>();

  const polished: ScriptScene[] = scenes.map((scene) => {
    const cleanNar = sanitizeNarration(scene.narration, scene.label);
    const cleanOst = sanitizeOnScreenText(scene.onScreenText, scene.label, 5);
    const nar = sanitizeAntiAiText(scene.narration);
    const ost = sanitizeAntiAiText(scene.onScreenText);
    const count = nar.removedCliches.length + ost.removedCliches.length;
    const nextNarration = cleanNar || scene.narration;
    const nextOnScreen = cleanOst || scene.onScreenText;

    const changed =
      count > 0 ||
      nextNarration !== scene.narration ||
      nextOnScreen !== scene.onScreenText;
    const prevWordCount = scene.onScreenText.trim().split(/\s+/).filter(Boolean).length;
    const safeZoneChanged = prevWordCount > 5 && nextOnScreen !== scene.onScreenText;

    if (changed) {
      totalClichesFixed += count > 0 ? count : nextNarration !== scene.narration ? 1 : 0;
      if (safeZoneChanged) {
        safeZoneFixedCount += 1;
      }
      affectedSet.add(scene.sceneNumber);
      return {
        ...scene,
        narration: nextNarration,
        onScreenText: nextOnScreen,
      };
    }
    return scene;
  });

  // Pastikan variasi layout minimal 2 jenis untuk video >= 3 scene agar lolos QC Dinamika Anti-Statis
  let layoutDiversified = false;
  if (polished.length >= 3) {
    const resolvedLayouts = polished.map((s, idx) =>
      resolveSceneLayoutType(s, idx, polished.length),
    );
    if (new Set(resolvedLayouts).size < 2) {
      const midIdx = Math.floor(polished.length / 2);
      const midScene = polished[midIdx];
      const nextLayout: SceneLayoutType =
        resolvedLayouts[midIdx] === "infographic_slide"
          ? "notes_callout"
          : "infographic_slide";
      polished[midIdx] = {
        ...midScene,
        layoutType: nextLayout,
        ...(nextLayout === "infographic_slide" &&
        (!midScene.slidePoints || midScene.slidePoints.length === 0)
          ? { slidePoints: extractInfographicPoints(midScene) }
          : {}),
      };
      affectedSet.add(midScene.sceneNumber);
      layoutDiversified = true;
    }
  }

  return {
    scenes: polished,
    totalClichesFixed,
    affectedSceneNumbers: Array.from(affectedSet).sort((a, b) => a - b),
    safeZoneFixedCount,
    layoutDiversified,
  };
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
    strengths.push("9 Foley SFX transisi aktif");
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

export type ViralQcCheckId =
  | "triple_hook"
  | "bridging_coherence"
  | "audio_sync"
  | "voice_consistency"
  | "audio_balance"
  | "safe_zone_readability"
  | "visual_dynamics"
  | "payoff_cta";

export interface ViralQcCheckItem {
  id: ViralQcCheckId;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ViralProductionChecklistReport {
  passedCount: number;
  totalCount: number;
  allPassed: boolean;
  checks: readonly ViralQcCheckItem[];
}

function countWordsSimple(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

/**
 * Mengevaluasi 8 poin Checklist Quality Control (QC) Standar Produksi Konten Viral
 * secara deterministik sebelum pengguna mengekspor `.webm`.
 */
export function evaluateViralProductionChecklist(input: {
  scenes: readonly ScriptScene[];
  mediaConfig: WorkspaceMediaConfig;
  readyAudioCount: number;
  hasMixedVoiceFallback?: boolean;
  staleCharacterAudioCount?: number;
}): ViralProductionChecklistReport {
  const {
    scenes,
    mediaConfig,
    readyAudioCount,
    hasMixedVoiceFallback = false,
    staleCharacterAudioCount = 0,
  } = input;
  const cinematic = normalizeCinematicConfig(mediaConfig.cinematic);
  const firstScene = scenes[0];
  const lastScene = scenes[scenes.length - 1];

  // 1. Hook 3 Detik (bebas basa-basi pembuka & Text Hook ringkas 2–7 kata)
  const firstNarCliches = firstScene ? detectAiCliches(firstScene.narration) : [];
  const firstTextWords = firstScene ? countWordsSimple(firstScene.onScreenText) : 0;
  const hookOk =
    Boolean(firstScene) &&
    firstNarCliches.length === 0 &&
    firstTextWords >= 2 &&
    firstTextWords <= 7 &&
    cinematic.showHookBanner;

  // 2. Alur & Koherensi Bridging (tidak memakai kata transisi datar & bebas klise)
  const flatTransitionRegex = /^\s*(selanjutnya|berikutnya|nomor\s+\d+|poin\s+berikutnya)\b/i;
  const flatSceneCount = scenes
    .slice(1)
    .filter((s) => flatTransitionRegex.test(s.narration)).length;
  const totalCliches = scenes.reduce(
    (sum, s) => sum + detectAiCliches(s.narration).length,
    0,
  );
  const bridgingOk = scenes.length >= 2 && flatSceneCount === 0 && totalCliches === 0;

  // 3. Sinkronisasi Durasi Audio (voiceover siap & tidak terpotong)
  const audioSyncOk =
    scenes.length > 0 &&
    (readyAudioCount >= scenes.length || mediaConfig.voiceEngine === "web_speech");

  // 4. Konsistensi Suara (1 mesin & 1 karakter seragam seluruh scene)
  const voiceConsistencyOk =
    !hasMixedVoiceFallback && staleCharacterAudioCount === 0;

  // 5. Keseimbangan Audio 3 Lapis (VO Mic EQ + BGM Ducking + Foley SFX)
  const audioBalanceOk =
    cinematic.studioVoiceEq &&
    cinematic.foleySfxEnabled &&
    (cinematic.bgmPreset === "none" || cinematic.bgmAutoDucking);

  // 6. Keterbacaan Teks & Safe Zone (onScreenText padat <= 7 kata + subtitle aktif)
  const longTextScenes = scenes.filter(
    (s) => countWordsSimple(s.onScreenText) > 7,
  ).length;
  const safeZoneOk = longTextScenes === 0 && mediaConfig.showSubtitles;

  // 7. Dinamika Visual Anti-Statis (Handheld/Parallax + Ilustrasi atau B-Roll + variasi layout)
  const distinctLayouts = new Set(
    scenes.map((s, idx) =>
      resolveSceneLayoutType(s, idx, scenes.length, mediaConfig.aspectRatio),
    ),
  );
  const visualDynamicsOk =
    cinematic.handheldStrength >= 0.2 &&
    (cinematic.illustrationsEnabled ||
      scenes.some((s) => Boolean(s.media && s.media.source !== "gradient"))) &&
    (distinctLayouts.size >= 2 || scenes.length <= 2);

  // 8. Payoff & CTA Alami (scene penutup jelas, bukan "jangan lupa like dan subscribe" generik)
  const genericCtaRegex = /\bjangan lupa(?: untuk)? like\b/i;
  const payoffOk =
    Boolean(lastScene) &&
    lastScene.narration.trim().length >= 16 &&
    !genericCtaRegex.test(lastScene.narration);

  const checks: ViralQcCheckItem[] = [
    {
      id: "triple_hook",
      label: "Hook 3 Detik",
      passed: hookOk,
      detail: hookOk
        ? `Text Hook ringkas (${firstTextWords} kata), bebas basa-basi, & Hook Banner aktif.`
        : `Pastikan Text Hook Scene 1 maksimal 6–7 kata (saat ini ${firstTextWords}), bebas basa-basi, dan Hook Banner aktif.`,
    },
    {
      id: "bridging_coherence",
      label: "Alur & Bridging",
      passed: bridgingOk,
      detail: bridgingOk
        ? "Transisi antar-adegan natural tanpa klise AI atau kata datar."
        : `Ditemukan ${flatSceneCount} transisi datar & ${totalCliches} frasa klise AI.`,
    },
    {
      id: "audio_sync",
      label: "Sinkronisasi Audio",
      passed: audioSyncOk,
      detail: audioSyncOk
        ? readyAudioCount >= scenes.length
          ? `${readyAudioCount}/${scenes.length} scene terkunci ke durasi asli audio.`
          : "Mode Web Speech aktif (sinkron onBoundary)."
        : `Baru ${readyAudioCount}/${scenes.length} scene memiliki audio — generate suara agar durasi terkunci penuh.`,
    },
    {
      id: "voice_consistency",
      label: "Konsistensi Suara",
      passed: voiceConsistencyOk,
      detail: voiceConsistencyOk
        ? "1 mesin & 1 karakter suara seragam dari Scene 1 hingga akhir."
        : "Ada campuran mesin/karakter suara — klik Samakan Semua Scene.",
    },
    {
      id: "audio_balance",
      label: "Keseimbangan 3 Lapis",
      passed: audioBalanceOk,
      detail: audioBalanceOk
        ? "VO Mic EQ (0/-3dB), 9 Foley SFX (-10dB), & BGM Auto-Ducking (-20dB) aktif."
        : "Aktifkan Studio Mic EQ, 9 Foley SFX, dan BGM Auto-Ducking.",
    },
    {
      id: "safe_zone_readability",
      label: "Teks & Safe Zone",
      passed: safeZoneOk,
      detail: safeZoneOk
        ? "Teks layar ≤ 7 kata & Kinetic Subtitle 3–5 kata/baris berada di Safe Zone."
        : `${longTextScenes} scene memiliki teks layar > 7 kata atau subtitle dimatikan.`,
    },
    {
      id: "visual_dynamics",
      label: "Dinamika Anti-Statis",
      passed: visualDynamicsOk,
      detail: visualDynamicsOk
        ? "Parallax 2.5D, Handheld, Pattern Interrupt, & Ilustrasi/B-Roll aktif."
        : "Aktifkan Handheld + Ilustrasi/B-Roll agar tidak ada layar statis.",
    },
    {
      id: "payoff_cta",
      label: "Payoff & CTA Alami",
      passed: payoffOk,
      detail: payoffOk
        ? "Akhir video memberikan payoff jelas & ajakan interaksi alami."
        : "Ganti CTA generik dengan pertanyaan pemicu komentar atau payoff kuat.",
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    passedCount,
    totalCount: checks.length,
    allPassed: passedCount === checks.length,
    checks,
  };
}
