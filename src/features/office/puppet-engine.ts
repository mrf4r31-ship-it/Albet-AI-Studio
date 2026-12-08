import {
  DEFAULT_BRAND_MASCOT_CONFIG,
  normalizeBrandMascotConfig,
  type BrandMascotConfig,
  type PuppetPresetId,
} from "../../agents/cinematic-types.ts";
import type { VoiceEmotion } from "../../agents/voice-emotion.ts";

export interface LipSyncEnvelope {
  stepSec: number;
  levels: readonly number[];
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Mengekstrak kurva amplitudo RMS per ~33ms (30 fps) dari AudioBuffer
 * lengkap dengan 3-tap pre-smoothing + asymmetric attack/release envelope
 * agar gerak rahang/mulut 2D Puppet responsif saat membuka & lembut saat menutup.
 */
export function extractAudioLipSyncEnvelope(
  audioBuffer: AudioBuffer,
  stepSec = 1 / 30,
): LipSyncEnvelope {
  const channel = audioBuffer.getChannelData(0);
  const sampleRate = audioBuffer.sampleRate;
  const windowSamples = Math.max(64, Math.floor(sampleRate * stepSec));
  const rawLevels: number[] = [];

  for (let start = 0; start < channel.length; start += windowSamples) {
    const end = Math.min(channel.length, start + windowSamples);
    let sumSq = 0;
    for (let i = start; i < end; i += 1) {
      const v = channel[i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    const normalized = Math.max(0, Math.min(1, (rms - 0.012) * 5.2));
    rawLevels.push(normalized);
  }

  // Asymmetric attack/release smoothing (buka cepat, tutup lembut seperti rahang manusia)
  const levels: number[] = [];
  let curr = 0;
  for (let i = 0; i < rawLevels.length; i += 1) {
    const prev = i > 0 ? rawLevels[i - 1] : rawLevels[i];
    const next = i + 1 < rawLevels.length ? rawLevels[i + 1] : rawLevels[i];
    const target = rawLevels[i] <= 0.001 ? 0 : prev * 0.18 + rawLevels[i] * 0.64 + next * 0.18;
    const alpha = target > curr ? 0.62 : 0.26;
    curr = curr + (target - curr) * alpha;
    levels.push(curr < 0.015 ? 0 : Number(curr.toFixed(3)));
  }

  return { stepSec, levels };
}

/**
 * Mengambil level bukaan mulut pada waktu `audioTimeSec` dengan interpolasi linear
 * antar-sampel agar animasi 60fps 100% mulus tanpa loncatan stepped.
 */
export function getMouthLevelAt(
  envelope: LipSyncEnvelope | undefined,
  audioTimeSec: number,
): number {
  if (!envelope || envelope.levels.length === 0 || audioTimeSec < 0) {
    return 0;
  }
  const exactIdx = audioTimeSec / envelope.stepSec;
  const lo = Math.floor(exactIdx);
  if (lo < 0 || lo >= envelope.levels.length) {
    return 0;
  }
  const hi = Math.min(envelope.levels.length - 1, lo + 1);
  const frac = exactIdx - lo;
  return envelope.levels[lo] * (1 - frac) + envelope.levels[hi] * frac;
}

/**
 * Kurva bicara organik fallback (saat audio buffer belum siap):
 * ritme suku kata natural (~3-4 Hz) + jeda napas antar frasa sehingga mulut menutup
 * lembut di jeda kata, bukan bergetar cepat terus-menerus.
 */
export function computeOrganicSpeechMouthLevel(
  timeSec: number,
  isSpeaking = true,
  durationSec?: number,
): number {
  if (!isSpeaking) return 0;
  const t = Math.max(0, timeSec);
  if (durationSec !== undefined && durationSec > 0.5) {
    if (t < 0.06 || t > durationSec - 0.22) {
      return 0;
    }
  }
  const phrasePhase = t % 1.75;
  let phraseEnv = 1;
  if (phrasePhase > 1.48) {
    const pauseU = (phrasePhase - 1.48) / 0.27;
    phraseEnv = Math.max(0, (1 - Math.sin(pauseU * Math.PI)) * 0.22);
  } else {
    const edgeIn = smoothstep(0, 0.1, phrasePhase);
    const edgeOut = 1 - smoothstep(1.36, 1.48, phrasePhase);
    phraseEnv = edgeIn * edgeOut;
  }

  const syllable =
    0.5 * (0.5 + 0.5 * Math.sin(t * 17.8)) +
    0.32 * (0.5 + 0.5 * Math.sin(t * 11.2 + 1.05)) +
    0.18 * (0.5 + 0.5 * Math.sin(t * 6.1 + 2.2));
  const wordEnv = 0.66 + 0.34 * (0.5 + 0.5 * Math.sin(t * 4.6 + 0.35));
  const shaped = Math.pow(Math.max(0, (syllable - 0.25) / 0.75), 1.18);
  return Math.max(0, Math.min(0.9, shaped * wordEnv * phraseEnv));
}

/**
 * Menghitung posisi floating aman avatar agar TIDAK PERNAH menabrak judul atas (top headline),
 * subtitle tengah-bawah, maupun kolom ikon kanan TikTok/Reels (9:16).
 */
export function getPuppetAnchorPosition(
  width: number,
  height: number,
  isPortrait: boolean,
): { cx: number; cy: number; size: number } {
  if (isPortrait) {
    const size = Math.min(width * 0.175, 122);
    return {
      cx: width * 0.165,
      cy: height * 0.535,
      size,
    };
  }
  const size = Math.min(height * 0.21, 144);
  return {
    cx: width * 0.895,
    cy: height * 0.77,
    size,
  };
}

/**
 * Kurva kedipan mata manusiawi yang asimetris & tidak metronomik:
 * - Interval organik bervariasi (~3.2s - 4.1s) + sesekali double-blink lembut
 * - Menutup cepat (34% durasi), tahan singkat di dasar (12%), membuka lebih lambat-lembut (54% ease-out).
 */
export function computeNaturalBlinkAmount(elapsedSec: number): number {
  const cycleLen = 19.2;
  const t = Math.max(0, elapsedSec) % cycleLen;
  const schedule: readonly [number, number, number][] = [
    [3.24, 0.2, 1.0],
    [7.35, 0.2, 1.0],
    [10.55, 0.18, 1.0],
    [14.7, 0.17, 1.0],
    [15.02, 0.2, 0.92], // Natural subtle double-blink
    [18.3, 0.19, 1.0],
  ];
  let peak = 0;
  for (const [startT, durT, maxAmp] of schedule) {
    if (t >= startT && t <= startT + durT) {
      const u = (t - startT) / durT;
      let val: number;
      if (u < 0.34) {
        const c = u / 0.34;
        val = c * c * (3 - 2 * c);
      } else if (u < 0.46) {
        val = 1;
      } else {
        const o = (u - 0.46) / 0.54;
        val = Math.pow(1 - o, 2.35);
      }
      if (val * maxAmp > peak) {
        peak = val * maxAmp;
      }
    }
  }
  return Math.max(0, Math.min(1, peak));
}

/**
 * Albet AI Studio v4.0 — Korean Manhwa / Webtoon Charismatic Young Man Mascot (HTML5 Canvas).
 * 100% sinkron dengan `render_chibi_mascot_frame` di backend (`backend/mascot_overlay.py`):
 * - Proporsi pria muda Korean Manhwa modern (waist-up three-quarter, bahu bidang, leher atletis, rahang tajam, 5 jari anatomis)
 * - Bebas elemen chibi/kekanak-kanakan (tanpa blush pipi, tanpa kepala kebesaran)
 * - Identitas khas: rambut messy dark navy-black + 1 ahoge hidup, mata biru safir tajam bercahaya,
 *   hoodie biru royal ("ALBET STUDIO" statis tajam), jaket outer dark teal disampirkan santai di bahu
 * - Animasi 24/30/60fps mulus: subtle breathing bahu, kedipan mata natural, ayunan rambut/ahoge, gestur menunjuk halus, lip-sync
 */
export type AnimeHostExpression =
  | "shocked"
  | "idea"
  | "curious"
  | "authoritative"
  | "enthusiastic"
  | "happy"
  | "wink"
  | "worried";

export type ManhwaGestureId =
  | "point"
  | "crossed"
  | "thinking"
  | "idea"
  | "thumbsup"
  | "shocked";

const MANHWA_MASTER_ASSETS = {
  point_left: "/assets/mascot-manhwa-left.png",
  point_right: "/assets/mascot-manhwa-right.png",
  crossed: "/assets/mascot-manhwa-crossed.png",
  thinking: "/assets/mascot-manhwa-thinking.png",
  idea: "/assets/mascot-manhwa-idea.png",
  thumbsup: "/assets/mascot-manhwa-thumbsup.png",
  shocked: "/assets/mascot-manhwa-shocked.png",
} as const;

type ManhwaSpriteKey = keyof typeof MANHWA_MASTER_ASSETS;

interface ManhwaRigSpec {
  eyes: readonly [
    readonly [number, number, number, number],
    readonly [number, number, number, number],
  ];
  mouth: readonly [number, number, number, number, number];
}

// Kalibrasi terukur pixel-akurat untuk ke-7 sprite 540x724 (100% sinkron dengan backend/mascot_overlay.py!)
const MANHWA_RIG_TABLE: Record<ManhwaSpriteKey, ManhwaRigSpec> = {
  crossed: {
    eyes: [
      [0.391, 0.273, 0.464, 0.289],
      [0.525, 0.272, 0.597, 0.289],
    ],
    mouth: [0.496, 0.3665, 0.045, 0.009, -0.06],
  },
  idea: {
    eyes: [
      [0.39, 0.274, 0.464, 0.293],
      [0.529, 0.274, 0.597, 0.293],
    ],
    mouth: [0.5, 0.3645, 0.058, 0.013, 0.28],
  },
  point_left: {
    eyes: [
      [0.401, 0.27, 0.473, 0.289],
      [0.536, 0.271, 0.608, 0.29],
    ],
    mouth: [0.5, 0.3635, 0.053, 0.01, 0.18],
  },
  point_right: {
    eyes: [
      [0.39, 0.271, 0.462, 0.29],
      [0.525, 0.27, 0.597, 0.289],
    ],
    mouth: [0.498, 0.3635, 0.053, 0.01, 0.18],
  },
  shocked: {
    eyes: [
      [0.385, 0.27, 0.46, 0.292],
      [0.529, 0.269, 0.604, 0.29],
    ],
    mouth: [0.498, 0.368, 0.044, 0.013, -0.18],
  },
  thinking: {
    eyes: [
      [0.39, 0.271, 0.462, 0.29],
      [0.524, 0.271, 0.597, 0.289],
    ],
    mouth: [0.501, 0.3635, 0.053, 0.011, 0.1],
  },
  thumbsup: {
    eyes: [
      [0.39, 0.273, 0.462, 0.289],
      [0.527, 0.272, 0.597, 0.289],
    ],
    mouth: [0.499, 0.3655, 0.062, 0.014, 0.32],
  },
};

interface ManhwaEyeCanvasRig {
  idx: number;
  rx0: number;
  ry0: number;
  rw: number;
  rh: number;
  ox0: number;
  oy0: number;
  ox1: number;
  oy1: number;
  lidCanvas: HTMLCanvasElement;
  maskCanvas: HTMLCanvasElement;
  avgSkin: readonly [number, number, number];
}

interface ManhwaMouthCanvasRig {
  cx: number;
  cy: number;
  rx0: number;
  ry0: number;
  rw: number;
  rh: number;
  coverCanvas: HTMLCanvasElement;
  smileBias: number;
  skin: readonly [number, number, number];
}

interface ManhwaCanvasRig {
  sw: number;
  sh: number;
  eyes: readonly ManhwaEyeCanvasRig[];
  mouth: ManhwaMouthCanvasRig;
}

const manhwaRigCache: Partial<Record<ManhwaSpriteKey, ManhwaCanvasRig | null>> = {};
let sharedEyeScratchCanvas: HTMLCanvasElement | null = null;

function isWarmSkinRgba(r: number, g: number, b: number, a: number): boolean {
  return a > 180 && r > 152 && g > 120 && r - b >= 11;
}

function isLitSkinRgba(r: number, g: number, b: number, a: number): boolean {
  return a > 180 && r > 200 && g > 170 && r - b >= 14;
}

function buildManhwaCanvasRig(
  sprite: HTMLImageElement,
  spriteKey: ManhwaSpriteKey,
): ManhwaCanvasRig | null {
  if (typeof document === "undefined") return null;
  const sw = sprite.naturalWidth;
  const sh = sprite.naturalHeight;
  if (sw < 64 || sh < 64) return null;

  try {
    // Ekstrak area wajah saja (ringan <1ms!) untuk analisis warna kulit & poni anti-overlap
    const cropX = Math.max(0, Math.floor(sw * 0.32));
    const cropY = Math.max(0, Math.floor(sh * 0.23));
    const cropW = Math.min(sw - cropX, Math.ceil(sw * 0.36));
    const cropH = Math.min(sh - cropY, Math.ceil(sh * 0.19));

    const srcCanvas = document.createElement("canvas");
    srcCanvas.width = cropW;
    srcCanvas.height = cropH;
    const sctx = srcCanvas.getContext("2d", { willReadFrequently: true });
    if (!sctx) return null;
    sctx.drawImage(sprite, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
    const imgData = sctx.getImageData(0, 0, cropW, cropH).data;

    const getPx = (gx: number, gy: number): [number, number, number, number] => {
      const lx = Math.max(0, Math.min(cropW - 1, gx - cropX));
      const ly = Math.max(0, Math.min(cropH - 1, gy - cropY));
      const off = (ly * cropW + lx) * 4;
      return [imgData[off], imgData[off + 1], imgData[off + 2], imgData[off + 3]];
    };

    const cfg = MANHWA_RIG_TABLE[spriteKey] ?? MANHWA_RIG_TABLE.point_right;
    const eyes: ManhwaEyeCanvasRig[] = [];

    for (let idxE = 0; idxE < cfg.eyes.length; idxE += 1) {
      const [ex0R, ey0R, ex1R, ey1R] = cfg.eyes[idxE];
      const bx0 = Math.max(cropX, Math.floor(ex0R * sw) - 4);
      const bx1 = Math.min(cropX + cropW - 1, Math.floor(ex1R * sw) + 4);

      // 1. Connected-component bola mata (iris biru -> sklera -> pupil dalam)
      const seeds: [number, number][] = [];
      let iy0 = Math.floor(ey0R * sh);
      let iy1 = Math.floor(ey1R * sh);
      for (
        let y = Math.max(cropY, Math.floor(ey0R * sh) - 1);
        y <= Math.min(cropY + cropH - 1, Math.floor(ey1R * sh) + 1);
        y += 1
      ) {
        for (
          let x = Math.max(cropX, Math.floor(ex0R * sw) - 1);
          x <= Math.min(cropX + cropW - 1, Math.floor(ex1R * sw) + 1);
          x += 1
        ) {
          const [r, , b, a] = getPx(x, y);
          if (a > 180 && b > r + 15 && b > 82) {
            seeds.push([x, y]);
          }
        }
      }
      if (seeds.length > 0) {
        iy0 = seeds.reduce((acc, p) => Math.min(acc, p[1]), seeds[0][1]);
        iy1 = seeds.reduce((acc, p) => Math.max(acc, p[1]), seeds[0][1]);
      }

      const eyeOpen = new Set<number>();
      const encode = (x: number, y: number) => y * sw + x;
      const queue: [number, number][] = [];
      for (const s of seeds) {
        const k = encode(s[0], s[1]);
        if (!eyeOpen.has(k)) {
          eyeOpen.add(k);
          queue.push(s);
        }
      }

      let head = 0;
      const minY = Math.max(cropY, iy0 - 4);
      const maxY = Math.min(cropY + cropH - 1, iy1 + 4);
      while (head < queue.length) {
        const [cx, cy] = queue[head];
        head += 1;
        const dirs = [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ];
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < bx0 || nx > bx1 || ny < minY || ny > maxY) continue;
          const nk = encode(nx, ny);
          if (eyeOpen.has(nk)) continue;
          const [r, g, b, a] = getPx(nx, ny);
          if (a < 180) continue;
          const isBlue = b > r + 9 && b > 60;
          const isSclera = r > 128 && g > 130 && b > 138 && r - b < 17;
          const isPupil = ny >= iy0 + 1 && ny <= iy1 - 1 && r < 95 && g < 100 && b < 125;
          if (isBlue || isSclera || isPupil) {
            eyeOpen.add(nk);
            queue.push([nx, ny]);
          }
        }
      }

      if (eyeOpen.size === 0) {
        for (let y = Math.floor(ey0R * sh); y <= Math.floor(ey1R * sh); y += 1) {
          for (let x = Math.floor(ex0R * sw); x <= Math.floor(ex1R * sw); x += 1) {
            eyeOpen.add(encode(x, y));
          }
        }
      }

      const colBounds = new Map<number, [number, number]>();
      let ox0 = sw;
      let ox1 = 0;
      let oy0 = sh;
      let oy1 = 0;
      eyeOpen.forEach((k) => {
        const x = k % sw;
        const y = Math.floor(k / sw);
        if (x < ox0) ox0 = x;
        if (x > ox1) ox1 = x;
        if (y < oy0) oy0 = y;
        if (y > oy1) oy1 = y;
        const cur = colBounds.get(x);
        if (!cur) {
          colBounds.set(x, [y, y]);
        } else {
          colBounds.set(x, [Math.min(cur[0], y), Math.max(cur[1], y)]);
        }
      });

      // Sampel warna kulit pipi hangat di bawah mata
      let cR = 0;
      let cG = 0;
      let cB = 0;
      let cN = 0;
      for (let x = Math.floor(ex0R * sw); x <= Math.floor(ex1R * sw); x += 1) {
        for (let dy = 4; dy < 10; dy += 1) {
          const sy = Math.min(cropY + cropH - 1, Math.floor(ey1R * sh) + dy);
          const [r, g, b, a] = getPx(x, sy);
          if (isLitSkinRgba(r, g, b, a)) {
            cR += r;
            cG += g;
            cB += b;
            cN += 1;
          }
        }
      }
      const avgSkin: [number, number, number] =
        cN > 0
          ? [Math.round(cR / cN), Math.round(cG / cN), Math.round(cB / cN)]
          : [242, 212, 194];

      const maskSet = new Set<number>(eyeOpen);
      const colSkin = new Map<number, [number, number, number]>();
      const allXs = Array.from(colBounds.keys()).sort((a, b) => a - b);
      const extBounds = new Map<number, [number, number]>(colBounds);
      if (allXs.length > 0) {
        const firstBound = colBounds.get(allXs[0])!;
        const lastBound = colBounds.get(allXs[allXs.length - 1])!;
        for (let d = 1; d <= 3; d += 1) {
          const lx = allXs[0] - d;
          const rx = allXs[allXs.length - 1] + d;
          if (lx >= cropX) extBounds.set(lx, firstBound);
          if (rx < cropX + cropW) extBounds.set(rx, lastBound);
        }
      }

      extBounds.forEach(([ty, by], x) => {
        let sR = 0;
        let sG = 0;
        let sB = 0;
        let sN = 0;
        for (let dy = 3; dy < 8; dy += 1) {
          const sy = Math.min(cropY + cropH - 1, by + dy);
          const [r, g, b, a] = getPx(x, sy);
          if (isWarmSkinRgba(r, g, b, a)) {
            sR += r;
            sG += g;
            sB += b;
            sN += 1;
          }
        }
        colSkin.set(
          x,
          sN > 0 ? [Math.round(sR / sN), Math.round(sG / sN), Math.round(sB / sN)] : avgSkin,
        );

        const inCore = colBounds.has(x);
        const startY = inCore ? ty : Math.min(cropY + cropH - 1, ty + 2);
        let foundSkinY: number | null = null;
        for (let step = 1; step < 8; step += 1) {
          const uy = startY - step;
          if (uy < cropY) break;
          const [r, g, b, a] = getPx(x, uy);
          if (isWarmSkinRgba(r, g, b, a)) {
            foundSkinY = uy;
            break;
          }
        }
        if (foundSkinY !== null) {
          const endY = inCore ? startY : startY + 1;
          for (let uy = foundSkinY + 1; uy < endY; uy += 1) {
            const [r, g, b, a] = getPx(x, uy);
            if (!isWarmSkinRgba(r, g, b, a)) {
              maskSet.add(encode(x, uy));
            }
          }
          if (foundSkinY >= cropY + 2) {
            const pA = getPx(x, foundSkinY - 1);
            const pB = getPx(x, foundSkinY - 2);
            if (!isWarmSkinRgba(pA[0], pA[1], pA[2], pA[3]) && isWarmSkinRgba(pB[0], pB[1], pB[2], pB[3])) {
              maskSet.add(encode(x, foundSkinY));
              maskSet.add(encode(x, foundSkinY - 1));
            }
          }
        }

        if (inCore && by + 2 < cropY + cropH) {
          const p2 = getPx(x, by + 2);
          const p1 = getPx(x, by + 1);
          if (isWarmSkinRgba(p2[0], p2[1], p2[2], p2[3]) && !isWarmSkinRgba(p1[0], p1[1], p1[2], p1[3])) {
            maskSet.add(encode(x, by + 1));
          }
        }
      });

      let mx0 = sw;
      let mx1 = 0;
      let my0 = sh;
      let my1 = 0;
      maskSet.forEach((k) => {
        const x = k % sw;
        const y = Math.floor(k / sw);
        if (x < mx0) mx0 = x;
        if (x > mx1) mx1 = x;
        if (y < my0) my0 = y;
        if (y > my1) my1 = y;
      });

      const pad = 2;
      const rx0 = Math.max(0, mx0 - pad);
      const ry0 = Math.max(0, my0 - pad);
      const rx1 = Math.min(sw - 1, mx1 + pad);
      const ry1 = Math.min(sh - 1, my1 + pad);
      const rw = rx1 - rx0 + 1;
      const rh = ry1 - ry0 + 1;

      const lidCanvas = document.createElement("canvas");
      lidCanvas.width = rw;
      lidCanvas.height = rh;
      const lctx = lidCanvas.getContext("2d")!;
      const lidData = lctx.createImageData(rw, rh);

      const maskCanvas = document.createElement("canvas");
      maskCanvas.width = rw;
      maskCanvas.height = rh;
      const mctx = maskCanvas.getContext("2d")!;
      const maskData = mctx.createImageData(rw, rh);

      // Core mask grid untuk feathering 1px yang mulus
      const coreGrid = new Uint8Array(rw * rh);
      maskSet.forEach((k) => {
        const x = k % sw;
        const y = Math.floor(k / sw);
        const lx = x - rx0;
        const ly = y - ry0;
        if (lx >= 0 && lx < rw && ly >= 0 && ly < rh) {
          coreGrid[ly * rw + lx] = 1;
        }
      });

      for (let ly = 0; ly < rh; ly += 1) {
        const gy = ry0 + ly;
        const fy = Math.max(0, Math.min(1, (gy - oy0) / Math.max(1, oy1 - oy0)));
        const shade = 1 - 0.055 * Math.pow(fy, 1.3);
        for (let lx = 0; lx < rw; lx += 1) {
          const idx = ly * rw + lx;
          let alpha = 0;
          if (coreGrid[idx] === 1) {
            alpha = 255;
          } else {
            // Feather 1px di tepi batas mask
            let nbr = 0;
            for (let dy = -1; dy <= 1; dy += 1) {
              for (let dx = -1; dx <= 1; dx += 1) {
                const nx = lx + dx;
                const ny = ly + dy;
                if (nx >= 0 && nx < rw && ny >= 0 && ny < rh && coreGrid[ny * rw + nx] === 1) {
                  nbr += 1;
                }
              }
            }
            if (nbr > 0) {
              alpha = Math.min(220, Math.round((nbr / 5) * 190));
            }
          }
          if (alpha > 0) {
            const [sr, sg, sb] = colSkin.get(rx0 + lx) ?? avgSkin;
            const off = idx * 4;
            lidData.data[off] = Math.round(sr * shade);
            lidData.data[off + 1] = Math.round(sg * shade * 0.985);
            lidData.data[off + 2] = Math.round(sb * shade * 0.975);
            lidData.data[off + 3] = alpha;
            maskData.data[off] = 255;
            maskData.data[off + 1] = 255;
            maskData.data[off + 2] = 255;
            maskData.data[off + 3] = alpha;
          }
        }
      }
      lctx.putImageData(lidData, 0, 0);
      mctx.putImageData(maskData, 0, 0);

      eyes.push({
        idx: idxE,
        rx0,
        ry0,
        rw,
        rh,
        ox0,
        oy0,
        ox1,
        oy1,
        lidCanvas,
        maskCanvas,
        avgSkin,
      });
    }

    // 2. Tambalan kulit mulut seamless — interpolasi per-kolom dari tepi atas/bawah lokal (bebas oval pucat & bayangan hidung!)
    const [mcxR, mcyR, mhwR, mhhR, smileBias] = cfg.mouth;
    const mcx = mcxR * sw;
    const mcy = mcyR * sh;
    const pw = Math.ceil(mhwR * sw) + 8;
    const ph = Math.ceil(mhhR * sh) + 5;
    const mrx0 = Math.max(cropX, Math.floor(mcx) - pw);
    const mry0 = Math.max(cropY, Math.floor(mcy) - ph);
    const mrx1 = Math.min(cropX + cropW - 1, Math.floor(mcx) + pw);
    const mry1 = Math.min(cropY + cropH - 1, Math.floor(mcy) + ph);
    const mrw = mrx1 - mrx0 + 1;
    const mrh = mry1 - mry0 + 1;

    const borderLums: number[] = [];
    let bR = 0, bG = 0, bB = 0, bN = 0;
    for (let lx = 0; lx < mrw; lx += 1) {
      const gx = mrx0 + lx;
      const ys = [
        Math.max(cropY, mry0 - 2),
        Math.min(cropY + cropH - 1, mry1 + 2),
        Math.min(cropY + cropH - 1, mry1 + 3),
      ];
      for (const sy of ys) {
        const [r, g, b, a] = getPx(gx, sy);
        if (isWarmSkinRgba(r, g, b, a)) {
          borderLums.push(0.299 * r + 0.587 * g + 0.114 * b);
          bR += r; bG += g; bB += b; bN += 1;
        }
      }
    }
    borderLums.sort((a, b) => a - b);
    const medLum = borderLums.length > 0 ? borderLums[Math.floor(borderLums.length / 2)] : 215;
    const fbSkin: [number, number, number] =
      bN > 0 ? [Math.round(bR / bN), Math.round(bG / bN), Math.round(bB / bN)] : [242, 212, 194];

    const isCleanMouthSkin = (r: number, g: number, b: number, a: number): boolean => {
      if (!isWarmSkinRgba(r, g, b, a)) return false;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      return lum >= medLum - 13 && lum <= medLum + 18;
    };

    const fillAndSmoothRow = (
      rawCols: ([number, number, number] | null)[],
    ): [number, number, number][] => {
      const validIdx: number[] = [];
      for (let i = 0; i < rawCols.length; i += 1) {
        if (rawCols[i] !== null) validIdx.push(i);
      }
      if (validIdx.length === 0) {
        return rawCols.map(() => [fbSkin[0], fbSkin[1], fbSkin[2]]);
      }
      const filled: [number, number, number][] = [];
      for (let i = 0; i < rawCols.length; i += 1) {
        const v = rawCols[i];
        if (v !== null) {
          filled.push([v[0], v[1], v[2]]);
        } else {
          let leftI = validIdx[0];
          let rightI = validIdx[validIdx.length - 1];
          for (const k of validIdx) {
            if (k < i) leftI = k;
            if (k > i) {
              rightI = k;
              break;
            }
          }
          const lv = rawCols[leftI] ?? fbSkin;
          const rv = rawCols[rightI] ?? fbSkin;
          if (rightI === leftI) {
            filled.push([lv[0], lv[1], lv[2]]);
          } else {
            const t = (i - leftI) / (rightI - leftI);
            filled.push([
              lv[0] * (1 - t) + rv[0] * t,
              lv[1] * (1 - t) + rv[1] * t,
              lv[2] * (1 - t) + rv[2] * t,
            ]);
          }
        }
      }
      const smoothed: [number, number, number][] = [];
      for (let i = 0; i < filled.length; i += 1) {
        let sr = 0, sg = 0, sb = 0, cnt = 0;
        for (let d = -2; d <= 2; d += 1) {
          const j = Math.max(0, Math.min(filled.length - 1, i + d));
          sr += filled[j][0]; sg += filled[j][1]; sb += filled[j][2]; cnt += 1;
        }
        smoothed.push([sr / cnt, sg / cnt, sb / cnt]);
      }
      return smoothed;
    };

    const rawTop: ([number, number, number] | null)[] = [];
    const rawBot: ([number, number, number] | null)[] = [];
    for (let lx = 0; lx < mrw; lx += 1) {
      const gx = mrx0 + lx;
      let tr = 0, tg = 0, tb = 0, tn = 0;
      for (const d of [1, 2, 3]) {
        const p = getPx(gx, Math.max(cropY, mry0 - d));
        if (isCleanMouthSkin(p[0], p[1], p[2], p[3])) {
          tr += p[0]; tg += p[1]; tb += p[2]; tn += 1;
        }
      }
      rawTop.push(tn > 0 ? [Math.round(tr / tn), Math.round(tg / tn), Math.round(tb / tn)] : null);

      let br = 0, bg = 0, bb = 0, bn = 0;
      for (const d of [1, 2, 3, 4]) {
        const p = getPx(gx, Math.min(cropY + cropH - 1, mry1 + d));
        if (isCleanMouthSkin(p[0], p[1], p[2], p[3])) {
          br += p[0]; bg += p[1]; bb += p[2]; bn += 1;
        }
      }
      rawBot.push(bn > 0 ? [Math.round(br / bn), Math.round(bg / bn), Math.round(bb / bn)] : null);
    }

    const topRow = fillAndSmoothRow(rawTop);
    const botRow = fillAndSmoothRow(rawBot);
    const midBot = botRow[Math.floor(mrw / 2)] ?? fbSkin;
    const cRgb: [number, number, number] = [Math.round(midBot[0]), Math.round(midBot[1]), Math.round(midBot[2])];

    const coverCanvas = document.createElement("canvas");
    coverCanvas.width = mrw;
    coverCanvas.height = mrh;
    const cctx = coverCanvas.getContext("2d")!;
    const covData = cctx.createImageData(mrw, mrh);

    for (let ly = 0; ly < mrh; ly += 1) {
      const fy = ly / Math.max(1, mrh - 1);
      const ny = (ly - mrh * 0.5) / Math.max(1, mrh * 0.48);
      for (let lx = 0; lx < mrw; lx += 1) {
        const nx = (lx - mrw * 0.5) / Math.max(1, mrw * 0.48);
        const dist = Math.hypot(nx, ny);
        if (dist <= 1.04) {
          const alphaF = 1 - smoothstep(0.76, 1.04, dist);
          const [tr, tg, tb] = topRow[lx];
          const [br, bg, bb] = botRow[lx];
          const off = (ly * mrw + lx) * 4;
          covData.data[off] = Math.round(tr * (1 - fy) + br * fy);
          covData.data[off + 1] = Math.round(tg * (1 - fy) + bg * fy);
          covData.data[off + 2] = Math.round(tb * (1 - fy) + bb * fy);
          covData.data[off + 3] = Math.round(255 * alphaF);
        }
      }
    }
    cctx.putImageData(covData, 0, 0);

    return {
      sw,
      sh,
      eyes,
      mouth: {
        cx: mcx,
        cy: mcy,
        rx0: mrx0,
        ry0: mry0,
        rw: mrw,
        rh: mrh,
        coverCanvas,
        smileBias,
        skin: cRgb,
      },
    };
  } catch {
    return null;
  }
}

function getOrBuildManhwaCanvasRig(
  sprite: HTMLImageElement,
  spriteKey: ManhwaSpriteKey,
): ManhwaCanvasRig | null {
  if (spriteKey in manhwaRigCache) {
    return manhwaRigCache[spriteKey] ?? null;
  }
  const rig = buildManhwaCanvasRig(sprite, spriteKey);
  manhwaRigCache[spriteKey] = rig;
  return rig;
}

const manhwaMasterCache: Record<ManhwaSpriteKey, HTMLImageElement | null> & {
  started: boolean;
} = {
  point_left: null,
  point_right: null,
  crossed: null,
  thinking: null,
  idea: null,
  thumbsup: null,
  shocked: null,
  started: false,
};

let manhwaPreloadPromise: Promise<void> | null = null;

/**
 * Memilih 1 dari 6 gesture Korean Manhwa secara dinamis berdasarkan emosi, sceneIndex,
 * dan durasi berjalan di scene (berganti halus di tengah scene panjang > 4.5 detik agar tidak monoton!).
 */
export function resolveManhwaGesture(params: {
  emotion: VoiceEmotion;
  expressionOverride?: AnimeHostExpression;
  sceneIndex?: number;
  sceneElapsedSec?: number;
  isStaticThumbnail?: boolean;
}): ManhwaGestureId {
  const {
    emotion,
    expressionOverride,
    sceneIndex = 0,
    sceneElapsedSec = 0,
    isStaticThumbnail = false,
  } = params;

  if (expressionOverride) {
    if (expressionOverride === "shocked" || expressionOverride === "worried") return "shocked";
    if (expressionOverride === "curious") return "thinking";
    if (expressionOverride === "idea") return "idea";
    if (expressionOverride === "authoritative") return "crossed";
    if (expressionOverride === "happy" || expressionOverride === "enthusiastic") return "thumbsup";
    return "point";
  }

  // Pada video berjalan, ganti pose halus 1x setiap ~4.8 detik agar karakter hidup & tidak statis!
  const beatStep = isStaticThumbnail ? 0 : Math.floor(Math.max(0, sceneElapsedSec) / 4.8);
  const idx = Math.abs(sceneIndex) + beatStep;

  if (emotion === "empathetic") {
    return beatStep % 2 === 0 ? "shocked" : "thinking";
  }
  if (emotion === "curious") {
    return beatStep % 2 === 0 ? "thinking" : "idea";
  }
  if (emotion === "authoritative") {
    return idx % 2 === 0 ? "crossed" : "point";
  }
  if (emotion === "enthusiastic") {
    return idx % 2 === 0 ? "thumbsup" : "idea";
  }
  const cycle: readonly ManhwaGestureId[] = [
    "point",
    "idea",
    "crossed",
    "thumbsup",
    "thinking",
    "shocked",
  ];
  return cycle[idx % cycle.length];
}

const manhwaSpriteListeners = new Set<() => void>();

function notifyManhwaSpriteListeners(): void {
  for (const listener of manhwaSpriteListeners) {
    try {
      listener();
    } catch {
      // Abaikan error listener eksternal
    }
  }
}

/**
 * Berlangganan pembaruan saat sprite PNG transparan Albet Manhwa selesai dimuat,
 * agar kanvas Live Preview langsung re-render walau dalam kondisi jeda (paused).
 */
export function subscribeManhwaMascotSprites(listener: () => void): () => void {
  manhwaSpriteListeners.add(listener);
  if (typeof window !== "undefined" && !manhwaMasterCache.started) {
    void preloadManhwaMascotSprites();
  }
  return () => {
    manhwaSpriteListeners.delete(listener);
  };
}

export function areManhwaMascotSpritesLoaded(): boolean {
  const keys = Object.keys(MANHWA_MASTER_ASSETS) as ManhwaSpriteKey[];
  return keys.some((key) => {
    const img = manhwaMasterCache[key];
    return Boolean(img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
  });
}

/**
 * Memuat seluruh 7 sprite cutout RGBA Masterpiece Korean Manhwa v4.0 (6 gesture, termasuk point kiri/kanan).
 * Aman dipanggil di SSR / Node.js test runner (langsung resolve tanpa error).
 */
export function preloadManhwaMascotSprites(): Promise<void> {
  if (typeof window === "undefined" || typeof Image === "undefined") {
    return Promise.resolve();
  }
  if (manhwaPreloadPromise) {
    return manhwaPreloadPromise;
  }
  manhwaMasterCache.started = true;
  const keys = Object.keys(MANHWA_MASTER_ASSETS) as ManhwaSpriteKey[];
  const loadKey = (key: ManhwaSpriteKey): Promise<void> =>
    new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        manhwaMasterCache[key] = img;
        notifyManhwaSpriteListeners();
        resolve();
      };
      img.onerror = () => resolve();
      img.src = MANHWA_MASTER_ASSETS[key];
    });
  manhwaPreloadPromise = Promise.all(keys.map(loadKey)).then(() => {
    notifyManhwaSpriteListeners();
  });
  return manhwaPreloadPromise;
}

function getLoadedManhwaMasterSprite(
  facingDir: number,
  gesture: ManhwaGestureId,
): { img: HTMLImageElement; isFlipped: boolean; gesture: ManhwaGestureId } | null {
  if (typeof window === "undefined" || typeof Image === "undefined") {
    return null;
  }
  if (!manhwaMasterCache.started) {
    void preloadManhwaMascotSprites();
  }
  const key: ManhwaSpriteKey =
    gesture === "point"
      ? facingDir < 0
        ? "point_left"
        : "point_right"
      : gesture;
  const isFlipped = gesture === "point" && facingDir < 0;
  const img = manhwaMasterCache[key];
  if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
    return { img, isFlipped, gesture };
  }
  // Fallback ke point sprite bila gesture spesifik masih loading
  const fallbackKey: ManhwaSpriteKey = facingDir < 0 ? "point_left" : "point_right";
  const fb = manhwaMasterCache[fallbackKey];
  if (fb && fb.complete && fb.naturalWidth > 0 && fb.naturalHeight > 0) {
    return { img: fb, isFlipped: facingDir < 0, gesture: "point" };
  }
  return null;
}

function drawManhwaMasterSpriteRig(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLImageElement,
  params: {
    anchorX: number;
    anchorY: number;
    heightPx: number;
    facingDir: number;
    elapsedSec: number;
    popScale: number;
    popOffsetY: number;
    transAlpha?: number;
    mouthLevel: number;
    blinkAmt: number;
    isCurious: boolean;
    isIdea: boolean;
    isWink: boolean;
    isStaticThumbnail: boolean;
    isFlipped: boolean;
    gesture: ManhwaGestureId;
  },
): void {
  const {
    anchorX,
    anchorY,
    heightPx,
    facingDir,
    elapsedSec,
    popScale,
    popOffsetY,
    transAlpha = 1,
    mouthLevel,
    blinkAmt,
    isCurious,
    isIdea,
    isWink,
    isStaticThumbnail,
    isFlipped,
    gesture,
  } = params;

  const aspect = sprite.naturalWidth / Math.max(1, sprite.naturalHeight);
  const baseH = heightPx * 1.12;
  const baseW = baseH * aspect;

  // Animasi halus karakter Manhwa: subtle breathing + floating motion + scale/bounce lembut saat berbicara
  const mlClamped = isStaticThumbnail ? 0 : Math.max(0, Math.min(1, mouthLevel));
  const breathWave = Math.sin(elapsedSec * 2.15);
  const breathScaleY = isStaticThumbnail ? 1 : 1 + breathWave * 0.012;
  const breathScaleX = isStaticThumbnail ? 1 : 1 - breathWave * 0.004;
  const floatY = isStaticThumbnail ? 0 : Math.sin(elapsedSec * 1.9) * Math.max(1.5, baseH * 0.008);
  const speakScale = isStaticThumbnail ? 1 : 1 + mlClamped * 0.022;
  const swayX = isStaticThumbnail ? 0 : Math.sin(elapsedSec * 1.65 - 0.5) * Math.max(1.2, baseW * 0.006);
  const speechTiltDeg = mlClamped * Math.sin(elapsedSec * 4.4) * 0.52;
  const tiltRad = isStaticThumbnail
    ? 0
    : ((Math.sin(elapsedSec * 1.55 + 0.3) * 0.52 + speechTiltDeg) * Math.PI) / 180;
  const speechBob = isStaticThumbnail ? 0 : -mlClamped * Math.max(1.8, baseH * 0.01);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, transAlpha));
  ctx.translate(anchorX + swayX, anchorY + popOffsetY + floatY + speechBob);
  ctx.scale(popScale * speakScale, popScale * speakScale);
  ctx.rotate(tiltRad);
  ctx.scale(breathScaleX, breathScaleY);

  const drawX = -baseW / 2;
  const drawY = -baseH;
  // Drop-shadow lembut pada siluet transparan PNG agar karakter tegas di atas latar gelap maupun terang
  if (!isStaticThumbnail) {
    ctx.save();
    ctx.shadowColor = "rgba(2, 6, 23, 0.42)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.drawImage(sprite, drawX, drawY, baseW, baseH);
    ctx.restore();
  } else {
    ctx.drawImage(sprite, drawX, drawY, baseW, baseH);
  }

  const spriteKey: ManhwaSpriteKey =
    gesture === "point"
      ? isFlipped
        ? "point_left"
        : "point_right"
      : gesture;
  const rig = getOrBuildManhwaCanvasRig(sprite, spriteKey);
  const spec = MANHWA_RIG_TABLE[spriteKey] ?? MANHWA_RIG_TABLE.point_right;

  // 1. Pixel-Exact Hair-Preserving Live2D Eye Blink / Charismatic Wink
  if (rig && typeof document !== "undefined") {
    const scaleX = baseW / rig.sw;
    const scaleY = baseH / rig.sh;

    for (let i = 0; i < rig.eyes.length; i += 1) {
      const e = rig.eyes[i];
      const isWinkEye = isWink && ((facingDir < 0 && i === 0) || (facingDir >= 0 && i === 1));
      const eBlink = isWinkEye ? 1 : blinkAmt;
      if (eBlink <= 0.015) continue;

      if (!sharedEyeScratchCanvas) {
        sharedEyeScratchCanvas = document.createElement("canvas");
      }
      if (sharedEyeScratchCanvas.width < e.rw || sharedEyeScratchCanvas.height < e.rh) {
        sharedEyeScratchCanvas.width = Math.max(sharedEyeScratchCanvas.width, e.rw);
        sharedEyeScratchCanvas.height = Math.max(sharedEyeScratchCanvas.height, e.rh);
      }
      const ectx = sharedEyeScratchCanvas.getContext("2d");
      if (!ectx) continue;

      ectx.save();
      ectx.clearRect(0, 0, e.rw, e.rh);

      const eyW = Math.max(2, e.ox1 - e.ox0);
      const eyH = Math.max(2, e.oy1 - e.oy0);
      const cxLocal = (e.ox0 + e.ox1) * 0.5 - e.rx0;
      const isLeftEye = e.idx === 0;
      const closeProg = Math.min(1, eBlink * 1.03);
      const lowerLift = eyH * 0.14 * Math.pow(closeProg, 1.5);
      const dropLocalY = e.oy0 - e.ry0 + (eyH - lowerLift) * closeProg;
      const curveBend = -1.8 + smoothstep(0.2, 0.92, eBlink) * 3.6;
      const yLeft = dropLocalY + (isLeftEye ? -0.7 : 0.5);
      const yRight = dropLocalY + (isLeftEye ? 0.5 : -0.7);
      const ox0L = e.ox0 - e.rx0;
      const ox1L = e.ox1 - e.rx0;

      // Gambar kelopak mata kulit yang sudah dipotong presisi mengikuti batas melengkung `dropLocalY`
      ectx.save();
      ectx.beginPath();
      ectx.moveTo(-2, -2);
      ectx.lineTo(e.rw + 2, -2);
      ectx.lineTo(e.rw + 2, yRight);
      ectx.lineTo(ox1L + 1, yRight);
      ectx.quadraticCurveTo(cxLocal, dropLocalY + curveBend, ox0L - 1, yLeft);
      ectx.lineTo(-2, yLeft);
      ectx.closePath();
      ectx.clip();
      ectx.drawImage(e.lidCanvas, 0, 0);

      // Sedikit bayangan lembut tepat di atas bulu mata atas
      const lidShadowGrad = ectx.createLinearGradient(cxLocal, dropLocalY - 5, cxLocal, dropLocalY + 2);
      lidShadowGrad.addColorStop(0, "rgba(120, 82, 68, 0)");
      lidShadowGrad.addColorStop(1, `rgba(120, 82, 68, ${(0.18 * closeProg).toFixed(3)})`);
      ectx.fillStyle = lidShadowGrad;
      ectx.fillRect(0, 0, e.rw, e.rh);
      ectx.restore();

      // Lipatan kelopak tipis saat mata menutup > 42%
      if (eBlink > 0.42) {
        const crAlpha = 0.34 * smoothstep(0.42, 0.9, eBlink);
        const [sr, sg, sb] = e.avgSkin;
        ectx.strokeStyle = `rgba(${Math.round(sr * 0.72)}, ${Math.round(sg * 0.65)}, ${Math.round(sb * 0.63)}, ${crAlpha.toFixed(3)})`;
        ectx.lineWidth = 1.1;
        ectx.lineCap = "round";
        const crY = dropLocalY - eyH * 0.42;
        ectx.beginPath();
        ectx.moveTo(ox0L + eyW * 0.15, crY + 0.5);
        ectx.quadraticCurveTo(cxLocal, crY - 1.2, ox1L - eyW * 0.15, crY + 0.5);
        ectx.stroke();
      }

      // Garis bulu mata Korean Manhwa tajam & halus
      const lashAlpha = smoothstep(0.02, 0.2, eBlink);
      ectx.strokeStyle = `rgba(18, 20, 34, ${lashAlpha.toFixed(3)})`;
      ectx.lineWidth = 2.0 + 0.85 * eBlink;
      ectx.lineCap = "round";
      ectx.beginPath();
      ectx.moveTo(ox0L - 0.5, yLeft);
      ectx.quadraticCurveTo(cxLocal, dropLocalY + curveBend, ox1L + 0.5, yRight);
      ectx.stroke();

      // Masking ulang dengan `maskCanvas` agar poni rambut gelap & alis 100% TETAP DI DEPAN!
      ectx.globalCompositeOperation = "destination-in";
      ectx.drawImage(e.maskCanvas, 0, 0);
      ectx.restore();

      ctx.drawImage(
        sharedEyeScratchCanvas,
        0,
        0,
        e.rw,
        e.rh,
        drawX + e.rx0 * scaleX,
        drawY + e.ry0 * scaleY,
        e.rw * scaleX,
        e.rh * scaleY,
      );
    }
  } else {
    // Fallback aman bila offscreen getImageData tidak tersedia (tetap pakai koordinat terkalibrasi tepat di bawah alis!)
    for (let i = 0; i < spec.eyes.length; i += 1) {
      const [ex0R, ey0R, ex1R, ey1R] = spec.eyes[i];
      const isWinkEye = isWink && ((facingDir < 0 && i === 0) || (facingDir >= 0 && i === 1));
      const eBlink = isWinkEye ? 1 : blinkAmt;
      if (eBlink <= 0.015) continue;

      const x0 = drawX + ex0R * baseW;
      const y0 = drawY + ey0R * baseH;
      const x1 = drawX + ex1R * baseW;
      const y1 = drawY + ey1R * baseH;
      const cxE = (x0 + x1) * 0.5;
      const eyW = x1 - x0;
      const eyH = y1 - y0;
      const closeProg = Math.min(1, eBlink * 1.03);
      const lowerLift = eyH * 0.14 * Math.pow(closeProg, 1.5);
      const dropY = y0 + (eyH - lowerLift) * closeProg;
      const curveBend = -1.6 + smoothstep(0.2, 0.92, eBlink) * 3.4;

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cxE, (y0 + y1) * 0.5, eyW * 0.5, eyH * 0.52, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#F0D3C1";
      ctx.fillRect(x0 - 2, y0 - 2, eyW + 4, dropY - y0 + Math.abs(curveBend) + 3);
      ctx.restore();

      ctx.strokeStyle = `rgba(18, 20, 34, ${smoothstep(0.02, 0.2, eBlink).toFixed(2)})`;
      ctx.lineWidth = Math.max(1.4, baseW * (0.0046 + 0.0014 * eBlink));
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x0, dropY);
      ctx.quadraticCurveTo(cxE, dropY + curveBend, x1, dropY);
      ctx.stroke();
    }
  }

  // 2. Continuous Live2D Lip-Sync Mouth (100% bebas efek tertimpa/double-mouth dari ml=0.00 sampai ml=1.00!)
  const ml = Math.max(0, Math.min(1, mouthLevel));
  if (!isStaticThumbnail) {
    const [mcxR, mcyR, mhwR, mhhR, smileBias] = spec.mouth;
    const mcx = drawX + mcxR * baseW;
    const mcy = drawY + mcyR * baseH;

    // Tutup mulut statis asli 100% penuh selama video berjalan (ZERO half-transparent ghosting / tertimpa!)
    if (rig) {
      const scaleX = baseW / rig.sw;
      const scaleY = baseH / rig.sh;
      ctx.drawImage(
        rig.mouth.coverCanvas,
        drawX + rig.mouth.rx0 * scaleX,
        drawY + rig.mouth.ry0 * scaleY,
        rig.mouth.rw * scaleX,
        rig.mouth.rh * scaleY,
      );
    } else {
      const pw = baseW * (mhwR + 0.015);
      const ph = baseH * (mhhR + 0.007);
      const skinGrad = ctx.createRadialGradient(mcx, mcy, pw * 0.35, mcx, mcy, pw);
      skinGrad.addColorStop(0, "rgba(242, 212, 194, 1)");
      skinGrad.addColorStop(0.76, "rgba(242, 212, 194, 0.98)");
      skinGrad.addColorStop(1, "rgba(242, 212, 194, 0)");
      ctx.save();
      ctx.translate(mcx, mcy);
      ctx.scale(1, ph / Math.max(1, pw));
      ctx.beginPath();
      ctx.arc(0, 0, pw, 0, Math.PI * 2);
      ctx.fillStyle = skinGrad;
      ctx.fill();
      ctx.restore();
    }

    const viseme =
      Math.sin(elapsedSec * 5.6) * 0.55 + Math.sin(elapsedSec * 9.3 + 1.1) * 0.45;
    const widthMod = 1 + viseme * 0.16 * ml;
    const heightMod = 1 - viseme * 0.11 * ml;

    const openEased = Math.pow(ml, 0.88);
    const mw = baseW * (0.03 + openEased * 0.009) * widthMod;
    const mh = baseH * (openEased * 0.0145) * heightMod;
    const cornerLift = -smileBias * baseH * (0.0028 + ml * 0.0012);
    const jawShift = mh * 0.14;
    const openMix = smoothstep(0.015, 0.09, ml);
    const closedDip = smileBias * baseH * 0.0015;
    const upperMidY = mcy + closedDip * (1 - openMix) - mh * 0.5;
    const lowerMidY = mcy + closedDip * (1 - openMix) + mh * 1.14 + jawShift;

    ctx.save();

    const buildMouthPath = () => {
      ctx.beginPath();
      ctx.moveTo(mcx - mw, mcy + cornerLift);
      ctx.quadraticCurveTo(mcx, upperMidY, mcx + mw, mcy + cornerLift);
      ctx.quadraticCurveTo(mcx, lowerMidY, mcx - mw, mcy + cornerLift);
      ctx.closePath();
    };

    if (openMix > 0.02 && mh > 0.45) {
      ctx.save();
      ctx.globalAlpha = openMix;
      buildMouthPath();
      ctx.fillStyle = "#4E1826";
      ctx.fill();

      // Clip gigi atas & lidah di dalam rongga mulut dengan fade-in bertahap (ZERO flicker biner!)
      ctx.save();
      buildMouthPath();
      ctx.clip();

      const teethAlpha = smoothstep(0.16, 0.4, ml);
      if (teethAlpha > 0.01 && mh > 1.0) {
        ctx.fillStyle = `rgba(248, 249, 253, ${(0.97 * teethAlpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(mcx - mw * 0.8, mcy + cornerLift - mh * 0.55);
        ctx.lineTo(mcx + mw * 0.8, mcy + cornerLift - mh * 0.55);
        ctx.lineTo(mcx + mw * 0.74, mcy + cornerLift + mh * 0.04);
        ctx.quadraticCurveTo(mcx, mcy + mh * 0.14, mcx - mw * 0.74, mcy + cornerLift + mh * 0.04);
        ctx.closePath();
        ctx.fill();
      }

      const tongueAlpha = smoothstep(0.42, 0.74, ml);
      if (tongueAlpha > 0.01 && mh > 2.0) {
        ctx.fillStyle = `rgba(168, 70, 86, ${(0.9 * tongueAlpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(mcx, mcy + mh * 0.92 + jawShift * 0.5, mw * 0.54, mh * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();
    }

    // Garis bibir atas tajam Korean Manhwa (menyambung mulus dari tertutup ml=0 ke terbuka ml=1)
    const lipW = Math.max(0.95, baseW * (0.0029 + 0.0007 * openMix));
    ctx.lineCap = "round";
    ctx.strokeStyle = "#16121E";
    ctx.lineWidth = lipW;
    ctx.beginPath();
    ctx.moveTo(mcx - mw, mcy + cornerLift);
    ctx.quadraticCurveTo(mcx, upperMidY, mcx + mw, mcy + cornerLift);
    ctx.stroke();

    if (openMix > 0.04) {
      ctx.strokeStyle = `rgba(46, 34, 48, ${(0.76 * openMix).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.75, lipW * 0.62);
      ctx.beginPath();
      ctx.moveTo(mcx - mw * 0.95, mcy + cornerLift + 0.3 * openMix);
      ctx.quadraticCurveTo(mcx, lowerMidY, mcx + mw * 0.95, mcy + cornerLift + 0.3 * openMix);
      ctx.stroke();
    }

    // Bayangan pendek tipis bawah bibir (ciri khas karakter pria Korean Manhwa)
    const [mr, mg, mb] = rig?.mouth.skin ?? [242, 212, 194];
    ctx.strokeStyle = `rgba(${Math.round(mr * 0.74)}, ${Math.round(mg * 0.66)}, ${Math.round(mb * 0.64)}, 0.42)`;
    ctx.lineWidth = Math.max(0.75, baseW * 0.0022);
    ctx.beginPath();
    ctx.moveTo(mcx - mw * 0.32, lowerMidY + baseH * 0.0036);
    ctx.quadraticCurveTo(mcx, lowerMidY + baseH * 0.0043, mcx + mw * 0.32, lowerMidY + baseH * 0.0036);
    ctx.stroke();

    ctx.restore();
  }

  // 3. Aksen Emosi Minimalis Elegan (Curious "?" / Idea Spark)
  const emBob = isStaticThumbnail ? 0 : Math.sin(elapsedSec * 2.4) * 3;
  const exM = drawX + baseW * (facingDir < 0 ? 0.18 : 0.82);
  const eyM = drawY + baseH * 0.23 + emBob;
  if (isCurious) {
    ctx.fillStyle = "#38BDF8";
    ctx.strokeStyle = "#0F1422";
    ctx.lineWidth = Math.max(2.2, baseW * 0.015);
    ctx.font = `900 ${Math.max(18, Math.round(baseW * 0.12))}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeText("?", exM, eyM);
    ctx.fillText("?", exM, eyM);
  } else if (isIdea) {
    const sr = Math.max(9, baseW * 0.055);
    ctx.beginPath();
    ctx.moveTo(exM, eyM - sr);
    ctx.lineTo(exM + sr * 0.22, eyM - sr * 0.22);
    ctx.lineTo(exM + sr, eyM);
    ctx.lineTo(exM + sr * 0.22, eyM + sr * 0.22);
    ctx.lineTo(exM, eyM + sr);
    ctx.lineTo(exM - sr * 0.22, eyM + sr * 0.22);
    ctx.lineTo(exM - sr, eyM);
    ctx.lineTo(exM - sr * 0.22, eyM - sr * 0.22);
    ctx.closePath();
    ctx.fillStyle = "#FACC15";
    ctx.fill();
    ctx.strokeStyle = "#0F1422";
    ctx.lineWidth = Math.max(1.4, baseW * 0.008);
    ctx.stroke();
  }

  ctx.restore();
}

function drawCanvasTaperedLimb(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  rA: number,
  rB: number,
  fill: string,
  shade: string,
  outline: string,
  inkW: number,
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.max(1e-4, Math.hypot(dx, dy));
  const nx = -dy / dist;
  const ny = dx / dist;

  const p1x = ax + nx * rA;
  const p1y = ay + ny * rA;
  const p2x = bx + nx * rB;
  const p2y = by + ny * rB;
  const p3x = bx - nx * rB;
  const p3y = by - ny * rB;
  const p4x = ax - nx * rA;
  const p4y = ay - ny * rA;

  ctx.fillStyle = fill;
  ctx.strokeStyle = outline;
  ctx.lineWidth = inkW;

  ctx.beginPath();
  ctx.arc(ax, ay, rA, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(bx, by, rB, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(p1x, p1y);
  ctx.lineTo(p2x, p2y);
  ctx.lineTo(p3x, p3y);
  ctx.lineTo(p4x, p4y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(ax - nx * rA * 0.2, ay - ny * rA * 0.2);
  ctx.lineTo(bx - nx * rB * 0.2, by - ny * rB * 0.2);
  ctx.lineTo(p3x, p3y);
  ctx.lineTo(p4x, p4y);
  ctx.closePath();
  ctx.fillStyle = shade;
  ctx.fill();

  ctx.strokeStyle = outline;
  ctx.lineWidth = inkW;
  ctx.beginPath();
  ctx.moveTo(p1x, p1y);
  ctx.lineTo(p2x, p2y);
  ctx.moveTo(p4x, p4y);
  ctx.lineTo(p3x, p3y);
  ctx.stroke();
}

function drawCanvasManhwaPointingHand(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  d: number,
  unit: number,
  skin: string,
  skinShade: string,
  ink: string,
  inkW: number,
): void {
  const s = 0.86 * unit;
  const hx = (dx: number) => wx + d * dx * s;
  const hy = (dy: number) => wy + dy * s;

  const poly = (pts: readonly [number, number][], fill: string, lw = inkW * 0.84) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, lw);
    ctx.stroke();
  };

  // 1. Jari manis & kelingking menekuk natural di belakang
  poly([[hx(9.5), hy(4.4)], [hx(16.2), hy(5.5)], [hx(15.0), hy(9.2)], [hx(8.8), hy(8.2)]], skinShade, inkW * 0.8);
  poly([[hx(7.8), hy(7.8)], [hx(13.5), hy(8.8)], [hx(12.2), hy(12.0)], [hx(6.8), hy(10.6)]], skinShade, inkW * 0.78);

  // 2. Telapak tangan metakarpal proporsional
  ctx.beginPath();
  ctx.moveTo(hx(-2.0), hy(-4.6));
  ctx.quadraticCurveTo(hx(4.8), hy(-6.5), hx(12.6), hy(-4.8));
  ctx.lineTo(hx(16.0), hy(-0.4));
  ctx.lineTo(hx(14.6), hy(6.2));
  ctx.lineTo(hx(7.8), hy(9.2));
  ctx.lineTo(hx(-2.2), hy(5.6));
  ctx.closePath();
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.4, inkW * 0.86);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(hx(-1.0), hy(2.8));
  ctx.lineTo(hx(11.4), hy(3.2));
  ctx.lineTo(hx(7.8), hy(8.6));
  ctx.lineTo(hx(-1.8), hy(5.2));
  ctx.closePath();
  ctx.fillStyle = skinShade;
  ctx.fill();

  // 3. Jari tengah menekuk santai
  poly([[hx(11.2), hy(0.8)], [hx(19.0), hy(1.8)], [hx(18.0), hy(5.6)], [hx(10.6), hy(4.8)]], skin, inkW * 0.82);

  // 4. Jari telunjuk panjang lurus santai menunjuk ke samping
  poly(
    [
      [hx(10.2), hy(-4.8)],
      [hx(23.6), hy(-7.0)],
      [hx(30.4), hy(-6.5)],
      [hx(30.8), hy(-3.8)],
      [hx(23.0), hy(-2.2)],
      [hx(10.8), hy(-0.5)],
    ],
    skin,
    inkW * 0.85,
  );
  ctx.strokeStyle = skinShade;
  ctx.lineWidth = Math.max(1.0, 1.0 * unit);
  ctx.beginPath();
  ctx.moveTo(hx(21.0), hy(-6.2));
  ctx.lineTo(hx(20.8), hy(-3.5));
  ctx.stroke();

  // 5. Ibu jari rileks terangkat natural di tepi atas telapak
  ctx.beginPath();
  ctx.moveTo(hx(2.2), hy(-4.6));
  ctx.quadraticCurveTo(hx(7.2), hy(-11.4), hx(13.2), hy(-10.8));
  ctx.quadraticCurveTo(hx(14.5), hy(-7.8), hx(9.6), hy(-3.2));
  ctx.closePath();
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.3, inkW * 0.85);
  ctx.stroke();
}

export function drawChibiComicMascot(
  ctx: CanvasRenderingContext2D,
  params: {
    width: number;
    height: number;
    isPortrait: boolean;
    elapsedSec: number;
    sceneElapsedSec?: number;
    sceneDurationSec?: number;
    sceneIndex?: number;
    mouthLevel: number;
    emotion: VoiceEmotion;
    brandMascot?: Partial<BrandMascotConfig> | null;
    /** Opsional untuk Thumbnail Pro: penempatan & skala kustom tanpa animasi masuk */
    overrideAnchor?: {
      anchorX: number;
      anchorY: number;
      heightPx: number;
      facingDir?: 1 | -1;
      expressionOverride?: AnimeHostExpression;
    };
  },
): void {
  const {
    width,
    height,
    isPortrait,
    elapsedSec,
    sceneElapsedSec = 1,
    sceneDurationSec,
    sceneIndex = 0,
    mouthLevel,
    emotion,
    overrideAnchor,
  } = params;
  const mascot = normalizeBrandMascotConfig(
    params.brandMascot ?? DEFAULT_BRAND_MASCOT_CONFIG,
  );
  const useManhwaSprite = overrideAnchor ? true : mascot.characterId !== "classic";
  const level = Math.max(0, Math.min(1, mouthLevel));
  const blinkAmt = overrideAnchor ? 0 : computeNaturalBlinkAmount(elapsedSec);

  // Transisi masuk/keluar mulus di awal (0.36s) & akhir scene (0.24s)
  const enterT = overrideAnchor ? 1 : Math.max(0, Math.min(1, sceneElapsedSec / 0.36));
  const exitT =
    overrideAnchor || sceneDurationSec === undefined || sceneDurationSec <= 0.8
      ? 1
      : Math.max(0, Math.min(1, (sceneDurationSec - sceneElapsedSec) / 0.24));
  const transAlpha = overrideAnchor
    ? 1
    : smoothstep(0, 0.78, enterT) * smoothstep(0, 1, exitT);
  const popScale =
    (enterT < 1 ? 0.88 + Math.sin(enterT * Math.PI * 0.62) * 0.13 : 1) *
    (0.94 + 0.06 * exitT);
  const popOffsetY =
    (1 - smoothstep(0, 1, enterT)) * 22 + (1 - exitT) * 10;

  // Posisi rapi di pojok kanan bawah tanpa menutupi subtitle (menghadap ke kiri/konten tengah)
  const facingDir = overrideAnchor?.facingDir ?? -1;
  const d = facingDir;

  const baseH = overrideAnchor
    ? overrideAnchor.heightPx
    : isPortrait
      ? Math.min(height * 0.27, width * 0.44, 240)
      : Math.min(height * 0.49, width * 0.25, 310);
  const unit = baseH / 198;
  const anchorX =
    overrideAnchor?.anchorX ?? width * (isPortrait ? 0.8 : 0.865);
  const anchorY =
    overrideAnchor?.anchorY ?? height * (isPortrait ? 0.99 : 1.0);

  // Animasi halus 24/30/60fps: subtle shoulder breathing, hair/ahoge sway, smooth pointing ease
  const breathY = overrideAnchor ? 0 : Math.sin(elapsedSec * 2.1) * 1.25 * unit;
  const weightX = overrideAnchor ? 0 : Math.sin(elapsedSec * 1.45 - 0.5) * 0.7 * unit;
  const hairSway = overrideAnchor ? 0.6 : Math.sin(elapsedSec * 2.3 + 0.4) * 2.2;
  const gestureSway = overrideAnchor
    ? 0
    : Math.sin(elapsedSec * 2.6 - 0.8) * (1.8 + level * 1.6);
  const headBob = overrideAnchor
    ? 0
    : Math.sin(elapsedSec * 2.1 - 0.35) * 0.75 * unit - level * 1.4 * unit;

  // Palet Korean Manhwa Modern (ZERO childish blush!)
  const ink = "#121626";
  const white = "#FFFFFF";
  const skin = "#F8DCC6";
  const skinShade = "#DDB295";
  const skinDeep = "#BE8E72";
  const hoodie = mascot.shirtColor || "#2563EB";
  const hoodieMid = "#1D4ED8";
  const hoodieDark = "#1E3A8A";
  const teal = "#0F5C64";
  const tealDark = "#093A42";
  const tealDeep = "#06262E";
  const tealRim = "#38BAC2";
  const hairBase =
    mascot.hairColor && mascot.hairColor.toUpperCase() !== "#111827"
      ? mascot.hairColor
      : "#12182A";
  const hairDark = "#090D18";
  const hairShine = "rgba(96, 134, 198, 0.52)";
  const inkW = Math.max(1.5, 1.95 * unit);

  // Klasifikasi ekspresi dewasa/karismatik Korean Manhwa
  const expr = overrideAnchor?.expressionOverride;
  const isAuth = expr ? expr === "authoritative" : emotion === "authoritative";
  const isShocked = expr ? expr === "shocked" : emotion === "empathetic" && (sceneIndex % 2 === 0 || level > 0.65);
  const isWorried = expr ? expr === "worried" : emotion === "empathetic" && !isShocked;
  const isCurious = expr ? expr === "curious" : emotion === "curious" && !(sceneElapsedSec % 5.5 > 3.2);
  const isIdea = expr ? expr === "idea" : emotion === "curious" && sceneElapsedSec % 5.5 > 3.2;
  const isEnth = expr ? expr === "enthusiastic" : emotion === "enthusiastic";
  const isHappy = expr ? expr === "happy" : emotion === "enthusiastic" && Math.sin(elapsedSec * 1.4) > 0.6;
  const isWink = expr === "wink";

  // Jalur Utama (Karakter 1: Albet Manhwa Baru): Cutout PNG Transparan Korean Manhwa + Live2D Rig
  if (useManhwaSprite) {
    const activeGesture = resolveManhwaGesture({
      emotion,
      expressionOverride: expr,
      sceneIndex,
      sceneElapsedSec,
      isStaticThumbnail: Boolean(overrideAnchor),
    });
    const masterData = getLoadedManhwaMasterSprite(facingDir, activeGesture);
    if (masterData) {
      drawManhwaMasterSpriteRig(ctx, masterData.img, {
        anchorX,
        anchorY,
        heightPx: baseH,
        facingDir,
        elapsedSec,
        popScale,
        popOffsetY,
        transAlpha,
        mouthLevel: level,
        blinkAmt,
        isCurious,
        isIdea,
        isWink,
        isStaticThumbnail: Boolean(overrideAnchor),
        isFlipped: masterData.isFlipped,
        gesture: masterData.gesture,
      });
      return;
    }
  }

  const hy = -144;
  const turn = d * 3.6;

  ctx.save();
  ctx.translate(anchorX, anchorY + popOffsetY);
  ctx.scale(popScale, popScale);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  const bx = (x: number) => weightX + x * unit;
  const by = (y: number) => breathY + y * unit;
  const hx = (x: number) => weightX * 0.85 + x * unit;
  const hyP = (y: number) => breathY * 0.72 + headBob + y * unit;

  // 1. BELAKANG JAKET DARK TEAL (FLOWING SHOULDER-DRAPED COAT)
  ctx.beginPath();
  ctx.moveTo(bx(-54), by(-98));
  ctx.quadraticCurveTo(bx(-64), by(-46), bx(-60), by(4));
  ctx.lineTo(bx(60), by(4));
  ctx.quadraticCurveTo(bx(64), by(-46), bx(54), by(-98));
  ctx.closePath();
  ctx.fillStyle = tealDeep;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.stroke();

  // 2. RAMBUT BELAKANG MESSY TAPERED (TENGKUK RAMPING MANHWA)
  ctx.beginPath();
  ctx.moveTo(hx(-21), hyP(hy - 14));
  ctx.bezierCurveTo(hx(-14), hyP(hy - 34), hx(14), hyP(hy - 34), hx(21), hyP(hy - 14));
  ctx.lineTo(hx(24 + hairSway * 0.2), hyP(hy - 4));
  ctx.lineTo(hx(21 + hairSway * 0.25), hyP(hy + 8));
  ctx.lineTo(hx(23 + hairSway * 0.3), hyP(hy + 15));
  ctx.lineTo(hx(14 + hairSway * 0.2), hyP(hy + 19));
  ctx.lineTo(hx(11), hyP(hy + 25));
  ctx.lineTo(hx(4), hyP(hy + 20));
  ctx.lineTo(hx(-4), hyP(hy + 20));
  ctx.lineTo(hx(-11), hyP(hy + 25));
  ctx.lineTo(hx(-14 - hairSway * 0.2), hyP(hy + 19));
  ctx.lineTo(hx(-23 - hairSway * 0.3), hyP(hy + 15));
  ctx.lineTo(hx(-21 - hairSway * 0.25), hyP(hy + 8));
  ctx.lineTo(hx(-24 - hairSway * 0.2), hyP(hy - 4));
  ctx.closePath();
  ctx.fillStyle = hairDark;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.stroke();

  // 3. HOODIE BIRU ROYAL (DADA BIDANG + TEKS "ALBET STUDIO" STATIS TAJAM)
  ctx.beginPath();
  ctx.moveTo(bx(-23), by(-104));
  ctx.quadraticCurveTo(bx(-28), by(-118), bx(-10), by(-115));
  ctx.quadraticCurveTo(bx(0), by(-112), bx(10), by(-115));
  ctx.quadraticCurveTo(bx(28), by(-118), bx(23), by(-104));
  ctx.lineTo(bx(18), by(-94));
  ctx.lineTo(bx(-18), by(-94));
  ctx.closePath();
  ctx.fillStyle = hoodieDark;
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(bx(-17), by(-108));
  ctx.lineTo(bx(-40 - d * 2), by(-100));
  ctx.lineTo(bx(-41 - d * 1.2), by(-48));
  ctx.lineTo(bx(-36), by(4));
  ctx.lineTo(bx(36), by(4));
  ctx.lineTo(bx(41 - d * 1.2), by(-48));
  ctx.lineTo(bx(40 - d * 2), by(-100));
  ctx.lineTo(bx(17), by(-108));
  ctx.closePath();
  ctx.fillStyle = hoodie;
  ctx.fill();
  ctx.stroke();

  // Cel-shading rusuk & lipatan dada
  ctx.fillStyle = hoodieMid;
  ctx.beginPath();
  ctx.moveTo(bx(-38), by(-94));
  ctx.lineTo(bx(-27), by(-92));
  ctx.lineTo(bx(-24), by(4));
  ctx.lineTo(bx(-35), by(4));
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(bx(38), by(-94));
  ctx.lineTo(bx(27), by(-92));
  ctx.lineTo(bx(24), by(4));
  ctx.lineTo(bx(35), by(4));
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = hoodieDark;
  ctx.lineWidth = Math.max(1.2, 1.3 * unit);
  ctx.beginPath();
  ctx.moveTo(bx(-24), by(-78));
  ctx.quadraticCurveTo(bx(-18), by(-74), bx(-15), by(-70));
  ctx.moveTo(bx(24), by(-78));
  ctx.quadraticCurveTo(bx(18), by(-74), bx(15), by(-70));
  ctx.moveTo(bx(-18), by(-16));
  ctx.quadraticCurveTo(bx(-2), by(-19), bx(15), by(-15));
  ctx.stroke();

  // Kerah hoodie V-lipat + tali hoodie putih rapi
  for (const [pts, col] of [
    [[[-17, -109], [-22, -96], [-5, -89], [2, -95], [-10, -106]], hoodieMid],
    [[[17, -109], [22, -96], [5, -89], [-2, -95], [10, -106]], hoodie],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(bx(pts[0][0]), by(pts[0][1]));
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(bx(pts[i][0]), by(pts[i][1]));
    }
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.3, inkW * 0.85);
    ctx.stroke();
  }

  for (const [sxD, bend] of [[-7.2, -1.5], [7.2, 1.3]] as const) {
    ctx.strokeStyle = "#F1F5F9";
    ctx.lineWidth = Math.max(1.6, 1.8 * unit);
    ctx.beginPath();
    ctx.moveTo(bx(sxD), by(-92));
    ctx.quadraticCurveTo(bx(sxD + bend), by(-83), bx(sxD + bend * 0.7), by(-75));
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx(sxD + bend * 0.7), by(-75), 1.3 * unit, 0, Math.PI * 2);
    ctx.fillStyle = "#CBD5E1";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(0.8, 0.8 * unit);
    ctx.stroke();
  }

  // TEKS "ALBET STUDIO" TEBAL PUTIH TAJAM & STATIS DI DADA HOODIE
  const brand = (mascot.channelName || "ALBET STUDIO").trim().toUpperCase().slice(0, 22) || "ALBET STUDIO";
  const words = brand.split(/\s+/);
  const lines =
    words.length >= 2
      ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")]
      : [brand];
  const fPx = Math.max(8, Math.round((lines.length === 2 ? 9.6 : 8.8) * unit));
  ctx.font = `900 ${fPx}px Inter, 'Segoe UI', system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const chestCx = bx(turn * 0.35);
  const chestBaseY = lines.length === 2 ? -54 : -51;
  for (let idx = 0; idx < lines.length; idx += 1) {
    const ty = by(chestBaseY + idx * 11.2);
    ctx.fillStyle = "rgba(18, 36, 98, 0.88)";
    ctx.fillText(lines[idx], chestCx, ty + Math.max(0.8, 0.9 * unit), 54 * unit);
    ctx.fillStyle = white;
    ctx.fillText(lines[idx], chestCx, ty, 54 * unit);
  }

  // 4. LENGAN BELAKANG (RILEKS) & LENGAN ATAS DEPAN (DI BALIK JAKET DARK TEAL)
  drawCanvasTaperedLimb(ctx, bx(-d * 34), by(-84), bx(-d * 42), by(-30), 8.5 * unit, 7.5 * unit, hoodieMid, hoodieDark, ink, inkW);
  drawCanvasTaperedLimb(ctx, bx(-d * 42), by(-30), bx(-d * 38), by(4), 7.4 * unit, 6.8 * unit, hoodieMid, hoodieDark, ink, inkW);

  const elbowX = isCurious ? d * 40 : d * 38;
  const elbowY = isCurious ? -48 + gestureSway * 0.35 : -36 + gestureSway * 0.3;
  const wristX = isCurious ? d * 17 : d * 56;
  const wristY = isCurious
    ? -96 + gestureSway * 0.55
    : (isAuth || isIdea || isEnth ? -62 : -54) + gestureSway * 0.7;

  drawCanvasTaperedLimb(ctx, bx(d * 34), by(-82), bx(elbowX), by(elbowY), 8.2 * unit, 7.3 * unit, hoodie, hoodieMid, ink, inkW);

  // 5. JAKET OUTER DARK TEAL DISAMPIRKAN SANTAI DI BAHU BIDANG (FLOWING DRAPE)
  for (const sgn of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(bx(sgn * 16), by(-110));
    ctx.quadraticCurveTo(bx(sgn * 38), by(-111), bx(sgn * 56), by(-96));
    ctx.quadraticCurveTo(bx(sgn * 64), by(-52), bx(sgn * 58), by(4));
    ctx.lineTo(bx(sgn * 30), by(4));
    ctx.lineTo(bx(sgn * 28), by(-54));
    ctx.lineTo(bx(sgn * 23), by(-94));
    ctx.closePath();
    ctx.fillStyle = teal;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW;
    ctx.stroke();

    // Lapel kerah tajam
    ctx.beginPath();
    ctx.moveTo(bx(sgn * 16), by(-110));
    ctx.lineTo(bx(sgn * 29), by(-92));
    ctx.lineTo(bx(sgn * 36), by(-64));
    ctx.lineTo(bx(sgn * 26), by(-50));
    ctx.lineTo(bx(sgn * 23), by(-94));
    ctx.closePath();
    ctx.fillStyle = tealDark;
    ctx.fill();
    ctx.lineWidth = Math.max(1.3, inkW * 0.85);
    ctx.stroke();

    // Bayangan sisi jaket & lipatan diagonal
    ctx.beginPath();
    ctx.moveTo(bx(sgn * 57), by(-84));
    ctx.lineTo(bx(sgn * 46), by(-80));
    ctx.lineTo(bx(sgn * 44), by(4));
    ctx.lineTo(bx(sgn * 56), by(4));
    ctx.closePath();
    ctx.fillStyle = tealDark;
    ctx.fill();

    ctx.strokeStyle = tealDeep;
    ctx.lineWidth = Math.max(1.2, 1.4 * unit);
    ctx.beginPath();
    ctx.moveTo(bx(sgn * 46), by(-52));
    ctx.quadraticCurveTo(bx(sgn * 40), by(-30), bx(sgn * 37), by(-6));
    ctx.stroke();

    // Cinematic rim light halus di puncak bahu bidang
    ctx.strokeStyle = tealRim;
    ctx.lineWidth = Math.max(1.5, 2.2 * unit);
    ctx.beginPath();
    ctx.moveTo(bx(sgn * 24), by(-109));
    ctx.quadraticCurveTo(bx(sgn * 42), by(-106), bx(sgn * 54), by(-95));
    ctx.stroke();
  }

  // 6. LENGAN BAWAH (KELUAR ALAMI DARI BALIK JAKET) + TANGAN 5 JARI ANATOMIS
  if (isCurious) {
    drawCanvasTaperedLimb(ctx, bx(elbowX), by(elbowY), bx(wristX), by(wristY), 7.2 * unit, 6.0 * unit, hoodie, hoodieMid, ink, inkW);
    ctx.beginPath();
    ctx.moveTo(bx(wristX - d * 4.5), by(wristY + 2));
    ctx.lineTo(bx(wristX - d * 9.5), by(wristY - 10));
    ctx.lineTo(bx(wristX - d * 5.0), by(wristY - 16));
    ctx.lineTo(bx(wristX + d * 2.5), by(wristY - 10));
    ctx.lineTo(bx(wristX + d * 5.0), by(wristY + 1));
    ctx.closePath();
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.3, inkW * 0.85);
    ctx.stroke();
  } else {
    drawCanvasTaperedLimb(ctx, bx(elbowX), by(elbowY), bx(wristX), by(wristY), 7.4 * unit, 5.8 * unit, hoodie, hoodieMid, ink, inkW);
    // Manset lengan hoodie
    ctx.beginPath();
    ctx.moveTo(bx(wristX - d * 4.2), by(wristY - 5.8));
    ctx.lineTo(bx(wristX + d * 1.4), by(wristY - 5.4));
    ctx.lineTo(bx(wristX + d * 1.4), by(wristY + 5.8));
    ctx.lineTo(bx(wristX - d * 4.2), by(wristY + 6.2));
    ctx.closePath();
    ctx.fillStyle = hoodieMid;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.3, inkW * 0.85);
    ctx.stroke();
    drawCanvasManhwaPointingHand(ctx, bx(wristX), by(wristY), d, unit, skin, skinShade, ink, inkW);
  }

  // 7. LEHER ATLETIS PROPORSIONAL (MENYATU MULUS DI BELAKANG DAGU)
  ctx.beginPath();
  ctx.moveTo(hx(-8.2), hyP(hy + 10));
  ctx.lineTo(bx(-10), by(-102));
  ctx.lineTo(bx(0), by(-93));
  ctx.lineTo(bx(10), by(-102));
  ctx.lineTo(hx(8.2), hyP(hy + 10));
  ctx.closePath();
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.4, inkW * 0.88);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(hx(-8), hyP(hy + 12));
  ctx.lineTo(hx(-7.8), hyP(hy + 28));
  ctx.lineTo(hx(turn * 0.6), hyP(hy + 32.5));
  ctx.lineTo(hx(7.8), hyP(hy + 27.5));
  ctx.lineTo(hx(8), hyP(hy + 12));
  ctx.closePath();
  ctx.fillStyle = skinShade;
  ctx.fill();

  ctx.strokeStyle = skinDeep;
  ctx.lineWidth = Math.max(1.0, 1.1 * unit);
  ctx.beginPath();
  ctx.moveTo(bx(-6.2), by(-104));
  ctx.lineTo(bx(-2.0), by(-98));
  ctx.moveTo(bx(6.2), by(-104));
  ctx.lineTo(bx(2.0), by(-98));
  ctx.stroke();

  // 8. WAJAH KOREAN MANHWA (RAHANG TEGAS, TANPA BLUSH, THREE-QUARTER VIEW)
  for (const [exE, rxE] of [[-d * 17.8 + turn * 0.2, 4.0], [d * 16.0 + turn * 0.2, 3.0]] as const) {
    ctx.beginPath();
    ctx.ellipse(hx(exE), hyP(hy + 4.0), rxE * unit, 6.2 * unit, 0, 0, Math.PI * 2);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, inkW * 0.8);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.moveTo(hx(-17.8 + turn * 0.2), hyP(hy - 14));
  ctx.quadraticCurveTo(hx(-17.4 + turn * 0.3), hyP(hy + 2), hx(-14.2 + turn * 0.5), hyP(hy + 13));
  ctx.quadraticCurveTo(hx(-7.0 + turn * 0.8), hyP(hy + 22), hx(turn * 0.9), hyP(hy + 24.4));
  ctx.quadraticCurveTo(hx(7.6 + turn * 0.7), hyP(hy + 21.8), hx(14.4 + turn * 0.4), hyP(hy + 12.8));
  ctx.quadraticCurveTo(hx(17.2 + turn * 0.2), hyP(hy + 2), hx(17.5 + turn * 0.1), hyP(hy - 14));
  ctx.quadraticCurveTo(hx(0), hyP(hy - 24), hx(-17.8 + turn * 0.2), hyP(hy - 14));
  ctx.closePath();
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.stroke();

  // Cel-shading bidang samping rahang (maskulin, ZERO blush!)
  const js = -d;
  ctx.beginPath();
  ctx.moveTo(hx(js * 16.8 + turn * 0.2), hyP(hy - 5));
  ctx.lineTo(hx(js * 13.8 + turn * 0.45), hyP(hy + 12));
  ctx.lineTo(hx(turn * 0.9), hyP(hy + 23.4));
  ctx.lineTo(hx(js * 10.2 + turn * 0.4), hyP(hy + 11.4));
  ctx.lineTo(hx(js * 12.8 + turn * 0.25), hyP(hy - 4));
  ctx.closePath();
  ctx.fillStyle = skinShade;
  ctx.fill();

  // 9. MATA BIRU SAFIR TAJAM BERCAHAYA (SHARP MANHWA EYES + SMOOTH BLINK)
  const eyeY = hy + 0.4;
  const leftEx = -7.8 + turn * 0.85;
  const rightEx = 7.8 + turn * 0.85;

  for (let idxEye = 0; idxEye < 2; idxEye += 1) {
    const ex = idxEye === 0 ? leftEx : rightEx;
    const isWinkEye = isWink && ((facingDir < 0 && idxEye === 0) || (facingDir > 0 && idxEye === 1));
    const ew = idxEye === (facingDir < 0 ? 0 : 1) ? 5.8 : 6.4;
    const eh = (isShocked ? 4.3 : 3.4) * (1 - blinkAmt * 0.88);

    if (isWinkEye || blinkAmt > 0.78) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.8, 2.2 * unit);
      ctx.beginPath();
      ctx.moveTo(hx(ex - ew), hyP(eyeY + 0.5));
      ctx.quadraticCurveTo(hx(ex), hyP(eyeY + (blinkAmt > 0.78 ? 1.8 : -1.5)), hx(ex + ew), hyP(eyeY + 0.6));
      ctx.stroke();
    } else if (isHappy) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.8, 2.3 * unit);
      ctx.beginPath();
      ctx.moveTo(hx(ex - ew), hyP(eyeY + 0.9));
      ctx.quadraticCurveTo(hx(ex), hyP(eyeY - 2.4), hx(ex + ew), hyP(eyeY + 0.9));
      ctx.stroke();
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(hx(ex - ew), hyP(eyeY + 0.4));
      ctx.lineTo(hx(ex - ew * 0.35), hyP(eyeY - eh));
      ctx.lineTo(hx(ex + ew * 0.45), hyP(eyeY - eh * 0.92));
      ctx.lineTo(hx(ex + ew), hyP(eyeY - 0.3));
      ctx.lineTo(hx(ex + ew * 0.55), hyP(eyeY + eh * 0.85));
      ctx.lineTo(hx(ex - ew * 0.5), hyP(eyeY + eh * 0.88));
      ctx.closePath();
      ctx.fillStyle = white;
      ctx.fill();
      ctx.clip();

      // Bayangan kelopak atas pada sklera
      ctx.fillStyle = "#D6E0F0";
      ctx.fillRect(hx(ex - ew), hyP(eyeY - eh - 1), ew * 2 * unit, eh * 0.85 * unit);

      // Iris biru safir bercahaya
      const gazeX = d * 0.85;
      const irRx = (isShocked ? 2.1 : 2.75) * unit;
      const irRy = Math.min(eh * 0.92, 2.95) * unit;
      const icx = hx(ex + gazeX);
      const icy = hyP(eyeY + 0.1);

      ctx.beginPath();
      ctx.ellipse(icx, icy, irRx, irRy, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#0F1D4E";
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(icx, icy, irRx * 0.82, irRy * 0.82, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#1D4ED8";
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(icx, icy + irRy * 0.33, irRx * 0.62, irRy * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#38BDF8";
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(icx, icy, irRx * 0.35, irRy * 0.37, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#0A0F22";
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(icx - irRx * 0.28, icy - irRy * 0.34, irRx * 0.2, irRy * 0.22, 0, 0, Math.PI * 2);
      ctx.fillStyle = white;
      ctx.fill();
      ctx.restore();

      // Eyeliner tajam + kelopak atas + garis bawah tipis
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.8, 2.45 * unit);
      ctx.beginPath();
      ctx.moveTo(hx(ex - ew - 0.5), hyP(eyeY + 0.3));
      ctx.quadraticCurveTo(hx(ex), hyP(eyeY - eh - 0.6), hx(ex + ew + 0.7), hyP(eyeY - 0.4));
      ctx.stroke();

      ctx.strokeStyle = "rgba(96, 76, 72, 0.78)";
      ctx.lineWidth = Math.max(0.8, 1.0 * unit);
      ctx.beginPath();
      ctx.moveTo(hx(ex - ew * 0.65), hyP(eyeY - eh - 2.0));
      ctx.quadraticCurveTo(hx(ex), hyP(eyeY - eh - 2.8), hx(ex + ew * 0.65), hyP(eyeY - eh - 1.8));
      ctx.stroke();

      ctx.strokeStyle = "rgba(42, 48, 72, 0.88)";
      ctx.lineWidth = Math.max(0.9, 1.05 * unit);
      ctx.beginPath();
      ctx.moveTo(hx(ex - ew * 0.52), hyP(eyeY + eh * 0.88));
      ctx.quadraticCurveTo(hx(ex), hyP(eyeY + eh * 0.96), hx(ex + ew * 0.52), hyP(eyeY + eh * 0.84));
      ctx.stroke();
    }
  }

  // Alis maskulin tajam (naik ekspresif saat penekanan bicara)
  const browY = eyeY - 6.4 - (isShocked || isIdea || level > 0.65 ? 1.2 : 0);
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.6, 2.05 * unit);
  ctx.beginPath();
  if (isAuth) {
    ctx.moveTo(hx(leftEx - 5.6), hyP(browY - 0.8));
    ctx.quadraticCurveTo(hx(leftEx), hyP(browY - 0.3), hx(leftEx + 5.2), hyP(browY + 1.6));
    ctx.moveTo(hx(rightEx - 5.2), hyP(browY + 1.6));
    ctx.quadraticCurveTo(hx(rightEx), hyP(browY - 0.3), hx(rightEx + 5.6), hyP(browY - 0.8));
  } else if (isCurious) {
    ctx.moveTo(hx(leftEx - 5.6), hyP(browY + 0.2));
    ctx.quadraticCurveTo(hx(leftEx), hyP(browY - 2.2), hx(leftEx + 5.2), hyP(browY - 0.4));
    ctx.moveTo(hx(rightEx - 5.2), hyP(browY + 0.7));
    ctx.quadraticCurveTo(hx(rightEx), hyP(browY + 0.2), hx(rightEx + 5.6), hyP(browY + 0.5));
  } else if (isWorried) {
    ctx.moveTo(hx(leftEx - 5.6), hyP(browY + 1.1));
    ctx.quadraticCurveTo(hx(leftEx), hyP(browY - 0.3), hx(leftEx + 5.2), hyP(browY - 1.3));
    ctx.moveTo(hx(rightEx - 5.2), hyP(browY - 1.3));
    ctx.quadraticCurveTo(hx(rightEx), hyP(browY - 0.3), hx(rightEx + 5.6), hyP(browY + 1.1));
  } else {
    ctx.moveTo(hx(leftEx - 5.8), hyP(browY + 0.5));
    ctx.quadraticCurveTo(hx(leftEx), hyP(browY - 1.3), hx(leftEx + 5.4), hyP(browY - 0.2));
    ctx.moveTo(hx(rightEx - 5.4), hyP(browY - 0.2));
    ctx.quadraticCurveTo(hx(rightEx), hyP(browY - 1.3), hx(rightEx + 5.8), hyP(browY + 0.5));
  }
  ctx.stroke();

  // Hidung tajam Korean Manhwa
  const noseX = turn * 1.12;
  ctx.beginPath();
  ctx.moveTo(hx(noseX - d * 0.4), hyP(hy + 2.0));
  ctx.lineTo(hx(noseX + d * 1.5), hyP(hy + 8.6));
  ctx.lineTo(hx(noseX - d * 1.0), hyP(hy + 9.0));
  ctx.closePath();
  ctx.fillStyle = skinShade;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.1, 1.25 * unit);
  ctx.beginPath();
  ctx.moveTo(hx(noseX + d * 1.2), hyP(hy + 8.3));
  ctx.lineTo(hx(noseX - d * 0.5), hyP(hy + 9.5));
  ctx.stroke();

  // Mulut Cool Confident Smirk & Lip-Sync Bezier Halus (tanpa snap heksagon kaku)
  const mouthX = turn * 0.92;
  const mouthY = hy + 15.2;
  if (level >= 0.03) {
    const viseme =
      Math.sin(elapsedSec * 5.6) * 0.55 + Math.sin(elapsedSec * 9.3 + 1.1) * 0.45;
    const openEased = Math.pow(level, 0.88);
    const mw = (3.8 + openEased * 2.1) * (1 + viseme * 0.13 * level) * unit;
    const mh = (0.4 + openEased * 3.6) * (1 - viseme * 0.1 * level) * unit;
    const mcx = hx(mouthX);
    const mcy = hyP(mouthY + 0.4);

    const buildProcMouth = () => {
      ctx.beginPath();
      ctx.moveTo(mcx - mw, mcy);
      ctx.quadraticCurveTo(mcx, mcy - mh * 0.68, mcx + mw, mcy);
      ctx.quadraticCurveTo(mcx, mcy + mh * 1.15, mcx - mw, mcy);
      ctx.closePath();
    };

    buildProcMouth();
    ctx.fillStyle = "#682030";
    ctx.fill();

    ctx.save();
    buildProcMouth();
    ctx.clip();
    const teethA = smoothstep(0.2, 0.44, level);
    if (teethA > 0.01 && mh > 1.4 * unit) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.95 * teethA).toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(mcx - mw * 0.72, mcy - mh * 0.55);
      ctx.lineTo(mcx + mw * 0.72, mcy - mh * 0.55);
      ctx.quadraticCurveTo(mcx, mcy + mh * 0.08, mcx - mw * 0.72, mcy - mh * 0.05);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, 1.35 * unit);
    buildProcMouth();
    ctx.stroke();

    ctx.strokeStyle = skinShade;
    ctx.lineWidth = Math.max(0.9, 1.05 * unit);
    ctx.beginPath();
    ctx.moveTo(hx(mouthX - 2.2), hyP(mouthY + 3.2 + openEased * 1.4));
    ctx.lineTo(hx(mouthX + 2.2), hyP(mouthY + 3.2 + openEased * 1.4));
    ctx.stroke();
  } else if (isShocked || isWorried) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.4, 1.65 * unit);
    ctx.beginPath();
    ctx.moveTo(hx(mouthX - 4.8), hyP(mouthY + 0.9));
    ctx.quadraticCurveTo(hx(mouthX), hyP(mouthY - 0.7), hx(mouthX + 4.8), hyP(mouthY + 0.9));
    ctx.stroke();
  } else {
    // Subtle Confident Smirk (default cool & karismatik!)
    const smirkLift = isEnth || isHappy || isWink || isIdea ? -2.1 : -1.5;
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.5, 1.8 * unit);
    ctx.beginPath();
    ctx.moveTo(hx(mouthX - d * 5.4), hyP(mouthY + 0.4));
    ctx.quadraticCurveTo(hx(mouthX + d * 0.8), hyP(mouthY + 1.0), hx(mouthX + d * 6.0), hyP(mouthY + smirkLift));
    ctx.stroke();
    ctx.strokeStyle = skinShade;
    ctx.lineWidth = Math.max(0.9, 1.05 * unit);
    ctx.beginPath();
    ctx.moveTo(hx(mouthX - 1.9), hyP(mouthY + 2.9));
    ctx.lineTo(hx(mouthX + 2.0), hyP(mouthY + 2.7));
    ctx.stroke();
  }

  // 10. RAMBUT DEPAN MESSY DARK NAVY-BLACK + 1 AHOGE HIDUP
  const frontHair: readonly [number, number][] = [
    [-22, hy - 6], [-23, hy - 18], [-18, hy - 27], [-12, hy - 31], [-7, hy - 28],
    [-2, hy - 33], [6, hy - 32], [12, hy - 28], [18, hy - 26], [23, hy - 16], [22, hy - 5],
    [23 + hairSway * 0.2, hy + 4], [18 + hairSway * 0.25, hy + 11], [16, hy - 2],
    [12 + hairSway * 0.25, hy + 0.5], [9, hy - 13], [4 + hairSway * 0.3, hy - 1.5],
    [0, hy - 15], [-5 + hairSway * 0.25, hy], [-10, hy - 13],
    [-15 + hairSway * 0.2, hy + 1.5], [-17, hy - 2], [-19 - hairSway * 0.25, hy + 10],
    [-22 - hairSway * 0.18, hy + 3],
  ];
  ctx.beginPath();
  ctx.moveTo(hx(frontHair[0][0]), hyP(frontHair[0][1]));
  for (let i = 1; i < frontHair.length; i += 1) {
    ctx.lineTo(hx(frontHair[i][0]), hyP(frontHair[i][1]));
  }
  ctx.closePath();
  ctx.fillStyle = hairBase;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.stroke();

  // Highlight rambut webtoon tipis ramping
  ctx.strokeStyle = hairShine;
  ctx.lineWidth = Math.max(1.6, 2.1 * unit);
  ctx.beginPath();
  ctx.moveTo(hx(-15), hyP(hy - 19));
  ctx.quadraticCurveTo(hx(-8), hyP(hy - 23), hx(-2), hyP(hy - 20));
  ctx.moveTo(hx(3), hyP(hy - 21));
  ctx.quadraticCurveTo(hx(10), hyP(hy - 23), hx(16), hyP(hy - 18));
  ctx.stroke();

  // 1 Helai Ahoge Khas di Puncak Kepala (bergoyang halus!)
  ctx.beginPath();
  ctx.moveTo(hx(-1.5), hyP(hy - 29));
  ctx.quadraticCurveTo(hx(7.5 + hairSway * 1.15), hyP(hy - 46), hx(20.5 + hairSway * 1.35), hyP(hy - 37));
  ctx.quadraticCurveTo(hx(8.5 + hairSway * 0.95), hyP(hy - 39), hx(3.5), hyP(hy - 28.5));
  ctx.closePath();
  ctx.fillStyle = hairBase;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.3, inkW * 0.85);
  ctx.stroke();

  // 11. AKSEN MINIMALIS ELEGAN (CURIOUS "?" / IDEA SPARK)
  if (isCurious) {
    ctx.fillStyle = "#38BDF8";
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.6, 2.2 * unit);
    ctx.font = `900 ${Math.max(12, Math.round(14.5 * unit))}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeText("?", hx(d * 34), hyP(hy - 12));
    ctx.fillText("?", hx(d * 34), hyP(hy - 12));
  } else if (isIdea) {
    const sx = hx(d * 34);
    const sy = hyP(hy - 16);
    const sr = 7.2 * unit;
    ctx.beginPath();
    ctx.moveTo(sx, sy - sr);
    ctx.lineTo(sx + sr * 0.22, sy - sr * 0.22);
    ctx.lineTo(sx + sr, sy);
    ctx.lineTo(sx + sr * 0.22, sy + sr * 0.22);
    ctx.lineTo(sx, sy + sr);
    ctx.lineTo(sx - sr * 0.22, sy + sr * 0.22);
    ctx.lineTo(sx - sr, sy);
    ctx.lineTo(sx - sr * 0.22, sy - sr * 0.22);
    ctx.closePath();
    ctx.fillStyle = "#FACC15";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, 1.4 * unit);
    ctx.stroke();
  }

  ctx.restore();
}
/**
 * Menggambar karakter Avatar Vektor 2D Prosedural (0 KB aset eksternal) dengan
 * proporsi vektor halus, kedipan mata natural, gerakan kepala mengikuti ritme volume audio,
 * lip-sync multi-fase, dan posisi floating aman tanpa menabrak judul atau subtitle.
 */
export function drawProceduralPuppet(
  ctx: CanvasRenderingContext2D,
  params: {
    preset: PuppetPresetId;
    width: number;
    height: number;
    isPortrait: boolean;
    elapsedSec: number;
    sceneElapsedSec?: number;
    sceneDurationSec?: number;
    sceneIndex?: number;
    mouthLevel: number;
    emotion: VoiceEmotion;
    accentColor: string;
    brandMascot?: Partial<BrandMascotConfig> | null;
  },
): void {
  const {
    preset,
    width,
    height,
    isPortrait,
    elapsedSec,
    sceneElapsedSec,
    sceneDurationSec,
    sceneIndex,
    mouthLevel,
    emotion,
    accentColor,
    brandMascot,
  } = params;

  if (preset === "none") {
    return;
  }

  if (preset === "chibi_comic") {
    drawChibiComicMascot(ctx, {
      width,
      height,
      isPortrait,
      elapsedSec,
      sceneElapsedSec,
      sceneDurationSec,
      sceneIndex,
      mouthLevel,
      emotion,
      brandMascot,
    });
    return;
  }

  const level = Math.max(0, Math.min(1, mouthLevel));
  const { cx, cy: baseY, size } = getPuppetAnchorPosition(
    width,
    height,
    isPortrait,
  );

  // Floating breathing lembut + anggukan halus mengikuti ritme volume audio
  const breatheY = Math.sin(elapsedSec * 2.15) * 2.4;
  const speechNodY =
    -level * 4.2 * (0.55 + 0.45 * Math.sin(elapsedSec * 7.8));
  const headTiltRad =
    Math.sin(elapsedSec * 1.9) * 0.028 +
    Math.sin(elapsedSec * 5.2) * 0.042 * level;
  const cy = baseY + breatheY;
  const blinkAmount = computeNaturalBlinkAmount(elapsedSec);
  const radius = size * 0.54;

  ctx.save();
  ctx.translate(cx, cy);

  // Floating ambient shadow + glassmorphic medallion backdrop
  ctx.save();
  ctx.shadowColor = "rgba(2, 6, 23, 0.72)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  const bgGrad = ctx.createRadialGradient(
    -radius * 0.25,
    -radius * 0.3,
    radius * 0.1,
    0,
    0,
    radius,
  );
  bgGrad.addColorStop(0, "rgba(22, 33, 58, 0.92)");
  bgGrad.addColorStop(1, "rgba(7, 11, 22, 0.94)");
  ctx.fillStyle = bgGrad;
  ctx.fill();
  ctx.restore();

  // Audio-reactive subtle neon outer ring
  if (level > 0.08) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius + 2.5 + level * 2.5, 0, Math.PI * 2);
    ctx.strokeStyle = accentColor;
    ctx.globalAlpha = 0.22 + level * 0.35;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  // Clip seluruh karakter dengan rapi di dalam lingkaran floating
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius - 1.5, 0, Math.PI * 2);
  ctx.clip();

  // Sub-transform untuk gerakan kepala & badan yang organik
  ctx.translate(0, speechNodY * 0.45);

  if (preset === "stickman_sketch") {
    const handWave = Math.sin(elapsedSec * 6.2) * (4 + level * 11);
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = Math.max(2.6, size * 0.032);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Torso melengkung ringan & ekspresif
    ctx.beginPath();
    ctx.moveTo(0, size * 0.12);
    ctx.quadraticCurveTo(size * 0.02, size * 0.28, 0, size * 0.48);
    ctx.stroke();

    // Lengan kiri & kanan bergerak halus sesuai ritme suara
    ctx.beginPath();
    ctx.moveTo(0, size * 0.21);
    ctx.quadraticCurveTo(
      -size * 0.17,
      size * 0.25 - handWave * 0.32,
      -size * 0.28,
      size * 0.15 - handWave * 0.55,
    );
    ctx.moveTo(0, size * 0.21);
    ctx.quadraticCurveTo(
      size * 0.17,
      size * 0.25 + handWave * 0.22,
      size * 0.28,
      size * 0.12 - handWave * 0.48,
    );
    ctx.stroke();

    // Kepala dengan rotasi/anggukan audio-reactive
    ctx.save();
    ctx.translate(0, -size * 0.11 + speechNodY * 0.55);
    ctx.rotate(headTiltRad);

    const headR = size * 0.23;
    const headGrad = ctx.createRadialGradient(
      -headR * 0.3,
      -headR * 0.3,
      headR * 0.1,
      0,
      0,
      headR,
    );
    headGrad.addColorStop(0, "#ffffff");
    headGrad.addColorStop(1, "#e2e8f0");
    ctx.beginPath();
    ctx.arc(0, 0, headR, 0, Math.PI * 2);
    ctx.fillStyle = headGrad;
    ctx.fill();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = Math.max(2.6, size * 0.028);
    ctx.stroke();

    // Alis ekspresif
    const browOffset =
      emotion === "authoritative"
        ? 3.2
        : emotion === "empathetic"
          ? -2.4
          : emotion === "curious"
            ? -2.0
            : 0;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = Math.max(2.0, size * 0.022);
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * headR * 0.55, -headR * 0.42);
      ctx.quadraticCurveTo(
        dir * headR * 0.35,
        -headR * 0.5 + browOffset * 0.4,
        dir * headR * 0.16,
        -headR * 0.42 + browOffset,
      );
      ctx.stroke();
    }

    // Mata ekspresif dengan kedipan kelopak natural
    const eyeY = -headR * 0.1;
    const eyeOpenScale = Math.max(0.08, 1 - blinkAmount);
    for (const dir of [-1, 1]) {
      const ex = dir * headR * 0.38;
      ctx.save();
      ctx.translate(ex, eyeY);
      ctx.scale(1, eyeOpenScale);
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2.6, headR * 0.16), 0, Math.PI * 2);
      ctx.fillStyle = "#0f172a";
      ctx.fill();
      if (blinkAmount < 0.4) {
        ctx.beginPath();
        ctx.arc(-1, -1, Math.max(1, headR * 0.055), 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
      }
      ctx.restore();
    }

    // Mulut Stickman Lip-Sync halus
    const mouthY = headR * 0.36;
    ctx.strokeStyle = "#0f172a";
    ctx.fillStyle = "#1e293b";
    ctx.lineWidth = Math.max(2, size * 0.02);
    if (level < 0.07) {
      ctx.beginPath();
      ctx.moveTo(-headR * 0.28, mouthY);
      ctx.quadraticCurveTo(
        0,
        emotion === "empathetic" ? mouthY - 2.5 : mouthY + 5,
        headR * 0.28,
        mouthY,
      );
      ctx.stroke();
    } else {
      const openH = Math.min(headR * 0.42, 2.5 + level * headR * 0.38);
      const openW = Math.min(headR * 0.46, 5 + level * headR * 0.25);
      ctx.beginPath();
      ctx.ellipse(0, mouthY, openW, openH * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (preset === "cute_bot") {
    ctx.save();
    ctx.translate(0, speechNodY * 0.5);
    ctx.rotate(headTiltRad);

    // Antena neon lembut
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = Math.max(2.4, size * 0.025);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.26);
    ctx.lineTo(0, -size * 0.4);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -size * 0.42, 4.5 + level * 2.2, 0, Math.PI * 2);
    ctx.fillStyle = "#22d3ee";
    ctx.fill();

    // Kepala robot rounded dengan gradasi metallic halus
    const rw = size * 0.64;
    const rh = size * 0.5;
    const shellGrad = ctx.createLinearGradient(-rw / 2, -rh / 2, rw / 2, rh / 2);
    shellGrad.addColorStop(0, "#334155");
    shellGrad.addColorStop(1, "#0f172a");
    ctx.fillStyle = shellGrad;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.72)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-rw / 2, -rh / 2, rw, rh, 16);
    ctx.fill();
    ctx.stroke();

    // Visor kaca gelap
    ctx.fillStyle = "#060a14";
    ctx.beginPath();
    ctx.roundRect(-rw * 0.4, -rh * 0.32, rw * 0.8, rh * 0.62, 11);
    ctx.fill();

    // Mata LED dengan kedipan natural
    const eyeY = -rh * 0.06;
    const eyeOffset = rw * 0.17;
    const eyeColor = emotion === "empathetic" ? "#fbbf24" : "#22d3ee";
    const eyeH = Math.max(2, rw * 0.11 * (1 - blinkAmount * 0.88));
    ctx.fillStyle = eyeColor;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.roundRect(
        dir * eyeOffset - rw * 0.075,
        eyeY - eyeH / 2,
        rw * 0.15,
        eyeH,
        eyeH / 2,
      );
      ctx.fill();
    }

    // Equalizer LED halus sinkron volume audio
    const barW = Math.max(3, size * 0.036);
    const barGap = Math.max(2.5, size * 0.026);
    for (let i = -2; i <= 2; i += 1) {
      const centerBoost = 1 - Math.abs(i) * 0.2;
      const harmonic = 0.78 + 0.22 * Math.sin(elapsedSec * 11 + i * 1.4);
      const bh = Math.max(2.5, (3 + level * 14 * harmonic) * centerBoost);
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.roundRect(
        i * (barW + barGap) - barW / 2,
        rh * 0.16 - bh / 2,
        barW,
        bh,
        barW / 2,
      );
      ctx.fill();
    }
    ctx.restore();
  } else {
    // creator_hoodie atau mentor_glasses — proporsi vektor modern halus
    const isMentor = preset === "mentor_glasses";

    // Bahu & pakaian dengan gradasi halus + kerah
    const shoulderGrad = ctx.createLinearGradient(0, size * 0.16, 0, size * 0.56);
    if (isMentor) {
      shoulderGrad.addColorStop(0, "#334155");
      shoulderGrad.addColorStop(1, "#0f172a");
    } else {
      shoulderGrad.addColorStop(0, "#6d28d9");
      shoulderGrad.addColorStop(1, "#312e81");
    }
    ctx.beginPath();
    ctx.moveTo(-size * 0.44, size * 0.56);
    ctx.quadraticCurveTo(-size * 0.4, size * 0.24, -size * 0.14, size * 0.2);
    ctx.lineTo(size * 0.14, size * 0.2);
    ctx.quadraticCurveTo(size * 0.4, size * 0.24, size * 0.44, size * 0.56);
    ctx.closePath();
    ctx.fillStyle = shoulderGrad;
    ctx.fill();

    // Detail kerah / baju dalam
    ctx.beginPath();
    ctx.moveTo(-size * 0.11, size * 0.2);
    ctx.lineTo(0, size * 0.34);
    ctx.lineTo(size * 0.11, size * 0.2);
    ctx.closePath();
    ctx.fillStyle = isMentor ? "#e2e8f0" : "rgba(255,255,255,0.2)";
    ctx.fill();

    // Leher lembut + bayangan dagu
    ctx.fillStyle = "#dfb082";
    ctx.beginPath();
    ctx.roundRect(-size * 0.085, size * 0.08, size * 0.17, size * 0.16, 6);
    ctx.fill();
    ctx.fillStyle = "rgba(120, 53, 15, 0.22)";
    ctx.beginPath();
    ctx.ellipse(0, size * 0.15, size * 0.09, size * 0.04, 0, 0, Math.PI * 2);
    ctx.fill();

    // Grup Kepala (miring & mengangguk halus mengikuti ritme volume audio)
    ctx.save();
    ctx.translate(0, -size * 0.06 + speechNodY * 0.55);
    ctx.rotate(headTiltRad);

    const headRx = size * 0.235;
    const headRy = size * 0.265;

    // Telinga kiri & kanan proporsional
    ctx.fillStyle = "#e6b88a";
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(dir * headRx * 0.96, headRy * 0.06, headRx * 0.16, headRy * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rambut belakang
    ctx.fillStyle = isMentor ? "#1e293b" : "#0f172a";
    ctx.beginPath();
    ctx.ellipse(0, -headRy * 0.16, headRx * 1.12, headRy * 0.98, 0, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();

    // Bentuk wajah oval halus dengan gradasi kulit hangat
    const skinGrad = ctx.createRadialGradient(
      -headRx * 0.25,
      -headRy * 0.25,
      headRx * 0.12,
      0,
      headRy * 0.1,
      headRy * 1.15,
    );
    skinGrad.addColorStop(0, "#fad6b0");
    skinGrad.addColorStop(0.72, "#f0bd8d");
    skinGrad.addColorStop(1, "#dfa470");
    ctx.beginPath();
    ctx.ellipse(0, 0, headRx, headRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = skinGrad;
    ctx.fill();

    // Sentuhan rona pipi sangat lembut
    ctx.fillStyle = "rgba(244, 114, 182, 0.14)";
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(dir * headRx * 0.54, headRy * 0.2, headRx * 0.2, headRy * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rambut poni / gaya atas dengan kurva organik
    ctx.fillStyle = isMentor ? "#1e293b" : "#111827";
    ctx.beginPath();
    ctx.moveTo(-headRx * 1.04, -headRy * 0.12);
    ctx.quadraticCurveTo(-headRx * 0.96, -headRy * 1.08, 0, -headRy * 1.08);
    ctx.quadraticCurveTo(headRx * 0.98, -headRy * 1.04, headRx * 1.04, -headRy * 0.12);
    ctx.quadraticCurveTo(headRx * 0.45, -headRy * 0.62, -headRx * 0.1, -headRy * 0.52);
    ctx.quadraticCurveTo(-headRx * 0.65, -headRy * 0.45, -headRx * 1.04, -headRy * 0.12);
    ctx.closePath();
    ctx.fill();

    // Highlight kilau rambut tipis
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = Math.max(1.5, size * 0.015);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(-headRx * 0.12, -headRy * 0.32, headRx * 0.64, Math.PI * 1.18, Math.PI * 1.62);
    ctx.stroke();

    // Alis melengkung natural mengikuti emosi
    const browLift =
      emotion === "curious"
        ? -2.2
        : emotion === "enthusiastic"
          ? -1.6
          : emotion === "authoritative"
            ? 2.2
            : 0;
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = Math.max(2, size * 0.019);
    ctx.lineCap = "round";
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * headRx * 0.58, -headRy * 0.24);
      ctx.quadraticCurveTo(
        dir * headRx * 0.36,
        -headRy * 0.33 + browLift * 0.5,
        dir * headRx * 0.16,
        -headRy * 0.24 + browLift,
      );
      ctx.stroke();
    }

    // Mata ekspresif (sklera + iris + pupil + catchlight + kelopak kedip natural)
    const eyeY = -headRy * 0.04;
    const eyeRx = headRx * 0.17;
    const eyeRy = Math.max(1.2, headRy * 0.13 * (1 - blinkAmount * 0.92));
    for (const dir of [-1, 1]) {
      const ex = dir * headRx * 0.38;
      if (blinkAmount > 0.78) {
        ctx.strokeStyle = "#1e293b";
        ctx.lineWidth = Math.max(1.8, size * 0.018);
        ctx.beginPath();
        ctx.moveTo(ex - eyeRx, eyeY);
        ctx.quadraticCurveTo(ex, eyeY + 2.4, ex + eyeRx, eyeY);
        ctx.stroke();
      } else {
        // Sklera lembut
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();

        // Iris & pupil
        const pupilR = Math.min(eyeRy * 0.85, headRx * 0.115);
        ctx.beginPath();
        ctx.arc(ex, eyeY, pupilR, 0, Math.PI * 2);
        ctx.fillStyle = "#0f172a";
        ctx.fill();

        // Kilau mata (catchlight)
        ctx.beginPath();
        ctx.arc(ex - pupilR * 0.32, eyeY - pupilR * 0.32, Math.max(1, pupilR * 0.34), 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();

        // Garis kelopak atas halus
        ctx.strokeStyle = "#1e293b";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ex, eyeY, eyeRx, Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
      }
    }

    // Hidung minimalis halus
    ctx.strokeStyle = "rgba(146, 64, 14, 0.32)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, headRy * 0.16, headRx * 0.08, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // Kacamata modern rounded untuk Mentor
    if (isMentor) {
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = Math.max(1.8, size * 0.016);
      const gw = headRx * 0.62;
      const gh = headRy * 0.44;
      ctx.beginPath();
      ctx.roundRect(-headRx * 0.7, eyeY - gh / 2, gw, gh, 6);
      ctx.roundRect(headRx * 0.08, eyeY - gh / 2, gw, gh, 6);
      ctx.moveTo(-headRx * 0.08, eyeY - 1);
      ctx.lineTo(headRx * 0.08, eyeY - 1);
      ctx.stroke();
    }

    // Mulut Lip-Sync Artikulasi Halus (diam -> senyum natural; bicara -> oval hangat + aksen gigi/lidah)
    const mouthY = headRy * 0.44;
    if (level < 0.07) {
      ctx.strokeStyle = "#7c2d12";
      ctx.lineWidth = Math.max(1.8, size * 0.018);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-headRx * 0.25, mouthY);
      ctx.quadraticCurveTo(0, mouthY + headRy * 0.14, headRx * 0.25, mouthY);
      ctx.stroke();
    } else {
      const openH = Math.min(headRy * 0.28, 2.2 + level * headRy * 0.26);
      const openW = Math.min(headRx * 0.34, headRx * 0.18 + level * headRx * 0.15);
      ctx.beginPath();
      ctx.ellipse(0, mouthY + openH * 0.15, openW, openH, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#7f1d1d";
      ctx.fill();

      // Aksen lidah lembut saat terbuka sedang-lebar
      if (openH > 4.5) {
        ctx.beginPath();
        ctx.ellipse(0, mouthY + openH * 0.62, openW * 0.62, openH * 0.36, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#f43f5e";
        ctx.fill();
      }
      // Garis tipis gigi atas
      if (openH > 3.2) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
        ctx.beginPath();
        ctx.roundRect(-openW * 0.62, mouthY - openH * 0.68, openW * 1.24, Math.min(3.2, openH * 0.38), 1.5);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  ctx.restore(); // end clip

  // Bingkai lingkaran floating tipis elegan
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.strokeStyle =
    level > 0.14 ? accentColor : "rgba(255, 255, 255, 0.24)";
  ctx.lineWidth = level > 0.14 ? 2.8 : 1.8;
  ctx.stroke();

  ctx.restore();
}
