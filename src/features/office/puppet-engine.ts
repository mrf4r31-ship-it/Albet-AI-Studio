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
  const skin = "#FFE0C2";
  const skinShadow = "#F1BE98";
  const inkW = Math.max(2.2, 3.2 * unit);

  // Tentukan sub-ekspresi hidup (8 variasi ekspresi dinamis dari 5 emosi utama + siklus alami!)
  const isAngryOrAuth = emotion === "authoritative";
  const isEmpathetic = emotion === "empathetic";
  const isShocked = isEmpathetic && (sceneIndex % 2 === 0 || level > 0.65);
  const isWorried = isEmpathetic && !isShocked;
  const isCurious = emotion === "curious";
  const isIdeaEureka = isCurious && (sceneElapsedSec % 5.5 > 3.2);
  const isEnthusiastic = emotion === "enthusiastic";
  const isHappyArcEyes =
    (isEnthusiastic && Math.sin(elapsedSec * 1.4) > 0.45) ||
    (emotion === "conversational" && level > 0.35 && Math.sin(elapsedSec * 1.1) > 0.72);
  const isPlayfulWink =
    !isHappyArcEyes &&
    emotion === "conversational" &&
    elapsedSec % 6.2 > 5.75;

  const gestureWave = Math.sin(elapsedSec * 8.2) * 6.5 * unit * Math.max(0.25, level);

  ctx.save();
  ctx.translate(anchorX, anchorY + popOffsetY);
  ctx.scale(popScale, popScale);

  // Bayangan pijakan oval lembut di lantai panggung
  ctx.beginPath();
  ctx.ellipse(0, 3 * unit, 38 * unit, 9.5 * unit, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(2, 6, 23, 0.34)";
  ctx.fill();

  ctx.translate(0, breatheY + talkBounceY);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // 1. Tas ransel belakang (detail kantong & bayangan 3D)
  if (mascot.accessory === "backpack") {
    ctx.save();
    const bpX = -facingDir * 22 * unit - 13 * unit;
    ctx.fillStyle = "#0F766E";
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW;
    ctx.beginPath();
    ctx.roundRect(bpX, -83 * unit, 26 * unit, 38 * unit, 9 * unit);
    ctx.fill();
    ctx.stroke();
    // Kantong resleting bawah ransel
    ctx.fillStyle = "#115E59";
    ctx.beginPath();
    ctx.roundRect(bpX + 3 * unit, -60 * unit, 20 * unit, 12 * unit, 4 * unit);
    ctx.fill();
    ctx.restore();
  }

  // 2. Kaki Manusiawi (Betis kulit + Kaus kaki putih bergaris + Sneakers merah-putih detail)
  const leftLegX = -11 * unit;
  const rightLegX = 11 * unit;
  for (const [lx, dir] of [
    [leftLegX, -1],
    [rightLegX, 1],
  ] as const) {
    // Betis kulit
    ctx.fillStyle = skin;
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.9;
    ctx.beginPath();
    ctx.roundRect(lx - 5.2 * unit, -30 * unit, 10.4 * unit, 22 * unit, 4.5 * unit);
    ctx.fill();
    ctx.stroke();

    // Kaus kaki putih + garis sporty merah
    ctx.fillStyle = "#F8FAFC";
    ctx.beginPath();
    ctx.roundRect(lx - 5.4 * unit, -16 * unit, 10.8 * unit, 9 * unit, 2.5 * unit);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#EF4444";
    ctx.lineWidth = Math.max(1.3, 1.8 * unit);
    ctx.beginPath();
    ctx.moveTo(lx - 4.2 * unit, -13.2 * unit);
    ctx.lineTo(lx + 4.2 * unit, -13.2 * unit);
    ctx.stroke();

    // Sneakers merah-putih ikonik dengan toe-cap & tali sepatu
    const sx = lx + dir * 1.5 * unit - (dir < 0 ? 15.5 : 8.5) * unit;
    ctx.fillStyle = "#DC2626";
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.9;
    ctx.beginPath();
    ctx.roundRect(sx, -10.5 * unit, 24 * unit, 11.5 * unit, 5.5 * unit);
    ctx.fill();
    ctx.stroke();

    // Toe-cap putih di ujung sepatu
    ctx.fillStyle = "#F8FAFC";
    ctx.beginPath();
    const toeX = dir < 0 ? sx + 1.2 * unit : sx + 16.2 * unit;
    ctx.roundRect(toeX, -8.5 * unit, 6.6 * unit, 6.2 * unit, 3 * unit);
    ctx.fill();

    // Sol putih tebal bawah
    ctx.beginPath();
    ctx.moveTo(sx + 2.5 * unit, -0.8 * unit);
    ctx.lineTo(sx + 21.5 * unit, -0.8 * unit);
    ctx.strokeStyle = "#F8FAFC";
    ctx.lineWidth = Math.max(2, 3.0 * unit);
    ctx.stroke();
  }

  // 3. Celana Pendek Khaki (lebih terdefinisi: potongan paha + lipatan saku + bayangan pinggang)
  ctx.fillStyle = "#D6C5A7";
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.beginPath();
  ctx.roundRect(-22.5 * unit, -47 * unit, 45 * unit, 22 * unit, 6 * unit);
  ctx.fill();
  ctx.stroke();
  // Bayangan bawah kaos di pinggang celana
  ctx.fillStyle = "rgba(120, 95, 65, 0.22)";
  ctx.fillRect(-20.5 * unit, -45.5 * unit, 41 * unit, 4.5 * unit);
  // Belahan tengah celana
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW * 0.95;
  ctx.beginPath();
  ctx.moveTo(0, -35 * unit);
  ctx.lineTo(0, -25 * unit);
  ctx.stroke();

  // Helper lengan manusiawi (lengan baju biru pendek + lengan bawah kulit + telapak tangan & jempol!)
  const drawHumanArm = (
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    hx: number,
    hy: number,
    handPose: "open" | "point" | "point_up" | "fist" | "chin" = "open",
  ) => {
    // Lengan bawah kulit (outline + isi kulit hangat)
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 3.1;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(ex, ey, hx, hy);
    ctx.stroke();

    ctx.strokeStyle = skin;
    ctx.lineWidth = Math.max(3, inkW * 1.65);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(ex, ey, hx, hy);
    ctx.stroke();

    // Lengan baju pendek (pangkal bahu -> 42% menuju siku)
    const slx = sx + (ex - sx) * 0.52;
    const sly = sy + (ey - sy) * 0.52;
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 4.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(slx, sly);
    ctx.stroke();

    ctx.strokeStyle = mascot.shirtColor;
    ctx.lineWidth = Math.max(4, inkW * 2.75);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(slx, sly);
    ctx.stroke();

    // Telapak tangan manusiawi (dengan jempol / jari telunjuk sesuai gestur)
    ctx.save();
    ctx.translate(hx, hy);
    ctx.fillStyle = skin;
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.85;

    if (handPose === "point") {
      // Telapak + jari telunjuk menunjuk tegas ke arah adegan
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.0 * unit, 6.4 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(
        facingDir > 0 ? 3.5 * unit : -15 * unit,
        -3.2 * unit,
        11.5 * unit,
        5.6 * unit,
        2.8 * unit,
      );
      ctx.fill();
      ctx.stroke();
      // Jempol kecil
      ctx.beginPath();
      ctx.ellipse(facingDir * 1.5 * unit, -5.5 * unit, 3.2 * unit, 2.5 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (handPose === "point_up") {
      // Telunjuk menunjuk ke atas (pose "Aha! Ide cemerlang!")
      ctx.beginPath();
      ctx.ellipse(0, 1.2 * unit, 6.8 * unit, 6.2 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-2.8 * unit, -14.5 * unit, 5.6 * unit, 11.5 * unit, 2.8 * unit);
      ctx.fill();
      ctx.stroke();
    } else if (handPose === "fist") {
      // Kepalan tangan semangat
      ctx.beginPath();
      ctx.roundRect(-7.2 * unit, -6.8 * unit, 14.4 * unit, 13.4 * unit, 5.5 * unit);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-3 * unit, -1 * unit);
      ctx.lineTo(3.5 * unit, -1 * unit);
      ctx.stroke();
    } else if (handPose === "chin") {
      // Tangan menopang dagu (telapak miring + jari)
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.2 * unit, 5.8 * unit, -facingDir * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Telapak tangan terbuka ramah dengan jempol jelas
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.0 * unit, 6.5 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-Math.sign(hx || 1) * 5.2 * unit, -3.2 * unit, 3.2 * unit, 2.5 * unit, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  };

  // 4. Lengan Belakang (sebelum torso untuk kedalaman 3D alami)
  if (isShocked) {
    drawHumanArm(-21 * unit, -75 * unit, -44 * unit, -98 * unit, -34 * unit, -118 * unit, "open");
    drawHumanArm(21 * unit, -75 * unit, 44 * unit, -98 * unit, 34 * unit, -118 * unit, "open");
  } else if (isWorried) {
    // 1 tangan terbuka empatik, 1 tangan di dekat dada
    drawHumanArm(
      facingDir * 21 * unit,
      -75 * unit,
      facingDir * 39 * unit,
      -62 * unit,
      facingDir * 44 * unit,
      -74 * unit + gestureWave * 0.5,
      "open",
    );
    drawHumanArm(
      -facingDir * 21 * unit,
      -75 * unit,
      -facingDir * 31 * unit,
      -60 * unit,
      -facingDir * 12 * unit,
      -64 * unit,
      "open",
    );
  } else if (isAngryOrAuth) {
    // 1 tangan menunjuk tegas ke arah visual, 1 tangan di pinggang
    drawHumanArm(
      facingDir * 21 * unit,
      -75 * unit,
      facingDir * 44 * unit,
      -83 * unit + gestureWave * 0.4,
      facingDir * 56 * unit,
      -89 * unit + gestureWave * 0.8,
      "point",
    );
    drawHumanArm(
      -facingDir * 21 * unit,
      -75 * unit,
      -facingDir * 36 * unit,
      -61 * unit,
      -facingDir * 23 * unit,
      -47 * unit,
      "fist",
    );
  } else if (isIdeaEureka) {
    // Pose "Aha! Ketemu ide!" — telunjuk menunjuk ke atas!
    drawHumanArm(
      facingDir * 21 * unit,
      -75 * unit,
      facingDir * 41 * unit,
      -96 * unit,
      facingDir * 38 * unit,
      -121 * unit + gestureWave * 0.5,
      "point_up",
    );
    drawHumanArm(
      -facingDir * 21 * unit,
      -75 * unit,
      -facingDir * 32 * unit,
      -58 * unit,
      -facingDir * 27 * unit,
      -45 * unit,
      "open",
    );
  } else if (isCurious) {
    // Pose berpikir: 1 tangan di dagu, 1 di samping
    drawHumanArm(
      facingDir * 21 * unit,
      -75 * unit,
      facingDir * 34 * unit,
      -81 * unit,
      facingDir * 12 * unit,
      -90 * unit,
      "chin",
    );
    drawHumanArm(
      -facingDir * 21 * unit,
      -75 * unit,
      -facingDir * 31 * unit,
      -57 * unit,
      -facingDir * 26 * unit,
      -44 * unit,
      "open",
    );
  } else if (isEnthusiastic) {
    // Pose semangat: kepalan tangan terangkat bersorak!
    drawHumanArm(
      facingDir * 21 * unit,
      -75 * unit,
      facingDir * 43 * unit,
      -99 * unit,
      facingDir * 46 * unit,
      -119 * unit + gestureWave,
      "fist",
    );
    drawHumanArm(
      -facingDir * 21 * unit,
      -75 * unit,
      -facingDir * 34 * unit,
      -59 * unit,
      -facingDir * 28 * unit,
      -45 * unit,
      "open",
    );
  } else {
    // Pose obrolan hangat santai + gestur tangan bicara dinamis
    drawHumanArm(
      facingDir * 21 * unit,
      -75 * unit,
      facingDir * 38 * unit,
      -61 * unit,
      facingDir * 40 * unit,
      -71 * unit + gestureWave * 0.75,
      "open",
    );
    drawHumanArm(
      -facingDir * 21 * unit,
      -75 * unit,
      -facingDir * 32 * unit,
      -58 * unit,
      -facingDir * 27 * unit,
      -45 * unit,
      "open",
    );
  }

  // 5. Kaos Ciri Khas (siluet bahu manusiawi + kerah + shading lembut + Nama Channel)
  ctx.fillStyle = mascot.shirtColor;
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.beginPath();
  ctx.moveTo(-18 * unit, -86 * unit);
  ctx.quadraticCurveTo(0, -89 * unit, 18 * unit, -86 * unit);
  ctx.quadraticCurveTo(25 * unit, -84 * unit, 24.5 * unit, -72 * unit);
  ctx.lineTo(23 * unit, -44 * unit);
  ctx.quadraticCurveTo(23 * unit, -41 * unit, 19 * unit, -41 * unit);
  ctx.lineTo(-19 * unit, -41 * unit);
  ctx.quadraticCurveTo(-23 * unit, -41 * unit, -23 * unit, -44 * unit);
  ctx.lineTo(-24.5 * unit, -72 * unit);
  ctx.quadraticCurveTo(-25 * unit, -84 * unit, -18 * unit, -86 * unit);
  ctx.closePath();
  ctx.fill();
  // Shading sisi samping halus agar kaos terasa bervolume
  ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
  ctx.beginPath();
  ctx.roundRect(14 * unit, -84 * unit, 9 * unit, 41 * unit, 4 * unit);
  ctx.fill();
  ctx.stroke();

  // Tali ransel di pundak
  if (mascot.accessory === "backpack") {
    ctx.strokeStyle = "#14B8A6";
    ctx.lineWidth = Math.max(2.5, 4.4 * unit);
    ctx.beginPath();
    ctx.moveTo(-14.5 * unit, -85 * unit);
    ctx.lineTo(-15.5 * unit, -45 * unit);
    ctx.moveTo(14.5 * unit, -85 * unit);
    ctx.lineTo(15.5 * unit, -45 * unit);
    ctx.stroke();
  }

  // Kerah kaos melengkung + Leher kulit manusiawi (menghubungkan kepala & bahu!)
  ctx.fillStyle = skin;
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW * 0.85;
  ctx.beginPath();
  ctx.roundRect(-7.2 * unit, -96 * unit, 14.4 * unit, 14 * unit, 5 * unit);
  ctx.fill();
  ctx.stroke();
  // Bayangan dagu pada leher
  ctx.fillStyle = skinShadow;
  ctx.beginPath();
  ctx.ellipse(0, -90.5 * unit, 6.2 * unit, 3.2 * unit, 0, 0, Math.PI * 2);
  ctx.fill();
  // Garis kerah kaos
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.8, 2.4 * unit);
  ctx.beginPath();
  ctx.arc(0, -85.5 * unit, 9.2 * unit, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Cetakan Nama Channel di dada kaos (2 baris rapi kontras tinggi)
  const shirtWords = mascot.channelName.split(/\s+/).filter(Boolean);
  const line1 = (shirtWords[0] ?? "ALBET").slice(0, 8);
  const line2 = (shirtWords.slice(1).join(" ") || "").slice(0, 9);
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 ${Math.max(7, Math.round(9.2 * unit))}px Inter, system-ui, sans-serif`;
  if (line2) {
    ctx.fillText(line1, 0, -68 * unit, 34 * unit);
    ctx.fillText(line2, 0, -57.5 * unit, 34 * unit);
  } else {
    ctx.fillText(line1, 0, -62.5 * unit, 36 * unit);
  }

  // 6. Kepala Manusia Chibi Anime 2D (Bentuk rahang halus, kulit hangat, rona pipi, rambut berlapis & 8 ekspresi!)
  ctx.save();
  ctx.translate(0, -121 * unit);
  ctx.rotate(headTilt);

  const headRx = 33.5 * unit;
  const headRy = 31.5 * unit;

  // Telinga manusiawi dengan lengkung daun telinga dalam
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * (headRx - 1.5 * unit), 3 * unit, 6.8 * unit, 8.2 * unit, side * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.88;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(side * (headRx - 2.5 * unit), 3.5 * unit, 3.0 * unit, 0, Math.PI * 2);
    ctx.fillStyle = skinShadow;
    ctx.fill();
  }

  // Bentuk kepala manusia chibi dengan pipi lembut & dagu sedikit meruncing
  ctx.beginPath();
  ctx.moveTo(0, -headRy);
  ctx.bezierCurveTo(headRx * 0.98, -headRy, headRx * 1.04, -headRy * 0.08, headRx * 0.94, headRy * 0.42);
  ctx.bezierCurveTo(headRx * 0.80, headRy * 0.92, headRx * 0.34, headRy * 1.04, 0, headRy * 1.04);
  ctx.bezierCurveTo(-headRx * 0.34, headRy * 1.04, -headRx * 0.80, headRy * 0.92, -headRx * 0.94, headRy * 0.42);
  ctx.bezierCurveTo(-headRx * 1.04, -headRy * 0.08, -headRx * 0.98, -headRy, 0, -headRy);
  ctx.closePath();
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  ctx.stroke();

  // Rona pipi hangat manusiawi (lebih cerah saat ceria / ngobrol!)
  const blushAlpha = isEnthusiastic || isHappyArcEyes ? 0.44 : isShocked ? 0.18 : 0.30;
  ctx.fillStyle = `rgba(251, 113, 133, ${blushAlpha})`;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 19.5 * unit, 9.5 * unit, 6.8 * unit, 3.8 * unit, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rambut anime-chibi berlapis (poni terdefinisi + cambang pinggir + kilau rambut + ahoge!)
  ctx.beginPath();
  ctx.moveTo(-headRx * 0.99, 2 * unit);
  ctx.bezierCurveTo(
    -headRx * 1.12,
    -headRy * 1.16,
    headRx * 1.12,
    -headRy * 1.18,
    headRx * 0.99,
    2 * unit,
  );
  // Cambang kanan + poni berlapis
  ctx.lineTo(headRx * 0.86, -headRy * 0.28);
  ctx.lineTo(headRx * 0.68, -headRy * 0.08);
  ctx.lineTo(headRx * 0.48, -headRy * 0.36);
  ctx.lineTo(headRx * 0.18, -headRy * 0.10);
  ctx.lineTo(-headRx * 0.08, -headRy * 0.40);
  ctx.lineTo(-headRx * 0.36, -headRy * 0.12);
  ctx.lineTo(-headRx * 0.66, -headRy * 0.36);
  ctx.lineTo(-headRx * 0.86, -headRy * 0.18);
  ctx.closePath();
  ctx.fillStyle = mascot.hairColor;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW * 0.9;
  ctx.stroke();

  // Ahoge (sehelai jambul hidup di puncak kepala yang bergoyang lembut!)
  const ahogeSway = Math.sin(elapsedSec * 5.0) * 3.5 * unit;
  ctx.strokeStyle = mascot.hairColor;
  ctx.lineWidth = Math.max(2.6, 4.2 * unit);
  ctx.beginPath();
  ctx.moveTo(2 * unit, -headRy * 0.96);
  ctx.quadraticCurveTo(10 * unit + ahogeSway, -headRy * 1.38, 18 * unit + ahogeSway, -headRy * 1.14);
  ctx.stroke();

  // Kilau lengkung rambut anime (glossy highlight arc)
  ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
  ctx.lineWidth = Math.max(2, 3.2 * unit);
  ctx.beginPath();
  ctx.arc(0, -headRy * 0.30, headRx * 0.62, Math.PI * 1.18, Math.PI * 1.56);
  ctx.stroke();

  // Aksesori Topi (bila dipilih)
  if (mascot.accessory === "cap") {
    ctx.beginPath();
    ctx.arc(0, -headRy * 0.44, headRx * 0.92, Math.PI, 0);
    ctx.fillStyle = mascot.shirtColor;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = inkW * 0.85;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(facingDir * headRx * 0.2, -headRy * 0.44);
    ctx.lineTo(facingDir * headRx * 1.28, -headRy * 0.36);
    ctx.lineWidth = inkW * 1.3;
    ctx.stroke();
  }

  // Mata Anime Ekspresif + Hidung Mungil + Alis Dinamis (8 ekspresi!)
  const eyeY = 0.5 * unit;
  const eyeOffsetX = 12.8 * unit;
  const eyeRx = 7.2 * unit;
  const eyeRy = Math.max(1.5, 8.6 * unit * (1 - blinkAmount * 0.92));

  for (const dir of [-1, 1]) {
    const ex = dir * eyeOffsetX;
    const winkThisEye = isPlayfulWink && dir === facingDir;

    if (isHappyArcEyes) {
      // Mata melengkung ceria (^ ^)
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(2.4, 3.4 * unit);
      ctx.beginPath();
      ctx.arc(ex, eyeY + 2.5 * unit, 6.8 * unit, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    } else if (blinkAmount > 0.78 || winkThisEye) {
      // Kedipan mata / kedipan genit ramah
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(2.2, 3.2 * unit);
      ctx.beginPath();
      ctx.moveTo(ex - eyeRx * 0.95, eyeY + 1 * unit);
      ctx.quadraticCurveTo(ex, eyeY - (winkThisEye ? 3.5 : 1.5) * unit, ex + eyeRx * 0.95, eyeY + 1 * unit);
      ctx.stroke();
    } else {
      // Sklera putih bersih
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.7, 2.2 * unit);
      ctx.stroke();

      // Iris anime bergradasi + pupil hidup
      const irisR = isShocked ? 2.6 * unit : 4.9 * unit;
      const gx = ex + facingDir * 1.6 * unit;
      const gy = eyeY + 0.6 * unit;
      ctx.beginPath();
      ctx.arc(gx, gy, irisR, 0, Math.PI * 2);
      ctx.fillStyle = "#1E293B";
      ctx.fill();

      if (!isShocked) {
        // Kilau bawah iris biru hangat (membuat mata terasa hidup!)
        ctx.beginPath();
        ctx.arc(gx, gy + 1.8 * unit, irisR * 0.55, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.fillStyle = isEnthusiastic || isIdeaEureka ? "#38BDF8" : "#3B82F6";
        ctx.fill();
      }

      // Dual specular catchlights (kilau besar atas + kilau kecil bawah)
      ctx.beginPath();
      ctx.arc(gx - 1.4 * unit, gy - 1.8 * unit, Math.max(1.2, 1.8 * unit), 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      if (!isShocked) {
        ctx.beginPath();
        ctx.arc(gx + 1.6 * unit, gy + 1.4 * unit, Math.max(0.8, 1.0 * unit), 0, Math.PI * 2);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
      }

      // Garis bulu mata atas tebal
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(2.2, 3.2 * unit);
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, eyeRx + 0.5 * unit, eyeRy, 0, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }

    // Alis dinamis mengikuti 8 ekspresi
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(2.0, 2.9 * unit);
    ctx.beginPath();
    if (isAngryOrAuth) {
      ctx.moveTo(ex - dir * 7.5 * unit, eyeY - 10.5 * unit);
      ctx.lineTo(ex + dir * 6.5 * unit, eyeY - 14.5 * unit);
    } else if (isShocked) {
      ctx.moveTo(ex - 7 * unit, eyeY - 14 * unit);
      ctx.quadraticCurveTo(ex, eyeY - 18.5 * unit, ex + 7 * unit, eyeY - 14 * unit);
    } else if (isWorried) {
      ctx.moveTo(ex - dir * 7 * unit, eyeY - 14.5 * unit);
      ctx.lineTo(ex + dir * 6.5 * unit, eyeY - 11 * unit);
    } else if ((isCurious || isIdeaEureka) && dir === 1) {
      ctx.moveTo(ex - 7 * unit, eyeY - 15.5 * unit);
      ctx.quadraticCurveTo(ex, eyeY - 17.5 * unit, ex + 7 * unit, eyeY - 13.5 * unit);
    } else if (isEnthusiastic || isHappyArcEyes) {
      ctx.moveTo(ex - 7 * unit, eyeY - 13 * unit);
      ctx.quadraticCurveTo(ex, eyeY - 16 * unit, ex + 7 * unit, eyeY - 13 * unit);
    } else {
      ctx.moveTo(ex - 6.5 * unit, eyeY - 12.2 * unit);
      ctx.quadraticCurveTo(ex, eyeY - 13.4 * unit, ex + 6.5 * unit, eyeY - 12.2 * unit);
    }
    ctx.stroke();
  }

  // Hidung mungil manusiawi
  ctx.strokeStyle = "#C68B63";
  ctx.lineWidth = Math.max(1.5, 2.0 * unit);
  ctx.beginPath();
  ctx.moveTo(facingDir * 0.5 * unit, 6.2 * unit);
  ctx.quadraticCurveTo(facingDir * 2.8 * unit, 8.2 * unit, facingDir * 0.2 * unit, 9.2 * unit);
  ctx.stroke();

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

  // Emote Komik Hidup di Sekitar Kepala (Tetes Keringat / Bohlam Ide / Bintang / Tanda Tanya / Seru!)
  const emoteBob = Math.sin(elapsedSec * 4.2) * 2.5 * unit;
  if (isShocked || isWorried) {
    ctx.beginPath();
    ctx.moveTo(headRx * 0.80, -headRy * 0.22 + emoteBob * 0.4);
    ctx.quadraticCurveTo(headRx * 0.96, 2 * unit + emoteBob * 0.4, headRx * 0.80, 7 * unit + emoteBob * 0.4);
    ctx.quadraticCurveTo(headRx * 0.64, 2 * unit + emoteBob * 0.4, headRx * 0.80, -headRy * 0.22 + emoteBob * 0.4);
    ctx.fillStyle = "#38BDF8";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, 1.8 * unit);
    ctx.stroke();
  } else if (isIdeaEureka) {
    // Bohlam ide menyala di atas kepala!
    const bx = facingDir * (headRx + 10 * unit);
    const by = -headRy * 0.72 + emoteBob;
    ctx.beginPath();
    ctx.arc(bx, by, 10 * unit, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(250, 204, 21, 0.28)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx, by, 6.2 * unit, 0, Math.PI * 2);
    ctx.fillStyle = "#FDE047";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.4, 2.0 * unit);
    ctx.stroke();
    ctx.fillStyle = "#64748B";
    ctx.fillRect(bx - 2.6 * unit, by + 5.6 * unit, 5.2 * unit, 3.2 * unit);
  } else if (isCurious) {
    // Tanda tanya melayang emas
    ctx.fillStyle = "#FDE047";
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(2, 3.0 * unit);
    ctx.font = `900 ${Math.max(12, Math.round(17 * unit))}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const qx = facingDir * (headRx + 9 * unit);
    const qy = -headRy * 0.62 + emoteBob;
    ctx.strokeText("?", qx, qy);
    ctx.fillText("?", qx, qy);
  } else if (isEnthusiastic) {
    // Bintang kilau semangat ✨
    for (const [sx, sy, sr] of [
      [facingDir * (headRx + 8 * unit), -headRy * 0.68 + emoteBob, 6.5 * unit],
      [-facingDir * (headRx + 4 * unit), -headRy * 0.85 - emoteBob * 0.7, 4.5 * unit],
    ] as const) {
      ctx.fillStyle = "#FDE047";
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.2, 1.7 * unit);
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
    // Tanda seru poin penting (!)
    ctx.fillStyle = "#F59E0B";
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(2, 3.0 * unit);
    ctx.font = `900 ${Math.max(12, Math.round(17 * unit))}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const exMarkX = facingDir * (headRx + 8 * unit);
    const exMarkY = -headRy * 0.62 + emoteBob;
    ctx.strokeText("!", exMarkX, exMarkY);
    ctx.fillText("!", exMarkX, exMarkY);
  }

  // Mulut Ekspresif + Lip-Sync Sinkron Audio RMS
  const mouthY = 16.5 * unit;
  if (level < 0.06) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(2, 2.7 * unit);
    ctx.beginPath();
    if (isShocked) {
      // Mulut "O" kaget kecil
      ctx.ellipse(0, mouthY + 1 * unit, 4.8 * unit, 5.6 * unit, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#7F1D1D";
      ctx.fill();
      ctx.stroke();
    } else if (isWorried) {
      ctx.moveTo(-7.5 * unit, mouthY + 2 * unit);
      ctx.quadraticCurveTo(0, mouthY - 3 * unit, 7.5 * unit, mouthY + 2 * unit);
      ctx.stroke();
    } else if (isAngryOrAuth) {
      // Smirk percaya diri tegas
      ctx.moveTo(-7.5 * unit, mouthY + 1 * unit);
      ctx.quadraticCurveTo(facingDir * 3 * unit, mouthY + 3.5 * unit, 8.5 * unit, mouthY - 1.5 * unit);
      ctx.stroke();
    } else if (isEnthusiastic || isHappyArcEyes || isIdeaEureka) {
      // Senyum lebar ceria
      ctx.moveTo(-9.5 * unit, mouthY - 1.5 * unit);
      ctx.quadraticCurveTo(0, mouthY + 8.5 * unit, 9.5 * unit, mouthY - 1.5 * unit);
      ctx.stroke();
    } else if (isCurious) {
      // Mulut berpikir sedikit menyamping
      ctx.moveTo(-5.5 * unit, mouthY + 1 * unit);
      ctx.quadraticCurveTo(1 * unit, mouthY - 1 * unit, 6.5 * unit, mouthY + 0.5 * unit);
      ctx.stroke();
    } else {
      ctx.moveTo(-8 * unit, mouthY);
      ctx.quadraticCurveTo(0, mouthY + 4.8 * unit, 8 * unit, mouthY);
      ctx.stroke();
    }
  } else {
    const openW = Math.min(12.5 * unit, 5.8 * unit + level * 7.5 * unit);
    const openH = Math.min(10.5 * unit, 3.0 * unit + level * 8.5 * unit);
    ctx.beginPath();
    ctx.ellipse(0, mouthY + openH * 0.1, openW, openH, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#7F1D1D";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.8, 2.3 * unit);
    ctx.stroke();
    // Garis gigi putih atas kecil agar mulut tampak lebih manusiawi!
    if (openH > 3.5 * unit) {
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.roundRect(-openW * 0.55, mouthY - openH * 0.72, openW * 1.1, Math.min(3.2 * unit, openH * 0.34), 1.5 * unit);
      ctx.fill();
    }
    if (openH > 4.2 * unit) {
      ctx.beginPath();
      ctx.ellipse(0, mouthY + openH * 0.52, openW * 0.54, openH * 0.34, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#FB7185";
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
