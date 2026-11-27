import {
  normalizeCinematicConfig,
  type BgmPresetId,
  type CinematicProductionConfig,
  type FoleySfxType,
} from "../../agents/cinematic-types.ts";

export interface StudioVoiceChain {
  input: AudioNode;
  dispose: () => void;
}

/**
 * Membangun rantai Studio Mic EQ & Broadcast Compressor:
 * HPF 85 Hz -> Low-Shelf +2.5 dB @ 180 Hz -> Peaking +3.0 dB @ 3.2 kHz -> DynamicsCompressor
 */
export function createStudioVoiceChain(
  audioCtx: AudioContext,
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
  lowShelf.gain.value = 2.5;

  const presence = audioCtx.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = 3200;
  presence.Q.value = 1.1;
  presence.gain.value = 3.0;

  const compressor = audioCtx.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 12;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.14;

  const makeupGain = audioCtx.createGain();
  makeupGain.gain.value = 1.12;

  inputGain.connect(hpf);
  hpf.connect(lowShelf);
  lowShelf.connect(presence);
  presence.connect(compressor);
  compressor.connect(makeupGain);
  makeupGain.connect(destination);

  return {
    input: inputGain,
    dispose: () => {
      for (const node of [
        inputGain,
        hpf,
        lowShelf,
        presence,
        compressor,
        makeupGain,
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
  audioCtx: AudioContext,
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
 * Memicu 1 dari 6 Tactile Foley SFX prosedural (0 KB aset eksternal) pada waktu `whenSec`.
 */
export function scheduleFoleySfx(
  audioCtx: AudioContext,
  destination: AudioNode,
  type: FoleySfxType,
  whenSec: number,
  volume = 0.55,
  registry?: AudioScheduledSourceNode[],
): void {
  if (type === "none" || volume <= 0.01) {
    return;
  }

  const start = Math.max(audioCtx.currentTime, whenSec);
  const vol = Math.max(0.05, Math.min(1.0, volume));

  if (type === "sub_drop") {
    // Layer 1: Sub-bass sine drop dalam (118 -> 32 Hz)
    const sub = audioCtx.createOscillator();
    const subGain = audioCtx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(118, start);
    sub.frequency.exponentialRampToValueAtTime(32, start + 0.56);
    subGain.gain.setValueAtTime(0.001, start);
    subGain.gain.linearRampToValueAtTime(0.56 * vol, start + 0.018);
    subGain.gain.exponentialRampToValueAtTime(0.001, start + 0.68);
    sub.connect(subGain);
    subGain.connect(destination);
    sub.start(start);
    sub.stop(start + 0.7);
    registry?.push(sub);

    // Layer 2: Mid punch transient (240 -> 62 Hz triangle) agar terasa nendang di speaker HP/laptop
    const punch = audioCtx.createOscillator();
    const punchGain = audioCtx.createGain();
    punch.type = "triangle";
    punch.frequency.setValueAtTime(240, start);
    punch.frequency.exponentialRampToValueAtTime(62, start + 0.14);
    punchGain.gain.setValueAtTime(0.001, start);
    punchGain.gain.linearRampToValueAtTime(0.36 * vol, start + 0.008);
    punchGain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
    punch.connect(punchGain);
    punchGain.connect(destination);
    punch.start(start);
    punch.stop(start + 0.18);
    registry?.push(punch);

    // Layer 3: Filtered cinematic air boom tail
    const air = audioCtx.createBufferSource();
    air.buffer = createNoiseBuffer(audioCtx, 0.55, true);
    const lp = audioCtx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(950, start);
    lp.frequency.exponentialRampToValueAtTime(140, start + 0.5);
    const airGain = audioCtx.createGain();
    airGain.gain.setValueAtTime(0.001, start);
    airGain.gain.linearRampToValueAtTime(0.24 * vol, start + 0.02);
    airGain.gain.exponentialRampToValueAtTime(0.001, start + 0.52);
    air.connect(lp);
    lp.connect(airGain);
    airGain.connect(destination);
    air.start(start);
    air.stop(start + 0.54);
    registry?.push(air);
    return;
  }

  if (type === "whoosh") {
    // Layer 1: Resonant bandpass pink-noise sweep kencang & organik
    const noise = audioCtx.createBufferSource();
    noise.buffer = createNoiseBuffer(audioCtx, 0.46, true);
    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 2.4;
    filter.frequency.setValueAtTime(240, start);
    filter.frequency.exponentialRampToValueAtTime(3200, start + 0.14);
    filter.frequency.exponentialRampToValueAtTime(360, start + 0.4);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.42 * vol, start + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    noise.start(start);
    noise.stop(start + 0.44);
    registry?.push(noise);

    // Layer 2: Tonal air sweep halus untuk karakter film trailer
    const wind = audioCtx.createOscillator();
    const windGain = audioCtx.createGain();
    wind.type = "sine";
    wind.frequency.setValueAtTime(160, start);
    wind.frequency.exponentialRampToValueAtTime(520, start + 0.13);
    wind.frequency.exponentialRampToValueAtTime(120, start + 0.36);
    windGain.gain.setValueAtTime(0.001, start);
    windGain.gain.linearRampToValueAtTime(0.14 * vol, start + 0.12);
    windGain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);
    wind.connect(windGain);
    windGain.connect(destination);
    wind.start(start);
    wind.stop(start + 0.4);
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

  if (type === "soft_pop") {
    // Layer 1: Tactile pitch-bent bubble pop
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(310, start);
    osc.frequency.exponentialRampToValueAtTime(780, start + 0.065);

    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.32 * vol, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.095);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(start);
    osc.stop(start + 0.11);
    registry?.push(osc);

    // Layer 2: Crisp woody click transient agar terasa satisfying & pro
    const click = audioCtx.createOscillator();
    const clickGain = audioCtx.createGain();
    click.type = "triangle";
    click.frequency.setValueAtTime(1950, start);
    click.frequency.exponentialRampToValueAtTime(820, start + 0.025);
    clickGain.gain.setValueAtTime(0.001, start);
    clickGain.gain.linearRampToValueAtTime(0.16 * vol, start + 0.004);
    clickGain.gain.exponentialRampToValueAtTime(0.001, start + 0.032);
    click.connect(clickGain);
    clickGain.connect(destination);
    click.start(start);
    click.stop(start + 0.04);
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

/**
 * Menjadwalkan BGM prosedural (Rp0 / bebas hak cipta) + Dynamic Auto-Ducking + Room Tone (-37 dB)
 * ke `AudioContext` (digunakan saat ekspor `.webm` maupun pratinjau langsung).
 */
export function scheduleCinematicBgmAndRoomTone(input: {
  audioCtx: AudioContext;
  destination: AudioNode;
  startAtSec: number;
  totalDurationSec: number;
  config: CinematicProductionConfig;
  speechIntervals?: readonly SpeechIntervalSec[];
  registry?: AudioScheduledSourceNode[];
}): { bgmGain: GainNode | null; dispose: () => void } {
  const {
    audioCtx,
    destination,
    startAtSec,
    totalDurationSec,
    config,
    speechIntervals = [],
    registry = [],
  } = input;

  const nodesToDisconnect: AudioNode[] = [];
  const endAtSec = startAtSec + Math.max(0.5, totalDurationSec);

  // 1. Subtle Room Tone (-37 dB) agar jeda antar kalimat terasa seperti ruang rekaman organik
  if (config.roomToneEnabled) {
    const roomSource = audioCtx.createBufferSource();
    roomSource.buffer = createNoiseBuffer(audioCtx, 2.5, true);
    roomSource.loop = true;

    const hp = audioCtx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 120;

    const lp = audioCtx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 850;

    const roomGain = audioCtx.createGain();
    roomGain.gain.value = 0.014; // ≈ -37 dB

    roomSource.connect(hp);
    hp.connect(lp);
    lp.connect(roomGain);
    roomGain.connect(destination);
    roomSource.start(startAtSec);
    roomSource.stop(endAtSec);

    registry.push(roomSource);
    nodesToDisconnect.push(roomSource, hp, lp, roomGain);
  }

  // 2. Procedural BGM + Auto-Ducking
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

  const spec = BGM_CHORDS_BY_PRESET[config.bgmPreset];
  const bgmMasterGain = audioCtx.createGain();
  const baseLevel = Math.max(0.02, Math.min(0.45, config.bgmVolume * 0.36));
  const duckedLevel = config.bgmAutoDucking ? baseLevel * 0.32 : baseLevel;

  bgmMasterGain.gain.setValueAtTime(0.001, startAtSec);
  bgmMasterGain.gain.linearRampToValueAtTime(baseLevel, startAtSec + 0.35);

  if (config.bgmAutoDucking && speechIntervals.length > 0) {
    for (const seg of speechIntervals) {
      const segStart = startAtSec + Math.max(0, seg.startSec);
      const segEnd = startAtSec + Math.min(totalDurationSec, seg.endSec);
      if (segEnd <= segStart) {
        continue;
      }
      bgmMasterGain.gain.setTargetAtTime(duckedLevel, segStart, 0.08);
      bgmMasterGain.gain.setTargetAtTime(baseLevel, segEnd, 0.16);
    }
  }

  // Fade-out lembut di akhir video
  const fadeOutStart = Math.max(startAtSec + 0.2, endAtSec - 0.65);
  bgmMasterGain.gain.setValueAtTime(
    config.bgmAutoDucking && speechIntervals.length > 0 ? duckedLevel : baseLevel,
    fadeOutStart,
  );
  bgmMasterGain.gain.linearRampToValueAtTime(0.0008, endAtSec);

  const bgmFilter = audioCtx.createBiquadFilter();
  bgmFilter.type = "lowpass";
  bgmFilter.frequency.value = spec.filterHz;
  bgmFilter.Q.value = 0.85;

  // Delay ruang stereo-feel lembut (slapback ambient tail) agar BGM terasa mewah & tidak kering
  const spaceDelay = audioCtx.createDelay(0.5);
  spaceDelay.delayTime.value = 0.24;
  const spaceFeedback = audioCtx.createGain();
  spaceFeedback.gain.value = 0.22;
  const spaceWet = audioCtx.createGain();
  spaceWet.gain.value = 0.22;

  bgmFilter.connect(bgmMasterGain);
  bgmFilter.connect(spaceDelay);
  spaceDelay.connect(spaceFeedback);
  spaceFeedback.connect(spaceDelay);
  spaceDelay.connect(spaceWet);
  spaceWet.connect(bgmMasterGain);
  bgmMasterGain.connect(destination);
  nodesToDisconnect.push(bgmFilter, spaceDelay, spaceFeedback, spaceWet, bgmMasterGain);

  // Jadwalkan 4 layer BGM (Warm Sub-Bass + Detuned Lush Chords + Pluck/Arp + Soft Rhythmic Groove)
  const stepCount = Math.ceil(totalDurationSec / spec.stepSec);
  const grooveNoiseBuf = createNoiseBuffer(audioCtx, 0.06, false);
  const hasSoftBeat =
    config.bgmPreset === "lofi_vinyl" ||
    config.bgmPreset === "tech_pulse" ||
    config.bgmPreset === "playful_acoustic";

  for (let step = 0; step < stepCount; step += 1) {
    const chord = spec.chords[step % spec.chords.length];
    const t0 = startAtSec + step * spec.stepSec;
    const t1 = Math.min(endAtSec, t0 + spec.stepSec);
    if (t1 - t0 < 0.08) {
      break;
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
      osc.type = spec.oscType;
      detuned.type = "sine";
      osc.frequency.setValueAtTime(freq, t0);
      detuned.frequency.setValueAtTime(freq * 1.0035, t0);
      if (spec.arp) {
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
    } else if (config.bgmPreset === "epic_orchestral" && step % 2 === 0) {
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

  triggerSfx(type: FoleySfxType, volume = 0.55): void {
    if (type === "none") {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    scheduleFoleySfx(ctx, ctx.destination, type, ctx.currentTime + 0.01, volume);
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
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {
        // Abaikan.
      });
      this.audioCtx = null;
    }
  }
}
