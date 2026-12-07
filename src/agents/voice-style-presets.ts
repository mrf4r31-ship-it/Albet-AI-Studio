import type { BgmPresetId } from "./cinematic-types.ts";
import type { GeminiStorageLike } from "./gemini-client.ts";

export type SlangStyleId =
  | "sehari_hari"
  | "santai_hangat"
  | "tongkrongan_cerdas"
  | "sarkas_halus"
  | "storyteller_malam"
  | "bestie_analogi"
  | "formal_netral";

export interface SlangStyleTtsProsody {
  rateDeltaPercent: number;
  pitchHzDelta: number;
  breakBiasMs: number;
  voiceDirectionHint: string;
}

export interface SlangStylePreset {
  id: SlangStyleId;
  label: string;
  shortLabel: string;
  tagline: string;
  recommendedTone: "edukatif" | "storytelling" | "santai" | "profesional" | "energik";
  recommendedBgm: BgmPresetId;
  recommendedBgmLabel: string;
  signatureHookPrefix: string;
  signatureBridging: string;
  signatureCta: string;
  sampleLine: string;
  promptInstruction: string;
  ttsProsody: SlangStyleTtsProsody;
}

export const SLANG_STYLE_PRESETS: readonly SlangStylePreset[] = [
  {
    id: "tongkrongan_cerdas",
    label: "Gaul · Tongkrongan Cerdas (Default · Ciri Khas)",
    shortLabel: "Gaul · Tongkrongan",
    tagline: "Bahasa gaul cerdas ala obrolan kafe/warkop, anti-kaku & pas dengan suara Ardi.",
    recommendedTone: "santai",
    recommendedBgm: "lofi_vinyl",
    recommendedBgmLabel: "Lo-Fi Vinyl Hangat",
    signatureHookPrefix: "Bentar, tahan dulu...",
    signatureBridging: "Plot twist-nya, biang keroknya bukan di situ...",
    signatureCta:
      "Kalau kamu sendiri tim yang mana? Tim langsung praktik atau tim mikir dulu? Tulis di komentar ya!",
    sampleLine:
      "Bentar... udah kerja keras tiap hari tapi hasilnya gitu-gitu aja? Jujur aja, biang keroknya sering bukan di usahamu, tapi di bocor halus harian.",
    promptInstruction:
      "GAYA BAHASA GAUL ANTI-AI 'TONGKRONGAN CERDAS' (WAJIB): Gunakan bahasa lisan gaul Indonesia yang akrab, cerdas, dan terasa hidup seperti obrolan teman pintar di warkop (pakai 'aku/kamu' atau 'kita'). Pakai bentuk lisan alami (nggak, udah, banget, gimana, bikin, doang), frasa khas ('Jujur aja...', 'Biang keroknya...', 'Plot twist-nya...'), dan maksimal 1-2 slang hidup per 2 kalimat (relate, bocor halus, auto, zonk, red flag, fomo, gas) agar tidak terkesan AI sok gaul. Campur kalimat pendek (3-6 kata) dengan kalimat sedang, sisipkan reaksi spontan ('Parah sih.', 'Kedengeran sepele, kan?'). DILARANG KERAS memakai pola 'bukan hanya... tapi juga...', 'di era digital', atau daftar 3 sifat paralel. Tutup dengan CTA poling 2 kubu di komentar.",
    ttsProsody: {
      rateDeltaPercent: 3,
      pitchHzDelta: 1,
      breakBiasMs: -15,
      voiceDirectionHint: "santai, ekspresif, ritmis seperti obrolan teman pintar",
    },
  },
  {
    id: "sehari_hari",
    label: "Sehari-hari · Ngobrol Natural (Anti-AI)",
    shortLabel: "Sehari-hari",
    tagline: "Bahasa obrolan harian yang jujur, konkret pakai nominal/situasi nyata, bebas kaku.",
    recommendedTone: "edukatif",
    recommendedBgm: "lofi_vinyl",
    recommendedBgmLabel: "Lo-Fi Vinyl Hangat",
    signatureHookPrefix: "Coba cek deh...",
    signatureBridging: "Masalahnya, hal kecil ini sering lewat tanpa kerasa...",
    signatureCta:
      "Kalau di kamu sendiri, bagian mana yang paling sering kejadian? Tulis di komentar ya.",
    sampleLine:
      "Tanggal 10 gaji udah tinggal separuh, padahal rasanya nggak beli barang mahal. Biang keroknya sering jajan kecil yang lewat gitu aja.",
    promptInstruction:
      "GAYA BAHASA SEHARI-HARI ANTI-AI (WAJIB): Gunakan bahasa obrolan Indonesia yang wajar, akrab, dan apa adanya (pakai 'kamu/kita', hindari 'Anda'). Campur panjang kalimat secara alami (3-6 kata lalu 10-14 kata). Sisipkan partikel lisan seperlunya (sih, kok, tuh, kan, lho, nah — maks 1-2 per paragraf). Langsung sebut situasi harian & angka konkret (mis. 'tanggal 10 saldo tinggal Rp300 ribu', 'baru buka HP 15 menit'). DILARANG memakai basa-basi pembuka, pola 'bukan sekadar... melainkan...', atau kalimat motivasi klise.",
    ttsProsody: {
      rateDeltaPercent: 0,
      pitchHzDelta: 0,
      breakBiasMs: 0,
      voiceDirectionHint: "hangat, mengalir natural seperti mengobrol sehari-hari",
    },
  },
  {
    id: "santai_hangat",
    label: "Santai & Hangat · Storytelling Ghibli (Anti-AI)",
    shortLabel: "Santai Hangat",
    tagline: "Tenang, reflektif, tidak menggurui, dengan jeda napas hangat — ideal untuk Anime Ghibli.",
    recommendedTone: "storytelling",
    recommendedBgm: "cinematic_ambient",
    recommendedBgmLabel: "Cinematic Ambient",
    signatureHookPrefix: "Kadang kita lupa...",
    signatureBridging: "Pelan-pelan, dari situ baru kelihatan polanya...",
    signatureCta:
      "Coba luangkan 10 menit malam ini. Hal kecil apa yang ingin kamu benahi duluan? Cerita di komentar.",
    sampleLine:
      "Kadang capeknya kita itu dateng sebelum kerjaan dimulai. Baru buka mata, tangan refleks cek HP, dan kepala langsung ramai.",
    promptInstruction:
      "GAYA BAHASA SANTAI HANGAT ANTI-AI (WAJIB): Tulis narasi tenang, jujur, hangat, dan tidak menggurui seperti cerita sore hari di film Studio Ghibli. Pakai transisi organik ('Masalahnya...', 'Kalau dipikir-pikir...', 'Pelan-pelan...') dan hindari urutan kaku ('Pertama... Kedua... Ketiga...'). Gambarkan momen konkret sehari-hari dengan jeda napas alami (...). DILARANG memakai klise AI, antitesis 'bukan hanya... tapi...', atau nada menjual/heboh berlebihan.",
    ttsProsody: {
      rateDeltaPercent: -4,
      pitchHzDelta: -1,
      breakBiasMs: 45,
      voiceDirectionHint: "pelan, tenang, hangat, lembut dengan jeda napas alami",
    },
  },
  {
    id: "sarkas_halus",
    label: "Gaul · Sarkas Halus (Tampar Lembut)",
    shortLabel: "Sarkas Halus",
    tagline: "Menyentil realita kebiasaan sehari-hari biar penonton langsung ngerasa 'kok gue banget'.",
    recommendedTone: "energik",
    recommendedBgm: "tech_pulse",
    recommendedBgmLabel: "Tech Pulse Modern",
    signatureHookPrefix: "Ngaku deh...",
    signatureBridging: "Klasik banget, kan? Fix, ini jebakan yang bikin boncos...",
    signatureCta:
      "Jujur di komentar: kamu masih sering kejebak di poin nomor berapa nih?",
    sampleLine:
      "Kelihatannya rajin banget kerja 10 jam sehari. Padahal setengahnya cuma habis buat bolak-balik cek notif doang. Capek dapet, hasil zonk.",
    promptInstruction:
      "GAYA BAHASA GAUL ANTI-AI 'SARKAS HALUS' (WAJIB): Gunakan bahasa lisan gaul Indonesia yang jenaka, tajam, dan menyentil realita kebiasaan harian tanpa menghina. Pakai frasa pendek punchy ('Ngaku deh...', 'Klasik banget, kan?', 'Capek dapet, hasil zonk', 'Fiks, ini jebakan'). Berani ambil sikap jelas, dilarang normatif netral atau memakai klise AI ('bukan hanya... tapi...'). Tutup dengan CTA pengakuan jujur di komentar.",
    ttsProsody: {
      rateDeltaPercent: 4,
      pitchHzDelta: 2,
      breakBiasMs: -20,
      voiceDirectionHint: "lincah, ekspresif, sedikit menyentil tajam dengan jeda punchline",
    },
  },
  {
    id: "storyteller_malam",
    label: "Santai · Storyteller Penasaran (Nongkrong Malam)",
    shortLabel: "Storyteller Malam",
    tagline: "Hangat, mengalir, penuh rasa penasaran untuk cerita, sejarah & bedah kasus.",
    recommendedTone: "storytelling",
    recommendedBgm: "cinematic_ambient",
    recommendedBgmLabel: "Cinematic Ambient",
    signatureHookPrefix: "Bayangin deh...",
    signatureBridging: "Usut punya usut, di sinilah bagian yang jarang orang tahu...",
    signatureCta:
      "Menurut kamu, bagian mana yang paling bikin nggak nyangka? Cerita di komentar ya.",
    sampleLine:
      "Bayangin deh... satu keputusan sepele waktu itu ternyata ngubah hidup banyak orang. Usut punya usut, ceritanya nggak sesederhana itu...",
    promptInstruction:
      "GAYA BAHASA SANTAI ANTI-AI 'STORYTELLER PENASARAN' (WAJIB): Gunakan gaya bertutur akrab, hangat, dan memancing rasa ingin tahu seperti teman bercerita di malam hari. Sisipkan frasa khas ('Bayangin deh...', 'Eh, tunggu dulu...', 'Usut punya usut...', 'Nah, di sinilah anehnya...'). Beri jeda dramatis (...) sebelum fakta kunci agar terdengar sinematik saat dibacakan suara Ardi. Mulai dari tengah cerita, dilarang pembuka klise AI.",
    ttsProsody: {
      rateDeltaPercent: -5,
      pitchHzDelta: -2,
      breakBiasMs: 55,
      voiceDirectionHint: "pelan, hangat, dramatis, penuh jeda penasaran",
    },
  },
  {
    id: "bestie_analogi",
    label: "Gaul · Bestie Ceplas-Ceplos + Analogi Receh",
    shortLabel: "Bestie Analogi",
    tagline: "Ringan, ekspresif, pakai perumpamaan harian lucu — cocok dengan Maskot Chibi.",
    recommendedTone: "energik",
    recommendedBgm: "playful_acoustic",
    recommendedBgmLabel: "Playful Acoustic",
    signatureHookPrefix: "Gampangnya gini...",
    signatureBridging: "Ibarat HP kebuka 40 tab, otak langsung auto nge-lag...",
    signatureCta:
      "Gas praktik hari ini! Kamu tim yang mana nih? Drop di komentar!",
    sampleLine:
      "Gampangnya gini: otak kita itu kayak HP yang kebuka 40 tab sekaligus—belum juga mulai, baterainya udah sekarat!",
    promptInstruction:
      "GAYA BAHASA GAUL ANTI-AI 'BESTIE ANALOGI' (WAJIB): Jelaskan konsep rumit dengan bahasa gaul ringan, ekspresif, dan perumpamaan keseharian Indonesia yang langsung nyantol ('Gampangnya gini...', 'Ibarat...', 'Auto nge-lag', 'Gas praktik!'). Batasi slang secukupnya agar tetap natural dan tidak lebay. Cocok dengan energi Maskot Chibi, tutup dengan CTA santai interaktif.",
    ttsProsody: {
      rateDeltaPercent: 5,
      pitchHzDelta: 3,
      breakBiasMs: -25,
      voiceDirectionHint: "ceria, antusias, lincah, ekspresif ramah",
    },
  },
  {
    id: "formal_netral",
    label: "Formal · Tajam & Manusiawi (Anti-AI)",
    shortLabel: "Formal Tajam",
    tagline: "Bahasa Indonesia baku yang aktif, hemat kata, berbasis data, tanpa kalimat kaku AI.",
    recommendedTone: "profesional",
    recommendedBgm: "lofi_vinyl",
    recommendedBgmLabel: "Lo-Fi Vinyl Hangat",
    signatureHookPrefix: "Data terbaru menunjukkan satu pola penting:",
    signatureBridging: "Dampaknya langsung terlihat pada hasil harian:",
    signatureCta:
      "Langkah mana yang paling relevan untuk Anda terapkan minggu ini? Tulis di komentar.",
    sampleLine:
      "Data 2025 menunjukkan 62% pekerja muda kehilangan fokus setiap 11 menit akibat notifikasi. Dampaknya jelas: jam kerja bertambah, tetapi kualitas keputusan menurun.",
    promptInstruction:
      "GAYA BAHASA FORMAL ANTI-AI (WAJIB): Gunakan Bahasa Indonesia baku yang tegas, aktif, hemat kata, dan berbasis angka/fakta nyata (contoh: 'naik 18% dalam enam bulan'). Hindari kalimat pasif berbelit dan DILARANG KERAS memakai kata terjemahan kaku AI ('menavigasi tantangan', 'mengakselerasi transformasi', 'sangat signifikan', 'bukan hanya... melainkan...', 'di era digital saat ini'). Tutup dengan konsekuensi logis atau langkah terukur.",
    ttsProsody: {
      rateDeltaPercent: -2,
      pitchHzDelta: -2,
      breakBiasMs: 25,
      voiceDirectionHint: "tegas, mantap, lugas, berwibawa dengan artikulasi jelas",
    },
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
    value === "sehari_hari" ||
    value === "santai_hangat" ||
    value === "tongkrongan_cerdas" ||
    value === "sarkas_halus" ||
    value === "storyteller_malam" ||
    value === "bestie_analogi" ||
    value === "formal_netral"
  );
}

/**
 * Menggabungkan arahan prosody suara bawaan gaya bahasa dengan arahan suara khusus per scene
 * agar intonasi & ritme Voice Over otomatis sinkron dengan gaya bahasa naskah.
 */
export function resolveStyleSyncedVoiceDirection(
  slangStyleId?: SlangStyleId | string | null,
  sceneVoiceDirection?: string,
): string | undefined {
  const custom = (sceneVoiceDirection ?? "").replace(/\s+/g, " ").trim();
  if (!slangStyleId || !isValidSlangStyleId(slangStyleId)) {
    return custom || undefined;
  }
  const styleHint = getSlangStylePreset(slangStyleId).ttsProsody.voiceDirectionHint;
  if (!custom) {
    return styleHint;
  }
  return `${custom}; ${styleHint}`.slice(0, 200);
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
