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
  const amp = 0.0085 * s;
  const xRatio =
    (Math.sin(elapsedSec * 1.13) * 0.62 + Math.cos(elapsedSec * 2.41) * 0.38) *
    amp;
  const yRatio =
    (Math.cos(elapsedSec * 0.97) * 0.65 + Math.sin(elapsedSec * 2.09) * 0.35) *
    amp;
  const rotationRad =
    (Math.sin(elapsedSec * 0.78) * 0.6 + Math.cos(elapsedSec * 1.67) * 0.4) *
    0.009 *
    s;
  return { xRatio, yRatio, rotationRad };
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

/**
 * Menghitung perkiraan jumlah suku kata Bahasa Indonesia agar bobot durasi kata di subtitle
 * jauh lebih akurat mengikuti tempo ucapan narator (vokal, diftong, angka, & jeda tanda baca).
 */
export function countIndonesianSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!clean) {
    return 1;
  }
  // Angka biasanya diucapkan lebih panjang ("100" -> seratus, "2025" -> dua ribu...)
  if (/^\d+$/.test(clean)) {
    return Math.min(8, Math.max(2, clean.length * 1.6));
  }
  const vowelClusters = clean.match(/[aiueo]+/g);
  const baseSyllables = vowelClusters ? vowelClusters.length : Math.ceil(clean.length / 3);
  return Math.max(1, Math.min(9, baseSyllables));
}

export interface SpeechAudioBounds {
  speechStartSec: number;
  speechEndSec: number;
}

/**
 * Mendeteksi awal (onset) dan akhir (offset) suara bicara nyata dari sampel PCM mentah
 * berbasis RMS window 20ms, mengabaikan leading/trailing silence dari mesin TTS.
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
  return { speechStartSec, speechEndSec };
}

export function detectAudioSpeechBounds(
  audioBuffer: AudioBuffer,
): SpeechAudioBounds {
  const channel = audioBuffer.getChannelData(0);
  return detectSpeechBoundsFromSamples(channel, audioBuffer.sampleRate);
}

/**
 * Memetakan waktu berjalan di dalam scene (`sceneElapsedSec`) ke progres suara bicara (0..1)
 * yang terkunci ketat pada rentang bicara nyata (`speechStartSec..speechEndSec`),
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
    return Math.max(0, Math.min(1, (sceneElapsedSec - bounds.speechStartSec) / span));
  }
  // Fallback bila belum ada AudioBuffer: kompensasi leading silence 0.06s & trailing breath 0.35s
  const estStart = Math.min(0.08, safeDuration * 0.04);
  const estEnd = Math.max(estStart + 0.35, safeDuration - 0.32);
  return Math.max(0, Math.min(1, (sceneElapsedSec - estStart) / (estEnd - estStart)));
}

/**
 * Memecah narasi menjadi deretan kata dengan rasio waktu proporsional terhadap suku kata
 * Bahasa Indonesia dan jeda tanda baca (elipsis/titik/koma mendapat bobot jeda napas nyata).
 */
export function buildTimedSubtitleWords(narration: string): TimedSubtitleWord[] {
  const cleaned = narration.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return [];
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
  return rawWords.map((word, idx) => {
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
}

/**
 * Mengembalikan baris subtitle kinetik aktif + indeks kata yang sedang diucapkan.
 */
export function getActiveKineticSubtitleLine(
  narration: string,
  sceneProgress: number,
  maxWordsPerLine = 5,
): KineticSubtitleLineState | null {
  const allWords = buildTimedSubtitleWords(narration);
  if (allWords.length === 0) {
    return null;
  }

  const clamped = Math.max(0, Math.min(0.9999, sceneProgress));

  // Kelompokkan menjadi baris 4-6 kata agar ritme baca nyaman
  const lines: TimedSubtitleWord[][] = [];
  let buffer: TimedSubtitleWord[] = [];
  for (const word of allWords) {
    buffer.push(word);
    const endsPhrase = /[.!?…,:;]$/.test(word.text);
    if (
      buffer.length >= maxWordsPerLine ||
      (endsPhrase && buffer.length >= Math.max(3, Math.floor(maxWordsPerLine * 0.6)))
    ) {
      lines.push(buffer);
      buffer = [];
    }
  }
  if (buffer.length > 0) {
    if (lines.length > 0 && buffer.length <= 2) {
      lines[lines.length - 1] = [...lines[lines.length - 1], ...buffer];
    } else {
      lines.push(buffer);
    }
  }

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

  return {
    words: activeLine,
    activeWordIndex,
    activeWordProgress,
  };
}

let cachedGrainCanvas: HTMLCanvasElement | null = null;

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
    const v = (seed & 0xff);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 28;
  }
  gctx.putImageData(imageData, 0, 0);
  cachedGrainCanvas = tile;
  return tile;
}

/**
 * Menambahkan tekstur 35mm Film Grain super cepat berbasis offscreen pattern tile.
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
  const pattern = ctx.createPattern(tile, "repeat");
  if (!pattern) {
    return;
  }
  ctx.save();
  ctx.globalAlpha = Math.min(0.45, s * 0.42);
  ctx.globalCompositeOperation = "overlay";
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
  if (grade === "kodak_warm") {
    const warmGrad = ctx.createLinearGradient(0, 0, width, height);
    warmGrad.addColorStop(0, "rgba(245, 158, 11, 0.11)");
    warmGrad.addColorStop(0.55, "rgba(251, 146, 60, 0.04)");
    warmGrad.addColorStop(1, "rgba(15, 23, 42, 0.16)");
    ctx.fillStyle = warmGrad;
    ctx.fillRect(0, 0, width, height);
  } else if (grade === "cyber_neon") {
    const neonGrad = ctx.createLinearGradient(0, 0, width, height);
    neonGrad.addColorStop(0, "rgba(34, 211, 238, 0.10)");
    neonGrad.addColorStop(0.5, "rgba(139, 92, 246, 0.06)");
    neonGrad.addColorStop(1, "rgba(232, 121, 249, 0.10)");
    ctx.fillStyle = neonGrad;
    ctx.fillRect(0, 0, width, height);
  } else if (grade === "editorial_clean") {
    ctx.fillStyle = "rgba(248, 250, 252, 0.035)";
    ctx.fillRect(0, 0, width, height);
  } else if (grade === "documentary_matte") {
    const matte = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.25,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72,
    );
    matte.addColorStop(0, "rgba(148, 163, 184, 0.05)");
    matte.addColorStop(1, "rgba(2, 6, 23, 0.26)");
    ctx.fillStyle = matte;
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
 * Menggambar Word-by-Word Kinetic Subtitle langsung di Canvas (untuk ekspor .webm).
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
  } = params;

  const maxWords =
    style === "lower_third_clean"
      ? isPortrait
        ? 7
        : 11
      : isPortrait
        ? 5
        : 8;
  const lineState = getActiveKineticSubtitleLine(
    narration,
    sceneProgress,
    maxWords,
  );
  if (!lineState || lineState.words.length === 0) {
    return;
  }

  ctx.save();
  const isKinetic = style === "kinetic_marker" || style === "kinetic_glow";
  const fontSize = isKinetic
    ? isPortrait
      ? 36
      : 34
    : isPortrait
      ? 26
      : 25;
  ctx.font = `${isKinetic ? 800 : 600} ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  const spaceW = ctx.measureText(" ").width * 1.15;
  const maxBoxW = width - padX * 2 - 48;

  // Susun kata menjadi 1-2 baris terpusat
  type MeasuredWord = TimedSubtitleWord & { width: number; index: number };
  const rows: MeasuredWord[][] = [];
  let currentRow: MeasuredWord[] = [];
  let currentRowW = 0;

  lineState.words.forEach((w, index) => {
    const ww = ctx.measureText(w.text).width;
    const needed = currentRow.length === 0 ? ww : currentRowW + spaceW + ww;
    if (needed > maxBoxW && currentRow.length > 0 && rows.length < 2) {
      rows.push(currentRow);
      currentRow = [{ ...w, width: ww, index }];
      currentRowW = ww;
    } else {
      currentRow.push({ ...w, width: ww, index });
      currentRowW = needed;
    }
  });
  if (currentRow.length > 0) {
    rows.push(currentRow);
  }

  const lineH = Math.round(fontSize * 1.38);
  const padBoxX = isKinetic ? 28 : 26;
  const padBoxY = isKinetic ? 18 : 16;
  const rowWidths = rows.map(
    (row) =>
      row.reduce((sum, item) => sum + item.width, 0) +
      Math.max(0, row.length - 1) * spaceW,
  );
  const widest = Math.max(...rowWidths);
  const boxW = Math.min(width - padX * 2, widest + padBoxX * 2);
  const boxH = rows.length * lineH + padBoxY * 2;
  const boxX = (width - boxW) / 2;
  const bottomMargin =
    style === "lower_third_clean"
      ? isPortrait
        ? 110
        : 62
      : isPortrait
        ? 168
        : 92;
  const boxY = height - bottomMargin - boxH;

  // Latar belakang kotak subtitle
  drawRoundedBox(
    ctx,
    boxX,
    boxY,
    boxW,
    boxH,
    style === "lower_third_clean" ? 12 : 18,
  );
  ctx.fillStyle =
    style === "lower_third_clean"
      ? "rgba(6, 10, 20, 0.88)"
      : "rgba(5, 9, 18, 0.78)";
  ctx.fill();
  ctx.strokeStyle =
    style === "kinetic_glow"
      ? "rgba(34, 211, 238, 0.35)"
      : "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (style === "lower_third_clean") {
    drawRoundedBox(ctx, boxX, boxY + 8, 5, boxH - 16, 3);
    ctx.fillStyle = accentColor;
    ctx.fill();
  }

  // Gambar tiap kata dengan efek sorotan real-time
  rows.forEach((row, rIdx) => {
    const rowW = rowWidths[rIdx];
    let x = width / 2 - rowW / 2;
    const y = boxY + padBoxY + rIdx * lineH + lineH / 2;

    for (const item of row) {
      const isActive = item.index === lineState.activeWordIndex;
      const isSpoken = item.index < lineState.activeWordIndex;

      if (style === "kinetic_marker" && isActive) {
        const markerColor =
          item.highlight === "danger" ? "#f43f5e" : "#facc15";
        drawHandHighlighter(
          ctx,
          x - 3,
          y - fontSize * 0.52,
          item.width + 6,
          fontSize * 1.06,
          markerColor,
          Math.min(1, 0.4 + lineState.activeWordProgress * 1.4),
        );
      } else if (style === "kinetic_glow" && isActive) {
        drawRoundedBox(
          ctx,
          x - 6,
          y - fontSize * 0.56,
          item.width + 12,
          fontSize * 1.12,
          10,
        );
        ctx.fillStyle =
          item.highlight === "danger"
            ? "rgba(244, 63, 94, 0.35)"
            : "rgba(34, 211, 238, 0.28)";
        ctx.fill();
      } else if (
        isKinetic &&
        item.highlight === "underline" &&
        (isActive || isSpoken)
      ) {
        drawHandUnderline(ctx, x, y + fontSize * 0.45, item.width, "#facc15", 1);
      }

      const shakeX =
        isKinetic && isActive && item.highlight === "danger"
          ? Math.sin(lineState.activeWordProgress * Math.PI * 6) * 3
          : 0;

      ctx.fillStyle =
        style === "kinetic_marker" && isActive
          ? item.highlight === "danger"
            ? "#ffffff"
            : "#090c12"
          : style === "kinetic_glow" && isActive
            ? "#67e8f9"
            : isActive
              ? "#ffffff"
              : isSpoken
                ? "#f1f5f9"
                : "rgba(226, 232, 240, 0.72)";

      ctx.fillText(item.text, x + shakeX, y);
      x += item.width + spaceW;
    }
  });

  ctx.restore();
}
