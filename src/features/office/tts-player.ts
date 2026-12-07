import {
  normalizeIndonesianTtsPronunciation,
  resolveWebSpeechProsody,
  type ResolvedWebSpeechProsody,
  type VoiceEmotion,
} from "../../agents/voice-emotion.ts";

export { resolveWebSpeechProsody };
export type { ResolvedWebSpeechProsody };

export const TTS_MIN_RATE = 0.8;
export const TTS_MAX_RATE = 1.3;
export const TTS_DEFAULT_RATE = 1.0;

export const TTS_RATE_PRESETS: readonly number[] = [
  0.8, 0.9, 1.0, 1.1, 1.2, 1.3,
] as const;

export interface TtsVoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  isIndonesian: boolean;
  isDefault: boolean;
}

export interface SpeakTextOptions {
  rate?: number;
  pitch?: number;
  volume?: number;
  voiceURI?: string;
  lang?: string;
  preferredGender?: "wanita" | "pria";
  emotion?: VoiceEmotion;
  voiceDirection?: string;
  onStart?: () => void;
  onBoundary?: (charIndex: number, charLength: number) => void;
  onEnd?: () => void;
  onError?: (reason: string) => void;
}

export function clampTtsRate(rate: number): number {
  if (!Number.isFinite(rate)) {
    return TTS_DEFAULT_RATE;
  }
  const clamped = Math.max(TTS_MIN_RATE, Math.min(TTS_MAX_RATE, rate));
  return Number(clamped.toFixed(2));
}

export function isTtsSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.speechSynthesis !== "undefined" &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

function getRawVoices(): SpeechSynthesisVoice[] {
  if (!isTtsSupported()) {
    return [];
  }
  try {
    return window.speechSynthesis.getVoices() ?? [];
  } catch {
    return [];
  }
}

export function isIndonesianVoice(
  voice: Pick<SpeechSynthesisVoice, "lang" | "name">,
): boolean {
  const lang = voice.lang.toLowerCase();
  const name = voice.name.toLowerCase();
  return (
    lang === "id-id" ||
    lang.startsWith("id-") ||
    lang === "id" ||
    name.includes("indonesia") ||
    name.includes("bahasa")
  );
}

function matchesVoiceGenderHint(
  voice: Pick<SpeechSynthesisVoice, "name">,
  preferredGender?: "wanita" | "pria",
): boolean {
  if (!preferredGender) {
    return false;
  }
  const name = voice.name.toLowerCase();
  if (preferredGender === "pria") {
    return /\b(ardi|andika|male|pria|man|david|daniel|mark|adam)\b/i.test(name);
  }
  return /\b(gadis|damayanti|female|wanita|woman|siti|sarah|zira)\b/i.test(name);
}

export function pickPreferredIndonesianVoice(
  voices: readonly SpeechSynthesisVoice[] = getRawVoices(),
  preferredGender?: "wanita" | "pria",
): SpeechSynthesisVoice | null {
  if (voices.length === 0) {
    return null;
  }

  // 1. Prioritas tertinggi: lang persis id-ID (diutamakan cocok gender, lalu Google / Microsoft / Natural)
  const exactId = voices.filter(
    (voice) => voice.lang.toLowerCase() === "id-id",
  );
  if (exactId.length > 0) {
    if (preferredGender) {
      const genderMatched = exactId.find((voice) =>
        matchesVoiceGenderHint(voice, preferredGender),
      );
      if (genderMatched) {
        return genderMatched;
      }
    }
    const natural = exactId.find((voice) =>
      /google|natural|microsoft|gadis|ardi/i.test(voice.name),
    );
    return natural ?? exactId[0];
  }

  // 2. Fallback: lang diawali id atau nama mengandung Indonesia
  const indonesianList = voices.filter((voice) => isIndonesianVoice(voice));
  if (indonesianList.length > 0) {
    if (preferredGender) {
      const genderMatched = indonesianList.find((voice) =>
        matchesVoiceGenderHint(voice, preferredGender),
      );
      if (genderMatched) {
        return genderMatched;
      }
    }
    return indonesianList[0];
  }

  // 3. Fallback umum: suara default browser atau suara pertama
  return voices.find((voice) => voice.default) ?? voices[0] ?? null;
}

export function listTtsVoices(): TtsVoiceOption[] {
  const raw = getRawVoices();
  const mapped: TtsVoiceOption[] = raw.map((voice) => ({
    voiceURI: voice.voiceURI,
    name: voice.name,
    lang: voice.lang,
    isIndonesian: isIndonesianVoice(voice),
    isDefault: voice.default,
  }));

  mapped.sort((a, b) => {
    if (a.isIndonesian !== b.isIndonesian) {
      return a.isIndonesian ? -1 : 1;
    }
    if (a.isDefault !== b.isDefault) {
      return a.isDefault ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  return mapped;
}

export function subscribeTtsVoices(listener: () => void): () => void {
  if (!isTtsSupported()) {
    return () => {};
  }

  const synth = window.speechSynthesis;
  const handler = () => {
    listener();
  };

  if (typeof synth.addEventListener === "function") {
    synth.addEventListener("voiceschanged", handler);
    return () => {
      synth.removeEventListener("voiceschanged", handler);
    };
  }

  const previous = synth.onvoiceschanged;
  synth.onvoiceschanged = handler;
  return () => {
    if (synth.onvoiceschanged === handler) {
      synth.onvoiceschanged = previous ?? null;
    }
  };
}

export function stopSpeaking(): void {
  if (!isTtsSupported()) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Abaikan jika speechSynthesis tidak aktif.
  }
}

export function isSpeaking(): boolean {
  if (!isTtsSupported()) {
    return false;
  }
  try {
    return window.speechSynthesis.speaking;
  } catch {
    return false;
  }
}

export function speakText(
  text: string,
  options: SpeakTextOptions = {},
): boolean {
  if (!isTtsSupported()) {
    options.onError?.("Web Speech API (TTS) tidak didukung pada browser ini.");
    return false;
  }

  const cleanText = text.trim();
  if (!cleanText) {
    options.onError?.("Teks narasi kosong.");
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const spokenText = normalizeIndonesianTtsPronunciation(cleanText);
    const utterance = new SpeechSynthesisUtterance(spokenText);
    const voices = getRawVoices();

    const chosenVoice = options.voiceURI
      ? (voices.find((voice) => voice.voiceURI === options.voiceURI) ??
        pickPreferredIndonesianVoice(voices, options.preferredGender))
      : pickPreferredIndonesianVoice(voices, options.preferredGender);

    if (chosenVoice) {
      utterance.voice = chosenVoice;
      utterance.lang = chosenVoice.lang || options.lang || "id-ID";
    } else {
      utterance.lang = options.lang ?? "id-ID";
    }

    const prosody = resolveWebSpeechProsody({
      baseRate: clampTtsRate(options.rate ?? TTS_DEFAULT_RATE),
      basePitch: options.pitch ?? 1.0,
      emotion: options.emotion,
      voiceDirection: options.voiceDirection,
    });
    utterance.rate = prosody.rate;
    utterance.pitch = prosody.pitch;
    utterance.volume = options.volume ?? 1.0;

    utterance.onstart = () => {
      options.onStart?.();
    };
    utterance.onboundary = (event) => {
      if (typeof event.charIndex === "number" && Number.isFinite(event.charIndex)) {
        options.onBoundary?.(event.charIndex, event.charLength ?? 0);
      }
    };
    utterance.onend = () => {
      options.onEnd?.();
    };
    utterance.onerror = (event) => {
      // "canceled" / "interrupted" terjadi normal saat stopSpeaking() dipanggil.
      if (event.error === "canceled" || event.error === "interrupted") {
        options.onEnd?.();
        return;
      }
      options.onError?.(`Gagal memutar suara (${event.error || "error"}).`);
    };

    synth.speak(utterance);
    return true;
  } catch (error) {
    options.onError?.(
      error instanceof Error
        ? error.message
        : "Gagal menjalankan Web Speech API.",
    );
    return false;
  }
}
