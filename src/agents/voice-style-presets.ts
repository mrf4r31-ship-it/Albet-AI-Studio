import type { BgmPresetId } from "./cinematic-types.ts";
import type { GeminiStorageLike } from "./gemini-client.ts";

export type SlangStyleId =
  | "tongkrongan_cerdas"
  | "sarkas_halus"
  | "storyteller_malam"
  | "bestie_analogi"
  | "formal_netral";

export interface SlangStylePreset {
  id: SlangStyleId;
  label: string;
  shortLabel: string;
  tagline: string;
  recommendedBgm: BgmPresetId;
  recommendedBgmLabel: string;
  signatureHookPrefix: string;
  signatureBridging: string;
  signatureCta: string;
  sampleLine: string;
  promptInstruction: string;
}

export const SLANG_STYLE_PRESETS: readonly SlangStylePreset[] = [
  {
    id: "tongkrongan_cerdas",
    label: "Tongkrongan Cerdas (Default · Ciri Khas)",
    shortLabel: "Tongkrongan Cerdas",
    tagline: "Santai berisi ala deep-talk warkop, pas dengan suara Ardi & Anime 2D.",
    recommendedBgm: "lofi_vinyl",
    recommendedBgmLabel: "Lo-Fi Vinyl Hangat",
    signatureHookPrefix: "Bentar, tahan dulu...",
    signatureBridging: "Plot twist-nya, biang keroknya bukan di situ...",
    signatureCta:
      "Kalau kamu sendiri tim yang mana? Tim langsung praktik atau tim mikir dulu? Tulis di komentar ya!",
    sampleLine:
      "Bentar... pernah nggak sih udah kerja keras tiap hari tapi hasilnya gitu-gitu aja? Jujur aja, biang keroknya sering bukan di usahamu...",
    promptInstruction:
      "GAYA BAHASA CIRI KHAS 'TONGKRONGAN CERDAS' (WAJIB): Gunakan bahasa lisan gaul Indonesia yang akrab, santai tapi cerdas seperti obrolan teman pintar di kafe/warkop (pakai 'aku/kamu' atau 'kita'). Sisipkan diksi ciri khas secara natural seperti 'Bentar, tahan dulu...', 'Jujur aja...', 'Biang keroknya...', 'Plot twist-nya...', 'Simpel tapi ngena', 'Bukan kaleng-kaleng'. Gunakan kalimat pendek ritmis dengan jeda natural (...) yang enak dibacakan suara pria Ardi. Hindari bahasa kaku buku teks, tutup dengan CTA poling 2 kubu di komentar.",
  },
  {
    id: "sarkas_halus",
    label: "Sarkas Halus (Tampar Lembut)",
    shortLabel: "Sarkas Halus",
    tagline: "Menyentil realita kebiasaan sehari-hari biar penonton langsung ngerasa 'kok gue banget'.",
    recommendedBgm: "tech_pulse",
    recommendedBgmLabel: "Tech Pulse Modern",
    signatureHookPrefix: "Ngaku deh...",
    signatureBridging: "Klasik banget, kan? Fix, ini jebakan yang bikin boncos...",
    signatureCta:
      "Jujur di komentar: kamu masih sering kejebak di poin nomor berapa nih?",
    sampleLine:
      "Ngaku deh... kemarin baru janji mau berubah, ujung-ujungnya balik lagi ke kebiasaan lama. Klasik banget, kan?",
    promptInstruction:
      "GAYA BAHASA CIRI KHAS 'SARKAS HALUS / TAMPAR LEMBUT' (WAJIB): Gunakan gaya lisan gaul Indonesia yang jenaka, tajam, menyentil realita tanpa menghina (relatable). Pakai diksi khas seperti 'Ngaku deh...', 'Klasik banget, kan?', 'Katanya mau..., tapi...', 'Auto nyesel', 'Fix, ini jebakan', 'Realitanya nggak seindah itu'. Ritme punchy, kalimat singkat, langsung kena ke masalah penonton, tutup dengan CTA pengakuan jujur di komentar.",
  },
  {
    id: "storyteller_malam",
    label: "Storyteller Penasaran (Nongkrong Malam)",
    shortLabel: "Storyteller Malam",
    tagline: "Hangat, mengalir, penuh rasa penasaran untuk cerita, sejarah & bedah kasus.",
    recommendedBgm: "cinematic_ambient",
    recommendedBgmLabel: "Cinematic Ambient",
    signatureHookPrefix: "Bayangin deh...",
    signatureBridging: "Usut punya usut, di sinilah bagian yang jarang orang tahu...",
    signatureCta:
      "Menurut kamu, bagian mana yang paling bikin nggak nyangka? Cerita di komentar ya.",
    sampleLine:
      "Bayangin deh... satu keputusan sepele waktu itu ternyata ngubah hidup banyak orang. Usut punya usut, ceritanya nggak sesederhana itu...",
    promptInstruction:
      "GAYA BAHASA CIRI KHAS 'STORYTELLER PENASARAN' (WAJIB): Gunakan gaya bertutur akrab, hangat, dan memancing rasa ingin tahu seperti teman yang bercerita di malam hari. Sisipkan frasa khas seperti 'Bayangin deh...', 'Eh, tunggu dulu...', 'Usut punya usut...', 'Nah, di sinilah anehnya...', 'Nggak nyangka banget...'. Beri jeda dramatis (...) sebelum fakta kunci agar terdengar sinematik saat dibacakan suara Ardi.",
  },
  {
    id: "bestie_analogi",
    label: "Bestie Ceplas-Ceplos + Analogi Receh",
    shortLabel: "Bestie Analogi",
    tagline: "Ringan, ekspresif, pakai perumpamaan harian lucu — cocok dengan Maskot Chibi.",
    recommendedBgm: "playful_acoustic",
    recommendedBgmLabel: "Playful Acoustic",
    signatureHookPrefix: "Gampangnya gini...",
    signatureBridging: "Ibarat HP kebuka 40 tab, otak langsung auto nge-lag...",
    signatureCta:
      "Gas praktik hari ini! Kamu tim yang mana nih? Drop di komentar!",
    sampleLine:
      "Gampangnya gini: otak kita itu kayak HP yang kebuka 40 tab sekaligus—belum juga mulai, baterainya udah sekarat!",
    promptInstruction:
      "GAYA BAHASA CIRI KHAS 'BESTIE CEPLAS-CEPLOS + ANALOGI RECEH' (WAJIB): Jelaskan konsep rumit dengan bahasa gaul super ringan, ekspresif, dan analogi keseharian Indonesia yang lucu & langsung nyantol. Sisipkan diksi seperti 'Gampangnya gini...', 'Ibarat...', 'Auto nge-lag', 'Jangan salah kaprah dulu', 'Gas praktik!'. Cocok dengan energi Maskot Chibi yang ramah, tutup dengan CTA santai interaktif.",
  },
  {
    id: "formal_netral",
    label: "Netral / Profesional (Tanpa Gaul)",
    shortLabel: "Netral Rapi",
    tagline: "Bahasa Indonesia modern yang lugas, bersih, dan profesional tanpa bahasa gaul.",
    recommendedBgm: "lofi_vinyl",
    recommendedBgmLabel: "Lo-Fi Vinyl Hangat",
    signatureHookPrefix: "Perhatikan satu hal penting ini:",
    signatureBridging: "Namun di sinilah tantangan utamanya muncul...",
    signatureCta:
      "Bagian mana yang paling relevan untuk Anda terapkan minggu ini? Tulis di komentar.",
    sampleLine:
      "Perhatikan satu hal penting ini: sebagian besar hambatan muncul bukan karena kurang usaha, melainkan arah yang belum terukur.",
    promptInstruction:
      "GAYA BAHASA 'NETRAL PROFESIONAL': Gunakan Bahasa Indonesia modern yang jelas, hangat, komunikatif, dan terstruktur tanpa slang/bahasa gaul berlebihan, namun tetap lisan natural (hindari klise kaku seperti 'di era digital saat ini' atau 'pada kesempatan kali ini').",
  },
] as const;

export const DEFAULT_SLANG_STYLE_ID: SlangStyleId = "tongkrongan_cerdas";
export const PREFERRED_SLANG_STYLE_STORAGE_KEY =
  "albet_ai_studio_preferred_slang_style";
export const PREFERRED_BGM_PRESET_STORAGE_KEY =
  "albet_ai_studio_preferred_bgm_preset";

const slangListeners = new Set<() => void>();
const bgmListeners = new Set<() => void>();

export function subscribePreferredSlangStyle(listener: () => void): () => void {
  slangListeners.add(listener);
  return () => {
    slangListeners.delete(listener);
  };
}

export function subscribePreferredBgmPreset(listener: () => void): () => void {
  bgmListeners.add(listener);
  return () => {
    bgmListeners.delete(listener);
  };
}

function resolveStorage(
  storage?: GeminiStorageLike | null,
): GeminiStorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      const target = globalThis.localStorage;
      if (
        target &&
        typeof target.getItem === "function" &&
        typeof target.setItem === "function" &&
        typeof target.removeItem === "function"
      ) {
        return target;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function isValidSlangStyleId(value: unknown): value is SlangStyleId {
  return (
    value === "tongkrongan_cerdas" ||
    value === "sarkas_halus" ||
    value === "storyteller_malam" ||
    value === "bestie_analogi" ||
    value === "formal_netral"
  );
}

const VALID_BGM_SET = new Set<string>([
  "none",
  "lofi_vinyl",
  "cinematic_ambient",
  "tech_pulse",
  "tense_minimal",
  "playful_acoustic",
  "epic_orchestral",
]);

export function getSlangStylePreset(
  id?: SlangStyleId | string | null,
): SlangStylePreset {
  return (
    SLANG_STYLE_PRESETS.find((item) => item.id === id) ?? SLANG_STYLE_PRESETS[0]
  );
}

export function getPreferredSlangStyle(
  storage?: GeminiStorageLike | null,
): SlangStyleId {
  const target = resolveStorage(storage);
  if (!target) {
    return DEFAULT_SLANG_STYLE_ID;
  }
  try {
    const raw = target.getItem(PREFERRED_SLANG_STYLE_STORAGE_KEY);
    return isValidSlangStyleId(raw) ? raw : DEFAULT_SLANG_STYLE_ID;
  } catch {
    return DEFAULT_SLANG_STYLE_ID;
  }
}

export function savePreferredSlangStyle(
  styleId: SlangStyleId,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target || !isValidSlangStyleId(styleId)) {
    return false;
  }
  try {
    target.setItem(PREFERRED_SLANG_STYLE_STORAGE_KEY, styleId);
    for (const listener of slangListeners) {
      listener();
    }
    return true;
  } catch {
    return false;
  }
}

export function getPreferredBgmPreset(
  storage?: GeminiStorageLike | null,
): BgmPresetId {
  const target = resolveStorage(storage);
  if (!target) {
    return getSlangStylePreset(DEFAULT_SLANG_STYLE_ID).recommendedBgm;
  }
  try {
    const raw = target.getItem(PREFERRED_BGM_PRESET_STORAGE_KEY);
    if (raw && VALID_BGM_SET.has(raw)) {
      return raw as BgmPresetId;
    }
  } catch {
    // fallback ke rekomendasi style aktif
  }
  return getSlangStylePreset(getPreferredSlangStyle(target)).recommendedBgm;
}

export function savePreferredBgmPreset(
  bgmPreset: BgmPresetId,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target || !VALID_BGM_SET.has(bgmPreset)) {
    return false;
  }
  try {
    target.setItem(PREFERRED_BGM_PRESET_STORAGE_KEY, bgmPreset);
    for (const listener of bgmListeners) {
      listener();
    }
    return true;
  } catch {
    return false;
  }
}
