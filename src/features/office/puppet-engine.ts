import type { PuppetPresetId } from "../../agents/cinematic-types.ts";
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
 * Menggambar karakter Kartun 2D Prosedural (0 KB aset eksternal) dengan
 * Real-Time Lip-Sync 4 fase mulut, auto-blink natural, dan ekspresi mata/alis sesuai `voiceEmotion`.
 */
export function drawProceduralPuppet(
  ctx: CanvasRenderingContext2D,
  params: {
    preset: PuppetPresetId;
    width: number;
    height: number;
    isPortrait: boolean;
    elapsedSec: number;
    mouthLevel: number;
    emotion: VoiceEmotion;
    accentColor: string;
  },
): void {
  const {
    preset,
    width,
    height,
    isPortrait,
    elapsedSec,
    mouthLevel,
    emotion,
    accentColor,
  } = params;

  if (preset === "none") {
    return;
  }

  const level = Math.max(0, Math.min(1, mouthLevel));
  const size = isPortrait ? Math.min(width * 0.24, 175) : Math.min(height * 0.25, 175);
  const cx = isPortrait ? width * 0.82 : width * 0.87;
  const baseY = isPortrait ? height * 0.67 : height * 0.72;
  const bounceY = Math.sin(elapsedSec * 9.5) * 3.5 * level;
  const cy = baseY - bounceY;

  // Kedipan mata pseudo-acak organik setiap ~3.6 detik
  const blinkCycle = elapsedSec % 3.6;
  const isBlinking = blinkCycle > 3.44 && blinkCycle < 3.56;

  ctx.save();
  ctx.translate(cx, cy);

  // Badge lingkaran gelap tempat duduk karakter (PiP Host)
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.56, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(7, 11, 20, 0.88)";
  ctx.fill();
  ctx.strokeStyle = level > 0.15 ? accentColor : "rgba(255,255,255,0.22)";
  ctx.lineWidth = level > 0.15 ? 4 : 2.5;
  ctx.stroke();

  if (preset === "cute_bot") {
    // Antena neon
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.32);
    ctx.lineTo(0, -size * 0.48);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -size * 0.5, 6 + level * 3, 0, Math.PI * 2);
    ctx.fillStyle = "#22d3ee";
    ctx.fill();

    // Kepala robot rounded
    const rw = size * 0.68;
    const rh = size * 0.56;
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-rw / 2, -rh / 2, rw, rh, 18);
    ctx.fill();
    ctx.stroke();

    // Visor LED
    ctx.fillStyle = "#090c12";
    ctx.beginPath();
    ctx.roundRect(-rw * 0.38, -rh * 0.28, rw * 0.76, rh * 0.54, 12);
    ctx.fill();

    // Mata LED ekspresif
    const eyeY = -rh * 0.06;
    const eyeOffset = rw * 0.16;
    ctx.fillStyle = emotion === "empathetic" ? "#fbbf24" : "#22d3ee";
    for (const dir of [-1, 1]) {
      if (isBlinking) {
        ctx.fillRect(dir * eyeOffset - 9, eyeY - 1.5, 18, 3);
      } else {
        ctx.beginPath();
        ctx.arc(dir * eyeOffset, eyeY, 7.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Mulut equalizer LED sinkron mouthLevel
    const barW = 5;
    const barGap = 4;
    for (let i = -2; i <= 2; i += 1) {
      const centerBoost = 1 - Math.abs(i) * 0.22;
      const bh = Math.max(3, (4 + level * 18) * centerBoost);
      ctx.fillStyle = accentColor;
      ctx.fillRect(i * (barW + barGap) - barW / 2, rh * 0.12 - bh / 2, barW, bh);
    }
  } else {
    // creator_hoodie atau mentor_glasses
    const isMentor = preset === "mentor_glasses";

    // Bahu & Hoodie / Blazer
    ctx.beginPath();
    ctx.ellipse(0, size * 0.36, size * 0.42, size * 0.25, 0, Math.PI, Math.PI * 2);
    ctx.fillStyle = isMentor ? "#334155" : "#4c1d95";
    ctx.fill();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Kepala
    ctx.beginPath();
    ctx.arc(0, -size * 0.04, size * 0.29, 0, Math.PI * 2);
    ctx.fillStyle = "#f1c27d";
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Rambut
    ctx.beginPath();
    ctx.arc(0, -size * 0.09, size * 0.3, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fillStyle = isMentor ? "#1e293b" : "#0f172a";
    ctx.fill();

    // Alis mengikuti emosi
    const browTilt =
      emotion === "authoritative"
        ? 4
        : emotion === "empathetic"
          ? -3
          : emotion === "curious"
            ? -2
            : 0;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * size * 0.16, -size * 0.14);
      ctx.lineTo(dir * size * 0.05, -size * 0.14 + browTilt);
      ctx.stroke();
    }

    // Mata + auto-blink
    const eyeY = -size * 0.06;
    for (const dir of [-1, 1]) {
      const ex = dir * size * 0.11;
      if (isBlinking) {
        ctx.beginPath();
        ctx.moveTo(ex - 6, eyeY);
        ctx.lineTo(ex + 6, eyeY);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(ex, eyeY, 4.8, 0, Math.PI * 2);
        ctx.fillStyle = "#0f172a";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex - 1.5, eyeY - 1.5, 1.6, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
      }
    }

    // Kacamata untuk Mentor
    if (isMentor) {
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2.4;
      ctx.strokeRect(-size * 0.2, eyeY - 9, size * 0.17, 18);
      ctx.strokeRect(size * 0.03, eyeY - 9, size * 0.17, 18);
      ctx.beginPath();
      ctx.moveTo(-size * 0.03, eyeY);
      ctx.lineTo(size * 0.03, eyeY);
      ctx.stroke();
    }

    // 4-Fase Mulut Lip-Sync (diam -> sedikit terbuka -> sedang -> lebar)
    const mouthY = size * 0.09;
    ctx.fillStyle = "#7f1d1d";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.2;
    if (level < 0.08) {
      ctx.beginPath();
      ctx.arc(0, mouthY - 3, 9, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    } else {
      const openH = Math.min(14, 3 + level * 14);
      const openW = Math.min(15, 7 + level * 8);
      ctx.beginPath();
      ctx.ellipse(0, mouthY, openW, openH, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}
