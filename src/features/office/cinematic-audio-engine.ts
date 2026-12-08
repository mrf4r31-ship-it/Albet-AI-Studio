import {
  extractInfographicPoints,
  resolveSceneLayoutType,
} from "../../agents/anti-ai-rules.ts";
import { classifySceneMood } from "../../agents/mood-director.ts";
import {
  normalizeCinematicConfig,
  resolveEditingStyleBehavior,
  type BgmPresetId,
  type CinematicProductionConfig,
  type FoleySfxType,
} from "../../agents/cinematic-types.ts";
import type {
  ScriptScene,
  VideoAspectRatio,
} from "../../agents/workers/scriptwriter.worker.ts";
import {
  buildTimedSubtitleWords,
  type SpeechAudioBounds,
} from "./fx-organic.ts";

/** Target level SFX proporsional: -12 dB di bawah suara narator (≈ 0.2512 linear). */
export const SFX_TARGET_DB_BELOW_VOICE = -12;
export const SFX_REFERENCE_LINEAR_GAIN = Math.pow(
  10,
  SFX_TARGET_DB_BELOW_VOICE / 20,
);

/**
 * Menghitung gain linear SFX yang selalu proporsional (-12 dB di bawah suara narator)
 * agar efek suara terasa sinematik & renyah tanpa pernah menenggelamkan narasi.
 */
export function resolveProportionalSfxGain(
  volume = 0.55,
  relativeWeight = 1,
): number {
  const safeVol = Number.isFinite(volume)
    ? Math.max(0, Math.min(1, volume))
    : 0.55;
  const safeWeight = Number.isFinite(relativeWeight)
    ? Math.max(0.15, Math.min(1.15, relativeWeight))
    : 1;
  if (safeVol <= 0.01) {
    return 0;
  }
  // Pada sfxVolume default (0.55) -> ~0.235 (≈ -12.5 dB); maksimal terbatasi ~0.275 (-11.2 dB)
  const scaled = (safeVol / 0.55) * SFX_REFERENCE_LINEAR_GAIN * 0.94;
  return Number(
    Math.max(0.02, Math.min(SFX_REFERENCE_LINEAR_GAIN * 1.08, scaled) * safeWeight).toFixed(4),
  );
}

export interface SfxMasterBus {
  input: AudioNode;
  dispose: () => void;
}

/**
 * Bus master khusus SFX dengan vocal-space dip (-2 dB @ 2.8 kHz) dan soft limiter
 * agar seluruh SFX interaktif duduk rapi -12 dB di bawah vokal narator & terekam bersih ke .webm.
 */
export function createSfxMasterBus(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
): SfxMasterBus {
  const inputGain = audioCtx.createGain();
  inputGain.gain.value = 1.0;

  const hpf = audioCtx.createBiquadFilter();
  hpf.type = "highpass";
  hpf.frequency.value = 34;
  hpf.Q.value = 0.7;

  // Beri ruang alami untuk frekuensi artikulasi narator (~2.8 kHz)
  const vocalCarve = audioCtx.createBiquadFilter();
  vocalCarve.type = "peaking";
  vocalCarve.frequency.value = 2800;
  vocalCarve.Q.value = 1.2;
  vocalCarve.gain.value = -2.2;

  const limiter = audioCtx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 8;
  limiter.ratio.value = 6;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.12;

  inputGain.connect(hpf);
  hpf.connect(vocalCarve);
  vocalCarve.connect(limiter);
  limiter.connect(destination);

  return {
    input: inputGain,
    dispose: () => {
      for (const node of [inputGain, hpf, vocalCarve, limiter]) {
        try {
          node.disconnect();
        } catch {
          // Abaikan jika sudah terputus.
        }
      }
    },
  };
}

export interface StudioVoiceChain {
  input: AudioNode;
  dispose: () => void;
}

/**
 * Membangun rantai Studio Mic EQ, De-Esser, Air Clarity, Broadcast Compressor & Safety Limiter:
 * HPF 85 Hz -> Low-Shelf +2.4 dB @ 180 Hz -> Presence +2.8 dB @ 3.2 kHz
 * -> De-Esser -2.2 dB @ 6.8 kHz -> Air +1.5 dB @ 10.5 kHz
 * -> DynamicsCompressor (-18 dB, 4:1) -> MakeupGain -> Safety Limiter (-1.5 dB, 12:1)
 */
export function createStudioVoiceChain(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
  enabled: boolean,
): StudioVoiceChain {
  const inputGain = audioCtx.createGain();
  inputGain.gain.value = 1.0;

  if (!enabled) {
    inputGain.connect(destination);
    return {
      input: inputGain,
      dispose: () => {
        try {
          inputGain.disconnect();
        } catch {
          // Abaikan jika sudah terputus.
        }
      },
    };
  }

  const hpf = audioCtx.createBiquadFilter();
  hpf.type = "highpass";
  hpf.frequency.value = 85;
  hpf.Q.value = 0.7;

  const lowShelf = audioCtx.createBiquadFilter();
  lowShelf.type = "lowshelf";
  lowShelf.frequency.value = 180;
  lowShelf.gain.value = 2.4;

  const presence = audioCtx.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = 3200;
  presence.Q.value = 1.1;
  presence.gain.value = 2.8;

  // De-Esser halus untuk meredam desis tajam "s/sh" khas TTS di speaker ponsel
  const deEsser = audioCtx.createBiquadFilter();
  deEsser.type = "peaking";
  deEsser.frequency.value = 6800;
  deEsser.Q.value = 2.6;
  deEsser.gain.value = -2.2;

  // Air clarity shelf untuk sentuhan jernih mikrofon kondensor studio
  const airShelf = audioCtx.createBiquadFilter();
  airShelf.type = "highshelf";
  airShelf.frequency.value = 10500;
  airShelf.gain.value = 1.5;

  const compressor = audioCtx.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 12;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.14;

  const makeupGain = audioCtx.createGain();
  makeupGain.gain.value = 1.14;

  // Safety brickwall limiter agar transien vokal tidak pernah clipping
  const limiter = audioCtx.createDynamicsCompressor();
  limiter.threshold.value = -1.5;
  limiter.knee.value = 2;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.08;

  inputGain.connect(hpf);
  hpf.connect(lowShelf);
  lowShelf.connect(presence);
  presence.connect(deEsser);
  deEsser.connect(airShelf);
  airShelf.connect(compressor);
  compressor.connect(makeupGain);
  makeupGain.connect(limiter);
  limiter.connect(destination);

  return {
    input: inputGain,
    dispose: () => {
      for (const node of [
        inputGain,
        hpf,
        lowShelf,
        presence,
        deEsser,
        airShelf,
        compressor,
        makeupGain,
        limiter,
      ]) {
        try {
          node.disconnect();
        } catch {
          // Abaikan jika node sudah terputus.
        }
      }
    },
  };
}

function createNoiseBuffer(
  audioCtx: BaseAudioContext,
  durationSec: number,
  pinkish = false,
): AudioBuffer {
  const sampleRate = audioCtx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = audioCtx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    if (pinkish) {
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    } else {
      data[i] = white;
    }
  }
  return buffer;
}

/**
 * Memicu Tactile Foley SFX prosedural (0 KB aset eksternal) pada waktu `whenSec`
 * dengan kalibrasi volume proporsional (-12 dB di bawah narator).
 */
export function scheduleFoleySfx(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
  type: FoleySfxType,
  whenSec: number,
  volume = 0.55,
  registry?: AudioScheduledSourceNode[],
  relativeWeight = 1,
): void {
  if (type === "none" || volume <= 0.01) {
    return;
  }

  const start = Math.max(audioCtx.currentTime, whenSec);
  // Kalibrasi level -12 dB proporsional terhadap vokal narator
  const vol = resolveProportionalSfxGain(volume, relativeWeight);
  if (vol <= 0.005) {
    return;
  }

  if (type === "riser_impact") {
    // Layer 1: Smooth filtered noise riser swell (0.38s) -> peak impact lembut
    const riserDur = 0.38;
    const impactAt = start + riserDur;
    const riserNoise = audioCtx.createBufferSource();
    riserNoise.buffer = createNoiseBuffer(audioCtx, riserDur + 0.38, true);
    const riserFilter = audioCtx.createBiquadFilter();
    riserFilter.type = "bandpass";
    riserFilter.Q.value = 2.0;
    riserFilter.frequency.setValueAtTime(220, start);
    riserFilter.frequency.exponentialRampToValueAtTime(2350, impactAt);
    riserFilter.frequency.exponentialRampToValueAtTime(280, impactAt + 0.34);

    const riserGain = audioCtx.createGain();
    riserGain.gain.setValueAtTime(0.001, start);
    riserGain.gain.exponentialRampToValueAtTime(0.55 * vol, impactAt - 0.02);
    riserGain.gain.linearRampToValueAtTime(0.68 * vol, impactAt + 0.015);
    riserGain.gain.exponentialRampToValueAtTime(0.001, impactAt + 0.35);

    riserNoise.connect(riserFilter);
    riserFilter.connect(riserGain);
    riserGain.connect(destination);
    riserNoise.start(start);
    riserNoise.stop(impactAt + 0.37);
    registry?.push(riserNoise);

    // Layer 2: Tonal rising harmonic swell (95 -> 215 Hz) yang bersih
    const swell = audioCtx.createOscillator();
    const swellGain = audioCtx.createGain();
    swell.type = "sine";
    swell.frequency.setValueAtTime(95, start);
    swell.frequency.exponentialRampToValueAtTime(215, impactAt);
    swellGain.gain.setValueAtTime(0.001, start);
    swellGain.gain.linearRampToValueAtTime(0.32 * vol, impactAt - 0.01);
    swellGain.gain.exponentialRampToValueAtTime(0.001, impactAt + 0.06);
    swell.connect(swellGain);
    swellGain.connect(destination);
    swell.start(start);
    swell.stop(impactAt + 0.08);
    registry?.push(swell);

    // Layer 3: Soft warm cinematic impact sub-thump (104 -> 36 Hz)
    const impact = audioCtx.createOscillator();
    const impactGain = audioCtx.createGain();
    impact.type = "sine";
    impact.frequency.setValueAtTime(104, impactAt);
    impact.frequency.exponentialRampToValueAtTime(36, impactAt + 0.44);
    impactGain.gain.setValueAtTime(0.001, impactAt);
    impactGain.gain.linearRampToValueAtTime(0.88 * vol, impactAt + 0.014);
    impactGain.gain.exponentialRampToValueAtTime(0.001, impactAt + 0.52);
    impact.connect(impactGain);
    impactGain.connect(destination);
    impact.start(impactAt);
    impact.stop(impactAt + 0.54);
    registry?.push(impact);
    return;
  }

  if (type === "sub_drop") {
    // Layer 1: Sub-bass sine drop dalam (112 -> 34 Hz)
    const sub = audioCtx.createOscillator();
    const subGain = audioCtx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(112, start);
    sub.frequency.exponentialRampToValueAtTime(34, start + 0.52);
    subGain.gain.setValueAtTime(0.001, start);
    subGain.gain.linearRampToValueAtTime(0.88 * vol, start + 0.018);
    subGain.gain.exponentialRampToValueAtTime(0.001, start + 0.62);
    sub.connect(subGain);
    subGain.connect(destination);
    sub.start(start);
    sub.stop(start + 0.65);
    registry?.push(sub);

    // Layer 2: Mid punch transient (220 -> 58 Hz triangle) agar tetap terdengar rapi di speaker HP
    const punch = audioCtx.createOscillator();
    const punchGain = audioCtx.createGain();
    punch.type = "triangle";
    punch.frequency.setValueAtTime(220, start);
    punch.frequency.exponentialRampToValueAtTime(58, start + 0.14);
    punchGain.gain.setValueAtTime(0.001, start);
    punchGain.gain.linearRampToValueAtTime(0.5 * vol, start + 0.008);
    punchGain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
    punch.connect(punchGain);
    punchGain.connect(destination);
    punch.start(start);
    punch.stop(start + 0.18);
    registry?.push(punch);

    // Layer 3: Filtered cinematic air boom tail
    const air = audioCtx.createBufferSource();
    air.buffer = createNoiseBuffer(audioCtx, 0.48, true);
    const lp = audioCtx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(860, start);
    lp.frequency.exponentialRampToValueAtTime(140, start + 0.44);
    const airGain = audioCtx.createGain();
    airGain.gain.setValueAtTime(0.001, start);
    airGain.gain.linearRampToValueAtTime(0.35 * vol, start + 0.02);
    airGain.gain.exponentialRampToValueAtTime(0.001, start + 0.46);
    air.connect(lp);
    lp.connect(airGain);
    airGain.connect(destination);
    air.start(start);
    air.stop(start + 0.48);
    registry?.push(air);
    return;
  }

  if (type === "whoosh") {
    // Layer 1: Resonant bandpass pink-noise sweep lembut & organik untuk pergantian scene
    const noise = audioCtx.createBufferSource();
    noise.buffer = createNoiseBuffer(audioCtx, 0.42, true);
    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.9;
    filter.frequency.setValueAtTime(220, start);
    filter.frequency.exponentialRampToValueAtTime(2400, start + 0.14);
    filter.frequency.exponentialRampToValueAtTime(300, start + 0.36);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.68 * vol, start + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    noise.start(start);
    noise.stop(start + 0.4);
    registry?.push(noise);

    // Layer 2: Tonal air sweep halus untuk karakter transisi modern
    const wind = audioCtx.createOscillator();
    const windGain = audioCtx.createGain();
    wind.type = "sine";
    wind.frequency.setValueAtTime(150, start);
    wind.frequency.exponentialRampToValueAtTime(420, start + 0.13);
    wind.frequency.exponentialRampToValueAtTime(115, start + 0.32);
    windGain.gain.setValueAtTime(0.001, start);
    windGain.gain.linearRampToValueAtTime(0.22 * vol, start + 0.12);
    windGain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
    wind.connect(windGain);
    windGain.connect(destination);
    wind.start(start);
    wind.stop(start + 0.36);
    registry?.push(wind);
    return;
  }

  if (type === "camera_shutter") {
    const noiseBuf = createNoiseBuffer(audioCtx, 0.04, false);
    for (const offset of [0, 0.048]) {
      const click = audioCtx.createBufferSource();
      click.buffer = noiseBuf;
      const hp = audioCtx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 1900;

      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.001, start + offset);
      gain.gain.linearRampToValueAtTime(0.28 * vol, start + offset + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, start + offset + 0.032);

      click.connect(hp);
      hp.connect(gain);
      gain.connect(destination);
      click.start(start + offset);
      click.stop(start + offset + 0.038);
      registry?.push(click);
    }
    return;
  }

  if (type === "marker_scribble") {
    const noise = audioCtx.createBufferSource();
    noise.buffer = createNoiseBuffer(audioCtx, 0.34, false);
    const bp = audioCtx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 3.2;
    bp.frequency.setValueAtTime(1250, start);
    bp.frequency.linearRampToValueAtTime(2150, start + 0.12);
    bp.frequency.linearRampToValueAtTime(1400, start + 0.24);
    bp.frequency.linearRampToValueAtTime(1950, start + 0.32);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.22 * vol, start + 0.04);
    gain.gain.setValueAtTime(0.16 * vol, start + 0.22);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.33);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(destination);
    noise.start(start);
    noise.stop(start + 0.34);
    registry?.push(noise);
    return;
  }

  if (type === "paper_tear") {
    // Suara sobekan kertas organik (dual bandpass noise rip khas gaya Paper-Cutout Gegara!)
    const noise = audioCtx.createBufferSource();
    noise.buffer = createNoiseBuffer(audioCtx, 0.42, false);

    const bp = audioCtx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(1600, start);
    bp.frequency.exponentialRampToValueAtTime(3400, start + 0.14);
    bp.frequency.exponentialRampToValueAtTime(1250, start + 0.34);

    const hp = audioCtx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 550;

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.32 * vol, start + 0.035);
    gain.gain.linearRampToValueAtTime(0.18 * vol, start + 0.12);
    gain.gain.linearRampToValueAtTime(0.28 * vol, start + 0.2);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);

    noise.connect(bp);
    bp.connect(hp);
    hp.connect(gain);
    gain.connect(destination);
    noise.start(start);
    noise.stop(start + 0.4);
    registry?.push(noise);
    return;
  }

  if (type === "soft_pop") {
    // Layer 1: Tactile pitch-bent bubble pop lembut untuk kemunculan onScreenText & kata kunci
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(320, start);
    osc.frequency.exponentialRampToValueAtTime(760, start + 0.06);

    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.62 * vol, start + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.09);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(start);
    osc.stop(start + 0.1);
    registry?.push(osc);

    // Layer 2: Crisp woody click transient halus agar terasa satisfying & pro
    const click = audioCtx.createOscillator();
    const clickGain = audioCtx.createGain();
    click.type = "triangle";
    click.frequency.setValueAtTime(1750, start);
    click.frequency.exponentialRampToValueAtTime(780, start + 0.022);
    clickGain.gain.setValueAtTime(0.001, start);
    clickGain.gain.linearRampToValueAtTime(0.28 * vol, start + 0.004);
    clickGain.gain.exponentialRampToValueAtTime(0.001, start + 0.028);
    click.connect(clickGain);
    clickGain.connect(destination);
    click.start(start);
    click.stop(start + 0.035);
    registry?.push(click);
    return;
  }

  if (type === "tape_stop") {
    const osc = audioCtx.createOscillator();
    const lp = audioCtx.createBiquadFilter();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(420, start);
    osc.frequency.exponentialRampToValueAtTime(62, start + 0.38);

    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1800, start);
    lp.frequency.exponentialRampToValueAtTime(180, start + 0.38);

    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.22 * vol, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(destination);
    osc.start(start);
    osc.stop(start + 0.44);
    registry?.push(osc);
    return;
  }

  if (type === "sparkle_chime") {
    // 4-note major-9th harmonic bell shimmer + overtone berkilau
    const notes = [880, 1108.73, 1318.51, 1760];
    notes.forEach((freq, idx) => {
      const t = start + idx * 0.05;
      const osc = audioCtx.createOscillator();
      const overtone = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      overtone.type = "triangle";
      overtone.frequency.setValueAtTime(freq * 2.003, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.2 * vol, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
      osc.connect(gain);
      overtone.connect(gain);
      gain.connect(destination);
      osc.start(t);
      overtone.start(t);
      osc.stop(t + 0.46);
      overtone.stop(t + 0.46);
      registry?.push(osc, overtone);
    });
    return;
  }

  if (type === "heartbeat_thud") {
    // Deep chest double-thump (lub-dub) + low resonance halus tanpa jumpscare tajam
    const beats = [0, 0.23];
    beats.forEach((offset, idx) => {
      const t = start + offset;
      const osc = audioCtx.createOscillator();
      const body = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(idx === 0 ? 84 : 68, t);
      osc.frequency.exponentialRampToValueAtTime(32, t + 0.18);
      body.type = "triangle";
      body.frequency.setValueAtTime(idx === 0 ? 150 : 120, t);
      body.frequency.exponentialRampToValueAtTime(48, t + 0.08);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime((idx === 0 ? 0.44 : 0.34) * vol, t + 0.016);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      body.connect(gain);
      gain.connect(destination);
      osc.start(t);
      body.start(t);
      osc.stop(t + 0.28);
      body.stop(t + 0.28);
      registry?.push(osc, body);
    });
    return;
  }

  if (type === "news_sting") {
    // Broadcast news brass-synth stab + sub pulse tegas
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t = start + idx * 0.042;
      const oscA = audioCtx.createOscillator();
      const oscB = audioCtx.createOscillator();
      const lp = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();
      oscA.type = "sawtooth";
      oscA.frequency.setValueAtTime(freq, t);
      oscB.type = "triangle";
      oscB.frequency.setValueAtTime(freq * 1.004, t);
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(3400, t);
      lp.frequency.exponentialRampToValueAtTime(900, t + 0.28);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18 * vol, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      oscA.connect(lp);
      oscB.connect(lp);
      lp.connect(gain);
      gain.connect(destination);
      oscA.start(t);
      oscB.start(t);
      oscA.stop(t + 0.32);
      oscB.stop(t + 0.32);
      registry?.push(oscA, oscB);
    });
  }
}

export interface InteractiveSfxCue {
  id: string;
  sceneIndex: number;
  sceneNumber: number;
  atSec: number;
  type: FoleySfxType;
  relativeWeight: number;
  reason:
    | "hook_riser_impact"
    | "climax_riser_impact"
    | "scene_transition_whoosh"
    | "mood_hook_impact"
    | "mood_solution_chime"
    | "onscreen_text_pop"
    | "keyword_pop"
    | "infographic_point_pop";
}

export interface SceneBoundaryLike {
  sceneNumber?: number;
  start: number;
  end: number;
  duration: number;
}

const CLIMAX_LABEL_REGEX =
  /\b(klimaks|puncak|twist|plot\s*twist|solusi|inti|rahasia|payoff|terbukti|kesimpulan|penutup|cta)\b/i;

/**
 * Merencanakan daftar cue SFX interaktif deterministik mengikuti momen naskah
 * (satu sumber kebenaran untuk Live Preview & ekspor .webm):
 * - Scene 1 (Hook) & Scene Klimaks: `riser_impact` halus
 * - Pergantian antar scene: `whoosh` lembut tepat saat transisi
 * - Kemunculan teks layar (`onScreenText`) & kata kunci penting: `soft_pop` halus
 * - Poin lanjutan Infographic Slide: `soft_pop` bertahap
 */
export function planInteractiveSceneSfxCues(input: {
  scenes: readonly ScriptScene[];
  boundaries: readonly SceneBoundaryLike[];
  aspectRatio: VideoAspectRatio;
  cinematic: CinematicProductionConfig;
  speechBoundsBySceneIndex?: ReadonlyMap<number, SpeechAudioBounds>;
}): InteractiveSfxCue[] {
  const { scenes, boundaries, aspectRatio, cinematic, speechBoundsBySceneIndex } =
    input;
  if (!cinematic.foleySfxEnabled || scenes.length === 0 || boundaries.length === 0) {
    return [];
  }

  const editBehavior = resolveEditingStyleBehavior(
    cinematic.editingStyle,
    cinematic.visualStyle,
  );

  // Tentukan scene klimaks (untuk >= 3 scene: prioritaskan label klimaks/twist/solusi/payoff, fallback scene terakhir atau kedua terakhir)
  let climaxIndex = -1;
  if (scenes.length >= 3) {
    for (let i = 1; i < scenes.length; i += 1) {
      if (CLIMAX_LABEL_REGEX.test(scenes[i].label)) {
        climaxIndex = i;
      }
    }
    if (climaxIndex === -1) {
      climaxIndex = scenes.length - 1;
    }
  }

  const rawCues: InteractiveSfxCue[] = [];

  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i];
    const bound = boundaries[i];
    if (!bound) {
      continue;
    }

    const layout = resolveSceneLayoutType(scene, i, scenes.length, aspectRatio);
    const isMiddleScene = i > 0 && i < scenes.length - 1;
    const showsOnScreenHeadline =
      Boolean(scene.onScreenText.trim()) &&
      !(
        editBehavior.hideMiddleSceneHeadline &&
        isMiddleScene &&
        layout === "fullscreen"
      );

    const sceneMood = classifySceneMood(scene, i, scenes.length).scene_mood;

    // 1. Scene 1 (Hook): riser / impact halus di pembuka
    if (i === 0) {
      rawCues.push({
        id: `s${scene.sceneNumber}-hook-riser`,
        sceneIndex: i,
        sceneNumber: scene.sceneNumber,
        atSec: Number((bound.start + 0.02).toFixed(3)),
        type: "riser_impact",
        relativeWeight: 0.95,
        reason: "hook_riser_impact",
      });
    } else if (i === climaxIndex) {
      // 2. Scene Klimaks: riser halus sebelum transisi yang memuncak tepat di awal scene klimaks
      const riserStart = Math.max(0.05, bound.start - 0.36);
      rawCues.push({
        id: `s${scene.sceneNumber}-climax-riser`,
        sceneIndex: i,
        sceneNumber: scene.sceneNumber,
        atSec: Number(riserStart.toFixed(3)),
        type: "riser_impact",
        relativeWeight: 0.92,
        reason: "climax_riser_impact",
      });
    } else {
      // 3. Pergantian scene normal: whoosh lembut (lebih halus saat story_emotional, hentakan singkat saat hook_shock)
      const whooshAt = Math.max(0.04, bound.start - 0.14);
      rawCues.push({
        id: `s${scene.sceneNumber}-transition-whoosh`,
        sceneIndex: i,
        sceneNumber: scene.sceneNumber,
        atSec: Number(whooshAt.toFixed(3)),
        type: "whoosh",
        relativeWeight: sceneMood === "story_emotional" ? 0.42 : 0.84,
        reason: "scene_transition_whoosh",
      });
      if (sceneMood === "hook_shock") {
        rawCues.push({
          id: `s${scene.sceneNumber}-mood-impact`,
          sceneIndex: i,
          sceneNumber: scene.sceneNumber,
          atSec: Number((bound.start + 0.03).toFixed(3)),
          type: "sub_drop",
          relativeWeight: 0.78,
          reason: "mood_hook_impact",
        });
      } else if (sceneMood === "solution_action") {
        rawCues.push({
          id: `s${scene.sceneNumber}-mood-chime`,
          sceneIndex: i,
          sceneNumber: scene.sceneNumber,
          atSec: Number((bound.start + 0.12).toFixed(3)),
          type: "sparkle_chime",
          relativeWeight: 0.56,
          reason: "mood_solution_chime",
        });
      }
    }

    // 4. Pop halus saat teks onScreenText muncul di layar (hindari pop mendadak pada story_emotional)
    if (showsOnScreenHeadline && bound.duration >= 1.2 && sceneMood !== "story_emotional") {
      const popDelay = i === 0 ? 0.48 : 0.22;
      const popAt = bound.start + popDelay;
      if (popAt < bound.end - 0.25) {
        rawCues.push({
          id: `s${scene.sceneNumber}-ost-pop`,
          sceneIndex: i,
          sceneNumber: scene.sceneNumber,
          atSec: Number(popAt.toFixed(3)),
          type: "soft_pop",
          relativeWeight: 0.72,
          reason: "onscreen_text_pop",
        });
      }
    }

    // 5. Pop halus sinkron saat kata kunci penting (accent/danger) diucapkan dalam narasi
    const speechBounds = speechBoundsBySceneIndex?.get(i);
    const speechStart = speechBounds?.speechStartSec ?? Math.min(0.08, bound.duration * 0.04);
    const speechEnd =
      speechBounds?.speechEndSec ?? Math.max(speechStart + 0.4, bound.duration - 0.32);
    const speechSpan = Math.max(0.4, speechEnd - speechStart);

    const timedWords = buildTimedSubtitleWords(scene.narration);
    const keywordWord = timedWords.find((w) => {
      if (w.highlight !== "danger" && w.highlight !== "accent") {
        return false;
      }
      const wordAt = bound.start + speechStart + w.startRatio * speechSpan;
      return wordAt >= bound.start + 0.85 && wordAt <= bound.end - 0.45;
    });
    if (keywordWord) {
      const kwAt = bound.start + speechStart + keywordWord.startRatio * speechSpan;
      rawCues.push({
        id: `s${scene.sceneNumber}-kw-pop`,
        sceneIndex: i,
        sceneNumber: scene.sceneNumber,
        atSec: Number(kwAt.toFixed(3)),
        type: "soft_pop",
        relativeWeight: 0.62,
        reason: "keyword_pop",
      });
    }

    // 6. Poin infografis ke-2, ke-3, ke-4 juga mendapat tactile soft_pop halus
    if (layout === "infographic_slide") {
      const pts = extractInfographicPoints(scene);
      for (let pIdx = 1; pIdx < pts.length; pIdx += 1) {
        const pointWhen =
          bound.start + speechStart + (pIdx / pts.length) * speechSpan * 0.82;
        if (pointWhen < bound.end - 0.2) {
          rawCues.push({
            id: `s${scene.sceneNumber}-info-${pIdx}`,
            sceneIndex: i,
            sceneNumber: scene.sceneNumber,
            atSec: Number(pointWhen.toFixed(3)),
            type: "soft_pop",
            relativeWeight: 0.56,
            reason: "infographic_point_pop",
          });
        }
      }
    }
  }

  // Urutkan kronologis dan cegah penumpukan SFX yang terlalu berdekatan (< 0.26d untuk tipe sama)
  rawCues.sort((a, b) => a.atSec - b.atSec);
  const deduped: InteractiveSfxCue[] = [];
  for (const cue of rawCues) {
    const prev = deduped[deduped.length - 1];
    if (prev) {
      const gap = cue.atSec - prev.atSec;
      if (gap < 0.28 && prev.type === cue.type) {
        continue;
      }
      if (gap < 0.16 && cue.type === "soft_pop") {
        continue;
      }
    }
    deduped.push(cue);
  }

  return deduped;
}

export interface SpeechIntervalSec {
  startSec: number;
  endSec: number;
}

/**
 * Menghitung jadwal mulai & selesai audio voiceover per scene dengan dukungan J-Cut overlap
 * (audio scene berikutnya masuk lebih awal `jCutOverlapMs` tanpa pernah menabrak kalimat sebelumnya).
 */
export function computeJCutVoiceSchedule(
  boundaries: readonly { start: number; end: number; duration: number }[],
  voicePlayDurationsByIndex: ReadonlyMap<number, number>,
  jCutOverlapMs: number,
): Map<number, { startSec: number; stopSec: number; speechEndSec: number }> {
  const schedule = new Map<
    number,
    { startSec: number; stopSec: number; speechEndSec: number }
  >();
  const jCutSec = Math.max(0, Math.min(0.3, jCutOverlapMs / 1000));
  let previousSpeechEnd = 0;

  for (let i = 0; i < boundaries.length; i += 1) {
    const bound = boundaries[i];
    const playDur = voicePlayDurationsByIndex.get(i);
    if (playDur === undefined || !Number.isFinite(playDur) || playDur <= 0) {
      continue;
    }

    const desiredStart =
      i === 0
        ? bound.start
        : Math.max(bound.start - jCutSec, previousSpeechEnd + 0.08);
    const startSec = Math.max(0, Math.min(bound.start, desiredStart));
    const speechEndSec = Math.min(bound.end, startSec + playDur);
    const stopSec = Math.max(speechEndSec + 0.04, bound.end);

    schedule.set(i, { startSec, stopSec, speechEndSec });
    previousSpeechEnd = speechEndSec;
  }

  return schedule;
}

interface BgmChordSpec {
  bassHz: number;
  chordHz: readonly number[];
}

const BGM_CHORDS_BY_PRESET: Record<
  Exclude<BgmPresetId, "none">,
  {
    stepSec: number;
    oscType: OscillatorType;
    filterHz: number;
    chords: readonly BgmChordSpec[];
    arp?: boolean;
    vinylCrackle?: boolean;
  }
> = {
  lofi_vinyl: {
    stepSec: 2.0,
    oscType: "triangle",
    filterHz: 1150,
    vinylCrackle: true,
    chords: [
      { bassHz: 73.42, chordHz: [293.66, 349.23, 440.0, 523.25] }, // Dm7
      { bassHz: 98.0, chordHz: [246.94, 329.63, 392.0, 493.88] }, // G6/9
      { bassHz: 65.41, chordHz: [261.63, 329.63, 392.0, 493.88] }, // Cmaj7
      { bassHz: 55.0, chordHz: [220.0, 261.63, 329.63, 392.0] }, // Am7
    ],
  },
  cinematic_ambient: {
    stepSec: 3.0,
    oscType: "sine",
    filterHz: 900,
    chords: [
      { bassHz: 55.0, chordHz: [220.0, 261.63, 329.63] }, // Am
      { bassHz: 43.65, chordHz: [174.61, 220.0, 261.63] }, // F
      { bassHz: 65.41, chordHz: [196.0, 261.63, 329.63] }, // C
      { bassHz: 49.0, chordHz: [196.0, 246.94, 293.66] }, // G
    ],
  },
  tech_pulse: {
    stepSec: 1.6,
    oscType: "triangle",
    filterHz: 1700,
    arp: true,
    chords: [
      { bassHz: 65.41, chordHz: [261.63, 311.13, 392.0, 466.16] }, // Cm7
      { bassHz: 51.91, chordHz: [207.65, 261.63, 311.13, 392.0] }, // Abmaj7
      { bassHz: 58.27, chordHz: [233.08, 293.66, 349.23, 466.16] }, // Bb
      { bassHz: 49.0, chordHz: [196.0, 246.94, 293.66, 392.0] }, // G
    ],
  },
  tense_minimal: {
    stepSec: 2.2,
    oscType: "sine",
    filterHz: 750,
    chords: [
      { bassHz: 55.0, chordHz: [220.0, 261.63, 329.63] },
      { bassHz: 51.91, chordHz: [207.65, 261.63, 311.13] },
    ],
  },
  playful_acoustic: {
    stepSec: 1.4,
    oscType: "triangle",
    filterHz: 1950,
    arp: true,
    chords: [
      { bassHz: 130.81, chordHz: [261.63, 329.63, 392.0, 523.25] }, // C major ceria
      { bassHz: 98.0, chordHz: [293.66, 392.0, 493.88, 587.33] }, // G
      { bassHz: 110.0, chordHz: [220.0, 329.63, 392.0, 523.25] }, // Am7
      { bassHz: 87.31, chordHz: [261.63, 349.23, 440.0, 523.25] }, // F
    ],
  },
  epic_orchestral: {
    stepSec: 3.2,
    oscType: "sine",
    filterHz: 1100,
    chords: [
      { bassHz: 73.42, chordHz: [146.83, 220.0, 293.66, 349.23] }, // Dm megah
      { bassHz: 58.27, chordHz: [174.61, 233.08, 293.66, 349.23] }, // Bb
      { bassHz: 65.41, chordHz: [196.0, 261.63, 329.63, 392.0] }, // C
      { bassHz: 55.0, chordHz: [164.81, 220.0, 277.18, 329.63] }, // A
    ],
  },
};

export interface SilenceDropWindowSec {
  startSec: number;
  endSec: number;
}

/**
 * Menghitung jendela Silence Drop dramatis (~0.85 detik) tepat sebelum klimaks / scene penutup
 * agar BGM mendadak hening sesaat lalu kembali masuk, memaksa perhatian penonton kembali ke layar.
 */
export function computeSilenceDropWindows(
  boundaries: readonly { start: number; end: number; duration: number }[],
  enabled: boolean,
): SilenceDropWindowSec[] {
  if (!enabled || boundaries.length < 3) {
    return [];
  }
  const climaxSceneIndex = boundaries.length - 1;
  const climaxStart = boundaries[climaxSceneIndex]?.start ?? 0;
  if (climaxStart <= 1.2) {
    return [];
  }
  return [
    {
      startSec: Math.max(0.4, climaxStart - 0.85),
      endSec: climaxStart + 0.05,
    },
  ];
}

/**
 * Menentukan preset BGM per segmen waktu untuk teknik Music Switch (> 45 detik):
 * 0–25% (Pembuka/Hook) -> 25–72% (Konflik/Analisis) -> 72–100% (Solusi/Payoff).
 */
export function resolveMusicSwitchPresetForProgress(
  basePreset: Exclude<BgmPresetId, "none">,
  progress: number,
  totalDurationSec: number,
  enabled: boolean,
): Exclude<BgmPresetId, "none"> {
  if (!enabled || totalDurationSec <= 45) {
    return basePreset;
  }
  if (progress < 0.25) {
    return basePreset;
  }
  if (progress < 0.72) {
    if (basePreset === "lofi_vinyl" || basePreset === "playful_acoustic") {
      return "tech_pulse";
    }
    if (basePreset === "cinematic_ambient") {
      return "tense_minimal";
    }
    return basePreset;
  }
  // Babak akhir (Payoff & Solusi): angkat suasana menjadi lebih inspiratif/hangat
  if (basePreset === "tense_minimal") {
    return "cinematic_ambient";
  }
  if (basePreset === "tech_pulse") {
    return "epic_orchestral";
  }
  return basePreset;
}

/**
 * Menjadwalkan BGM prosedural (Rp0 / bebas hak cipta) + Dynamic Auto-Ducking (-18..-26 dB)
 * + Silence Drop dramatis + Music Switch (>45d) + Ambience Atmosfer (-28 dB)
 * ke `AudioContext` (digunakan saat ekspor `.webm` maupun pratinjau langsung).
 */
export function scheduleCinematicBgmAndRoomTone(input: {
  audioCtx: BaseAudioContext;
  destination: AudioNode;
  startAtSec: number;
  totalDurationSec: number;
  config: CinematicProductionConfig;
  speechIntervals?: readonly SpeechIntervalSec[];
  silenceDropWindows?: readonly SilenceDropWindowSec[];
  registry?: AudioScheduledSourceNode[];
}): { bgmGain: GainNode | null; dispose: () => void } {
  const {
    audioCtx,
    destination,
    startAtSec,
    totalDurationSec,
    config,
    speechIntervals = [],
    silenceDropWindows = [],
    registry = [],
  } = input;

  const nodesToDisconnect: AudioNode[] = [];
  const endAtSec = startAtSec + Math.max(0.5, totalDurationSec);

  // 1. Ambience Atmosfer / Room Tone (-28 dB .. -34 dB) agar dunia cerita terasa hidup
  if (config.roomToneEnabled) {
    const roomSource = audioCtx.createBufferSource();
    roomSource.buffer = createNoiseBuffer(audioCtx, 2.5, true);
    roomSource.loop = true;

    const hp = audioCtx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = config.bgmPreset === "tense_minimal" ? 180 : 120;

    const lp = audioCtx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = config.bgmPreset === "tense_minimal" ? 640 : 880;

    const roomGain = audioCtx.createGain();
    // ≈ -28 dB untuk horor/ambience malam, ≈ -34 dB untuk room tone studio normal
    roomGain.gain.value = config.bgmPreset === "tense_minimal" ? 0.036 : 0.018;

    roomSource.connect(hp);
    hp.connect(lp);
    lp.connect(roomGain);
    roomGain.connect(destination);
    roomSource.start(startAtSec);
    roomSource.stop(endAtSec);

    registry.push(roomSource);
    nodesToDisconnect.push(roomSource, hp, lp, roomGain);
  }

  // 2. Procedural BGM + Auto-Ducking (-18..-26 dB) + Silence Drop + Music Switch (>45d)
  if (config.bgmPreset === "none" || config.bgmVolume <= 0.01) {
    return {
      bgmGain: null,
      dispose: () => {
        for (const node of nodesToDisconnect) {
          try {
            node.disconnect();
          } catch {
            // Abaikan.
          }
        }
      },
    };
  }

  const basePreset = config.bgmPreset;
  const spec = BGM_CHORDS_BY_PRESET[basePreset];
  const bgmMasterGain = audioCtx.createGain();
  // Standar Audio 3 Lapis: BGM di kisaran -18 dB (idle) dan -26 dB (saat VO berbicara)
  const baseLevel = Math.max(0.02, Math.min(0.28, config.bgmVolume * 0.34));
  const duckedLevel = config.bgmAutoDucking ? baseLevel * 0.36 : baseLevel;

  bgmMasterGain.gain.setValueAtTime(0.001, startAtSec);
  bgmMasterGain.gain.linearRampToValueAtTime(baseLevel, startAtSec + 0.32);

  if (config.bgmAutoDucking && speechIntervals.length > 0) {
    for (const seg of speechIntervals) {
      const segStart = startAtSec + Math.max(0, seg.startSec);
      const segEnd = startAtSec + Math.min(totalDurationSec, seg.endSec);
      if (segEnd <= segStart) {
        continue;
      }
      bgmMasterGain.gain.setTargetAtTime(duckedLevel, segStart, 0.07);
      bgmMasterGain.gain.setTargetAtTime(baseLevel, segEnd, 0.16);
    }
  }

  // Silence Drop dramatis: matikan BGM mendadak sebelum klimaks, lalu angkat kembali setelahnya
  if (config.silenceDropEnabled && silenceDropWindows.length > 0) {
    for (const win of silenceDropWindows) {
      const dropStart = startAtSec + Math.max(0.15, win.startSec);
      const dropEnd = startAtSec + Math.min(totalDurationSec - 0.1, win.endSec);
      if (dropEnd <= dropStart + 0.15) {
        continue;
      }
      bgmMasterGain.gain.setTargetAtTime(0.0005, dropStart, 0.035);
      bgmMasterGain.gain.setTargetAtTime(
        config.bgmAutoDucking ? duckedLevel * 1.15 : baseLevel,
        dropEnd,
        0.09,
      );
    }
  }

  // Fade-out lembut di akhir video (L-Cut tail 0.55 detik)
  const fadeOutStart = Math.max(startAtSec + 0.2, endAtSec - 0.55);
  bgmMasterGain.gain.setValueAtTime(
    config.bgmAutoDucking && speechIntervals.length > 0 ? duckedLevel : baseLevel,
    fadeOutStart,
  );
  bgmMasterGain.gain.linearRampToValueAtTime(0.0008, endAtSec);

  const bgmFilter = audioCtx.createBiquadFilter();
  bgmFilter.type = "lowpass";
  bgmFilter.frequency.value = spec.filterHz;
  bgmFilter.Q.value = 0.85;

  // Delay ruang stereo-feel lembut (L-Cut ambient tail 0.32s) agar transisi tidak kaku
  const spaceDelay = audioCtx.createDelay(0.6);
  spaceDelay.delayTime.value = 0.28;
  const spaceFeedback = audioCtx.createGain();
  spaceFeedback.gain.value = 0.26;
  const spaceWet = audioCtx.createGain();
  spaceWet.gain.value = 0.24;

  bgmFilter.connect(bgmMasterGain);
  bgmFilter.connect(spaceDelay);
  spaceDelay.connect(spaceFeedback);
  spaceFeedback.connect(spaceDelay);
  spaceDelay.connect(spaceWet);
  spaceWet.connect(bgmMasterGain);
  bgmMasterGain.connect(destination);
  nodesToDisconnect.push(bgmFilter, spaceDelay, spaceFeedback, spaceWet, bgmMasterGain);

  // Jadwalkan 4 layer BGM (mendukung Music Switch antar babak untuk durasi > 45 detik!)
  const stepCount = Math.ceil(totalDurationSec / spec.stepSec);
  const grooveNoiseBuf = createNoiseBuffer(audioCtx, 0.06, false);

  for (let step = 0; step < stepCount; step += 1) {
    const t0 = startAtSec + step * spec.stepSec;
    const t1 = Math.min(endAtSec, t0 + spec.stepSec);
    if (t1 - t0 < 0.08) {
      break;
    }
    const progressRatio = (step * spec.stepSec) / Math.max(1, totalDurationSec);
    const activePresetForStep = resolveMusicSwitchPresetForProgress(
      basePreset,
      progressRatio,
      totalDurationSec,
      config.musicSwitchEnabled,
    );
    const activeSpec = BGM_CHORDS_BY_PRESET[activePresetForStep];
    const chord = activeSpec.chords[step % activeSpec.chords.length];
    const hasSoftBeat =
      activePresetForStep === "lofi_vinyl" ||
      activePresetForStep === "tech_pulse" ||
      activePresetForStep === "playful_acoustic";

    if (activePresetForStep !== basePreset) {
      bgmFilter.frequency.setTargetAtTime(activeSpec.filterHz, t0, 0.25);
    }

    // Layer 1: Warm Sub-Bass + octave harmonic tipis
    const bassOsc = audioCtx.createOscillator();
    const bassGain = audioCtx.createGain();
    bassOsc.type = "sine";
    bassOsc.frequency.setValueAtTime(chord.bassHz, t0);
    bassGain.gain.setValueAtTime(0.001, t0);
    bassGain.gain.linearRampToValueAtTime(0.32, t0 + 0.09);
    bassGain.gain.setValueAtTime(0.26, Math.max(t0 + 0.12, t1 - 0.16));
    bassGain.gain.linearRampToValueAtTime(0.001, t1);
    bassOsc.connect(bassGain);
    bassGain.connect(bgmFilter);
    bassOsc.start(t0);
    bassOsc.stop(t1 + 0.02);
    registry.push(bassOsc);

    // Layer 2 & 3: Detuned Lush Rhodes/Pad Chords (±6 cents) + Arpeggio/Pluck
    chord.chordHz.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const detuned = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = activeSpec.oscType;
      detuned.type = "sine";
      osc.frequency.setValueAtTime(freq, t0);
      detuned.frequency.setValueAtTime(freq * 1.0035, t0);
      if (activeSpec.arp) {
        const arpOffset = (idx * spec.stepSec) / chord.chordHz.length;
        const noteStart = t0 + arpOffset;
        const noteEnd = Math.min(t1, noteStart + 0.48);
        if (noteEnd > noteStart + 0.04) {
          g.gain.setValueAtTime(0.001, noteStart);
          g.gain.linearRampToValueAtTime(0.15, noteStart + 0.022);
          g.gain.exponentialRampToValueAtTime(0.001, noteEnd);
          osc.connect(g);
          detuned.connect(g);
          g.connect(bgmFilter);
          osc.start(noteStart);
          detuned.start(noteStart);
          osc.stop(noteEnd + 0.02);
          detuned.stop(noteEnd + 0.02);
          registry.push(osc, detuned);
        }
      } else {
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.12 / Math.sqrt(chord.chordHz.length), t0 + 0.16);
        g.gain.setValueAtTime(
          0.1 / Math.sqrt(chord.chordHz.length),
          Math.max(t0 + 0.2, t1 - 0.25),
        );
        g.gain.linearRampToValueAtTime(0.001, t1);
        osc.connect(g);
        detuned.connect(g);
        g.connect(bgmFilter);
        osc.start(t0);
        detuned.start(t0);
        osc.stop(t1 + 0.02);
        detuned.stop(t1 + 0.02);
        registry.push(osc, detuned);
      }
    });

    // Layer 4: Soft Rhythmic Groove (Lo-Fi kick + brush hi-hat atau Epic Timpani pulse)
    if (hasSoftBeat) {
      const subBeats = 4;
      const beatDur = spec.stepSec / subBeats;
      for (let b = 0; b < subBeats; b += 1) {
        const bt = t0 + b * beatDur;
        if (bt >= t1 - 0.04) break;
        if (b === 0 || b === 2) {
          // Soft warm kick pulse
          const kick = audioCtx.createOscillator();
          const kGain = audioCtx.createGain();
          kick.type = "sine";
          kick.frequency.setValueAtTime(110, bt);
          kick.frequency.exponentialRampToValueAtTime(42, bt + 0.09);
          kGain.gain.setValueAtTime(0.001, bt);
          kGain.gain.linearRampToValueAtTime(0.18, bt + 0.008);
          kGain.gain.exponentialRampToValueAtTime(0.001, bt + 0.11);
          kick.connect(kGain);
          kGain.connect(bgmMasterGain);
          kick.start(bt);
          kick.stop(bt + 0.13);
          registry.push(kick);
        } else {
          // Brushed hi-hat lembut untuk groove hidup
          const hat = audioCtx.createBufferSource();
          hat.buffer = grooveNoiseBuf;
          const hp = audioCtx.createBiquadFilter();
          hp.type = "highpass";
          hp.frequency.value = 5200;
          const hGain = audioCtx.createGain();
          hGain.gain.setValueAtTime(0.001, bt);
          hGain.gain.linearRampToValueAtTime(0.045, bt + 0.005);
          hGain.gain.exponentialRampToValueAtTime(0.001, bt + 0.045);
          hat.connect(hp);
          hp.connect(hGain);
          hGain.connect(bgmMasterGain);
          hat.start(bt);
          hat.stop(bt + 0.05);
          registry.push(hat);
        }
      }
    } else if (activePresetForStep === "epic_orchestral" && step % 2 === 0) {
      // Deep timpani pulse megah tiap 2 bar
      const timp = audioCtx.createOscillator();
      const tGain = audioCtx.createGain();
      timp.type = "sine";
      timp.frequency.setValueAtTime(chord.bassHz * 1.5, t0);
      timp.frequency.exponentialRampToValueAtTime(chord.bassHz, t0 + 0.25);
      tGain.gain.setValueAtTime(0.001, t0);
      tGain.gain.linearRampToValueAtTime(0.22, t0 + 0.015);
      tGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
      timp.connect(tGain);
      tGain.connect(bgmFilter);
      timp.start(t0);
      timp.stop(t0 + 0.48);
      registry.push(timp);
    }
  }

  return {
    bgmGain: bgmMasterGain,
    dispose: () => {
      for (const node of nodesToDisconnect) {
        try {
          node.disconnect();
        } catch {
          // Abaikan.
        }
      }
    },
  };
}

/**
 * Pengendali audio sinematik real-time khusus Live Preview di VideoPreviewPlayer:
 * - Memutar Foley SFX secara instan saat perpindahan scene
 * - Memutar BGM prosedural + Room Tone dengan Auto-Ducking real-time saat narasi aktif
 */
export class CinematicLiveAudioController {
  private audioCtx: AudioContext | null = null;
  private activeSources: AudioScheduledSourceNode[] = [];
  private bgmGain: GainNode | null = null;
  private bgmBaseLevel = 0.11;
  private bgmAutoDucking = true;
  private disposeBgmFn: (() => void) | null = null;
  private sfxBus: SfxMasterBus | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") {
      return null;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) {
      return null;
    }
    if (!this.audioCtx || this.audioCtx.state === "closed") {
      this.audioCtx = new Ctor();
      this.sfxBus?.dispose();
      this.sfxBus = createSfxMasterBus(this.audioCtx, this.audioCtx.destination);
    }
    if (this.audioCtx.state === "suspended") {
      void this.audioCtx.resume().catch(() => {
        // Abaikan jika browser belum mengizinkan resume.
      });
    }
    return this.audioCtx;
  }

  startSession(
    remainingDurationSec: number,
    rawConfig?: Partial<CinematicProductionConfig>,
  ): void {
    this.stopSession();
    const config = normalizeCinematicConfig(rawConfig);
    if (config.bgmPreset === "none" && !config.roomToneEnabled) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    this.bgmBaseLevel = Math.max(0.02, Math.min(0.45, config.bgmVolume * 0.36));
    this.bgmAutoDucking = config.bgmAutoDucking;

    const scheduled = scheduleCinematicBgmAndRoomTone({
      audioCtx: ctx,
      destination: ctx.destination,
      startAtSec: ctx.currentTime + 0.02,
      totalDurationSec: Math.max(1, remainingDurationSec),
      config,
      registry: this.activeSources,
    });
    this.bgmGain = scheduled.bgmGain;
    this.disposeBgmFn = scheduled.dispose;
  }

  setSpeechActive(isSpeaking: boolean): void {
    if (!this.audioCtx || !this.bgmGain || !this.bgmAutoDucking) {
      return;
    }
    const target = isSpeaking ? this.bgmBaseLevel * 0.32 : this.bgmBaseLevel;
    try {
      this.bgmGain.gain.setTargetAtTime(
        target,
        this.audioCtx.currentTime,
        isSpeaking ? 0.07 : 0.18,
      );
    } catch {
      // Abaikan.
    }
  }

  triggerSfx(type: FoleySfxType, volume = 0.55, relativeWeight = 1): void {
    if (type === "none") {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    const dest = this.sfxBus?.input ?? ctx.destination;
    scheduleFoleySfx(
      ctx,
      dest,
      type,
      ctx.currentTime + 0.01,
      volume,
      undefined,
      relativeWeight,
    );
  }

  stopSession(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Abaikan.
      }
    }
    this.activeSources.length = 0;
    if (this.disposeBgmFn) {
      this.disposeBgmFn();
      this.disposeBgmFn = null;
    }
    this.bgmGain = null;
  }

  dispose(): void {
    this.stopSession();
    if (this.sfxBus) {
      this.sfxBus.dispose();
      this.sfxBus = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {
        // Abaikan.
      });
      this.audioCtx = null;
    }
  }
}
