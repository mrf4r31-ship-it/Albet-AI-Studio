import type {
  ColorGradePreset,
  SubtitleStylePreset,
} from "../../agents/cinematic-types.ts";
import { computeSyncedInfographicStep } from "./scene-illustrations.ts";

export interface HandheldDriftOffset {
  xRatio: number;
  yRatio: number;
  rotationRad: number;
}

/**
 * Menghasilkan gerak kamera genggam mikro organik (bukan linear kaku)
 * menggunakan kombinasi gelombang sinus non-harmonik.
 */
export function computeHandheldDrift(
  elapsedSec: number,
  strength: number,
): HandheldDriftOffset {
  const s = Math.max(0, Math.min(1, Number.isFinite(strength) ? strength : 0));
  if (s <= 0.001) {
    return { xRatio: 0, yRatio: 0, rotationRad: 0 };
  }
  // Gerak gimbal Steadicam frekuensi rendah & lembut agar ilustrasi/video terasa hidup tanpa goyang berlebihan
  const amp = 0.0056 * s;
  const xRatio =
    (Math.sin(elapsedSec * 0.72) * 0.66 + Math.cos(elapsedSec * 1.48) * 0.34) *
    amp;
  const yRatio =
    (Math.cos(elapsedSec * 0.61) * 0.68 + Math.sin(elapsedSec * 1.31) * 0.32) *
    amp;
  const rotationRad =
    (Math.sin(elapsedSec * 0.48) * 0.65 + Math.cos(elapsedSec * 1.09) * 0.35) *
    0.0044 *
    s;
  return { xRatio, yRatio, rotationRad };
}

export interface CameraImpactShakeOffset {
  xRatio: number;
  yRatio: number;
  rotationRad: number;
}

/**
 * Micro-Shake / Camera Impact singkat (0.15 - 0.22 detik) saat Hook pembuka,
 * plot twist, atau penekanan SFX berdampak (sub_drop / heartbeat_thud / tape_stop).
 */
export function computeCameraImpactShake(
  sceneElapsedSec: number,
  enabled: boolean,
  durationSec = 0.2,
): CameraImpactShakeOffset {
  if (!enabled || sceneElapsedSec < 0 || sceneElapsedSec > durationSec) {
    return { xRatio: 0, yRatio: 0, rotationRad: 0 };
  }
  const decay = Math.pow(1 - sceneElapsedSec / durationSec, 2.2);
  const phase = sceneElapsedSec * 42;
  return {
    xRatio: Math.sin(phase) * 0.0062 * decay,
    yRatio: Math.cos(phase * 1.15) * 0.0048 * decay,
    rotationRad: Math.sin(phase * 0.65) * 0.0055 * decay,
  };
}

/**
 * Pattern Interrupt anti-layar diam: pada scene > 4.2 detik, menyuntikkan micro-punch zoom
 * halus & kontinu setiap ~3.2 detik (tanpa lompatan/patah saat kembali ke skala dasar).
 */
export function computePatternInterruptScale(
  sceneElapsedSec: number,
  sceneDurationSec: number,
): number {
  if (sceneDurationSec <= 4.2 || sceneElapsedSec < 2.8) {
    return 1;
  }
  const beatIndex = Math.floor(sceneElapsedSec / 3.2);
  if (beatIndex <= 0) {
    return 1;
  }
  const localT = (sceneElapsedSec - beatIndex * 3.2) / 0.8;
  if (localT >= 0 && localT <= 1) {
    // Kurva sin^2 kontinu (turunan 0 di awal & akhir -> bebas patah-patah)
    const smoothBump = Math.sin(localT * Math.PI);
    return 1 + smoothBump * smoothBump * 0.021;
  }
  return 1;
}

/**
 * Kurva fisika pegas overshoot organik untuk masuknya teks dan kartu infografis.
 */
export function computeSpringOvershoot(progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  if (t === 0 || t === 1) {
    return t;
  }
  const c4 = (2 * Math.PI) / 3;
  return Math.pow(2, -9 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
}

export type WordHighlightKind = "none" | "accent" | "danger" | "underline";

export interface TimedSubtitleWord {
  text: string;
  startRatio: number;
  endRatio: number;
  highlight: WordHighlightKind;
}

export interface KineticSubtitleLineState {
  words: TimedSubtitleWord[];
  activeWordIndex: number;
  activeWordProgress: number;
  lineIndex: number;
  lineProgress: number;
}

const DANGER_WORDS_PATTERN =
  /^(stop|jangan|bahaya|gagal|fatal|salah|jebakan|bocor|rugi|waspada|awas|risiko)[!?,.:;]*$/i;
const ACCENT_WORDS_PATTERN =
  /^(rahasia|kunci|penting|wajib|terbukti|gratis|cepat|solusi|fokus|konsisten|otomatis|hasil|strategi|langkah|pertama|kedua|ketiga|utama|viral|langsung|sekarang|\d+[%xdkm]?)[!?,.:;]*$/i;

function classifySubtitleWord(word: string): WordHighlightKind {
  const trimmed = word.trim();
  if (!trimmed) {
    return "none";
  }
  if (DANGER_WORDS_PATTERN.test(trimmed)) {
    return "danger";
  }
  if (ACCENT_WORDS_PATTERN.test(trimmed) || /^[A-Z0-9]{3,}[!?.,]*$/.test(trimmed)) {
    return "accent";
  }
  if (/[!?…]$/.test(trimmed)) {
    return "underline";
  }
  return "none";
}

const ID_SPOKEN_SYLLABLE_OVERRIDES: Record<string, number> = {
  ai: 2.0,
  chatgpt: 4.0,
  youtube: 2.2,
  youtuber: 3.0,
  tiktok: 2.0,
  whatsapp: 2.2,
  instagram: 3.0,
  shorts: 1.6,
  reels: 1.5,
  hp: 2.0,
  pc: 2.0,
  wifi: 2.2,
  broll: 2.0,
  burnout: 2.4,
  mindset: 2.2,
  deadline: 2.2,
  overthinking: 4.2,
  overwhelmed: 3.2,
  workflow: 2.4,
  subscribe: 2.5,
  subscriber: 3.5,
  subscribers: 3.5,
  thumbnail: 2.2,
  thumbnails: 2.2,
  clickbait: 2.2,
  scrolling: 2.4,
  budgeting: 3.0,
  freelance: 2.4,
  freelancer: 3.2,
  storytelling: 4.2,
  autopilot: 4.0,
  cashflow: 2.4,
  screenshot: 2.6,
  umkm: 4.0,
  seo: 3.0,
  roi: 3.0,
  kpi: 3.0,
  cta: 3.0,
  ctr: 3.0,
  fyp: 3.0,
  wib: 3.0,
  api: 3.0,
  ceo: 3.0,
  hrd: 3.0,
  pdf: 3.0,
  tts: 3.0,
  mp4: 3.8,
};

function estimateIndonesianNumberSyllables(digits: string): number {
  const n = digits.length;
  if (n <= 0) return 1;
  if (n === 1) return 2.0;
  if (n === 2) return 3.5;
  if (n === 3) return 5.0;
  if (n <= 6) return 6.6;
  return Math.min(10, 7.2 + (n - 6) * 0.9);
}

/**
 * Menghitung perkiraan jumlah suku kata Bahasa Indonesia agar bobot durasi kata di subtitle
 * jauh lebih akurat mengikuti tempo ucapan narator (Rupiah, persen, rasio, akronim, vokal, & angka).
 */
export function countIndonesianSyllables(word: string): number {
  const lowerRaw = word.trim().toLowerCase();
  const strippedPunct = lowerRaw.replace(
    /^["'([{\u201c\u2018]+|["'.,!?;:)\]}\u201d\u2019…]+$/g,
    "",
  );

  // 1) Rupiah: Rp300.000, Rp5jt, Rp1,5m, Rp50rb
  const rpMatch = strippedPunct.match(
    /^rp\.?\s*([0-9][0-9.,]*)(rb|ribu|jt|juta|m|miliar|k)?$/,
  );
  if (rpMatch) {
    const digits = rpMatch[1].replace(/[^0-9]/g, "");
    const unit = rpMatch[2] ?? "";
    const unitSyl =
      unit === "m" || unit === "miliar" ? 2.5 : unit ? 2.0 : 0;
    return estimateIndonesianNumberSyllables(digits) + unitSyl + 3.0;
  }

  // 2) Persen: 15%, 99,5%
  if (/^[0-9][0-9.,]*%$/.test(strippedPunct)) {
    const digits = strippedPunct.replace(/[^0-9]/g, "");
    return estimateIndonesianNumberSyllables(digits) + 2.2;
  }

  // 3) Rasio / waktu: 24/7, 16:9
  if (/^[0-9]+[/:-][0-9]+$/.test(strippedPunct)) {
    const parts = strippedPunct.split(/[/:-]/);
    const total = parts.reduce(
      (sum, part) => sum + estimateIndonesianNumberSyllables(part),
      0,
    );
    return total + 1.5;
  }

  // 4) Pengali: 2x, 10x
  if (/^[0-9][0-9.,]*x$/.test(strippedPunct)) {
    const digits = strippedPunct.replace(/[^0-9]/g, "");
    return estimateIndonesianNumberSyllables(digits) + 2.0;
  }

  const clean = strippedPunct.replace(/[^a-z0-9]/g, "");
  if (!clean) {
    return 1;
  }
  if (clean in ID_SPOKEN_SYLLABLE_OVERRIDES) {
    return ID_SPOKEN_SYLLABLE_OVERRIDES[clean];
  }
  if (/^\d+$/.test(clean)) {
    return estimateIndonesianNumberSyllables(clean);
  }
  const vowelClusters = clean.match(/[aiueo]+/g);
  const baseSyllables = vowelClusters
    ? vowelClusters.length
    : Math.ceil(clean.length / 2);
  return Math.max(1, Math.min(9, baseSyllables));
}

export interface SpeechAudioBounds {
  speechStartSec: number;
  speechEndSec: number;
  /**
   * Kurva kumulatif aktivitas suara (0..1) di dalam rentang `speechStartSec..speechEndSec`
   * agar progres subtitle melambat otomatis saat narator mengambil jeda napas di tengah kalimat.
   */
  activityCurve?: readonly number[];
}

export function scaleSpeechAudioBounds(
  bounds: SpeechAudioBounds,
  playbackRate: number,
): SpeechAudioBounds {
  const safeRate = Math.max(0.5, playbackRate || 1);
  return {
    speechStartSec: bounds.speechStartSec / safeRate,
    speechEndSec: bounds.speechEndSec / safeRate,
    ...(bounds.activityCurve ? { activityCurve: bounds.activityCurve } : {}),
  };
}

/**
 * Mendeteksi awal (onset), akhir (offset), dan kurva jeda-napas (`activityCurve`) suara bicara nyata
 * dari sampel PCM mentah berbasis RMS window 20ms, mengabaikan leading/trailing silence dari mesin TTS.
 */
export function detectSpeechBoundsFromSamples(
  samples: ArrayLike<number>,
  sampleRate: number,
): SpeechAudioBounds {
  const totalSec = sampleRate > 0 ? samples.length / sampleRate : 0;
  if (totalSec <= 0.1 || samples.length === 0) {
    return { speechStartSec: 0, speechEndSec: Math.max(0.1, totalSec) };
  }

  const windowSize = Math.max(1, Math.floor(sampleRate * 0.02));
  const rmsFrames: number[] = [];
  let maxRms = 0;

  for (let i = 0; i < samples.length; i += windowSize) {
    const end = Math.min(samples.length, i + windowSize);
    let sumSq = 0;
    for (let j = i; j < end; j += 1) {
      const v = samples[j];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - i));
    rmsFrames.push(rms);
    if (rms > maxRms) {
      maxRms = rms;
    }
  }

  if (maxRms < 0.005) {
    return { speechStartSec: 0, speechEndSec: totalSec };
  }

  const threshold = Math.max(0.012, maxRms * 0.09);
  let firstActive = 0;
  while (firstActive < rmsFrames.length && rmsFrames[firstActive] < threshold) {
    firstActive += 1;
  }
  let lastActive = rmsFrames.length - 1;
  while (lastActive > firstActive && rmsFrames[lastActive] < threshold) {
    lastActive -= 1;
  }

  const speechStartSec = Math.max(0, (firstActive * windowSize) / sampleRate);
  const speechEndSec = Math.min(
    totalSec,
    Math.max(speechStartSec + 0.15, ((lastActive + 1) * windowSize) / sampleRate),
  );

  // Bangun kurva kumulatif aktivitas suara agar jeda napas (>= 100ms) di tengah scene tidak membuat subtitle mendahului suara
  const activeCount = lastActive - firstActive + 1;
  let activityCurve: number[] | undefined;
  if (activeCount >= 6) {
    const pauseThreshold = Math.max(0.014, maxRms * 0.11);
    const frameWeights = new Array<number>(activeCount).fill(1);
    let silentRun = 0;
    for (let k = 0; k < activeCount; k += 1) {
      const rms = rmsFrames[firstActive + k];
      if (rms < pauseThreshold) {
        silentRun += 1;
      } else {
        if (silentRun >= 5) {
          for (let back = k - silentRun; back < k; back += 1) {
            frameWeights[back] = 0.08;
          }
        }
        silentRun = 0;
      }
    }
    if (silentRun >= 5) {
      for (let back = activeCount - silentRun; back < activeCount; back += 1) {
        frameWeights[back] = 0.08;
      }
    }

    const cumulative = new Array<number>(activeCount + 1);
    cumulative[0] = 0;
    for (let k = 0; k < activeCount; k += 1) {
      cumulative[k + 1] = cumulative[k] + frameWeights[k];
    }
    const totalWeight = cumulative[activeCount] || 1;
    const targetSamples = Math.min(160, activeCount + 1);
    activityCurve = new Array<number>(targetSamples);
    for (let s = 0; s < targetSamples; s += 1) {
      const pos = (s / (targetSamples - 1)) * activeCount;
      const lo = Math.floor(pos);
      const hi = Math.min(activeCount, lo + 1);
      const frac = pos - lo;
      const val = cumulative[lo] * (1 - frac) + cumulative[hi] * frac;
      activityCurve[s] = val / totalWeight;
    }
    activityCurve[0] = 0;
    activityCurve[targetSamples - 1] = 1;
  }

  return activityCurve
    ? { speechStartSec, speechEndSec, activityCurve }
    : { speechStartSec, speechEndSec };
}

export function detectAudioSpeechBounds(
  audioBuffer: AudioBuffer,
): SpeechAudioBounds {
  const channel = audioBuffer.getChannelData(0);
  return detectSpeechBoundsFromSamples(channel, audioBuffer.sampleRate);
}

function sampleActivityCurve(
  curve: readonly number[],
  linearProgress: number,
): number {
  const clamped = Math.max(0, Math.min(1, linearProgress));
  if (curve.length < 2) {
    return clamped;
  }
  const scaled = clamped * (curve.length - 1);
  const lo = Math.floor(scaled);
  const hi = Math.min(curve.length - 1, lo + 1);
  const frac = scaled - lo;
  return Math.max(0, Math.min(1, curve[lo] * (1 - frac) + curve[hi] * frac));
}

function invertActivityCurve(
  curve: readonly number[],
  targetSpeechRatio: number,
): number {
  const target = Math.max(0, Math.min(1, targetSpeechRatio));
  if (curve.length < 2) {
    return target;
  }
  let lo = 0;
  let hi = curve.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (curve[mid] <= target) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const v0 = curve[lo];
  const v1 = curve[hi];
  const frac = v1 > v0 + 1e-6 ? (target - v0) / (v1 - v0) : 0;
  return Math.max(0, Math.min(1, (lo + frac) / (curve.length - 1)));
}

/**
 * Memetakan waktu berjalan di dalam scene (`sceneElapsedSec`) ke progres suara bicara (0..1)
 * yang terkunci ketat pada rentang bicara nyata (`speechStartSec..speechEndSec`) dan kurva jeda napas,
 * sehingga subtitle & poin penjelasan tidak meleset akibat jeda napas (+0.35s) atau silence TTS.
 */
export function computeVoiceSyncedProgress(
  sceneElapsedSec: number,
  effectiveDurationSec: number,
  bounds?: SpeechAudioBounds | null,
): number {
  const safeDuration = Math.max(0.1, effectiveDurationSec);
  if (bounds && bounds.speechEndSec > bounds.speechStartSec + 0.08) {
    const span = bounds.speechEndSec - bounds.speechStartSec;
    const linear = Math.max(
      0,
      Math.min(1, (sceneElapsedSec - bounds.speechStartSec) / span),
    );
    if (bounds.activityCurve && bounds.activityCurve.length >= 2) {
      return sampleActivityCurve(bounds.activityCurve, linear);
    }
    return linear;
  }
  // Fallback bila belum ada AudioBuffer: kompensasi leading silence 0.06s & trailing breath 0.35s
  const estStart = Math.min(0.08, safeDuration * 0.04);
  const estEnd = Math.max(estStart + 0.35, safeDuration - 0.32);
  return Math.max(0, Math.min(1, (sceneElapsedSec - estStart) / (estEnd - estStart)));
}

const timedSubtitleWordsCache = new Map<string, TimedSubtitleWord[]>();
const subtitleLineGroupsCache = new Map<string, TimedSubtitleWord[][]>();
const MAX_SUBTITLE_CACHE_ENTRIES = 160;

/**
 * Memecah narasi menjadi deretan kata dengan rasio waktu proporsional terhadap suku kata
 * Bahasa Indonesia dan jeda tanda baca (elipsis/titik/koma mendapat bobot jeda napas nyata).
 */
export function buildTimedSubtitleWords(narration: string): TimedSubtitleWord[] {
  const cleaned = narration.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return [];
  }
  const cached = timedSubtitleWordsCache.get(cleaned);
  if (cached) {
    return cached;
  }
  const rawWords = cleaned.split(" ").filter(Boolean);
  if (rawWords.length === 0) {
    return [];
  }

  const weights = rawWords.map((word) => {
    const syllables = countIndonesianSyllables(word);
    const charWeight = syllables * 2.1 + Math.min(4, word.length * 0.25);
    const pauseBonus = /\.\.\.$|…$/.test(word)
      ? 5.2
      : /[.!?]$/.test(word)
        ? 3.8
        : /[,;:—-]$/.test(word)
          ? 2.2
          : 0;
    return charWeight + pauseBonus;
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  let cursor = 0;
  const result = rawWords.map((word, idx) => {
    const span = weights[idx] / totalWeight;
    const startRatio = cursor;
    const endRatio = idx === rawWords.length - 1 ? 1 : cursor + span;
    cursor = endRatio;
    return {
      text: word,
      startRatio,
      endRatio,
      highlight: classifySubtitleWord(word),
    };
  });

  if (timedSubtitleWordsCache.size >= MAX_SUBTITLE_CACHE_ENTRIES) {
    timedSubtitleWordsCache.clear();
  }
  timedSubtitleWordsCache.set(cleaned, result);
  return result;
}

/**
 * Menentukan jumlah maksimal kata per chunk subtitle sesuai format video & preset:
 * - Vertikal 9:16 (Shorts/Reels/TikTok): 2–4 kata per tampilan (3 kata ideal)
 * - Horizontal 16:9 (YouTube Longform): 5–8 kata per baris, maksimal 2 baris (10–12 kata per tampilan pada clean_longform)
 */
export function resolveSubtitleMaxWords(
  isPortrait: boolean,
  style?: SubtitleStylePreset,
): number {
  if (isPortrait) {
    return 3;
  }
  if (style === "dynamic_shorts") {
    return 4;
  }
  if (style === "clean_longform" || style === "lower_third_clean") {
    return 10;
  }
  return 6;
}

/**
 * Zona vertikal aman subtitle viral (satu sumber kebenaran Live Preview & Ekspor .webm):
 * - 9:16 Short/Reels/TikTok: 68% tinggi layar (32% dari bawah — 100% di atas safe-zone 20% UI bawah)
 * - 16:9 YouTube: 83% untuk clean_longform, 78% untuk gaya dinamis (aman & proporsional di bawah)
 */
export function getSubtitleAnchorYRatio(
  isPortrait: boolean,
  style?: SubtitleStylePreset,
): number {
  if (isPortrait) {
    return 0.68;
  }
  return style === "clean_longform" ? 0.83 : 0.78;
}

/**
 * Memecah narasi menjadi deretan chunk subtitle ter-sinkron dengan batas kata per tampilan.
 */
export function buildSubtitleChunks(
  narration: string,
  maxWordsPerChunk = 4,
): TimedSubtitleWord[][] {
  const safeMaxWords = Math.max(2, Math.round(maxWordsPerChunk));
  const cacheKey = `${safeMaxWords}|${narration}`;
  const cached = subtitleLineGroupsCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const allWords = buildTimedSubtitleWords(narration);
  if (allWords.length === 0) {
    return [];
  }

  const lines: TimedSubtitleWord[][] = [];
  let buffer: TimedSubtitleWord[] = [];
  for (const word of allWords) {
    buffer.push(word);
    const endsPhrase = /[.!?…,:;]$/.test(word.text);
    if (
      buffer.length >= safeMaxWords ||
      (endsPhrase && buffer.length >= Math.max(2, Math.floor(safeMaxWords * 0.55)))
    ) {
      lines.push(buffer);
      buffer = [];
    }
  }
  if (buffer.length > 0) {
    if (
      lines.length > 0 &&
      buffer.length === 1 &&
      lines[lines.length - 1].length + buffer.length <= safeMaxWords + 1
    ) {
      lines[lines.length - 1] = [...lines[lines.length - 1], ...buffer];
    } else {
      lines.push(buffer);
    }
  }

  if (subtitleLineGroupsCache.size >= MAX_SUBTITLE_CACHE_ENTRIES) {
    subtitleLineGroupsCache.clear();
  }
  subtitleLineGroupsCache.set(cacheKey, lines);
  return lines;
}

function formatSrtTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const totalMs = Math.round(clamped * 1000);
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMs % 60_000) / 1000);
  const millis = totalMs % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")},${String(millis).padStart(3, "0")}`;
}

/**
 * Mengekspor file softsub `.srt` bersih (standar YouTube Closed Captions SEO)
 * dengan estimasi timestamp proporsional per suku kata & chunking sesuai rasio video (9:16 vs 16:9).
 */
export function generateProjectSrt(
  scenes: readonly {
    narration: string;
    startSec: number;
    endSec: number;
    speechBounds?: SpeechAudioBounds | null;
  }[],
  options: {
    isPortrait?: boolean;
    style?: SubtitleStylePreset;
  } = {},
): string {
  const isPortrait = options.isPortrait ?? false;
  const maxWords = resolveSubtitleMaxWords(isPortrait, options.style);
  const maxWordsPerLine = isPortrait ? 4 : 7;
  const blocks: string[] = [];
  let cueIndex = 1;

  for (const scene of scenes) {
    const cleanText = (scene.narration || "").replace(/\s+/g, " ").trim();
    const sceneSpan = Math.max(0.25, scene.endSec - scene.startSec);
    if (!cleanText) continue;

    const bounds = scene.speechBounds;
    const hasBounds = Boolean(bounds && bounds.speechEndSec > bounds.speechStartSec + 0.08);
    const activeStartOffset = hasBounds
      ? Math.max(0, Math.min(sceneSpan - 0.15, bounds!.speechStartSec))
      : Math.min(0.08, sceneSpan * 0.04);
    const activeEndOffset = hasBounds
      ? Math.max(activeStartOffset + 0.15, Math.min(sceneSpan, bounds!.speechEndSec))
      : Math.max(activeStartOffset + 0.2, sceneSpan - 0.28);
    const activeSpan = activeEndOffset - activeStartOffset;
    const mapRatioToSec = (ratio: number): number => {
      const linearPos =
        hasBounds && bounds?.activityCurve && bounds.activityCurve.length >= 2
          ? invertActivityCurve(bounds.activityCurve, ratio)
          : Math.max(0, Math.min(1, ratio));
      return scene.startSec + activeStartOffset + linearPos * activeSpan;
    };

    const chunks = buildSubtitleChunks(cleanText, maxWords);
    for (let cIdx = 0; cIdx < chunks.length; cIdx += 1) {
      const chunk = chunks[cIdx];
      if (chunk.length === 0) continue;
      const startSec = mapRatioToSec(chunk[0].startRatio);
      const rawEndSec = mapRatioToSec(chunk[chunk.length - 1].endRatio);
      const nextChunkStart =
        cIdx + 1 < chunks.length && chunks[cIdx + 1].length > 0
          ? mapRatioToSec(chunks[cIdx + 1][0].startRatio)
          : scene.endSec;
      const endSec = Math.max(
        startSec + 0.16,
        Math.min(scene.endSec, Math.min(rawEndSec + 0.06, Math.max(startSec + 0.16, nextChunkStart - 0.02))),
      );

      // Untuk horizontal 16:9 (> maxWordsPerLine), pecah rapi menjadi maksimal 2 baris seimbang
      let formattedText: string;
      if (!isPortrait && chunk.length > maxWordsPerLine) {
        const splitIdx = Math.ceil(chunk.length / 2);
        const line1 = chunk.slice(0, splitIdx).map((w) => w.text).join(" ");
        const line2 = chunk.slice(splitIdx).map((w) => w.text).join(" ");
        formattedText = `${line1}\n${line2}`;
      } else {
        formattedText = chunk.map((w) => w.text).join(" ");
      }

      blocks.push(
        `${cueIndex}\n${formatSrtTimestamp(startSec)} --> ${formatSrtTimestamp(endSec)}\n${formattedText}`,
      );
      cueIndex += 1;
    }
  }

  return blocks.join("\n\n") + (blocks.length > 0 ? "\n" : "");
}

/**
 * Mengembalikan baris subtitle kinetik aktif + indeks kata yang sedang diucapkan
 * + progres chunk (`lineProgress`) untuk animasi pop-up masuk halus.
 */
export function getActiveKineticSubtitleLine(
  narration: string,
  sceneProgress: number,
  maxWordsPerLine = 4,
): KineticSubtitleLineState | null {
  const lines = buildSubtitleChunks(narration, maxWordsPerLine);
  if (lines.length === 0) {
    return null;
  }

  const clamped = Math.max(0, Math.min(0.9999, sceneProgress));

  const lineIndex = Math.max(
    0,
    lines.findIndex(
      (line) =>
        clamped >= line[0].startRatio &&
        clamped <= line[line.length - 1].endRatio,
    ),
  );
  const activeLine = lines[lineIndex] ?? lines[lines.length - 1];
  let activeWordIndex = activeLine.findIndex(
    (w) => clamped >= w.startRatio && clamped < w.endRatio,
  );
  if (activeWordIndex === -1) {
    activeWordIndex = activeLine.length - 1;
  }
  const activeWord = activeLine[activeWordIndex];
  const wordSpan = Math.max(0.0001, activeWord.endRatio - activeWord.startRatio);
  const activeWordProgress = Math.max(
    0,
    Math.min(1, (clamped - activeWord.startRatio) / wordSpan),
  );
  const lineStart = activeLine[0].startRatio;
  const lineSpan = Math.max(0.0001, activeLine[activeLine.length - 1].endRatio - lineStart);
  const lineProgress = Math.max(0, Math.min(1, (clamped - lineStart) / lineSpan));

  return {
    words: activeLine,
    activeWordIndex,
    activeWordProgress,
    lineIndex,
    lineProgress,
  };
}

let cachedGrainCanvas: HTMLCanvasElement | null = null;
const cachedGrainPatterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();

function ensureGrainTile(): HTMLCanvasElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  if (cachedGrainCanvas) {
    return cachedGrainCanvas;
  }
  const size = 160;
  const tile = document.createElement("canvas");
  tile.width = size;
  tile.height = size;
  const gctx = tile.getContext("2d");
  if (!gctx) {
    return null;
  }
  const imageData = gctx.createImageData(size, size);
  const data = imageData.data;
  // Seed deterministik ringan agar tekstur grain halus dan konsisten
  let seed = 1337;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const v = seed & 0xff;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 22;
  }
  gctx.putImageData(imageData, 0, 0);
  cachedGrainCanvas = tile;
  return tile;
}

/**
 * Menambahkan tekstur 35mm Film Grain super cepat berbasis offscreen pattern tile yang di-cache
 * (tanpa createPattern ulang per frame & tanpa overlay readback mahal).
 */
export function drawFilmGrain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frameIndex: number,
  strength: number,
): void {
  const s = Math.max(0, Math.min(1, strength));
  if (s <= 0.02) {
    return;
  }
  const tile = ensureGrainTile();
  if (!tile) {
    return;
  }
  let pattern = cachedGrainPatterns.get(ctx);
  if (!pattern) {
    const created = ctx.createPattern(tile, "repeat");
    if (!created) {
      return;
    }
    cachedGrainPatterns.set(ctx, created);
    pattern = created;
  }
  ctx.save();
  ctx.globalAlpha = Math.min(0.32, s * 0.30);
  const shiftX = (frameIndex * 37) % tile.width;
  const shiftY = (frameIndex * 53) % tile.height;
  ctx.translate(-shiftX, -shiftY);
  ctx.fillStyle = pattern;
  ctx.fillRect(shiftX, shiftY, width + tile.width, height + tile.height);
  ctx.restore();
}

/**
 * Menerapkan Color Grading sinematik non-destruktif di atas visual scene.
 */
export function applyColorGradeOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  grade: ColorGradePreset,
): void {
  if (grade === "none") {
    return;
  }
  ctx.save();
  const maxDim = Math.max(width, height);
  const minDim = Math.min(width, height);

  if (grade === "kodak_warm") {
    const warmGrad = ctx.createLinearGradient(0, 0, width, height);
    warmGrad.addColorStop(0, "rgba(245, 158, 11, 0.13)");
    warmGrad.addColorStop(0.52, "rgba(251, 146, 60, 0.05)");
    warmGrad.addColorStop(1, "rgba(15, 23, 42, 0.18)");
    ctx.fillStyle = warmGrad;
    ctx.fillRect(0, 0, width, height);

    const softVig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      minDim * 0.34,
      width * 0.5,
      height * 0.5,
      maxDim * 0.78,
    );
    softVig.addColorStop(0, "rgba(254, 243, 199, 0.03)");
    softVig.addColorStop(1, "rgba(24, 16, 12, 0.20)");
    ctx.fillStyle = softVig;
    ctx.fillRect(0, 0, width, height);
  } else if (grade === "golden_cinema") {
    // Split-tone sinematik Teal & Orange dengan highlight emas lembut di atas
    const tealOrange = ctx.createLinearGradient(0, 0, width, height);
    tealOrange.addColorStop(0, "rgba(251, 191, 36, 0.14)");
    tealOrange.addColorStop(0.48, "rgba(245, 158, 11, 0.04)");
    tealOrange.addColorStop(1, "rgba(13, 148, 136, 0.17)");
    ctx.fillStyle = tealOrange;
    ctx.fillRect(0, 0, width, height);

    const cinemaVig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      minDim * 0.28,
      width * 0.5,
      height * 0.5,
      maxDim * 0.74,
    );
    cinemaVig.addColorStop(0, "rgba(254, 240, 138, 0.04)");
    cinemaVig.addColorStop(1, "rgba(4, 18, 28, 0.30)");
    ctx.fillStyle = cinemaVig;
    ctx.fillRect(0, 0, width, height);
  } else if (grade === "cyber_neon") {
    const neonGrad = ctx.createLinearGradient(0, 0, width, height);
    neonGrad.addColorStop(0, "rgba(34, 211, 238, 0.12)");
    neonGrad.addColorStop(0.5, "rgba(139, 92, 246, 0.07)");
    neonGrad.addColorStop(1, "rgba(232, 121, 249, 0.12)");
    ctx.fillStyle = neonGrad;
    ctx.fillRect(0, 0, width, height);

    const rim = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      minDim * 0.36,
      width * 0.5,
      height * 0.5,
      maxDim * 0.78,
    );
    rim.addColorStop(0, "rgba(56, 189, 248, 0.03)");
    rim.addColorStop(1, "rgba(10, 8, 28, 0.22)");
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, width, height);
  } else if (grade === "vibrant_pop") {
    // Studio cerah & punchy: highlight hangat bersih + kontras tepi ringan
    const popGrad = ctx.createLinearGradient(0, 0, width, height);
    popGrad.addColorStop(0, "rgba(251, 113, 133, 0.09)");
    popGrad.addColorStop(0.5, "rgba(250, 204, 21, 0.06)");
    popGrad.addColorStop(1, "rgba(56, 189, 248, 0.09)");
    ctx.fillStyle = popGrad;
    ctx.fillRect(0, 0, width, height);

    const lift = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      minDim * 0.12,
      width * 0.5,
      height * 0.5,
      maxDim * 0.72,
    );
    lift.addColorStop(0, "rgba(255, 255, 255, 0.07)");
    lift.addColorStop(1, "rgba(15, 23, 42, 0.12)");
    ctx.fillStyle = lift;
    ctx.fillRect(0, 0, width, height);
  } else if (grade === "editorial_clean") {
    const cleanGrad = ctx.createLinearGradient(0, 0, 0, height);
    cleanGrad.addColorStop(0, "rgba(248, 250, 252, 0.05)");
    cleanGrad.addColorStop(1, "rgba(15, 23, 42, 0.09)");
    ctx.fillStyle = cleanGrad;
    ctx.fillRect(0, 0, width, height);
  } else if (grade === "documentary_matte") {
    const matte = ctx.createRadialGradient(
      width / 2,
      height / 2,
      minDim * 0.25,
      width / 2,
      height / 2,
      maxDim * 0.72,
    );
    matte.addColorStop(0, "rgba(148, 163, 184, 0.06)");
    matte.addColorStop(1, "rgba(2, 6, 23, 0.28)");
    ctx.fillStyle = matte;
    ctx.fillRect(0, 0, width, height);
  } else if (grade === "noir_thriller") {
    // Suspense gelap ber-vignette tebal dengan aksen teal-crimson halus
    const suspenseSplit = ctx.createLinearGradient(0, 0, width, height);
    suspenseSplit.addColorStop(0, "rgba(15, 118, 110, 0.12)");
    suspenseSplit.addColorStop(0.55, "rgba(2, 6, 23, 0.16)");
    suspenseSplit.addColorStop(1, "rgba(159, 18, 57, 0.15)");
    ctx.fillStyle = suspenseSplit;
    ctx.fillRect(0, 0, width, height);

    const deepVig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.46,
      minDim * 0.18,
      width * 0.5,
      height * 0.5,
      maxDim * 0.68,
    );
    deepVig.addColorStop(0, "rgba(148, 163, 184, 0.02)");
    deepVig.addColorStop(1, "rgba(2, 4, 14, 0.44)");
    ctx.fillStyle = deepVig;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

/**
 * Kilatan Chromatic Impact (RGB Split halus di pinggir layar pada 0.26 detik awal scene).
 */
export function drawChromaticImpactFlash(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sceneElapsedSec: number,
): void {
  if (sceneElapsedSec < 0 || sceneElapsedSec > 0.26) {
    return;
  }
  const intensity = 1 - sceneElapsedSec / 0.26;
  ctx.save();
  ctx.strokeStyle = `rgba(34, 211, 238, ${(0.24 * intensity).toFixed(3)})`;
  ctx.lineWidth = 6 * intensity;
  ctx.strokeRect(4, 4, width - 8, height - 8);
  ctx.strokeStyle = `rgba(244, 63, 94, ${(0.22 * intensity).toFixed(3)})`;
  ctx.lineWidth = 4 * intensity;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  ctx.restore();
}

/**
 * Menggambar coretan stabilo tangan organik di balik teks sorotan.
 */
export function drawHandHighlighter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  progress = 1,
): void {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0.01 || w <= 1) {
    return;
  }
  const drawW = w * p;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - 4, y + 3);
  ctx.quadraticCurveTo(x + drawW * 0.5, y - 3, x + drawW + 4, y + 2);
  ctx.lineTo(x + drawW + 2, y + h - 1);
  ctx.quadraticCurveTo(x + drawW * 0.45, y + h + 4, x - 5, y + h - 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Menggambar garis bawah kurva Bezier tangan yang sedikit tidak sempurna (organik).
 */
export function drawHandUnderline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  color: string,
  progress = 1,
): void {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0.01 || w <= 1) {
    return;
  }
  const drawW = w * p;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + drawW * 0.48, y + 4.5, x + drawW, y - 1);
  ctx.stroke();
  ctx.restore();
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        break;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

/**
 * Menggambar Hook Banner pembuka (muncul 0 – 2.4 detik pada Scene 1 untuk menahan retensi).
 */
export function drawHookBannerOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  padX: number,
  padTop: number,
  isPortrait: boolean,
  text: string,
  sceneElapsedSec: number,
): void {
  const clean = text.trim();
  if (!clean || sceneElapsedSec > 2.45) {
    return;
  }
  const enterT = Math.min(1, sceneElapsedSec / 0.32);
  const exitT =
    sceneElapsedSec > 2.0 ? Math.max(0, 1 - (sceneElapsedSec - 2.0) / 0.45) : 1;
  const spring = computeSpringOvershoot(enterT);
  const alpha = Math.min(1, enterT * 2) * exitT;
  if (alpha <= 0.02) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  const fontSize = isPortrait ? 24 : 22;
  ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
  const bannerText = clean.toUpperCase().slice(0, 44);
  const textW = ctx.measureText(bannerText).width;
  const boxW = Math.min(width - padX * 2, textW + 44);
  const boxH = isPortrait ? 48 : 44;
  const x = (width - boxW) / 2;
  const y = padTop + (isPortrait ? 58 : 54);

  ctx.translate(width / 2, y + boxH / 2);
  ctx.scale(0.84 + spring * 0.16, 0.84 + spring * 0.16);
  ctx.rotate(-0.015);
  ctx.translate(-width / 2, -(y + boxH / 2));

  drawRoundedBox(ctx, x, y, boxW, boxH, 12);
  ctx.fillStyle = "#facc15";
  ctx.fill();
  ctx.strokeStyle = "#090c12";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = "#090c12";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(bannerText, width / 2, y + boxH / 2 + 1, boxW - 28);
  ctx.restore();
}

/**
 * Menggambar Layout Infographic Slide: kartu-kartu poin bernomor yang muncul bertahap (staggered)
 * menggunakan Spring Physics langsung di HTML5 Canvas.
 */
export function drawInfographicSlideLayer(
  ctx: CanvasRenderingContext2D,
  params: {
    width: number;
    height: number;
    padX: number;
    isPortrait: boolean;
    title: string;
    points: readonly string[];
    accentColor: string;
    sceneElapsedSec: number;
    sceneProgress?: number;
  },
): void {
  const {
    width,
    height,
    padX,
    isPortrait,
    title,
    points,
    accentColor,
    sceneElapsedSec,
    sceneProgress = 1,
  } = params;

  ctx.save();
  const cardW = width - padX * 2;
  const headerY = isPortrait ? height * 0.28 : height * 0.24;

  // Judul Slide
  const titleT = Math.min(1, sceneElapsedSec / 0.38);
  ctx.globalAlpha = titleT;
  const headerFont = isPortrait ? 34 : 36;
  ctx.font = `800 ${headerFont}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const titleLines = wrapTextLines(ctx, title || "POIN UTAMA", cardW - 24, 2);
  const titleLineH = Math.round(headerFont * 1.2);

  // Garis stabilo judul
  const firstLineW = Math.min(
    cardW - 20,
    ctx.measureText(titleLines[0] ?? "").width + 16,
  );
  drawHandHighlighter(
    ctx,
    padX,
    headerY + titleLineH - 14,
    firstLineW,
    14,
    `${accentColor}55`,
    Math.min(1, sceneElapsedSec / 0.45),
  );

  ctx.fillStyle = "#ffffff";
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, padX + 4, headerY + idx * titleLineH, cardW - 12);
  });

  // Kartu poin beranimasi sinkron dengan progres penjelasan (sceneProgress)
  const visiblePoints = points.slice(0, 4);
  const syncStep = computeSyncedInfographicStep(
    visiblePoints.length,
    sceneProgress,
  );
  const startY = headerY + titleLines.length * titleLineH + (isPortrait ? 24 : 20);
  const gap = isPortrait ? 14 : 12;
  const itemFont = isPortrait ? 23 : 21;
  const itemH = isPortrait ? 84 : 72;

  visiblePoints.forEach((point, idx) => {
    const localT = syncStep.getPointReveal(idx);
    if (localT <= 0.01) {
      return;
    }
    const isActivePoint = idx === syncStep.activeIndex;
    const spring = computeSpringOvershoot(localT);
    const y = startY + idx * (itemH + gap);
    const slideX = (1 - spring) * 32;

    ctx.save();
    ctx.globalAlpha = isActivePoint
      ? Math.min(1, localT * 1.6)
      : Math.min(0.76, localT * 1.2);
    ctx.translate(slideX, 0);

    drawRoundedBox(ctx, padX, y, cardW, itemH, 18);
    ctx.fillStyle = isActivePoint
      ? "rgba(12, 20, 38, 0.92)"
      : "rgba(8, 13, 24, 0.76)";
    ctx.fill();
    ctx.strokeStyle = isActivePoint ? accentColor : "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = isActivePoint ? 2.6 : 1.2;
    ctx.stroke();

    // Badge nomor poin
    const badgeSize = isPortrait ? 42 : 36;
    const bx = padX + 16;
    const by = y + (itemH - badgeSize) / 2;
    drawRoundedBox(ctx, bx, by, badgeSize, badgeSize, 12);
    ctx.fillStyle = isActivePoint ? accentColor : "rgba(148, 163, 184, 0.35)";
    ctx.fill();

    ctx.fillStyle = isActivePoint ? "#090c12" : "#f8fafc";
    ctx.font = `900 ${isPortrait ? 21 : 19}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(idx + 1), bx + badgeSize / 2, by + badgeSize / 2 + 1);

    // Teks poin
    ctx.font = `${isActivePoint ? 700 : 500} ${itemFont}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = isActivePoint ? "#ffffff" : "#cbd5e1";
    ctx.textAlign = "left";
    const textX = bx + badgeSize + 16;
    const maxTextW = cardW - (textX - padX) - 18;
    const pLines = wrapTextLines(ctx, point, maxTextW, 2);
    const pLineH = Math.round(itemFont * 1.26);
    const textTop = y + (itemH - pLines.length * pLineH) / 2 + pLineH / 2;
    pLines.forEach((line, lIdx) => {
      ctx.fillText(line, textX, textTop + lIdx * pLineH, maxTextW);
    });
    ctx.restore();
  });

  ctx.restore();
}

/**
 * Menggambar Layout Chapter Bumper (kartu judul bab bergaya YouTube dokumenter).
 */
export function drawChapterBumperLayer(
  ctx: CanvasRenderingContext2D,
  params: {
    width: number;
    height: number;
    padX: number;
    isPortrait: boolean;
    sceneNumber: number;
    label: string;
    headline: string;
    accentColor: string;
    sceneElapsedSec: number;
  },
): void {
  const {
    width,
    height,
    padX,
    isPortrait,
    sceneNumber,
    label,
    headline,
    accentColor,
    sceneElapsedSec,
  } = params;

  const t = Math.min(1, sceneElapsedSec / 0.45);
  const spring = computeSpringOvershoot(t);

  ctx.save();
  ctx.globalAlpha = Math.min(1, t * 1.6);
  const centerY = height * 0.44;
  const maxW = width - padX * 2;

  ctx.translate(width / 2, centerY);
  ctx.scale(0.9 + spring * 0.1, 0.9 + spring * 0.1);
  ctx.translate(-width / 2, -centerY);

  // Pill nomor bab
  const pillText = `BAGIAN ${String(sceneNumber).padStart(2, "0")} · ${label.toUpperCase()}`.slice(
    0,
    38,
  );
  ctx.font = `800 ${isPortrait ? 18 : 17}px ui-monospace, SFMono-Regular, monospace`;
  const pillW = Math.min(maxW, ctx.measureText(pillText).width + 36);
  drawRoundedBox(ctx, (width - pillW) / 2, centerY - 108, pillW, 38, 19);
  ctx.fillStyle = `${accentColor}26`;
  ctx.fill();
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = "#f8fafc";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(pillText, width / 2, centerY - 89);

  // Judul utama bab
  const titleFont = isPortrait ? 48 : 56;
  ctx.font = `900 ${titleFont}px Inter, system-ui, sans-serif`;
  const lines = wrapTextLines(ctx, headline || label, maxW - 32, 3);
  const lineH = Math.round(titleFont * 1.18);
  const startY = centerY - ((lines.length - 1) * lineH) / 2 + 12;

  ctx.fillStyle = "#ffffff";
  lines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, startY + idx * lineH, maxW - 32);
  });

  // Garis aksen memanjang di bawah judul
  const barW = Math.min(260, maxW * 0.45) * Math.min(1, sceneElapsedSec / 0.55);
  drawRoundedBox(
    ctx,
    width / 2 - barW / 2,
    startY + lines.length * lineH + 14,
    barW,
    6,
    3,
  );
  ctx.fillStyle = accentColor;
  ctx.fill();
  ctx.restore();
}

/**
 * Menggambar Layout Notes Callout (kartu catatan editorial dengan coretan stabilo tangan).
 */
export function drawNotesCalloutLayer(
  ctx: CanvasRenderingContext2D,
  params: {
    width: number;
    height: number;
    padX: number;
    isPortrait: boolean;
    label: string;
    headline: string;
    narration: string;
    accentColor: string;
    sceneElapsedSec: number;
  },
): void {
  const {
    width,
    height,
    padX,
    isPortrait,
    label,
    headline,
    narration,
    accentColor,
    sceneElapsedSec,
  } = params;

  const t = Math.min(1, sceneElapsedSec / 0.42);
  const spring = computeSpringOvershoot(t);
  const cardW = width - padX * 2;
  const centerY = isPortrait ? height * 0.37 : height * 0.36;

  ctx.save();
  ctx.globalAlpha = Math.min(1, t * 1.8);
  ctx.translate(width / 2, centerY);
  ctx.rotate(-0.012);
  ctx.scale(0.92 + spring * 0.08, 0.92 + spring * 0.08);
  ctx.translate(-width / 2, -centerY);

  const headFont = isPortrait ? 34 : 36;
  ctx.font = `800 ${headFont}px Inter, system-ui, sans-serif`;
  const hLines = wrapTextLines(ctx, headline || label, cardW - 72, 3);
  const hLineH = Math.round(headFont * 1.22);

  const bodyFont = isPortrait ? 22 : 21;
  ctx.font = `500 ${bodyFont}px Inter, system-ui, sans-serif`;
  const bLines = wrapTextLines(ctx, narration, cardW - 72, 3);
  const bLineH = Math.round(bodyFont * 1.32);

  const cardH = 74 + hLines.length * hLineH + bLines.length * bLineH + 40;
  const cardY = centerY - cardH / 2;

  // Kartu kertas gelap editorial + strip warna kiri
  drawRoundedBox(ctx, padX, cardY, cardW, cardH, 22);
  ctx.fillStyle = "rgba(10, 15, 28, 0.88)";
  ctx.fill();
  ctx.strokeStyle = "rgba(250, 204, 21, 0.48)";
  ctx.lineWidth = 2;
  ctx.stroke();

  drawRoundedBox(ctx, padX + 12, cardY + 18, 7, cardH - 36, 4);
  ctx.fillStyle = "#facc15";
  ctx.fill();

  // Tag catatan
  ctx.font = `800 ${isPortrait ? 16 : 15}px ui-monospace, SFMono-Regular, monospace`;
  ctx.fillStyle = "#fde047";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(`CATATAN PENTING · ${label.toUpperCase()}`.slice(0, 40), padX + 38, cardY + 24);

  // Headline + stabilo
  ctx.font = `800 ${headFont}px Inter, system-ui, sans-serif`;
  const firstW = Math.min(cardW - 84, ctx.measureText(hLines[0] ?? "").width + 10);
  drawHandHighlighter(
    ctx,
    padX + 38,
    cardY + 56 + hLineH - 15,
    firstW,
    14,
    `${accentColor}55`,
    Math.min(1, sceneElapsedSec / 0.5),
  );
  ctx.fillStyle = "#ffffff";
  hLines.forEach((line, idx) => {
    ctx.fillText(line, padX + 38, cardY + 54 + idx * hLineH, cardW - 72);
  });

  // Kutipan ringkas
  const bodyTop = cardY + 62 + hLines.length * hLineH;
  ctx.font = `500 ${bodyFont}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = "#cbd5e1";
  bLines.forEach((line, idx) => {
    ctx.fillText(line, padX + 38, bodyTop + idx * bLineH, cardW - 72);
  });

  ctx.restore();
}

/**
 * Helper tipografi modern clean untuk subtitle: thin stroke (1.5–2px) + multi-layer soft dark drop-shadow
 * agar tetap sangat terbaca di background terang maupun gelap tanpa outline hitam tebal yang kaku.
 */
function drawCleanSoftShadowSubtitleText(
  ctx: CanvasRenderingContext2D,
  text: string,
  fillStyle: string,
  strokeWidth = 1.8,
  maxWidth?: number,
): void {
  const paint = (mode: "fill" | "stroke") => {
    if (mode === "stroke") {
      if (maxWidth !== undefined) ctx.strokeText(text, 0, 0, maxWidth);
      else ctx.strokeText(text, 0, 0);
    } else if (maxWidth !== undefined) {
      ctx.fillText(text, 0, 0, maxWidth);
    } else {
      ctx.fillText(text, 0, 0);
    }
  };

  // Multi-layer soft dark drop-shadow (wide ambient + mid depth + tight grounding)
  const shadows = [
    { color: "rgba(2, 6, 18, 0.50)", blur: 20, oy: 7 },
    { color: "rgba(4, 7, 16, 0.68)", blur: 10, oy: 4 },
    { color: "rgba(4, 7, 16, 0.85)", blur: 3.5, oy: 1.5 },
  ];
  for (const sh of shadows) {
    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.shadowColor = sh.color;
    ctx.shadowBlur = sh.blur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = sh.oy;
    paint("fill");
    ctx.restore();
  }

  // Thin subtle stroke (1.5px - 2px)
  if (strokeWidth > 0) {
    ctx.save();
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = "rgba(5, 8, 16, 0.72)";
    paint("stroke");
    ctx.restore();
  }

  ctx.save();
  ctx.fillStyle = fillStyle;
  paint("fill");
  ctx.restore();
}

/**
 * Menggambar Word-by-Word Kinetic Karaoke Subtitle langsung di Canvas (ekspor .webm):
 * - Mendukung preset `dynamic_shorts` (Hormozi/Kapital, 2–4 kata, pop-up halus, box/warna kata aktif)
 *   dan `clean_longform` (YouTube 16:9, 5–8 kata/baris maks 2 baris, putih bersih + highlight kata aktif)
 * - Active Word Highlight: warna aksen `#FFD600` / `#00E5FF` + spring scale 1.08–1.12
 * - Tipografi modern: thin stroke 1.5–2px + multi-layer soft dark drop-shadow (anti-outline kaku)
 * - Safe-zone ketat: menghindari 20% bawah (9:16) dan tidak menabrak maskot ALBET STUDIO!
 */
export function drawKineticSubtitle(
  ctx: CanvasRenderingContext2D,
  params: {
    width: number;
    height: number;
    padX: number;
    isPortrait: boolean;
    narration: string;
    sceneProgress: number;
    style: SubtitleStylePreset;
    accentColor: string;
    subtitleAccentColor?: string;
    subtitleBackgroundEnabled?: boolean;
    subtitleScale?: number;
    frameless?: boolean;
    avoidMascotSide?: "left" | "right" | null;
  },
): void {
  const {
    width,
    height,
    padX,
    isPortrait,
    narration,
    sceneProgress,
    style,
    accentColor,
    subtitleAccentColor,
    subtitleBackgroundEnabled = true,
    subtitleScale = 1,
    frameless = false,
    avoidMascotSide = null,
  } = params;

  const safeScale = Math.max(
    0.65,
    Math.min(1.5, Number.isFinite(subtitleScale) ? subtitleScale : 1),
  );
  const isDynamicShorts = style === "dynamic_shorts";
  const isCleanLongform = style === "clean_longform";
  const effectiveAccent =
    subtitleAccentColor ||
    (style === "kinetic_glow" ? "#00E5FF" : "#FFD600");

  // Gaya Video 1 (Stickman 3D / TikTok Pop): 1 kata tajam per ketukan
  if (style === "word_pop_outline") {
    const allWords = buildTimedSubtitleWords(narration);
    if (allWords.length === 0) return;
    const clamped = Math.max(0, Math.min(0.9999, sceneProgress));
    let activeIdx = allWords.findIndex(
      (w) => clamped >= w.startRatio && clamped < w.endRatio,
    );
    if (activeIdx === -1) activeIdx = allWords.length - 1;
    const activeWord = allWords[activeIdx];
    const span = Math.max(0.0001, activeWord.endRatio - activeWord.startRatio);
    const wordP = Math.max(0, Math.min(1, (clamped - activeWord.startRatio) / span));
    const popScale = 1 + Math.sin(Math.min(1, wordP * 3.2) * Math.PI * 0.5) * 0.12;

    ctx.save();
    const fontSize = Math.round((isPortrait ? 52 : 48) * safeScale);
    ctx.font = `900 ${fontSize}px 'Montserrat', 'Poppins', 'Inter', system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const centerX =
      !isPortrait && avoidMascotSide === "left"
        ? width * 0.6
        : !isPortrait && avoidMascotSide === "right"
          ? width * 0.4
          : width / 2;
    const centerY = height * (isPortrait ? 0.68 : 0.8);

    ctx.translate(centerX, centerY);
    ctx.scale(popScale, popScale);
    drawCleanSoftShadowSubtitleText(
      ctx,
      activeWord.text.toUpperCase(),
      "#FFFFFF",
      2,
      width - padX * 1.4,
    );
    ctx.restore();
    return;
  }

  const maxWords = resolveSubtitleMaxWords(isPortrait, style);
  const lineState = getActiveKineticSubtitleLine(
    narration,
    sceneProgress,
    maxWords,
  );
  if (!lineState || lineState.words.length === 0) {
    return;
  }

  ctx.save();
  const isKinetic =
    isDynamicShorts || style === "kinetic_marker" || style === "kinetic_glow";
  const useUppercase = isDynamicShorts;
  const useFramelessModern =
    !subtitleBackgroundEnabled || frameless || isDynamicShorts || isCleanLongform;

  const baseFontSize = isDynamicShorts
    ? isPortrait
      ? 44
      : 40
    : isCleanLongform
      ? isPortrait
        ? 30
        : 31
      : isKinetic
        ? isPortrait
          ? 38
          : 34
        : isPortrait
          ? 29
          : 27;
  const fontSize = Math.max(16, Math.round(baseFontSize * safeScale));

  const fontFamily = isDynamicShorts
    ? "'Montserrat', 'Poppins', 'Arial Black', system-ui, sans-serif"
    : "'Montserrat', 'Inter', system-ui, sans-serif";
  const baseWeight = isDynamicShorts ? 900 : isCleanLongform ? 700 : isKinetic ? 800 : 700;
  ctx.font = `${baseWeight} ${fontSize}px ${fontFamily}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";

  // Spring / ease-out scale kata aktif (1.08–1.12, target ~1.10) agar ritme Hormozi/Karaoke super hidup
  const springPhase = Math.min(1, lineState.activeWordProgress * 3.4);
  const springOvershoot = 1 - Math.pow(1 - springPhase, 3) * Math.cos(springPhase * Math.PI * 1.15);
  const targetBoost = isCleanLongform ? 0.085 : 0.11;
  const activePopScale = 1 + Math.max(0, Math.min(0.12, springOvershoot * targetBoost));

  // Efek pop-up halus saat chunk baru masuk pada `dynamic_shorts`
  const chunkEnterP = Math.min(1, lineState.lineProgress / 0.16);
  const chunkEase = 1 - Math.pow(1 - chunkEnterP, 3);
  const chunkPopScale = isDynamicShorts ? 0.92 + 0.08 * chunkEase : 1;
  const chunkPopOffsetY = isDynamicShorts ? (1 - chunkEase) * 10 : 0;

  const spaceW = Math.max(fontSize * 0.28, ctx.measureText(" ").width * 1.15);

  // Safe-zone horizontal anti-tabrak maskot ALBET STUDIO (otomatis bergeser menjauhi posisi maskot kiri/kanan)
  const leftMargin =
    !isPortrait && avoidMascotSide === "left"
      ? Math.round(width * 0.27)
      : !isPortrait && avoidMascotSide === "right"
        ? Math.max(padX, Math.round(width * 0.06))
        : isPortrait && avoidMascotSide === "left"
          ? Math.round(width * 0.14)
          : isPortrait
            ? Math.round(width * 0.07)
            : Math.max(padX, Math.round(width * 0.12));
  const rightMargin =
    !isPortrait && avoidMascotSide === "right"
      ? Math.round(width * 0.27)
      : !isPortrait && avoidMascotSide === "left"
        ? Math.max(padX, Math.round(width * 0.06))
        : isPortrait && avoidMascotSide === "right"
          ? Math.round(width * 0.14)
          : isPortrait
            ? Math.round(width * 0.07)
            : Math.max(padX, Math.round(width * 0.12));
  const safeSpanW = Math.max(240, width - leftMargin - rightMargin);
  const maxRowW = safeSpanW - 28;
  const centerX = leftMargin + safeSpanW / 2;

  type MeasuredWord = TimedSubtitleWord & {
    displayText: string;
    width: number;
    renderWidth: number;
    index: number;
  };
  const maxWordsInRow = isPortrait ? 4 : isCleanLongform ? 7 : 6;
  const rows: MeasuredWord[][] = [];
  let currentRow: MeasuredWord[] = [];
  let currentRowW = 0;

  lineState.words.forEach((w, index) => {
    const displayText = useUppercase ? w.text.toUpperCase() : w.text;
    const ww = ctx.measureText(displayText).width;
    const isActive = index === lineState.activeWordIndex;
    const activeChipPad =
      isActive && (isDynamicShorts || (style === "kinetic_marker" && !useFramelessModern))
        ? 18
        : 4;
    const rw = isActive ? ww * activePopScale + activeChipPad : ww;
    const needed = currentRow.length === 0 ? rw : currentRowW + spaceW + rw;
    const hitRowWordCap =
      currentRow.length >= maxWordsInRow &&
      lineState.words.length - index >= 2;
    if ((needed > maxRowW || hitRowWordCap) && currentRow.length > 0 && rows.length < 1) {
      rows.push(currentRow);
      currentRow = [{ ...w, displayText, width: ww, renderWidth: rw, index }];
      currentRowW = rw;
    } else {
      currentRow.push({ ...w, displayText, width: ww, renderWidth: rw, index });
      currentRowW = needed;
    }
  });
  if (currentRow.length > 0) {
    rows.push(currentRow);
  }

  const lineH = Math.round(fontSize * (isDynamicShorts ? 1.24 : 1.32));
  const padBoxX = isKinetic ? 26 : 24;
  const padBoxY = isKinetic ? 12 : 12;
  const rowWidths = rows.map(
    (row) =>
      row.reduce((sum, item) => sum + item.renderWidth, 0) +
      Math.max(0, row.length - 1) * spaceW,
  );
  const widest = Math.max(...rowWidths);
  const boxW = Math.min(safeSpanW, widest + padBoxX * 2);
  const boxH = rows.length * lineH + padBoxY * 2;
  const anchorCenterY = height * getSubtitleAnchorYRatio(isPortrait, style);
  const boxX = centerX - boxW / 2;
  const boxY = anchorCenterY - boxH / 2;

  ctx.translate(centerX, anchorCenterY + chunkPopOffsetY);
  if (chunkPopScale !== 1) {
    ctx.scale(chunkPopScale, chunkPopScale);
  }
  ctx.translate(-centerX, -anchorCenterY);

  // Latar belakang kotak subtitle sinematik (hanya untuk preset pill/lower_third non-frameless)
  if (!useFramelessModern) {
    const boxRadius = style === "lower_third_clean" ? 14 : 20;
    drawRoundedBox(ctx, boxX, boxY + 6, boxW, boxH, boxRadius);
    ctx.fillStyle = "rgba(2, 6, 23, 0.34)";
    ctx.fill();

    const pillGrad = ctx.createLinearGradient(0, boxY, 0, boxY + boxH);
    if (style === "lower_third_clean") {
      pillGrad.addColorStop(0, "rgba(10, 16, 30, 0.86)");
      pillGrad.addColorStop(1, "rgba(5, 9, 18, 0.90)");
    } else {
      pillGrad.addColorStop(0, "rgba(12, 18, 32, 0.78)");
      pillGrad.addColorStop(1, "rgba(6, 10, 20, 0.84)");
    }
    drawRoundedBox(ctx, boxX, boxY, boxW, boxH, boxRadius);
    ctx.fillStyle = pillGrad;
    ctx.fill();
    ctx.strokeStyle =
      style === "kinetic_glow"
        ? "rgba(0, 229, 255, 0.36)"
        : "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1.25;
    ctx.stroke();

    if (style === "lower_third_clean") {
      drawRoundedBox(ctx, boxX + 2, boxY + 10, 4, boxH - 20, 2);
      ctx.fillStyle = accentColor;
      ctx.fill();
    }
  }

  // Gambar tiap kata terpusat dengan Active Word Highlight + thin stroke (1.5–2px) + multi-layer soft drop-shadow
  rows.forEach((row, rIdx) => {
    const rowW = rowWidths[rIdx];
    let cursorX = centerX - rowW / 2;
    const y = boxY + padBoxY + rIdx * lineH + lineH / 2;

    for (const item of row) {
      const isActive = item.index === lineState.activeWordIndex;
      const isSpoken = item.index < lineState.activeWordIndex;
      const wordCenterX = cursorX + item.renderWidth / 2;

      const activeColor =
        item.highlight === "danger" ? "#fb7185" : effectiveAccent;

      const shakeX =
        isKinetic && isActive && item.highlight === "danger"
          ? Math.sin(lineState.activeWordProgress * Math.PI * 5) * 1.6
          : 0;

      ctx.save();
      ctx.translate(wordCenterX + shakeX, y);

      // Highlight box modern di balik kata aktif khusus `dynamic_shorts` (atau pill `kinetic_marker`), hanya jika latar subtitle aktif
      if (subtitleBackgroundEnabled && isActive && isDynamicShorts) {
        const chipW = item.width * activePopScale + 18;
        const chipH = fontSize * 1.14;
        ctx.save();
        ctx.shadowColor = "rgba(2, 6, 18, 0.48)";
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 5;
        drawRoundedBox(ctx, -chipW / 2, -chipH / 2, chipW, chipH, 10);
        ctx.fillStyle =
          item.highlight === "danger"
            ? "rgba(244, 63, 94, 0.88)"
            : effectiveAccent === "#00E5FF"
              ? "rgba(0, 229, 255, 0.24)"
              : "rgba(255, 214, 0, 0.22)";
        ctx.fill();
        ctx.strokeStyle =
          item.highlight === "danger"
            ? "rgba(255, 228, 230, 0.45)"
            : effectiveAccent === "#00E5FF"
              ? "rgba(0, 229, 255, 0.65)"
              : "rgba(255, 214, 0, 0.60)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      } else if (subtitleBackgroundEnabled && isActive && style === "kinetic_marker" && !useFramelessModern) {
        const chipW = item.width * activePopScale + 16;
        const chipH = fontSize * 1.12;
        drawRoundedBox(ctx, -chipW / 2, -chipH / 2, chipW, chipH, 10);
        ctx.fillStyle =
          item.highlight === "danger"
            ? "rgba(244, 63, 94, 0.24)"
            : "rgba(255, 214, 0, 0.18)";
        ctx.fill();
      }

      if (isActive) {
        ctx.scale(activePopScale, activePopScale);
      }

      if (isKinetic && item.highlight === "underline" && (isActive || isSpoken)) {
        drawHandUnderline(
          ctx,
          -item.width / 2,
          fontSize * 0.44,
          item.width,
          activeColor,
          1,
        );
      }

      ctx.font = `${isActive && isCleanLongform ? 800 : baseWeight} ${fontSize}px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const fillCol = isActive
        ? isDynamicShorts && item.highlight === "danger"
          ? "#FFFFFF"
          : activeColor
        : isCleanLongform
          ? item.highlight === "accent" && isSpoken
            ? effectiveAccent
            : "#FFFFFF"
          : isSpoken
            ? "#FFFFFF"
            : "rgba(241, 245, 249, 0.84)";

      if (useFramelessModern) {
        // Thin stroke 1.5–2px + multi-layer soft dark drop-shadow (modern & clean!)
        drawCleanSoftShadowSubtitleText(
          ctx,
          item.displayText,
          fillCol,
          isDynamicShorts ? 2.0 : 1.6,
        );
      } else {
        ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
        ctx.fillText(item.displayText, 0, 2);
        ctx.fillStyle = fillCol;
        ctx.fillText(item.displayText, 0, 0);
      }

      ctx.restore();
      cursorX += item.renderWidth + spaceW;
    }
  });

  ctx.restore();
}
