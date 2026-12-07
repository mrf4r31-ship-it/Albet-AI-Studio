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
export type AnimeHostExpression =
  | "shocked"
  | "idea"
  | "curious"
  | "authoritative"
  | "enthusiastic"
  | "happy"
  | "wink"
  | "worried";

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
    sceneIndex = 0,
    mouthLevel,
    emotion,
    overrideAnchor,
  } = params;
  const mascot = normalizeBrandMascotConfig(
    params.brandMascot ?? DEFAULT_BRAND_MASCOT_CONFIG,
  );
  const level = Math.max(0, Math.min(1, mouthLevel));
  const blinkAmount = overrideAnchor ? 0 : computeNaturalBlinkAmount(elapsedSec);

  // Spring pop-in halus di 0.35 detik pertama saat masuk scene baru
  const enterT = overrideAnchor ? 1 : Math.max(0, Math.min(1, sceneElapsedSec / 0.35));
  const popScale =
    enterT < 1
      ? 0.72 + Math.sin(enterT * Math.PI * 0.68) * 0.34
      : 1;
  const popOffsetY = (1 - enterT) * 26;

  // Bergantian posisi kanan/kiri secara cerdas agar komposisi antar scene dinamis namun tetap konsisten
  const onLeftSide = sceneIndex % 3 === 1;
  const facingDir = overrideAnchor?.facingDir ?? (onLeftSide ? 1 : -1);

  const baseH = overrideAnchor
    ? overrideAnchor.heightPx
    : isPortrait
      ? Math.min(height * 0.30, width * 0.42, 240)
      : Math.min(height * 0.50, width * 0.23, 290);
  const unit = baseH / 182;
  const anchorX =
    overrideAnchor?.anchorX ??
    (onLeftSide
      ? width * (isPortrait ? 0.20 : 0.14)
      : width * (isPortrait ? 0.80 : 0.86));
  const anchorY =
    overrideAnchor?.anchorY ?? height * (isPortrait ? 0.95 : 0.995);

  // Napas halus + hentakan mikro saat berbicara (sinkron volume suara!)
  const breatheY = overrideAnchor ? 0 : Math.sin(elapsedSec * 2.4) * 1.8 * unit;
  const talkBounceY = overrideAnchor
    ? 0
    : -level * 3.6 * unit * Math.abs(Math.sin(elapsedSec * 9.0));
  const headTilt = overrideAnchor
    ? 0
    : Math.sin(elapsedSec * 1.7) * 0.022 +
      Math.sin(elapsedSec * 5.8) * 0.038 * level;

  const ink = "#1A1B2E";
  const skin = "#FFE2C6";
  const skinShade = "#EEBD9A";
  const skinDeep = "#D49876";
  const jacket = "#145F66";
  const jacketDark = "#0E444C";
  const jacketHi = "#2D8A90";
  const hairBase =
    mascot.hairColor && mascot.hairColor.toUpperCase() !== "#111827"
      ? mascot.hairColor
      : "#1C243B";
  const hairDark = "#0F1526";
  const hairShine = "rgba(196, 218, 255, 0.36)";
  const inkW = Math.max(1.8, 2.3 * unit);

  // 8 ekspresi anime hidup (otomatis berubah sesuai emosi scene atau override thumbnail!)
  const expr = overrideAnchor?.expressionOverride;
  const isAngryOrAuth = expr ? expr === "authoritative" : emotion === "authoritative";
  const isEmpathetic = expr ? expr === "shocked" || expr === "worried" : emotion === "empathetic";
  const isShocked = expr ? expr === "shocked" : isEmpathetic && (sceneIndex % 2 === 0 || level > 0.65);
  const isWorried = expr ? expr === "worried" : isEmpathetic && !isShocked;
  const isCurious = expr ? expr === "curious" || expr === "idea" : emotion === "curious";
  const isIdeaEureka = expr ? expr === "idea" : isCurious && (sceneElapsedSec % 5.5 > 3.2);
  const isEnthusiastic = expr ? expr === "enthusiastic" || expr === "happy" : emotion === "enthusiastic";
  const isHappyArcEyes = expr
    ? expr === "happy"
    : (isEnthusiastic && Math.sin(elapsedSec * 1.4) > 0.45) ||
      (emotion === "conversational" && level > 0.35 && Math.sin(elapsedSec * 1.1) > 0.72);
  const isPlayfulWink = expr
    ? expr === "wink"
    : !isHappyArcEyes &&
      emotion === "conversational" &&
      elapsedSec % 6.2 > 5.75;

  const gestureWave = Math.sin(elapsedSec * 8.0) * 5.2 * unit * Math.max(0.25, level);
  const hy = -126 * unit;

  ctx.save();
  ctx.translate(anchorX, anchorY + popOffsetY);
  ctx.scale(popScale, popScale);
  ctx.translate(0, breatheY + talkBounceY);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // 1. RAMBUT BELAKANG SHONEN ANIME (berlapis & runcing di tengkuk)
  ctx.fillStyle = hairDark;
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.beginPath();
  ctx.moveTo(-34 * unit, hy - 14 * unit);
  ctx.bezierCurveTo(-22 * unit, hy - 44 * unit, 22 * unit, hy - 44 * unit, 34 * unit, hy - 14 * unit);
  ctx.lineTo(41 * unit, hy + 2 * unit);
  ctx.lineTo(35 * unit, hy + 16 * unit);
  ctx.lineTo(39 * unit, hy + 24 * unit);
  ctx.lineTo(26 * unit, hy + 28 * unit);
  ctx.lineTo(22 * unit, hy + 34 * unit);
  ctx.lineTo(12 * unit, hy + 26 * unit);
  ctx.lineTo(0, hy + 30 * unit);
  ctx.lineTo(-12 * unit, hy + 26 * unit);
  ctx.lineTo(-22 * unit, hy + 34 * unit);
  ctx.lineTo(-26 * unit, hy + 28 * unit);
  ctx.lineTo(-39 * unit, hy + 24 * unit);
  ctx.lineTo(-35 * unit, hy + 16 * unit);
  ctx.lineTo(-41 * unit, hy + 2 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 2. TUDUNG HOODIE DI BELAKANG LEHER
  ctx.fillStyle = jacketDark;
  ctx.beginPath();
  ctx.moveTo(-26 * unit, -78 * unit);
  ctx.bezierCurveTo(-32 * unit, -92 * unit, -14 * unit, -95 * unit, 0, -90 * unit);
  ctx.bezierCurveTo(14 * unit, -95 * unit, 32 * unit, -92 * unit, 26 * unit, -78 * unit);
  ctx.lineTo(18 * unit, -70 * unit);
  ctx.lineTo(-18 * unit, -70 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3. BADAN ANIME WAIST-UP (Bahu miring natural + Jaket Hoodie Terbuka + Kaos Biru)
  ctx.fillStyle = jacket;
  ctx.beginPath();
  ctx.moveTo(-16 * unit, -84 * unit);
  ctx.bezierCurveTo(-34 * unit, -81 * unit, -42 * unit, -70 * unit, -44 * unit, -46 * unit);
  ctx.lineTo(-41 * unit, 2 * unit);
  ctx.lineTo(41 * unit, 2 * unit);
  ctx.lineTo(44 * unit, -46 * unit);
  ctx.bezierCurveTo(42 * unit, -70 * unit, 34 * unit, -81 * unit, 16 * unit, -84 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bayangan lipatan jaket + highlight bahu hangat Ghibli
  ctx.fillStyle = jacketDark;
  ctx.beginPath();
  ctx.moveTo(-41 * unit, 2 * unit);
  ctx.lineTo(-32 * unit, 2 * unit);
  ctx.lineTo(-31 * unit, -66 * unit);
  ctx.lineTo(-41 * unit, -50 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(41 * unit, 2 * unit);
  ctx.lineTo(32 * unit, 2 * unit);
  ctx.lineTo(31 * unit, -66 * unit);
  ctx.lineTo(41 * unit, -50 * unit);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = jacketHi;
  ctx.lineWidth = Math.max(2, 2.5 * unit);
  ctx.beginPath();
  ctx.moveTo(-35 * unit, -75 * unit);
  ctx.quadraticCurveTo(-26 * unit, -81 * unit, -17 * unit, -82 * unit);
  ctx.moveTo(17 * unit, -82 * unit);
  ctx.quadraticCurveTo(26 * unit, -81 * unit, 35 * unit, -75 * unit);
  ctx.stroke();

  // Kaos dalam biru royal
  ctx.fillStyle = mascot.shirtColor;
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.beginPath();
  ctx.moveTo(-17 * unit, -83 * unit);
  ctx.lineTo(17 * unit, -83 * unit);
  ctx.lineTo(22 * unit, -48 * unit);
  ctx.lineTo(21 * unit, 2 * unit);
  ctx.lineTo(-21 * unit, 2 * unit);
  ctx.lineTo(-22 * unit, -48 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(15, 23, 42, 0.18)";
  ctx.beginPath();
  ctx.moveTo(12 * unit, -80 * unit);
  ctx.lineTo(17 * unit, -82 * unit);
  ctx.lineTo(21 * unit, 2 * unit);
  ctx.lineTo(14 * unit, 2 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Kerah lapel jaket + tali hoodie putih (di atas teks ALBET STUDIO agar bebas tabrakan!)
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = side < 0 ? jacketHi : jacket;
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.85;
    ctx.beginPath();
    ctx.moveTo(side * 15 * unit, -83 * unit);
    ctx.lineTo(side * 25 * unit, -74 * unit);
    ctx.lineTo(side * 23 * unit, -38 * unit);
    ctx.lineTo(side * 21 * unit, 2 * unit);
    ctx.lineTo(side * 16 * unit, 2 * unit);
    ctx.lineTo(side * 18 * unit, -46 * unit);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = Math.max(1.8, 2.0 * unit);
    ctx.beginPath();
    ctx.moveTo(side * 14.5 * unit, -78 * unit);
    ctx.quadraticCurveTo(side * 15.5 * unit, -69 * unit, side * 15 * unit, -60 * unit);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(side * 15 * unit, -59 * unit, 1.8 * unit, 0, Math.PI * 2);
    ctx.fillStyle = "#E2E8F0";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1, 1.0 * unit);
    ctx.stroke();
  }

  // Cetakan Nama Channel di dada kaos (bersih & lapang)
  const shirtWords = mascot.channelName.split(/\s+/).filter(Boolean);
  const line1 = (shirtWords[0] ?? "ALBET").slice(0, 8);
  const line2 = (shirtWords.slice(1).join(" ") || "").slice(0, 9);
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 ${Math.max(7, Math.round(8.2 * unit))}px Inter, system-ui, sans-serif`;
  if (line2) {
    ctx.fillText(line1, 0, -43 * unit, 32 * unit);
    ctx.fillText(line2, 0, -33 * unit, 32 * unit);
  } else {
    ctx.fillText(line1, 0, -38 * unit, 34 * unit);
  }

  // 4. LEHER ANIME RAMPING + BAYANGAN DAGU V + TULANG SELANGKA
  ctx.fillStyle = skin;
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.beginPath();
  ctx.moveTo(-8.2 * unit, -101 * unit);
  ctx.lineTo(8.2 * unit, -101 * unit);
  ctx.lineTo(9.8 * unit, -81 * unit);
  ctx.lineTo(0, -74 * unit);
  ctx.lineTo(-9.8 * unit, -81 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = skinShade;
  ctx.beginPath();
  ctx.moveTo(-8 * unit, -99 * unit);
  ctx.lineTo(8 * unit, -99 * unit);
  ctx.lineTo(7.2 * unit, -88 * unit);
  ctx.lineTo(0, -83 * unit);
  ctx.lineTo(-7.2 * unit, -88 * unit);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW * 0.9;
  ctx.beginPath();
  ctx.moveTo(-14 * unit, -82 * unit);
  ctx.quadraticCurveTo(0, -72 * unit, 14 * unit, -82 * unit);
  ctx.stroke();

  ctx.strokeStyle = skinDeep;
  ctx.lineWidth = Math.max(1.2, 1.3 * unit);
  ctx.beginPath();
  ctx.moveTo(-7 * unit, -79 * unit);
  ctx.lineTo(-2.5 * unit, -77.5 * unit);
  ctx.moveTo(7 * unit, -79 * unit);
  ctx.lineTo(2.5 * unit, -77.5 * unit);
  ctx.stroke();

  // 5. LENGAN & TANGAN ANIME EKSPRESIF (lengan jaket + manset + telapak berjari)
  const drawAnimeArm = (
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    hx: number,
    hyArm: number,
    handPose: "open" | "point" | "point_up" | "fist" | "chin" = "open",
  ) => {
    const sampleQ = (t: number) => {
      const mt = 1 - t;
      return {
        x: mt * mt * sx + 2 * mt * t * ex + t * t * hx,
        y: mt * mt * sy + 2 * mt * t * ey + t * t * hyArm,
      };
    };
    const mid = sampleQ(0.58);

    // Lengan bawah kulit
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 4.0;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(ex, ey, hx, hyArm);
    ctx.stroke();

    ctx.strokeStyle = skin;
    ctx.lineWidth = Math.max(3.5, inkW * 2.5);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(ex, ey, hx, hyArm);
    ctx.stroke();

    // Lengan jaket dari bahu sampai 58%
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 5.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    for (let i = 1; i <= 10; i++) {
      const p = sampleQ((i / 10) * 0.58);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    ctx.strokeStyle = jacket;
    ctx.lineWidth = Math.max(4.5, inkW * 3.7);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    for (let i = 1; i <= 10; i++) {
      const p = sampleQ((i / 10) * 0.58);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    // Sambungan bahu mulus
    ctx.fillStyle = jacket;
    ctx.beginPath();
    ctx.arc(sx, sy, 6.8 * unit, 0, Math.PI * 2);
    ctx.fill();

    // Manset jaket rapi
    ctx.fillStyle = jacketHi;
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.8;
    ctx.beginPath();
    ctx.arc(mid.x, mid.y, 5.2 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tangan anime terdefinisi
    ctx.save();
    ctx.translate(hx, hyArm);
    ctx.fillStyle = skin;
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.85;

    if (handPose === "point") {
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.2 * unit, 5.8 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(
        facingDir > 0 ? 2.5 * unit : -15.5 * unit,
        -3.0 * unit,
        13.0 * unit,
        4.8 * unit,
        2.4 * unit,
      );
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(facingDir * 1.5 * unit, -5.4 * unit, 2.8 * unit, 2.2 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (handPose === "point_up") {
      ctx.beginPath();
      ctx.ellipse(0, 1.5 * unit, 6.2 * unit, 5.8 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-2.4 * unit, -15.5 * unit, 4.8 * unit, 13.5 * unit, 2.4 * unit);
      ctx.fill();
      ctx.stroke();
    } else if (handPose === "fist") {
      ctx.beginPath();
      ctx.roundRect(-6.8 * unit, -6.2 * unit, 13.6 * unit, 12.4 * unit, 4.8 * unit);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-3.5 * unit, -1.5 * unit);
      ctx.lineTo(3.5 * unit, -1.5 * unit);
      ctx.moveTo(-3.0 * unit, 2.0 * unit);
      ctx.lineTo(3.0 * unit, 2.0 * unit);
      ctx.stroke();
    } else if (handPose === "chin") {
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.6 * unit, 5.2 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-facingDir * 2.5 * unit - 2 * unit, -6.5 * unit, 4 * unit, 7 * unit, 2 * unit);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.2 * unit, 6.0 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (const [fOff, fLen] of [
        [-2.8, 5.4],
        [0, 6.4],
        [2.8, 5.2],
      ] as const) {
        ctx.beginPath();
        ctx.roundRect((fOff - 1.4) * unit, (-fLen - 1.8) * unit, 2.8 * unit, (fLen + 0.6) * unit, 1.4 * unit);
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(-Math.sign(hx || 1) * 5.6 * unit, -1.0 * unit, 2.4 * unit, 2.0 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  };

  if (isShocked) {
    drawAnimeArm(-34 * unit, -66 * unit, -54 * unit, -90 * unit, -37 * unit, -114 * unit, "open");
    drawAnimeArm(34 * unit, -66 * unit, 54 * unit, -90 * unit, 37 * unit, -114 * unit, "open");
  } else if (isWorried) {
    drawAnimeArm(facingDir * 34 * unit, -66 * unit, facingDir * 48 * unit, -46 * unit, facingDir * 45 * unit, -62 * unit - gestureWave * 0.4, "open");
    drawAnimeArm(-facingDir * 34 * unit, -66 * unit, -facingDir * 42 * unit, -42 * unit, -facingDir * 16 * unit, -48 * unit, "open");
  } else if (isAngryOrAuth) {
    drawAnimeArm(facingDir * 34 * unit, -66 * unit, facingDir * 52 * unit, -74 * unit - gestureWave * 0.4, facingDir * 60 * unit, -82 * unit - gestureWave * 0.7, "point");
  } else if (isIdeaEureka) {
    drawAnimeArm(facingDir * 34 * unit, -66 * unit, facingDir * 52 * unit, -88 * unit, facingDir * 44 * unit, -116 * unit - gestureWave * 0.4, "point_up");
  } else if (isCurious) {
    drawAnimeArm(facingDir * 34 * unit, -66 * unit, facingDir * 42 * unit, -72 * unit, facingDir * 14 * unit, -92 * unit, "chin");
  } else if (isEnthusiastic) {
    drawAnimeArm(facingDir * 34 * unit, -66 * unit, facingDir * 54 * unit, -92 * unit, facingDir * 52 * unit, -116 * unit - gestureWave, "fist");
  } else {
    drawAnimeArm(facingDir * 34 * unit, -66 * unit, facingDir * 50 * unit, -48 * unit, facingDir * 48 * unit, -64 * unit - gestureWave * 0.6, "open");
  }

  // 6. KEPALA ANIME 2D (Rahang V Halus, Telinga Natural, Kulit Ghibli, Rambut Shonen & 8 Ekspresi!)
  ctx.save();
  ctx.translate(0, hy);
  ctx.rotate(headTilt);

  // Telinga anime ramping
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = skin;
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.85;
    ctx.beginPath();
    ctx.moveTo(side * 28.5 * unit, -3 * unit);
    ctx.lineTo(side * 34.5 * unit, -1 * unit);
    ctx.lineTo(side * 33.5 * unit, 11 * unit);
    ctx.lineTo(side * 27.5 * unit, 13 * unit);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = skinDeep;
    ctx.lineWidth = Math.max(1.3, 1.6 * unit);
    ctx.beginPath();
    ctx.moveTo(side * 30 * unit, 2 * unit);
    ctx.lineTo(side * 31.8 * unit, 8 * unit);
    ctx.stroke();
  }

  // Kontur wajah anime V-jawline halus
  ctx.fillStyle = skin;
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.beginPath();
  ctx.moveTo(0, -32 * unit);
  ctx.bezierCurveTo(22 * unit, -32 * unit, 30 * unit, -16 * unit, 29.5 * unit, 2 * unit);
  ctx.bezierCurveTo(28.5 * unit, 16 * unit, 16 * unit, 27 * unit, 0, 32.5 * unit);
  ctx.bezierCurveTo(-16 * unit, 27 * unit, -28.5 * unit, 16 * unit, -29.5 * unit, 2 * unit);
  ctx.bezierCurveTo(-30 * unit, -16 * unit, -22 * unit, -32 * unit, 0, -32 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bayangan poni halus di dahi
  ctx.fillStyle = "rgba(232, 178, 142, 0.42)";
  ctx.beginPath();
  ctx.moveTo(-24 * unit, -14 * unit);
  ctx.lineTo(24 * unit, -14 * unit);
  ctx.lineTo(21 * unit, -4 * unit);
  ctx.lineTo(-21 * unit, -4 * unit);
  ctx.closePath();
  ctx.fill();

  // Rona pipi anime + 3 garis blush miring (///)
  const blushAlpha = isEnthusiastic || isHappyArcEyes ? 0.42 : isShocked ? 0.16 : 0.28;
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = `rgba(251, 113, 133, ${blushAlpha})`;
    ctx.beginPath();
    ctx.ellipse(side * 16.5 * unit, 11.5 * unit, 6.2 * unit, 3.0 * unit, 0, 0, Math.PI * 2);
    ctx.fill();
    if (!isShocked) {
      ctx.strokeStyle = "rgba(240, 128, 138, 0.75)";
      ctx.lineWidth = Math.max(1.1, 1.2 * unit);
      for (const off of [-2.4, 0, 2.4]) {
        ctx.beginPath();
        ctx.moveTo((side * 16.5 + off - 0.8) * unit, 12.8 * unit);
        ctx.lineTo((side * 16.5 + off + 0.8) * unit, 10.2 * unit);
        ctx.stroke();
      }
    }
  }

  // 7. MATA ANIME ASLI (Almond + Eyelash Wing + Multi-Tone Iris + 3 Sparkle!)
  const eyeY = 3.0 * unit;
  const eyeOff = 12.2 * unit;
  for (const dir of [-1, 1] as const) {
    const ex = dir * eyeOff;
    const winkThis = isPlayfulWink && dir === facingDir;

    if (isHappyArcEyes) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(2.2, 3.0 * unit);
      ctx.beginPath();
      ctx.moveTo(ex - 6.8 * unit, eyeY + 2.2 * unit);
      ctx.quadraticCurveTo(ex, eyeY - 5.5 * unit, ex + 6.8 * unit, eyeY + 2.2 * unit);
      ctx.stroke();
    } else if (blinkAmount > 0.78 || winkThis) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(2.0, 2.8 * unit);
      ctx.beginPath();
      ctx.moveTo(ex - 7.0 * unit, eyeY + 1.0 * unit);
      ctx.quadraticCurveTo(ex, eyeY - (winkThis ? 3.8 : -2.2) * unit, ex + 7.0 * unit, eyeY + 1.2 * unit);
      ctx.stroke();
    } else {
      const erx = (isShocked ? 7.8 : 7.4) * unit;
      const ery = Math.max(1.6, (isShocked ? 8.2 : 7.2) * unit * (1 - blinkAmount * 0.9));

      // Sklera putih + bayangan atas kelopak
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, erx, ery, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = "#E2E8F0";
      ctx.fillRect(ex - erx, eyeY - ery, erx * 2, ery * 0.65);

      // Iris anime multi-tone
      const gx = ex + facingDir * 1.1 * unit;
      const gy = eyeY + 0.5 * unit;
      const irX = (isShocked ? 2.6 : 5.2) * unit;
      const irY = (isShocked ? 3.0 : 6.0) * unit;
      ctx.beginPath();
      ctx.ellipse(gx, gy, irX, irY, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#172554";
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.2, 1.4 * unit);
      ctx.stroke();

      if (!isShocked) {
        ctx.beginPath();
        ctx.ellipse(gx, gy + irY * 0.22, irX * 0.82, irY * 0.62, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#2563EB";
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(gx, gy + irY * 0.48, irX * 0.64, irY * 0.34, 0, 0, Math.PI * 2);
        ctx.fillStyle = isEnthusiastic || isIdeaEureka ? "#7DD3FC" : "#38BDF8";
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(gx, gy - irY * 0.06, irX * 0.36, irY * 0.38, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#0F172A";
        ctx.fill();
        // 2-3 catchlight kilau anime
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(gx - irX * 0.42, gy - irY * 0.42, Math.max(1.3, 1.9 * unit), 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(gx + irX * 0.42, gy + irY * 0.36, Math.max(0.9, 1.1 * unit), 0, Math.PI * 2);
        ctx.fill();
        if (isEnthusiastic || isIdeaEureka) {
          ctx.fillStyle = "#FEF08A";
          ctx.beginPath();
          ctx.arc(gx + irX * 0.38, gy - irY * 0.45, Math.max(0.8, 0.9 * unit), 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(gx - 1.0 * unit, gy - 1.2 * unit, Math.max(1.0, 1.3 * unit), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Bulu mata atas tebal dengan sayap sudut luar
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(2.4, 3.4 * unit);
      ctx.beginPath();
      ctx.moveTo(ex - dir * (erx + 0.4 * unit), eyeY - 1.2 * unit);
      ctx.quadraticCurveTo(ex + dir * 0.8 * unit, eyeY - ery - 1.8 * unit, ex + dir * (erx + 2.2 * unit), eyeY - 2.6 * unit);
      ctx.stroke();

      // Kelopak bawah + lipatan kelopak atas
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = Math.max(1.0, 1.2 * unit);
      ctx.beginPath();
      ctx.moveTo(ex - 4.5 * unit, eyeY + ery - 0.5 * unit);
      ctx.quadraticCurveTo(ex, eyeY + ery + 0.8 * unit, ex + 4.5 * unit, eyeY + ery - 0.5 * unit);
      ctx.stroke();

      ctx.strokeStyle = skinDeep;
      ctx.lineWidth = Math.max(1.0, 1.2 * unit);
      ctx.beginPath();
      ctx.moveTo(ex - 5.2 * unit, eyeY - ery - 2.4 * unit);
      ctx.quadraticCurveTo(ex, eyeY - ery - 4.2 * unit, ex + 5.2 * unit, eyeY - ery - 2.2 * unit);
      ctx.stroke();
    }

    // Alis anime dinamis
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.6, 2.2 * unit);
    ctx.beginPath();
    if (isAngryOrAuth) {
      ctx.moveTo(ex - dir * 7.5 * unit, eyeY - 10.0 * unit);
      ctx.quadraticCurveTo(ex, eyeY - 12.2 * unit, ex + dir * 6.5 * unit, eyeY - 14.2 * unit);
    } else if (isShocked) {
      ctx.moveTo(ex - 6.8 * unit, eyeY - 13.5 * unit);
      ctx.quadraticCurveTo(ex, eyeY - 17.5 * unit, ex + 6.8 * unit, eyeY - 13.5 * unit);
    } else if (isWorried) {
      ctx.moveTo(ex - dir * 6.8 * unit, eyeY - 14.8 * unit);
      ctx.quadraticCurveTo(ex, eyeY - 13.2 * unit, ex + dir * 6.5 * unit, eyeY - 10.8 * unit);
    } else if ((isCurious || isIdeaEureka) && dir === 1) {
      ctx.moveTo(ex - 6.5 * unit, eyeY - 15.0 * unit);
      ctx.quadraticCurveTo(ex, eyeY - 17.2 * unit, ex + 6.5 * unit, eyeY - 13.5 * unit);
    } else if (isEnthusiastic || isHappyArcEyes) {
      ctx.moveTo(ex - 6.8 * unit, eyeY - 12.5 * unit);
      ctx.quadraticCurveTo(ex, eyeY - 15.6 * unit, ex + 6.8 * unit, eyeY - 12.5 * unit);
    } else {
      ctx.moveTo(ex - 6.5 * unit, eyeY - 12.2 * unit);
      ctx.quadraticCurveTo(ex, eyeY - 13.6 * unit, ex + 6.5 * unit, eyeY - 12.0 * unit);
    }
    ctx.stroke();
  }

  // Hidung anime halus (wedge shadow)
  ctx.fillStyle = skinDeep;
  ctx.beginPath();
  ctx.moveTo(facingDir * 0.2 * unit, 10.0 * unit);
  ctx.lineTo(facingDir * 2.2 * unit, 12.8 * unit);
  ctx.lineTo(0, 13.4 * unit);
  ctx.closePath();
  ctx.fill();

  // Aksesori Kacamata (bila dipilih)
  if (mascot.accessory === "glasses") {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.5, 2.0 * unit);
    ctx.beginPath();
    ctx.roundRect(-eyeOff - 9 * unit, eyeY - 8 * unit, 18 * unit, 15 * unit, 4 * unit);
    ctx.roundRect(eyeOff - 9 * unit, eyeY - 8 * unit, 18 * unit, 15 * unit, 4 * unit);
    ctx.moveTo(-eyeOff + 9 * unit, eyeY);
    ctx.lineTo(eyeOff - 9 * unit, eyeY);
    ctx.stroke();
  }

  // Mulut Anime Ekspresif + Lip-Sync Sinkron Audio RMS
  const mouthY = 20.5 * unit;
  if (level < 0.06) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.7, 2.2 * unit);
    if (isShocked) {
      ctx.beginPath();
      ctx.ellipse(0, mouthY + 0.6 * unit, 4.2 * unit, 4.6 * unit, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#882434";
      ctx.fill();
      ctx.stroke();
    } else if (isWorried) {
      ctx.beginPath();
      ctx.moveTo(-6.5 * unit, mouthY + 2.0 * unit);
      ctx.quadraticCurveTo(0, mouthY - 2.6 * unit, 6.5 * unit, mouthY + 2.0 * unit);
      ctx.stroke();
    } else if (isAngryOrAuth) {
      ctx.beginPath();
      ctx.moveTo(-6.8 * unit, mouthY + 0.8 * unit);
      ctx.quadraticCurveTo(facingDir * 2.5 * unit, mouthY + 2.8 * unit, 7.8 * unit, mouthY - 1.6 * unit);
      ctx.stroke();
    } else if (isEnthusiastic || isHappyArcEyes || isIdeaEureka) {
      ctx.beginPath();
      ctx.moveTo(-8 * unit, mouthY - 1.5 * unit);
      ctx.lineTo(8 * unit, mouthY - 1.5 * unit);
      ctx.quadraticCurveTo(0, mouthY + 8.8 * unit, -8 * unit, mouthY - 1.5 * unit);
      ctx.closePath();
      ctx.fillStyle = "#942638";
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(-5.8 * unit, mouthY - 0.8 * unit, 11.6 * unit, 2.2 * unit);
      ctx.fillStyle = "#FB7185";
      ctx.beginPath();
      ctx.ellipse(0, mouthY + 4.4 * unit, 4.2 * unit, 2.0 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (isCurious) {
      ctx.beginPath();
      ctx.moveTo(-4.5 * unit, mouthY + 0.6 * unit);
      ctx.quadraticCurveTo(0.5 * unit, mouthY - 1.0 * unit, 5.2 * unit, mouthY + 0.4 * unit);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-7 * unit, mouthY - 0.2 * unit);
      ctx.quadraticCurveTo(0, mouthY + 4.2 * unit, 7 * unit, mouthY - 0.2 * unit);
      ctx.stroke();
    }
  } else {
    const openW = Math.min(10.5 * unit, 4.8 * unit + level * 6.0 * unit);
    const openH = Math.min(9.0 * unit, 2.6 * unit + level * 6.8 * unit);
    ctx.beginPath();
    ctx.moveTo(-openW, mouthY - openH * 0.45);
    ctx.quadraticCurveTo(0, mouthY - openH * 0.85, openW, mouthY - openH * 0.45);
    ctx.quadraticCurveTo(0, mouthY + openH * 1.25, -openW, mouthY - openH * 0.45);
    ctx.closePath();
    ctx.fillStyle = "#942638";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.6, 2.1 * unit);
    ctx.stroke();
    if (openH > 3.2 * unit) {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(-openW * 0.6, mouthY - openH * 0.42, openW * 1.2, openH * 0.34);
    }
    if (openH > 4.0 * unit) {
      ctx.beginPath();
      ctx.ellipse(0, mouthY + openH * 0.48, openW * 0.52, openH * 0.34, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#FB7185";
      ctx.fill();
    }
  }

  // 8. RAMBUT DEPAN SHONEN ANIME BERLAPIS (Cambang Runcing + 6 Poni Dinamis + Kilau Halus + Ahoge!)
  ctx.fillStyle = hairBase;
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.beginPath();
  ctx.moveTo(-35 * unit, -4 * unit);
  ctx.bezierCurveTo(-37 * unit, -42 * unit, 37 * unit, -42 * unit, 35 * unit, -4 * unit);
  ctx.lineTo(36 * unit, 8 * unit);
  ctx.lineTo(31 * unit, 17 * unit);
  ctx.lineTo(29 * unit, 3 * unit);
  ctx.lineTo(26 * unit, -11 * unit);
  ctx.lineTo(20 * unit, -2 * unit);
  ctx.lineTo(17 * unit, -15 * unit);
  ctx.lineTo(9 * unit, -2 * unit);
  ctx.lineTo(5 * unit, -17 * unit);
  ctx.lineTo(-3 * unit, -1 * unit);
  ctx.lineTo(-8 * unit, -17 * unit);
  ctx.lineTo(-16 * unit, -3 * unit);
  ctx.lineTo(-21 * unit, -15 * unit);
  ctx.lineTo(-26 * unit, -10 * unit);
  ctx.lineTo(-29 * unit, 3 * unit);
  ctx.lineTo(-31 * unit, 17 * unit);
  ctx.lineTo(-36 * unit, 8 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Kilau Angel-Ring anime ramping di mahkota rambut
  ctx.strokeStyle = hairShine;
  ctx.lineWidth = Math.max(1.8, 2.2 * unit);
  for (const [sx0, sx1, syHi] of [
    [-20, -9, -22],
    [-3, 7, -24],
    [12, 21, -21],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(sx0 * unit, (syHi + 1.5) * unit);
    ctx.quadraticCurveTo(((sx0 + sx1) / 2) * unit, (syHi - 1.5) * unit, sx1 * unit, (syHi + 1.5) * unit);
    ctx.stroke();
  }

  // Ahoge hidup bergoyang
  const ahogeSway = Math.sin(elapsedSec * 4.8) * 3.5 * unit;
  ctx.fillStyle = hairBase;
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW * 0.85;
  ctx.beginPath();
  ctx.moveTo(-1 * unit, -33 * unit);
  ctx.quadraticCurveTo(9 * unit + ahogeSway, -50 * unit, 22 * unit + ahogeSway, -41 * unit);
  ctx.quadraticCurveTo(10 * unit + ahogeSway, -42 * unit, 5 * unit, -32 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Aksesori Topi (bila dipilih)
  if (mascot.accessory === "cap") {
    ctx.beginPath();
    ctx.arc(0, -16 * unit, 30 * unit, Math.PI, 0);
    ctx.fillStyle = mascot.shirtColor;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.85;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(facingDir * 6 * unit, -16 * unit);
    ctx.lineTo(facingDir * 42 * unit, -13 * unit);
    ctx.lineWidth = inkW * 1.3;
    ctx.stroke();
  }

  // 9. EMOTE ANIME HIDUP DI SEKITAR KEPALA
  const emoteBob = Math.sin(elapsedSec * 4.2) * 2.2 * unit;
  if (isShocked || isWorried) {
    ctx.beginPath();
    ctx.moveTo(22 * unit, -14 * unit + emoteBob * 0.4);
    ctx.quadraticCurveTo(27.5 * unit, -3 * unit + emoteBob * 0.4, 22 * unit, 1 * unit + emoteBob * 0.4);
    ctx.quadraticCurveTo(16.5 * unit, -3 * unit + emoteBob * 0.4, 22 * unit, -14 * unit + emoteBob * 0.4);
    ctx.fillStyle = "#38BDF8";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, 1.6 * unit);
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.ellipse(20.6 * unit, -4.5 * unit + emoteBob * 0.4, 1.2 * unit, 1.8 * unit, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (isIdeaEureka) {
    const bx = facingDir * 44 * unit;
    const by = -22 * unit + emoteBob;
    ctx.beginPath();
    ctx.arc(bx, by, 7.2 * unit, 0, Math.PI * 2);
    ctx.fillStyle = "#FDE047";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.5, 2.0 * unit);
    ctx.stroke();
    ctx.fillStyle = "#64748B";
    ctx.fillRect(bx - 2.6 * unit, by + 6.2 * unit, 5.2 * unit, 3.4 * unit);
  } else if (isCurious) {
    ctx.fillStyle = "#FDE047";
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.8, 2.4 * unit);
    ctx.font = `900 ${Math.max(12, Math.round(16 * unit))}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeText("?", facingDir * 42 * unit, -18 * unit + emoteBob);
    ctx.fillText("?", facingDir * 42 * unit, -18 * unit + emoteBob);
  } else if (isEnthusiastic || isHappyArcEyes) {
    for (const [sx, sy, sr] of [
      [facingDir * 42 * unit, -20 * unit + emoteBob, 6.8 * unit],
      [-facingDir * 38 * unit, -26 * unit - emoteBob * 0.7, 4.6 * unit],
    ] as const) {
      ctx.fillStyle = "#FDE047";
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.2, 1.6 * unit);
      ctx.beginPath();
      ctx.moveTo(sx, sy - sr);
      ctx.quadraticCurveTo(sx, sy, sx + sr, sy);
      ctx.quadraticCurveTo(sx, sy, sx, sy + sr);
      ctx.quadraticCurveTo(sx, sy, sx - sr, sy);
      ctx.quadraticCurveTo(sx, sy, sx, sy - sr);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (isAngryOrAuth) {
    ctx.fillStyle = "#F59E0B";
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.8, 2.4 * unit);
    ctx.font = `900 ${Math.max(12, Math.round(16 * unit))}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeText("!", facingDir * 42 * unit, -18 * unit + emoteBob);
    ctx.fillText("!", facingDir * 42 * unit, -18 * unit + emoteBob);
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
