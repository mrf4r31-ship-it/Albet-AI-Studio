import type { WorkerBriefTone } from "./workers/scriptwriter.worker.ts";

export type VoiceEmotion =
  | "curious"
  | "enthusiastic"
  | "empathetic"
  | "conversational"
  | "authoritative";

export interface VoiceEmotionMeta {
  id: VoiceEmotion;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  geminiDirection: string;
}

export const VOICE_EMOTION_PRESETS: readonly VoiceEmotionMeta[] = [
  {
    id: "curious",
    label: "Penasaran & Menggugah",
    shortLabel: "Penasaran",
    description: "Cocok untuk Hook atau pertanyaan pembuka yang memancing rasa ingin tahu.",
    badgeClass: "border-cyan-400/35 bg-cyan-500/15 text-cyan-200",
    geminiDirection:
      "Mulai dengan nada penasaran, menggugah, dan sedikit naik di bagian pertanyaan seolah sedang mengajak penonton berpikir bareng.",
  },
  {
    id: "enthusiastic",
    label: "Antusias & Enerjik",
    shortLabel: "Antusias",
    description: "Cocok untuk poin utama, solusi cepat, atau terobosan yang bikin semangat.",
    badgeClass: "border-amber-400/35 bg-amber-500/15 text-amber-200",
    geminiDirection:
      "Bawakan dengan antusias, cerah, bersemangat, dan tempo yang lincah namun tetap jelas didengar seperti kreator yang excited berbagi tips ampuh.",
  },
  {
    id: "empathetic",
    label: "Empatik & Hangat",
    shortLabel: "Empatik",
    description: "Cocok untuk membahas masalah, hambatan, atau kesalahan umum audiens.",
    badgeClass: "border-rose-400/35 bg-rose-500/15 text-rose-200",
    geminiDirection:
      "Bawakan dengan suara hangat, empatik, sedikit lebih tenang dan lembut seolah benar-benar memahami keresahan penonton.",
  },
  {
    id: "conversational",
    label: "Santai & Mengobrol",
    shortLabel: "Mengobrol",
    description: "Cocok untuk penjelasan sehari-hari, contoh, dan studi kasus ringan.",
    badgeClass: "border-violet-400/35 bg-violet-500/15 text-violet-200",
    geminiDirection:
      "Bawakan dengan santai, cair, dan akrab seperti sedang mengobrol ringan dengan teman dekat sambil menjelaskan contoh nyata.",
  },
  {
    id: "authoritative",
    label: "Tegas & Meyakinkan",
    shortLabel: "Tegas",
    description: "Cocok untuk fakta penting, ringkasan, atau CTA penutup yang mantap.",
    badgeClass: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
    geminiDirection:
      "Bawakan dengan tegas, mantap, kredibel, dan meyakinkan dengan penekanan jelas pada poin kunci serta ajakan aksi penutup.",
  },
] as const;

export const VOICE_EMOTION_IDS: readonly VoiceEmotion[] = [
  "curious",
  "enthusiastic",
  "empathetic",
  "conversational",
  "authoritative",
] as const;

export function isValidVoiceEmotion(value: unknown): value is VoiceEmotion {
  return (
    value === "curious" ||
    value === "enthusiastic" ||
    value === "empathetic" ||
    value === "conversational" ||
    value === "authoritative"
  );
}

export function getVoiceEmotionMeta(emotion: VoiceEmotion): VoiceEmotionMeta {
  return (
    VOICE_EMOTION_PRESETS.find((item) => item.id === emotion) ??
    VOICE_EMOTION_PRESETS[3]
  );
}

export const MAX_VOICE_DIRECTION_LENGTH = 200;

export function normalizeVoiceDirection(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const collapsed = value.replace(/\s+/g, " ").trim();
  if (!collapsed) {
    return undefined;
  }
  return collapsed.slice(0, MAX_VOICE_DIRECTION_LENGTH);
}

export interface VoiceDirectionCues {
  slowOrCalm: boolean;
  fastOrEnergetic: boolean;
  firmOrAuthoritative: boolean;
  curiousOrExpressive: boolean;
  extraPause: boolean;
  whisperOrSoft: boolean;
}

const DIRECTION_SLOW_CALM_PATTERN =
  /\b(pelan\w*|lambat\w*|perlahan|tenang\w*|santai|lembut\w*|hangat|syahdu|halus|mendalam|misterius|horor|mencekam|reflektif|puitis|slow\w*|calm\w*|soft\w*|gentle|relax\w*)\b/i;
const DIRECTION_FAST_ENERGETIC_PATTERN =
  /\b(cepat\w*|percepat\w*|enerjik|energik|semangat\w*|antusias\w*|ceria|cerah|lincah|heboh|gebu|spontan|excited|fast\w*|energetic|upbeat|hype)\b/i;
const DIRECTION_FIRM_AUTHORITATIVE_PATTERN =
  /\b(tegas\w*|mantap\w*|serius|wibawa|berwibawa|berat|rendah|dalam|meyakinkan|formal|berita|lugas|objektif|authoritative|firm\w*|serious|deep|confident)\b/i;
const DIRECTION_CURIOUS_EXPRESSIVE_PATTERN =
  /\b(penasaran|bertanya|tanya|naik\w*|dramatis|ekspresif|tekankan|menekankan|retoris|curious|expressive|dramatic)\b/i;
const DIRECTION_PAUSE_PATTERN =
  /\b(jeda|berhenti\s+sejenak|tarik\s+napas|punchline|pause)\b/i;
const DIRECTION_WHISPER_PATTERN = /\b(bisik\w*|berbisik|whisper\w*)\b/i;

export function parseVoiceDirectionCues(
  voiceDirection?: string,
): VoiceDirectionCues {
  const clean = normalizeVoiceDirection(voiceDirection);
  if (!clean) {
    return {
      slowOrCalm: false,
      fastOrEnergetic: false,
      firmOrAuthoritative: false,
      curiousOrExpressive: false,
      extraPause: false,
      whisperOrSoft: false,
    };
  }
  const whisperOrSoft = DIRECTION_WHISPER_PATTERN.test(clean);
  return {
    slowOrCalm: DIRECTION_SLOW_CALM_PATTERN.test(clean) || whisperOrSoft,
    fastOrEnergetic: DIRECTION_FAST_ENERGETIC_PATTERN.test(clean),
    firmOrAuthoritative: DIRECTION_FIRM_AUTHORITATIVE_PATTERN.test(clean),
    curiousOrExpressive: DIRECTION_CURIOUS_EXPRESSIVE_PATTERN.test(clean),
    extraPause: DIRECTION_PAUSE_PATTERN.test(clean),
    whisperOrSoft,
  };
}

export interface DetectableVoiceScene {
  sceneNumber?: number;
  label: string;
  narration: string;
  onScreenText?: string;
  voiceEmotion?: VoiceEmotion;
  voiceDirection?: string;
}

const HOOK_LABEL_PATTERN =
  /\b(hook|pembuka|opening|teaser|pertanyaan|tahukah|pancingan)\b/i;
const CTA_OR_FACT_LABEL_PATTERN =
  /\b(cta|penutup|closing|outro|ringkasan|kesimpulan|fakta|data|statistik|bukti|penting|call\s+to\s+action)\b/i;
const PROBLEM_LABEL_PATTERN =
  /\b(masalah|kesalahan|tantangan|hambatan|kendala|problem|pain|mitos|risiko|gagal|keluhan)\b/i;
const SOLUTION_LABEL_PATTERN =
  /\b(solusi|inti|langkah|rahasia|tips|trik|strategi|hasil|manfaat|keunggulan|aksi|terobosan|eksekusi)\b/i;
const CONVERSATIONAL_LABEL_PATTERN =
  /\b(penjelasan|studi\s+kasus|contoh|cerita|kisah|pengalaman|intro|peta|ilustrasi|analogi|obrolan)\b/i;

const CURIOUS_TEXT_PATTERN =
  /\b(pernah|sudah\s+tahu|tahukah|kenapa|mengapa|bagaimana|gimana|apa\s+jadinya|bayangkan|penasaran|kok\s+bisa|tau\s+nggak)\b/i;
const EMPATHETIC_TEXT_PATTERN =
  /\b(sering\s+gagal|salah\s+langkah|capek|lelah|melelahkan|burnout|stres|frustrasi|bingung|kesulitan|sulit|susah|berat|khawatir|kecewa|merasa|pernah\s+mengalami|masalahnya|sayangnya|padahal|jangan\s+khawatir|tenang|bikin\s+pusing|kendala)\b/i;
const AUTHORITATIVE_TEXT_PATTERN =
  /\b(simpan|bagikan|subscribe|follow|klik|daftar|mulai\s+hari\s+ini|terapkan\s+sekarang|fakta\s+membuktikan|riset\s+menunjukkan|data\s+menunjukkan|kuncinya\s+adalah|kesimpulannya|wajib\s+diingat)\b/i;
const ENTHUSIASTIC_TEXT_PATTERN =
  /\b(langsung|cepat|luar\s+biasa|seru|hebat|keren|mudah|efektif|otomatis|praktik|berhasil|maksimal|ampuh|solusinya|yuk|gas)\b/i;

export function mapToneToDefaultVoiceEmotion(
  tone: WorkerBriefTone = "edukatif",
): VoiceEmotion {
  switch (tone) {
    case "energik":
      return "enthusiastic";
    case "profesional":
      return "authoritative";
    case "storytelling":
      return "empathetic";
    case "santai":
    case "edukatif":
    default:
      return "conversational";
  }
}

/**
 * Mendeteksi emosi & gaya bicara paling alami untuk sebuah scene berdasarkan
 * label/bab scene, tanda baca (?, !, ...), kata kunci emosional, dan tone proyek.
 */
export function detectSceneVoiceEmotion(
  scene: DetectableVoiceScene,
  tone: WorkerBriefTone = "edukatif",
): VoiceEmotion {
  const label = (scene.label ?? "").trim();
  const narration = (scene.narration ?? "").trim();
  const onScreenText = (scene.onScreenText ?? "").trim();
  const combinedText = `${label} ${narration} ${onScreenText}`;

  const hasQuestion = narration.includes("?") || onScreenText.includes("?");
  const hasExclamation = narration.includes("!") || onScreenText.includes("!");
  const hasEllipsis = narration.includes("...") || narration.includes("…");

  // 1. Hook / Pembuka -> Penasaran & Menggugah
  if (HOOK_LABEL_PATTERN.test(label)) {
    if (
      PROBLEM_LABEL_PATTERN.test(label) &&
      !hasQuestion &&
      EMPATHETIC_TEXT_PATTERN.test(narration)
    ) {
      return "empathetic";
    }
    return "curious";
  }

  // 2. CTA / Ringkasan / Fakta Penting -> Tegas & Meyakinkan
  if (CTA_OR_FACT_LABEL_PATTERN.test(label)) {
    return "authoritative";
  }

  // 3. Masalah / Kesalahan Umum -> Empatik & Hangat
  if (PROBLEM_LABEL_PATTERN.test(label)) {
    return "empathetic";
  }

  // 4. Solusi / Poin Utama / Tips -> Antusias & Enerjik
  if (SOLUTION_LABEL_PATTERN.test(label)) {
    if (
      tone === "profesional" &&
      !hasExclamation &&
      AUTHORITATIVE_TEXT_PATTERN.test(narration)
    ) {
      return "authoritative";
    }
    return "enthusiastic";
  }

  // 5. Penjelasan / Studi Kasus / Contoh -> Santai & Mengobrol
  if (CONVERSATIONAL_LABEL_PATTERN.test(label)) {
    if (hasQuestion && CURIOUS_TEXT_PATTERN.test(narration)) {
      return "curious";
    }
    if (hasEllipsis && EMPATHETIC_TEXT_PATTERN.test(narration)) {
      return "empathetic";
    }
    if (hasExclamation && tone === "energik") {
      return "enthusiastic";
    }
    return "conversational";
  }

  // 6. Sinyal tanda baca & kata kunci emosional pada teks narasi
  if (hasQuestion && (scene.sceneNumber === 1 || CURIOUS_TEXT_PATTERN.test(combinedText))) {
    return "curious";
  }
  if (EMPATHETIC_TEXT_PATTERN.test(narration)) {
    return "empathetic";
  }
  if (AUTHORITATIVE_TEXT_PATTERN.test(narration)) {
    return "authoritative";
  }
  if (hasExclamation && (ENTHUSIASTIC_TEXT_PATTERN.test(narration) || tone === "energik")) {
    return "enthusiastic";
  }
  if (hasQuestion) {
    return "curious";
  }
  if (hasEllipsis) {
    return "empathetic";
  }
  if (hasExclamation) {
    return "enthusiastic";
  }
  if (ENTHUSIASTIC_TEXT_PATTERN.test(narration) && tone === "energik") {
    return "enthusiastic";
  }

  // 7. Fallback berdasarkan tone brief proyek
  return mapToneToDefaultVoiceEmotion(tone);
}

/**
 * Mengembalikan emosi manual pilihan kreator bila diatur,
 * atau hasil deteksi otomatis scene bila masih dalam mode otomatis.
 */
export function resolveSceneVoiceEmotion(
  scene: DetectableVoiceScene,
  tone: WorkerBriefTone = "edukatif",
): VoiceEmotion {
  if (isValidVoiceEmotion(scene.voiceEmotion)) {
    return scene.voiceEmotion;
  }
  return detectSceneVoiceEmotion(scene, tone);
}

export interface EdgeEmotionProsodyProfile {
  pitch: string;
  rateDeltaPercent: number;
  sentenceBreakMs: number;
  ellipsisBreakMs: number;
}

export const EDGE_EMOTION_PROSODY: Record<
  VoiceEmotion,
  EdgeEmotionProsodyProfile
> = {
  curious: {
    pitch: "+4Hz",
    rateDeltaPercent: 3,
    sentenceBreakMs: 220,
    ellipsisBreakMs: 260,
  },
  enthusiastic: {
    pitch: "+5Hz",
    rateDeltaPercent: 5,
    sentenceBreakMs: 180,
    ellipsisBreakMs: 220,
  },
  empathetic: {
    pitch: "-2Hz",
    rateDeltaPercent: -5,
    sentenceBreakMs: 280,
    ellipsisBreakMs: 320,
  },
  conversational: {
    pitch: "+1Hz",
    rateDeltaPercent: 0,
    sentenceBreakMs: 210,
    ellipsisBreakMs: 250,
  },
  authoritative: {
    pitch: "-3Hz",
    rateDeltaPercent: -2,
    sentenceBreakMs: 240,
    ellipsisBreakMs: 280,
  },
};

export interface ResolvedEdgeProsody {
  pitch: string;
  rate: string;
  sentenceBreakMs: number;
  ellipsisBreakMs: number;
}

const EDGE_MIN_RATE = 0.8;
const EDGE_MAX_RATE = 1.3;

export function escapeSsmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function parsePitchHz(pitch: string): number {
  const match = pitch.match(/([+-]?\d+)/);
  if (!match) {
    return 0;
  }
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatPitchHz(hz: number): string {
  const clamped = Math.max(-10, Math.min(10, Math.round(hz)));
  return `${clamped >= 0 ? "+" : ""}${clamped}Hz`;
}

export function resolveEdgeEmotionProsody(
  emotion?: VoiceEmotion,
  rateInput?: unknown,
  voiceDirection?: string,
): ResolvedEdgeProsody {
  const numeric =
    typeof rateInput === "number" && Number.isFinite(rateInput)
      ? rateInput
      : typeof rateInput === "string" && rateInput.trim().length > 0
        ? Number.parseFloat(rateInput)
        : 1.0;

  const safeRate = Number.isFinite(numeric)
    ? Math.max(EDGE_MIN_RATE, Math.min(EDGE_MAX_RATE, numeric))
    : 1.0;
  const baseDelta = Math.round((safeRate - 1) * 100);

  const profile =
    emotion && isValidVoiceEmotion(emotion)
      ? EDGE_EMOTION_PROSODY[emotion]
      : null;

  let pitchHz = profile ? parsePitchHz(profile.pitch) : 0;
  let rateDelta = baseDelta + (profile ? profile.rateDeltaPercent : 0);
  let sentenceBreakMs = profile ? profile.sentenceBreakMs : 210;
  let ellipsisBreakMs = profile ? profile.ellipsisBreakMs : 250;

  const cues = parseVoiceDirectionCues(voiceDirection);
  if (cues.slowOrCalm) {
    rateDelta -= 7;
    pitchHz -= 2;
    sentenceBreakMs += 50;
    ellipsisBreakMs += 50;
  }
  if (cues.fastOrEnergetic) {
    rateDelta += 7;
    pitchHz += 3;
    sentenceBreakMs -= 30;
    ellipsisBreakMs -= 30;
  }
  if (cues.firmOrAuthoritative) {
    pitchHz -= 4;
    rateDelta -= 2;
    sentenceBreakMs += 20;
    ellipsisBreakMs += 20;
  }
  if (cues.curiousOrExpressive) {
    pitchHz += 2;
  }
  if (cues.extraPause) {
    sentenceBreakMs += 70;
    ellipsisBreakMs += 80;
  }

  const combinedDelta = Math.max(-30, Math.min(40, Math.round(rateDelta)));
  return {
    pitch: formatPitchHz(pitchHz),
    rate: `${combinedDelta >= 0 ? "+" : ""}${combinedDelta}%`,
    sentenceBreakMs: Math.max(120, Math.min(450, Math.round(sentenceBreakMs))),
    ellipsisBreakMs: Math.max(150, Math.min(520, Math.round(ellipsisBreakMs))),
  };
}

const EDGE_PRONUNCIATION_MAP: ReadonlyArray<readonly [RegExp, string]> = [
  // 1. Rasio, resolusi, jam 24/7, & rentang angka
  [/\b24\s*\/\s*7\b/g, "dua puluh empat jam sehari"],
  [/\b16\s*:\s*9\b/g, "enam belas banding sembilan"],
  [/\b9\s*:\s*16\b/g, "sembilan banding enam belas"],
  [/\b1080p\b/gi, "seribu delapan puluh pe"],
  [/\b720p\b/gi, "tujuh ratus dua puluh pe"],
  [/\b4K\b/g, "empat ka"],
  [/\b(\d+)\s*[–—-]\s*(\d+)\b/g, "$1 sampai $2"],
  [/\b(\d+)\s*[xX]\b/g, "$1 kali"],

  // 2. Mata uang Rupiah & persen agar tidak dieja "er pe" atau terpotong titik ribuan
  [/\bRp\.?\s*(\d+)[,.](\d+)\s*(?:miliar|milyar|M)\b/gi, "$1 koma $2 miliar rupiah"],
  [/\bRp\.?\s*(\d+)\s*(?:miliar|milyar|M)\b/gi, "$1 miliar rupiah"],
  [/\bRp\.?\s*(\d+)[,.](\d+)\s*(?:juta|jt)\b/gi, "$1 koma $2 juta rupiah"],
  [/\bRp\.?\s*(\d+)\s*(?:juta|jt)\b/gi, "$1 juta rupiah"],
  [/\bRp\.?\s*(\d+)\s*(?:ribu|rb)\b/gi, "$1 ribu rupiah"],
  [/\bRp\.?\s*(\d{1,3})\.000\.000\b/gi, "$1 juta rupiah"],
  [/\bRp\.?\s*(\d{1,3})\.000\b/gi, "$1 ribu rupiah"],
  [/\bRp\.?\s*(\d+(?:\.\d{3})+)\b/gi, "$1 rupiah"],
  [/\bRp\.?\s*(\d+)\b/gi, "$1 rupiah"],
  [/\b(\d+)[,.](\d+)\s*%/g, "$1 koma $2 persen"],
  [/\b(\d+)\s*%/g, "$1 persen"],

  // 3. Singkatan chat/lisan Indonesia agar tidak dieja per huruf oleh TTS
  [/\byg\b/gi, "yang"],
  [/\bdgn\b/gi, "dengan"],
  [/\butk\b/gi, "untuk"],
  [/\btdk\b/gi, "tidak"],
  [/\bbgt\b/gi, "banget"],
  [/\bkrn\b/gi, "karena"],
  [/\bdlm\b/gi, "dalam"],
  [/\bblm\b/gi, "belum"],
  [/\bsdh\b/gi, "sudah"],
  [/\budh\b/gi, "udah"],
  [/\bklo\b/gi, "kalau"],
  [/\borg\b/gi, "orang"],
  [/\bjg\b/gi, "juga"],

  // 4. Akronim teknologi, bisnis, & kreator (termasuk kompatibilitas tes lama)
  [/\bUI\/UX\b/gi, "U I dan U X"],
  [/\bAPI\b/g, "A P I"],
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
  [/\bAI\b/g, "E Ai"],
  [/\bWIB\b/g, "We I Be"],
  [/\bSDM\b/g, "Es De Em"],
  [/\bHRD\b/g, "Ha Er De"],
  [/\bCEO\b/g, "Si I O"],
  [/\bCTA\b/g, "Si Ti E"],
  [/\bURL\b/g, "Yu Ar El"],
  [/\bPDF\b/g, "Pe De Ef"],
  [/\bMP4\b/gi, "Em Pe Empat"],
  [/\bTTS\b/g, "Ti Ti Es"],
  [/\bHP\b/g, "Hape"],
  [/\bPC\b/g, "Pi Si"],
  [/\bWi-?Fi\b/gi, "Waifai"],
  [/\bB-?Roll\b/gi, "bi-rol"],

  // 5. Kata serapan Inggris, kreator, & bahasa gaul harian (pelafalan lidah Indonesia)
  [/\bYouTubers?\b/gi, "Yutuber"],
  [/\bYouTube\b/gi, "Yutub"],
  [/\bChatGPT\b/gi, "Cet Gi Pi Ti"],
  [/\bGemini\b/gi, "Jemini"],
  [/\bWhatsApp\b/gi, "Wotsap"],
  [/\bShorts\b/gi, "Syorts"],
  [/\bReels\b/gi, "Rils"],
  [/\bpassive\s+income\b/gi, "pasif inkam"],
  [/\bdeep\s+work\b/gi, "dip wek"],
  [/\bred\s+flag\b/gi, "red flek"],
  [/\bplot\s+twist\b/gi, "plot twis"],
  [/\bauto[-\s]?pilot\b/gi, "otopailot"],
  [/\bburnout\b/gi, "bern-aut"],
  [/\bmindset\b/gi, "mainset"],
  [/\bdeadline\b/gi, "dedlain"],
  [/\boverthinking\b/gi, "overtingking"],
  [/\boverwhelmed\b/gi, "overwelm"],
  [/\bworkflow\b/gi, "wekflo"],
  [/\bsubscribers?\b/gi, "sabskraiber"],
  [/\bsubscribe\b/gi, "sabskraib"],
  [/\bthumbnails?\b/gi, "tamnel"],
  [/\bclickbait\b/gi, "klikbet"],
  [/\bviews\b/gi, "vyus"],
  [/\bview\b/gi, "vyu"],
  [/\bupdates?\b/gi, "apdet"],
  [/\bupgrades?\b/gi, "apgred"],
  [/\bfollowers?\b/gi, "folower"],
  [/\bfollow\b/gi, "folo"],
  [/\bscrolling\b/gi, "skroling"],
  [/\bscroll\b/gi, "skrol"],
  [/\bbudgeting\b/gi, "bajeting"],
  [/\bbudget\b/gi, "bajet"],
  [/\bfreelancers?\b/gi, "frilenser"],
  [/\bfreelance\b/gi, "frilens"],
  [/\bstartups?\b/gi, "stat-ap"],
  [/\bfeedback\b/gi, "fidbek"],
  [/\brelatable\b/gi, "riletabel"],
  [/\brelate\b/gi, "rilet"],
  [/\bcringe\b/gi, "krinj"],
  [/\bhealing\b/gi, "hiling"],
  [/\bhustle\b/gi, "hasel"],
  [/\bcashflow\b/gi, "kesflo"],
  [/\bdopamine\b/gi, "dopamin"],
  [/\bhabits?\b/gi, "hebit"],
  [/\bplaylist\b/gi, "pleilis"],
  [/\bpodcast\b/gi, "podkes"],
  [/\bstorytelling\b/gi, "storiteling"],
  [/\bhook\b/gi, "huk"],
  [/\binsights?\b/gi, "insait"],
  [/\bswipe\b/gi, "swaip"],
  [/\bupload\b/gi, "aplod"],
  [/\bdownload\b/gi, "donlod"],
  [/\bonline\b/gi, "onlain"],
  [/\boffline\b/gi, "oflain"],
  [/\breview\b/gi, "rivyu"],
  [/\bpreview\b/gi, "privyu"],
  [/\bchannel\b/gi, "cenel"],
  [/\bshare\b/gi, "syer"],
  [/\bscreenshot\b/gi, "skrinsyot"],
  [/\bflexing\b/gi, "fleksing"],
  [/\bbestie\b/gi, "besti"],
  [/\bfix\b/gi, "fiks"],
];

/**
 * Merapikan pelafalan angka Rupiah, persen, singkatan chat, akronim, & istilah Inggris/gaul
 * agar mesin Voice Over Indonesia (Edge Neural / Web Speech) membacakannya natural tanpa mengubah teks subtitle layar.
 */
export function normalizeIndonesianTtsPronunciation(text: string): string {
  let working = text.trim();
  for (const [pattern, replacement] of EDGE_PRONUNCIATION_MAP) {
    working = working.replace(pattern, replacement);
  }
  return working.replace(/\s{2,}/g, " ").trim();
}

/**
 * Menyiapkan teks SSML aman XML sekaligus menyisipkan jeda mikro alami
 * (<break time="...ms"/>) pada pergantian kalimat, elipsis, em-dash, & titik koma agar Edge TTS lebih hidup.
 */
export function buildEdgeSsmlBody(
  text: string,
  emotion?: VoiceEmotion,
  includeBreaks = true,
  voiceDirection?: string,
): string {
  const normalized = normalizeIndonesianTtsPronunciation(text);
  const escaped = escapeSsmlText(normalized);
  if (!includeBreaks) {
    return escaped;
  }

  const prosody = resolveEdgeEmotionProsody(emotion, 1.0, voiceDirection);
  const clauseBreakMs = Math.max(
    110,
    Math.min(240, Math.round(prosody.sentenceBreakMs * 0.62)),
  );

  let withPauses = escaped.replace(
    /(\.{3}|…)(\s+)(?=\S)/g,
    `$1<break time="${prosody.ellipsisBreakMs}ms"/> `,
  );

  withPauses = withPauses.replace(
    /\s*—\s*(?=\S)/g,
    `<break time="${clauseBreakMs}ms"/> `,
  );

  withPauses = withPauses.replace(
    /([;:])(\s+)(?=\S)/g,
    `$1<break time="${clauseBreakMs}ms"/> `,
  );

  withPauses = withPauses.replace(
    /(?<!\.)([.!?])(\s+)(?=\S)/g,
    `$1<break time="${prosody.sentenceBreakMs}ms"/> `,
  );

  return withPauses;
}

export function buildEdgeSsmlDocument(input: {
  text: string;
  voice?: string;
  rate?: number;
  emotion?: VoiceEmotion;
  voiceDirection?: string;
  includeBreaks?: boolean;
}): string {
  const voice =
    input.voice === "id-ID-GadisNeural" ? "id-ID-GadisNeural" : "id-ID-ArdiNeural";
  const prosody = resolveEdgeEmotionProsody(
    input.emotion,
    input.rate,
    input.voiceDirection,
  );
  const body = buildEdgeSsmlBody(
    input.text,
    input.emotion,
    input.includeBreaks ?? true,
    input.voiceDirection,
  );
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="id-ID"><voice name="${voice}"><prosody pitch="${prosody.pitch}" rate="${prosody.rate}">${body}</prosody></voice></speak>`;
}

export interface ElevenLabsVoiceSettings {
  stability: number;
  similarity_boost: number;
  style: number;
  use_speaker_boost: boolean;
}

const ELEVENLABS_DEFAULT_SETTINGS: ElevenLabsVoiceSettings = {
  stability: 0.5,
  similarity_boost: 0.75,
  style: 0.2,
  use_speaker_boost: true,
};

export const ELEVENLABS_EMOTION_SETTINGS: Record<
  VoiceEmotion,
  ElevenLabsVoiceSettings
> = {
  curious: {
    stability: 0.42,
    similarity_boost: 0.76,
    style: 0.45,
    use_speaker_boost: true,
  },
  enthusiastic: {
    stability: 0.36,
    similarity_boost: 0.78,
    style: 0.58,
    use_speaker_boost: true,
  },
  empathetic: {
    stability: 0.62,
    similarity_boost: 0.78,
    style: 0.28,
    use_speaker_boost: true,
  },
  conversational: {
    stability: 0.48,
    similarity_boost: 0.75,
    style: 0.3,
    use_speaker_boost: true,
  },
  authoritative: {
    stability: 0.72,
    similarity_boost: 0.82,
    style: 0.18,
    use_speaker_boost: true,
  },
};

function clampUnit(value: number, min: number, max: number): number {
  return Number(Math.max(min, Math.min(max, value)).toFixed(2));
}

export function resolveElevenLabsVoiceSettings(
  emotion?: VoiceEmotion,
  voiceDirection?: string,
): ElevenLabsVoiceSettings {
  const base =
    emotion && isValidVoiceEmotion(emotion)
      ? ELEVENLABS_EMOTION_SETTINGS[emotion]
      : ELEVENLABS_DEFAULT_SETTINGS;

  let stability = base.stability;
  let similarityBoost = base.similarity_boost;
  let style = base.style;
  let useSpeakerBoost = base.use_speaker_boost;

  const cues = parseVoiceDirectionCues(voiceDirection);
  if (cues.slowOrCalm) {
    stability += 0.1;
    style -= 0.08;
  }
  if (cues.fastOrEnergetic) {
    stability -= 0.08;
    similarityBoost += 0.02;
    style += 0.14;
  }
  if (cues.firmOrAuthoritative) {
    stability += 0.12;
    similarityBoost += 0.04;
    style -= 0.06;
  }
  if (cues.curiousOrExpressive) {
    stability -= 0.06;
    style += 0.12;
  }
  if (cues.whisperOrSoft) {
    useSpeakerBoost = false;
  }

  return {
    stability: clampUnit(stability, 0.2, 0.95),
    similarity_boost: clampUnit(similarityBoost, 0.5, 0.95),
    style: clampUnit(style, 0, 0.85),
    use_speaker_boost: useSpeakerBoost,
  };
}

export interface ResolvedWebSpeechProsody {
  rate: number;
  pitch: number;
}

const WEB_SPEECH_EMOTION_DELTAS: Record<
  VoiceEmotion,
  { rateDelta: number; pitchDelta: number }
> = {
  curious: { rateDelta: 0.03, pitchDelta: 0.08 },
  enthusiastic: { rateDelta: 0.06, pitchDelta: 0.1 },
  empathetic: { rateDelta: -0.06, pitchDelta: -0.05 },
  conversational: { rateDelta: 0, pitchDelta: 0.02 },
  authoritative: { rateDelta: -0.03, pitchDelta: -0.08 },
};

export function resolveWebSpeechProsody(options: {
  baseRate?: number;
  basePitch?: number;
  emotion?: VoiceEmotion;
  voiceDirection?: string;
} = {}): ResolvedWebSpeechProsody {
  const safeBaseRate =
    typeof options.baseRate === "number" && Number.isFinite(options.baseRate)
      ? Math.max(EDGE_MIN_RATE, Math.min(EDGE_MAX_RATE, options.baseRate))
      : 1.0;
  const safeBasePitch =
    typeof options.basePitch === "number" && Number.isFinite(options.basePitch)
      ? Math.max(0.5, Math.min(2.0, options.basePitch))
      : 1.0;

  let rate = safeBaseRate;
  let pitch = safeBasePitch;

  if (options.emotion && isValidVoiceEmotion(options.emotion)) {
    const delta = WEB_SPEECH_EMOTION_DELTAS[options.emotion];
    rate += delta.rateDelta;
    pitch += delta.pitchDelta;
  }

  const cues = parseVoiceDirectionCues(options.voiceDirection);
  if (cues.slowOrCalm) {
    rate -= 0.08;
    pitch -= 0.04;
  }
  if (cues.fastOrEnergetic) {
    rate += 0.08;
    pitch += 0.06;
  }
  if (cues.firmOrAuthoritative) {
    rate -= 0.03;
    pitch -= 0.07;
  }
  if (cues.curiousOrExpressive) {
    pitch += 0.05;
  }

  return {
    rate: clampUnit(rate, 0.65, 1.5),
    pitch: clampUnit(pitch, 0.75, 1.35),
  };
}
