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

/**
 * Mengekstrak kurva amplitudo RMS per ~33ms (30 fps) dari AudioBuffer
 * agar gerak mulut 2D Puppet benar-benar sinkron dengan suara voiceover asli.
 */
export function extractAudioLipSyncEnvelope(
  audioBuffer: AudioBuffer,
  stepSec = 1 / 30,
): LipSyncEnvelope {
  const channel = audioBuffer.getChannelData(0);
  const sampleRate = audioBuffer.sampleRate;
  const windowSamples = Math.max(64, Math.floor(sampleRate * stepSec));
  const levels: number[] = [];

  for (let start = 0; start < channel.length; start += windowSamples) {
    const end = Math.min(channel.length, start + windowSamples);
    let sumSq = 0;
    for (let i = start; i < end; i += 1) {
      const v = channel[i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    // Normalisasi amplifikasi agar suara bicara normal mencapai rentang 0..1
    const normalized = Math.max(0, Math.min(1, (rms - 0.012) * 5.2));
    levels.push(Number(normalized.toFixed(3)));
  }

  return { stepSec, levels };
}

export function getMouthLevelAt(
  envelope: LipSyncEnvelope | undefined,
  audioTimeSec: number,
): number {
  if (!envelope || envelope.levels.length === 0 || audioTimeSec < 0) {
    return 0;
  }
  const idx = Math.floor(audioTimeSec / envelope.stepSec);
  if (idx < 0 || idx >= envelope.levels.length) {
    return 0;
  }
  return envelope.levels[idx];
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
 * Kurva kedipan mata natural (0 = terbuka penuh, 1 = tertutup penuh) dengan variasi ritme organik.
 */
export function computeNaturalBlinkAmount(elapsedSec: number): number {
  const safeT = Math.max(0, elapsedSec);
  const period = 3.55;
  const phase = safeT % period;
  const blinkStart = 3.24;
  const blinkDur = 0.17;
  if (phase < blinkStart || phase > blinkStart + blinkDur) {
    return 0;
  }
  const u = (phase - blinkStart) / blinkDur;
  return Math.sin(u * Math.PI);
}

/**
 * Menggambar 1 Karakter Ciri Khas Komik 2D Full-Body (Gaya Chibi Bold-Ink ala Ilmu Lidi):
 * - Outline tinta hitam tebal konsisten + nama channel tercetak di kaos
 * - 6 pose ekspresi dinamis otomatis mengikuti emosi naskah (VoiceEmotion)
 * - Lip-sync real-time mengikuti RMS audio asli + kedipan mata natural + spring pop-in masuk scene
 */
export function drawChibiComicMascot(
  ctx: CanvasRenderingContext2D,
  params: {
    width: number;
    height: number;
    isPortrait: boolean;
    elapsedSec: number;
    sceneElapsedSec?: number;
    sceneIndex?: number;
    mouthLevel: number;
    emotion: VoiceEmotion;
    brandMascot?: Partial<BrandMascotConfig> | null;
  },
): void {
  const {
    width,
    height,
    isPortrait,
    elapsedSec,
    sceneElapsedSec = 1,
    sceneIndex = 0,
    mouthLevel,
    emotion,
  } = params;
  const mascot = normalizeBrandMascotConfig(
    params.brandMascot ?? DEFAULT_BRAND_MASCOT_CONFIG,
  );
  const level = Math.max(0, Math.min(1, mouthLevel));
  const blinkAmount = computeNaturalBlinkAmount(elapsedSec);

  // Spring pop-in halus di 0.35 detik pertama saat masuk scene baru
  const enterT = Math.max(0, Math.min(1, sceneElapsedSec / 0.35));
  const popScale =
    enterT < 1
      ? 0.72 + Math.sin(enterT * Math.PI * 0.68) * 0.34
      : 1;
  const popOffsetY = (1 - enterT) * 26;

  // Bergantian posisi kanan/kiri secara cerdas agar komposisi antar scene dinamis namun tetap konsisten
  const onLeftSide = sceneIndex % 3 === 1;
  const facingDir = onLeftSide ? 1 : -1;

  const baseH = isPortrait
    ? Math.min(height * 0.25, width * 0.34, 210)
    : Math.min(height * 0.44, width * 0.19, 250);
  const unit = baseH / 160;
  const anchorX = onLeftSide
    ? width * (isPortrait ? 0.18 : 0.14)
    : width * (isPortrait ? 0.82 : 0.85);
  const anchorY = height * (isPortrait ? 0.83 : 0.89);

  // Napas halus + hentakan mikro saat berbicara (sinkron volume suara!)
  const breatheY = Math.sin(elapsedSec * 2.5) * 2.2 * unit;
  const talkBounceY =
    -level * 4.5 * unit * Math.abs(Math.sin(elapsedSec * 9.2));
  const headTilt =
    Math.sin(elapsedSec * 1.8) * 0.025 +
    Math.sin(elapsedSec * 6.0) * 0.045 * level;

  const ink = "#0F172A";
  const inkW = Math.max(2.4, 3.6 * unit);

  ctx.save();
  ctx.translate(anchorX, anchorY + popOffsetY);
  ctx.scale(popScale, popScale);

  // Bayangan pijakan oval di lantai panggung
  ctx.beginPath();
  ctx.ellipse(0, 2 * unit, 36 * unit, 9 * unit, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(2, 6, 23, 0.34)";
  ctx.fill();

  ctx.translate(0, breatheY + talkBounceY);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // 1. Tas ransel belakang (bila aksesori = backpack)
  if (mascot.accessory === "backpack") {
    ctx.save();
    ctx.fillStyle = "#0F766E";
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW;
    ctx.beginPath();
    ctx.roundRect(
      -facingDir * 22 * unit - 12 * unit,
      -82 * unit,
      24 * unit,
      36 * unit,
      8 * unit,
    );
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 2. Kaki & Sepatu Sneakers Komik
  const leftLegX = -11 * unit;
  const rightLegX = 11 * unit;
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW * 1.35;
  ctx.beginPath();
  ctx.moveTo(leftLegX, -28 * unit);
  ctx.lineTo(leftLegX - 2 * unit, -6 * unit);
  ctx.moveTo(rightLegX, -28 * unit);
  ctx.lineTo(rightLegX + 2 * unit, -6 * unit);
  ctx.stroke();

  // Sepatu merah-putih ikonik
  for (const [lx, dir] of [
    [leftLegX - 2 * unit, -1],
    [rightLegX + 2 * unit, 1],
  ] as const) {
    ctx.beginPath();
    ctx.roundRect(
      lx - (dir < 0 ? 15 : 8) * unit,
      -10 * unit,
      23 * unit,
      11 * unit,
      5 * unit,
    );
    ctx.fillStyle = "#DC2626";
    ctx.fill();
    ctx.lineWidth = inkW * 0.9;
    ctx.strokeStyle = ink;
    ctx.stroke();
    // Sol putih
    ctx.beginPath();
    ctx.moveTo(lx - (dir < 0 ? 13 : 6) * unit, -1 * unit);
    ctx.lineTo(lx + (dir < 0 ? 6 : 13) * unit, -1 * unit);
    ctx.strokeStyle = "#F8FAFC";
    ctx.lineWidth = Math.max(1.8, 2.6 * unit);
    ctx.stroke();
  }

  // 3. Celana Pendek Krem / Khaki
  ctx.fillStyle = "#D6C5A7";
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.beginPath();
  ctx.roundRect(-22 * unit, -46 * unit, 44 * unit, 21 * unit, 5 * unit);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -34 * unit);
  ctx.lineTo(0, -25 * unit);
  ctx.stroke();

  // 4. Lengan (pose dinamis mengikuti emosi naskah!)
  const isAngryOrAuth = emotion === "authoritative";
  const isShocked = emotion === "empathetic";
  const isCurious = emotion === "curious";
  const isEnthusiastic = emotion === "enthusiastic";
  const gestureWave = Math.sin(elapsedSec * 8.5) * 6 * unit * level;

  const drawArm = (
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    hx: number,
    hy: number,
  ) => {
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 1.45;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(ex, ey, hx, hy);
    ctx.stroke();

    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = Math.max(2, inkW * 0.55);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(ex, ey, hx, hy);
    ctx.stroke();

    // Tangan bulat komik
    ctx.beginPath();
    ctx.arc(hx, hy, 7.5 * unit, 0, Math.PI * 2);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.9;
    ctx.stroke();
  };

  if (isShocked) {
    // Kedua tangan pegang kepala (kaget / frustrasi seperti di video referensi!)
    drawArm(-20 * unit, -74 * unit, -42 * unit, -96 * unit, -34 * unit, -118 * unit);
    drawArm(20 * unit, -74 * unit, 42 * unit, -96 * unit, 34 * unit, -118 * unit);
  } else if (isAngryOrAuth) {
    // 1 tangan menunjuk tegas ke arah adegan, 1 tangan berkacak pinggang
    drawArm(
      facingDir * 20 * unit,
      -74 * unit,
      facingDir * 44 * unit,
      -84 * unit + gestureWave * 0.5,
      facingDir * 58 * unit,
      -90 * unit + gestureWave,
    );
    drawArm(
      -facingDir * 20 * unit,
      -74 * unit,
      -facingDir * 34 * unit,
      -60 * unit,
      -facingDir * 24 * unit,
      -48 * unit,
    );
  } else if (isCurious) {
    // 1 tangan di dagu (berpikir), 1 tangan di samping
    drawArm(
      facingDir * 20 * unit,
      -74 * unit,
      facingDir * 32 * unit,
      -82 * unit,
      facingDir * 12 * unit,
      -90 * unit,
    );
    drawArm(
      -facingDir * 20 * unit,
      -74 * unit,
      -facingDir * 30 * unit,
      -56 * unit,
      -facingDir * 26 * unit,
      -42 * unit,
    );
  } else if (isEnthusiastic) {
    // Tangan kanan terangkat semangat!
    drawArm(
      facingDir * 20 * unit,
      -74 * unit,
      facingDir * 42 * unit,
      -98 * unit,
      facingDir * 46 * unit,
      -118 * unit + gestureWave,
    );
    drawArm(
      -facingDir * 20 * unit,
      -74 * unit,
      -facingDir * 34 * unit,
      -58 * unit,
      -facingDir * 28 * unit,
      -44 * unit,
    );
  } else {
    // Pose berdiri santai menyimak + gerak kecil saat bicara
    drawArm(
      facingDir * 20 * unit,
      -74 * unit,
      facingDir * 34 * unit,
      -58 * unit,
      facingDir * 32 * unit,
      -46 * unit + gestureWave * 0.7,
    );
    drawArm(
      -facingDir * 20 * unit,
      -74 * unit,
      -facingDir * 32 * unit,
      -58 * unit,
      -facingDir * 28 * unit,
      -44 * unit,
    );
  }

  // 5. Kaos Ciri Khas + Nama Channel Tercetak di Dada
  ctx.fillStyle = mascot.shirtColor;
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.beginPath();
  ctx.roundRect(-24 * unit, -86 * unit, 48 * unit, 44 * unit, 10 * unit);
  ctx.fill();
  ctx.stroke();

  // Tali ransel di pundak (bila aksesori = backpack)
  if (mascot.accessory === "backpack") {
    ctx.strokeStyle = "#14B8A6";
    ctx.lineWidth = Math.max(2.5, 4.5 * unit);
    ctx.beginPath();
    ctx.moveTo(-14 * unit, -84 * unit);
    ctx.lineTo(-15 * unit, -46 * unit);
    ctx.moveTo(14 * unit, -84 * unit);
    ctx.lineTo(15 * unit, -46 * unit);
    ctx.stroke();
  }

  // Cetakan Nama Channel di dada kaos (2 baris otomatis agar selalu terbaca rapi)
  const shirtWords = mascot.channelName.split(/\s+/).filter(Boolean);
  const line1 = (shirtWords[0] ?? "ALBET").slice(0, 8);
  const line2 = (shirtWords.slice(1).join(" ") || "").slice(0, 9);
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 ${Math.max(7, Math.round(9.5 * unit))}px Inter, system-ui, sans-serif`;
  if (line2) {
    ctx.fillText(line1, 0, -70 * unit, 36 * unit);
    ctx.fillText(line2, 0, -59 * unit, 36 * unit);
  } else {
    ctx.fillText(line1, 0, -64 * unit, 38 * unit);
  }

  // 6. Kepala Chibi Komik 2D (Ekspresif, Bold Outline, Kedipan Mata & Lip-Sync)
  ctx.save();
  ctx.translate(0, -118 * unit);
  ctx.rotate(headTilt);

  const headRx = 33 * unit;
  const headRy = 31 * unit;

  // Telinga
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * (headRx - 2 * unit), 2 * unit, 7 * unit, 0, Math.PI * 2);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.9;
    ctx.stroke();
  }

  // Wajah bulat chibi putih komik bersih
  ctx.beginPath();
  ctx.ellipse(0, 0, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.stroke();

  // Rambut chibi komik (dengan jambul ikonik)
  ctx.beginPath();
  ctx.moveTo(-headRx * 0.96, -headRy * 0.12);
  ctx.bezierCurveTo(
    -headRx * 1.05,
    -headRy * 1.15,
    headRx * 1.05,
    -headRy * 1.18,
    headRx * 0.96,
    -headRy * 0.12,
  );
  ctx.lineTo(headRx * 0.72, -headRy * 0.36);
  ctx.lineTo(headRx * 0.44, -headRy * 0.18);
  ctx.lineTo(headRx * 0.12, -headRy * 0.44);
  ctx.lineTo(-headRx * 0.18, -headRy * 0.22);
  ctx.lineTo(-headRx * 0.56, -headRy * 0.42);
  ctx.closePath();
  ctx.fillStyle = mascot.hairColor;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW * 0.9;
  ctx.stroke();

  // Aksesori Topi (bila dipilih)
  if (mascot.accessory === "cap") {
    ctx.beginPath();
    ctx.arc(0, -headRy * 0.42, headRx * 0.9, Math.PI, 0);
    ctx.fillStyle = mascot.shirtColor;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.85;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(facingDir * headRx * 0.2, -headRy * 0.42);
    ctx.lineTo(facingDir * headRx * 1.28, -headRy * 0.34);
    ctx.lineWidth = inkW * 1.3;
    ctx.stroke();
  }

  // Mata & Alis Ekspresif Komik
  const eyeY = -1 * unit;
  const eyeOffsetX = 12.5 * unit;
  const eyeRx = 7.2 * unit;
  const eyeRy = Math.max(1.5, 8.6 * unit * (1 - blinkAmount * 0.9));

  for (const dir of [-1, 1]) {
    const ex = dir * eyeOffsetX;
    if (blinkAmount > 0.78) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = inkW * 0.9;
      ctx.beginPath();
      ctx.moveTo(ex - eyeRx, eyeY);
      ctx.lineTo(ex + eyeRx, eyeY);
      ctx.stroke();
    } else {
      // Sklera putih beroutline hitam (khas komik chibi)
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.8, 2.4 * unit);
      ctx.stroke();

      // Pupil (mengecil saat kaget!)
      const pupilR = isShocked ? 2.4 * unit : 3.8 * unit;
      ctx.beginPath();
      ctx.arc(ex + facingDir * 1.8 * unit, eyeY + 0.5 * unit, pupilR, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.fill();

      // Catchlight kecil
      ctx.beginPath();
      ctx.arc(ex + facingDir * 0.8 * unit, eyeY - 1.2 * unit, Math.max(1, 1.3 * unit), 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
    }

    // Alis mengikuti emosi
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(2, 3.0 * unit);
    ctx.beginPath();
    if (isAngryOrAuth) {
      ctx.moveTo(ex - dir * 8 * unit, eyeY - 11 * unit);
      ctx.lineTo(ex + dir * 6 * unit, eyeY - 14.5 * unit);
    } else if (isShocked) {
      ctx.moveTo(ex - 7 * unit, eyeY - 14 * unit);
      ctx.quadraticCurveTo(ex, eyeY - 18 * unit, ex + 7 * unit, eyeY - 14 * unit);
    } else if (isCurious && dir === 1) {
      ctx.moveTo(ex - 7 * unit, eyeY - 15 * unit);
      ctx.lineTo(ex + 7 * unit, eyeY - 13 * unit);
    } else {
      ctx.moveTo(ex - 7 * unit, eyeY - 12 * unit);
      ctx.lineTo(ex + 7 * unit, eyeY - 12 * unit);
    }
    ctx.stroke();
  }

  // Aksesori Kacamata (bila dipilih)
  if (mascot.accessory === "glasses") {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.8, 2.4 * unit);
    ctx.beginPath();
    ctx.roundRect(-eyeOffsetX - 10 * unit, eyeY - 9 * unit, 20 * unit, 18 * unit, 5 * unit);
    ctx.roundRect(eyeOffsetX - 10 * unit, eyeY - 9 * unit, 20 * unit, 18 * unit, 5 * unit);
    ctx.moveTo(-eyeOffsetX + 10 * unit, eyeY);
    ctx.lineTo(eyeOffsetX - 10 * unit, eyeY);
    ctx.stroke();
  }

  // Tetes keringat komik saat kaget/dramatis
  if (isShocked) {
    ctx.beginPath();
    ctx.moveTo(headRx * 0.78, -headRy * 0.25);
    ctx.quadraticCurveTo(headRx * 0.94, 0, headRx * 0.78, 5 * unit);
    ctx.quadraticCurveTo(headRx * 0.62, 0, headRx * 0.78, -headRy * 0.25);
    ctx.fillStyle = "#38BDF8";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, 1.8 * unit);
    ctx.stroke();
  }

  // Mulut Lip-Sync Sinkron Audio RMS
  const mouthY = 15 * unit;
  if (level < 0.06) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(2, 2.8 * unit);
    ctx.beginPath();
    if (isAngryOrAuth || isShocked) {
      ctx.moveTo(-9 * unit, mouthY + 2 * unit);
      ctx.quadraticCurveTo(0, mouthY - 4 * unit, 9 * unit, mouthY + 2 * unit);
    } else if (isEnthusiastic) {
      ctx.moveTo(-10 * unit, mouthY - 2 * unit);
      ctx.quadraticCurveTo(0, mouthY + 8 * unit, 10 * unit, mouthY - 2 * unit);
    } else {
      ctx.moveTo(-8 * unit, mouthY);
      ctx.quadraticCurveTo(0, mouthY + 3.5 * unit, 8 * unit, mouthY);
    }
    ctx.stroke();
  } else {
    const openW = Math.min(13 * unit, 6 * unit + level * 8 * unit);
    const openH = Math.min(11 * unit, 3 * unit + level * 9 * unit);
    ctx.beginPath();
    ctx.ellipse(0, mouthY + openH * 0.1, openW, openH, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#7F1D1D";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.8, 2.4 * unit);
    ctx.stroke();
    if (openH > 4 * unit) {
      ctx.beginPath();
      ctx.ellipse(0, mouthY + openH * 0.52, openW * 0.56, openH * 0.34, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#F43F5E";
      ctx.fill();
    }
  }

  ctx.restore(); // end head
  ctx.restore(); // end mascot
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
