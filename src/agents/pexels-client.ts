import type { TaskError } from "./agent-types.ts";
import type { ContentPresetId } from "./content-presets.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import type {
  SceneVisualMedia,
  ScriptScene,
} from "./workers/scriptwriter.worker.ts";

export const PEXELS_API_KEY_STORAGE_KEY = "albet_ai_studio_pexels_api_key";
export const PEXELS_VIDEOS_SEARCH_URL = "https://api.pexels.com/videos/search";
export const PEXELS_PHOTOS_SEARCH_URL = "https://api.pexels.com/v1/search";

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_PER_PAGE = 5;

export type PexelsOrientation = "portrait" | "landscape";
export type PexelsMediaKind = "video" | "image";

export interface PexelsStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type PexelsKeyListener = () => void;

export interface PexelsMediaItem {
  id: number;
  kind: PexelsMediaKind;
  url: string;
  previewImageUrl: string;
  width: number;
  height: number;
  durationSeconds?: number;
  orientation: PexelsOrientation;
  photographer: string;
  pexelsUrl: string;
  query: string;
}

export interface PexelsSearchOptions {
  apiKey?: string;
  orientation?: PexelsOrientation;
  prefer?: "video" | "image" | "auto";
  perPage?: number;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  storage?: PexelsStorageLike | null;
}

const keyListeners = new Set<PexelsKeyListener>();

function emitKeyChange(): void {
  for (const listener of keyListeners) {
    listener();
  }
}

export function subscribePexelsApiKey(listener: PexelsKeyListener): () => void {
  keyListeners.add(listener);
  return () => {
    keyListeners.delete(listener);
  };
}

function getDefaultPexelsStorage(): PexelsStorageLike | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      const storage = globalThis.localStorage;
      if (
        storage &&
        typeof storage.getItem === "function" &&
        typeof storage.setItem === "function" &&
        typeof storage.removeItem === "function"
      ) {
        return storage;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function resolvePexelsStorage(
  storage?: PexelsStorageLike | null,
): PexelsStorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  return getDefaultPexelsStorage();
}

export function getPexelsApiKey(
  storage?: PexelsStorageLike | null,
): string | null {
  const target = resolvePexelsStorage(storage);
  if (!target) {
    return null;
  }
  try {
    const raw = target.getItem(PEXELS_API_KEY_STORAGE_KEY);
    if (typeof raw !== "string") {
      return null;
    }
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function setPexelsApiKey(
  apiKey: string,
  storage?: PexelsStorageLike | null,
): boolean {
  const target = resolvePexelsStorage(storage);
  if (!target) {
    return false;
  }
  const trimmed = apiKey.trim();
  try {
    if (trimmed.length === 0) {
      target.removeItem(PEXELS_API_KEY_STORAGE_KEY);
    } else {
      target.setItem(PEXELS_API_KEY_STORAGE_KEY, trimmed);
    }
    emitKeyChange();
    return true;
  } catch {
    return false;
  }
}

export function clearPexelsApiKey(storage?: PexelsStorageLike | null): void {
  const target = resolvePexelsStorage(storage);
  if (!target) {
    return;
  }
  try {
    target.removeItem(PEXELS_API_KEY_STORAGE_KEY);
    emitKeyChange();
  } catch {
    // Abaikan jika storage tidak dapat diakses.
  }
}

export function hasPexelsApiKey(storage?: PexelsStorageLike | null): boolean {
  return getPexelsApiKey(storage) !== null;
}

export function resolvePexelsOrientationForDuration(
  durationSeconds: number,
): PexelsOrientation {
  return durationSeconds >= 180 ? "landscape" : "portrait";
}

export class PexelsClientError extends Error {
  readonly taskError: TaskError;

  constructor(taskError: TaskError) {
    super(taskError.message);
    this.name = "PexelsClientError";
    this.taskError = taskError;
  }
}

const SENSITIVE_PATTERN =
  /\b(AIza[0-9A-Za-z_-]{10,}|sk-[a-zA-Z0-9_-]{8,}|Bearer\s+[a-zA-Z0-9._-]+)\b/g;

function sanitizeErrorText(text: string, apiKey?: string): string {
  let clean = text.replace(SENSITIVE_PATTERN, "[REDACTED]");
  if (apiKey && apiKey.length >= 6) {
    clean = clean.split(apiKey).join("[REDACTED]");
  }
  return clean;
}

export function toPexelsTaskError(error: unknown, apiKey?: string): TaskError {
  if (error instanceof PexelsClientError) {
    return {
      ...error.taskError,
      message: sanitizeErrorText(error.taskError.message, apiKey),
    };
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return {
        code: "PEXELS_TIMEOUT",
        message:
          "Permintaan ke Pexels API melebihi batas waktu. Coba ulangi beberapa saat lagi.",
        retryable: true,
      };
    }
    return {
      code: "PEXELS_NETWORK_ERROR",
      message: sanitizeErrorText(
        `Gagal terhubung ke Pexels API: ${error.message || "gangguan jaringan"}.`,
        apiKey,
      ),
      retryable: true,
    };
  }
  return {
    code: "PEXELS_UNKNOWN_ERROR",
    message: "Terjadi kesalahan tidak terduga saat mencari B-Roll di Pexels.",
    retryable: true,
  };
}

const ID_TO_EN_VISUAL_MAP: Readonly<Record<string, string>> = {
  // Kerja, bisnis, produktivitas, keuangan
  kantor: "office",
  kerja: "workspace",
  tim: "team",
  bisnis: "business",
  startup: "startup office",
  perusahaan: "corporate office",
  uang: "finance money",
  keuangan: "finance",
  saham: "stock market",
  investasi: "investment",
  profit: "business growth",
  omzet: "business chart",
  cuan: "money business",
  bangkrut: "empty office stress",
  jualan: "retail store",
  belanja: "shopping",
  produk: "product box",
  pemasaran: "marketing meeting",
  strategi: "whiteboard planning",
  produktivitas: "person typing desk",
  produktif: "person typing desk",
  kebiasaan: "morning coffee routine",
  pagi: "morning sunrise",
  rutinitas: "morning coffee routine",
  menabung: "counting coins jar",
  tabungan: "piggy bank coins",
  celengan: "piggy bank coins",
  dompet: "leather wallet cash",
  koin: "stacking coins",
  gaji: "counting money desk",
  hemat: "piggy bank coins",
  utang: "calculator bills desk",
  cicilan: "calculator bills desk",
  // Teknologi, AI, berita, gadget
  teknologi: "technology",
  komputer: "computer",
  laptop: "laptop",
  tablet: "tablet device",
  ponsel: "smartphone",
  hp: "smartphone",
  gadget: "modern gadget",
  aplikasi: "smartphone app",
  website: "web design laptop",
  coding: "coding screen",
  kode: "programming code",
  server: "data center server",
  ai: "artificial intelligence",
  robot: "futuristic robot",
  otomasi: "automation technology",
  automasi: "automation technology",
  digital: "digital screen",
  internet: "network connection",
  wifi: "wifi router laptop",
  vpn: "cybersecurity shield",
  keamanan: "cybersecurity",
  privasi: "privacy lock",
  hacker: "cybersecurity dark screen",
  berita: "news broadcast studio",
  breaking: "breaking news screen",
  update: "tech news",
  viral: "social media smartphone",
  // Edukasi, sains, otak, sejarah
  edukasi: "education",
  belajar: "study desk",
  sekolah: "classroom school",
  kuliah: "university library",
  buku: "books library",
  otak: "brain science",
  fokus: "focused person working",
  pikiran: "thinking person",
  psikologi: "human mind psychology",
  sains: "science laboratory",
  ilmiah: "science microscope",
  langit: "blue sky clouds",
  biru: "blue sky",
  matahari: "sunlight sky",
  cahaya: "light rays",
  bintang: "starry night sky",
  angkasa: "outer space galaxy",
  planet: "planet space",
  alam: "nature landscape",
  hutan: "green forest",
  gunung: "mountain peak",
  laut: "ocean waves",
  hujan: "rain window",
  sejarah: "historic architecture",
  biografi: "vintage library portrait",
  cetak: "vintage printing press",
  mesin: "vintage machine",
  peradaban: "ancient architecture",
  peta: "vintage map",
  klasik: "classical architecture",
  kuno: "ancient ruins",
  // Dongeng, anak, komedi, keseharian
  dongeng: "magical forest fairy tale",
  fabel: "cute forest animals",
  kancil: "deer forest nature",
  hewan: "wild animals nature",
  pelangi: "colorful rainbow sky",
  jembatan: "wooden bridge forest",
  petualangan: "adventure trail nature",
  anak: "happy child reading",
  komedi: "laughing friend",
  lucu: "funny expression",
  kos: "small bedroom apartment",
  kamar: "cozy bedroom",
  dapur: "home kitchen cooking",
  masak: "cooking kitchen",
  mie: "noodles bowl cooking",
  kopi: "coffee cup",
  kuliner: "delicious food",
  makanan: "food table",
  // Horor & misteri
  horor: "dark eerie hallway night",
  misteri: "mysterious foggy forest night",
  seram: "spooky dark shadow",
  teror: "dark corridor shadow",
  ketukan: "wooden door night",
  pintu: "mysterious door hallway",
  hantu: "foggy dark night silhouette",
  bayangan: "dark shadow hallway",
  kabut: "misty fog night",
  malam: "dark night city",
  // Motivasi, olahraga, kesehatan, kreatif
  motivasi: "determined athlete sunrise",
  disiplin: "morning workout running",
  olahraga: "fitness running",
  lari: "runner sunrise",
  kesehatan: "healthy lifestyle",
  tidur: "sleeping bedroom night",
  begadang: "late night desk lamp",
  kota: "city skyline night",
  perjalanan: "travel adventure",
  musik: "music studio headphones",
  suara: "microphone recording studio",
  audio: "audio mixer studio",
  kamera: "camera filmmaking",
  video: "video editing studio",
  studio: "creative studio",
  kreator: "content creator studio",
  konten: "content creator desk",
  desain: "graphic design monitor",
  kreatif: "creative workspace",
  grafik: "analytics chart",
  diagram: "infographic chart",
  data: "data analytics",
  metrik: "dashboard analytics",
  alur: "workflow",
  timeline: "video editing",
  storyboard: "storyboard",
  presentasi: "presentation",
  diskusi: "meeting",
  rapat: "meeting",
  checklist: "checklist",
  perbandingan: "workspace",
  review: "unboxing gadget",
  orang: "people portrait",
  sukses: "celebration trophy",
  waktu: "clock wristwatch",
  jam: "clock night",
  kasur: "bedroom sleeping",
  bantal: "cozy bedroom",
  ngantuk: "tired person desk",
  domisil: "apartment building",
  pelajar: "student reading book",
  mahasiswa: "university student laptop",
  dokter: "doctor hospital",
  obat: "medicine bottle",
  jantung: "running athlete",
  sehat: "fresh healthy food",
  api: "burning fire sparks",
  air: "pouring water glass",
  es: "ice cubes glass",
  listrik: "glowing lightbulb",
  lampu: "lightbulb idea",
  cermin: "person mirror",
  jendela: "rainy window",
  kereta: "moving train",
  pesawat: "airplane clouds",
  roket: "rocket launch space",
  pabrik: "industrial factory",
  uap: "steam engine train",
  koran: "reading newspaper",
  papan: "writing whiteboard",
  spidol: "drawing whiteboard",
  catatan: "writing notebook pen",
  menulis: "hands writing notebook",
  membaca: "person reading book",
  mengetik: "hands typing laptop",
  tiduran: "person lying bed",
  scroll: "person scrolling smartphone",
  notifikasi: "smartphone notification",
  payung: "umbrella rain street",
  jalan: "walking city street",
  tangga: "climbing stairs",
};

const PRESET_FALLBACK_QUERIES: Readonly<Record<ContentPresetId, string>> = {
  stickman_ai: "minimalist whiteboard sketch drawing illustration",
  paper_cutout_explainer: "minimalist paper craft room door desk",
  stickman_lowpoly_story: "traditional wooden market tropical ocean village",
  dongeng_anak: "magical colorful forest fairytale sunrise",
  komedi_storytime: "funny expressive young adult apartment",
  animasi_edukasi: "abstract science geometry infographic",
  horor_misteri: "dark mysterious foggy hallway night",
  listicle: "dynamic modern lifestyle workspace",
  tutorial_howto: "hands typing laptop desk closeup",
  bedah_kasus: "editorial business skyscraper analytics",
  sejarah_biografi: "vintage historic library architecture",
  fakta_sains: "cosmos universe science laboratory",
  motivasi_filosofi: "sunrise runner mountain determination",
  berita_tech: "futuristic digital technology news screen",
  review_komparasi: "modern tech gadget product desk",
  iklan_ugc: "happy young person holding smartphone",
};

const VALID_EN_VISUAL_TERMS = new Set<string>(
  Object.values(ID_TO_EN_VISUAL_MAP)
    .flatMap((phrase) => phrase.split(" "))
    .concat([
      "office", "workspace", "team", "business", "technology", "computer", "laptop",
      "smartphone", "phone", "camera", "studio", "nature", "forest", "city", "night", "sunrise",
      "sunset", "mountain", "ocean", "rain", "rainy", "coffee", "food", "kitchen", "bedroom",
      "dark", "fog", "foggy", "misty", "eerie", "shadow", "door", "wooden", "hallway", "corridor",
      "space", "galaxy", "stars", "sky", "clouds", "science", "microscope", "brain", "books",
      "book", "library", "vintage", "history", "ancient", "architecture", "runner", "fitness",
      "money", "cash", "coins", "wallet", "piggy", "bank", "jar", "bills", "calculator",
      "finance", "chart", "analytics", "coding", "robot", "futuristic", "neon", "abstract",
      "minimal", "desk", "hands", "writing", "typing", "reading", "scrolling", "counting",
      "pouring", "cooking", "eating", "drinking", "walking", "running", "climbing", "sleeping",
      "holding", "pointing", "smiling", "laughing", "thinking", "notebook", "whiteboard",
      "pen", "pencil", "paper", "lightbulb", "microphone", "headphones", "headset", "keyboard",
      "monitor", "editing", "screen", "people", "person", "student", "worker", "doctor", "chef",
      "portrait", "happy", "tired", "sleepy", "shocked", "clock", "stopwatch", "hourglass",
      "calendar", "time", "rainbow", "magical", "animal", "deer", "cat", "dog", "bird",
      "product", "shopping", "box", "unboxing", "startup", "meeting", "cybersecurity",
      "news", "broadcast", "gadget", "tablet", "travel", "road", "street", "car", "train",
      "airplane", "rocket", "factory", "engine", "steam", "light", "candle", "flashlight",
      "key", "lock", "shield", "water", "glass", "cup", "mug", "fire", "sparks", "bottle",
      "hospital", "bed", "pillow", "mirror", "window", "stairs", "umbrella", "newspaper",
      "trophy", "celebration", "stickman", "sketch", "drawing", "doodle", "cartoon", "room",
      "earth", "globe", "planet", "sunlight", "battery", "charger", "noodles", "bowl",
    ]),
);

const STOPWORDS = new Set<string>([
  // Kata fungsi Indonesia & Inggris
  "yang", "dan", "dengan", "untuk", "pada", "dari", "dalam", "atau", "secara",
  "agar", "saat", "di", "ke", "ini", "itu", "bisa", "akan", "sudah", "belum",
  "tidak", "bukan", "jangan", "masih", "pernah", "nggak", "sih", "banget", "cuma",
  "bikin", "jadi", "biar", "supaya", "kalau", "ketika", "sebelum", "sesudah",
  "tentang", "soal", "balik", "karena", "sebab", "akibat", "padahal", "namun",
  "tapi", "juga", "hanya", "lebih", "paling", "sangat", "harus", "wajib", "kamu",
  "kita", "mereka", "saya", "aku", "nya", "ada", "oleh", "sebagai", "seperti",
  "the", "with", "and", "for", "of", "in", "on", "to", "is", "are", "from", "by",
  "a", "an", "at", "as", "into", "over", "under",
  // Kata abstrak yang membuat Pixabay/Pexels mengembalikan pemandangan acak
  "foundation", "fondasi", "success", "kesuksesan", "keberhasilan", "strategy",
  "strategi", "pillar", "pilar", "context", "konteks", "system", "sistem",
  "workflow", "problem", "masalah", "solution", "solusi", "result", "hasil",
  "growth", "pertumbuhan", "innovation", "inovasi", "future", "concept", "konsep",
  "process", "proses", "structure", "struktur", "consistency", "konsistensi",
  "productivity", "produktivitas", "efficiency", "efisiensi", "management",
  "execution", "eksekusi", "summary", "ringkasan", "conclusion", "kesimpulan",
  "introduction", "theory", "teori", "principle", "prinsip", "method", "metode",
  "benefit", "manfaat", "advantage", "quality", "kualitas", "mindset", "habit",
  "kebiasaan", "discipline", "disiplin", "motivation", "motivasi", "potential",
  "potensi", "opportunity", "peluang", "impact", "dampak", "value", "nilai",
  "challenge", "tantangan", "obstacle", "hambatan", "purpose", "tujuan",
  // Kata dekorasi UI / motion / efek (BUKAN subjek B-Roll!)
  "warna", "cerah", "hangat", "ilustrasi", "karakter", "ekspresif", "tipografi",
  "bulat", "ramah", "dibaca", "animasi", "pop", "bounce", "wiggle", "slow", "zoom",
  "pan", "crossfade", "slide", "left", "right", "hard", "cut", "glitch", "fade",
  "vignette", "grain", "flicker", "spotlight", "gradien", "tengah", "layar",
  "dinamis", "besar", "kecil", "kartu", "frame", "opening", "closing", "end",
  "card", "tombol", "ajakan", "cta", "albet", "muncul", "bertahap", "lengkap",
  "bab", "scene", "vs", "fokus", "sinkron", "ritme", "narasi", "teks", "kontras",
  "tinggi", "utama", "singkat", "cepat", "lambat", "jelas", "bagian", "poin",
  "judul", "headline", "tebal", "halus", "transisi", "minimalis", "mendadak",
  "mencolok", "terkurasi", "bergerak", "serif", "tajam", "elegan", "serius",
  "natural", "bersih", "terang", "gelap", "moody", "aksen", "sorotan", "daftar",
  "panduan", "cara", "tips", "rahasia", "fakta", "kisah", "cerita", "langkah",
  "nomor", "contoh", "akhir", "mulai", "sekarang", "penting", "kunci",
  "pola", "tahap", "hook", "penutup", "pembuka", "flat", "vector", "modern",
  "kinetic", "infografis", "overlay", "callout", "split", "screen", "ikon",
  "centang", "silang", "badge", "subtitle", "broll", "hd", "close", "up",
  "closeup", "gambar", "foto", "visual", "gaya", "nuansa",
]);

function extractEnglishVisualKeywords(sourceText: string): string[] {
  // Jika ada bagian dalam kurung seperti "... (dark hallway wooden door)", prioritaskan frasa Inggris di dalamnya lebih dulu.
  const parenMatches = [...sourceText.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]);
  const orderedSource =
    parenMatches.length > 0
      ? `${parenMatches.join(" ")} ${sourceText.replace(/\([^)]*\)/g, " ")}`
      : sourceText;

  const cleaned = orderedSource
    .toLowerCase()
    .replace(/[()]/g, " ")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return [];
  }

  const mapped: string[] = [];
  const rawTokens = cleaned.split(" ");
  for (const token of rawTokens) {
    const word = token.replace(/^-+|-+$/g, "");
    if (!word || word.length < 2 || /^\d+$/.test(word) || STOPWORDS.has(word)) {
      continue;
    }
    const translated = ID_TO_EN_VISUAL_MAP[word];
    if (translated) {
      for (const part of translated.split(" ")) {
        if (!STOPWORDS.has(part) && !mapped.includes(part)) {
          mapped.push(part);
        }
      }
      continue;
    }
    // Hanya terima kata Inggris konkret yang dikenali — JANGAN kirim kata Indonesia/abstrak ke Pixabay/Pexels!
    if (VALID_EN_VISUAL_TERMS.has(word) && !mapped.includes(word)) {
      mapped.push(word);
    }
  }

  return mapped;
}

export interface BuildBrollQueryOptions {
  narration?: string;
  contentPresetId?: ContentPresetId;
}

export function buildPexelsSearchQuery(
  visualCue: string,
  fallbackTopic?: string,
  options: BuildBrollQueryOptions = {},
): string {
  // Prioritaskan subjek konkret dari visualCue scene (2-3 kata benda/aksi), lalu narasi scene, baru topik sebagai pelengkap!
  const fromCue = extractEnglishVisualKeywords(visualCue);
  const fromNarration = options.narration
    ? extractEnglishVisualKeywords(options.narration)
    : [];
  const fromTopic = fallbackTopic ? extractEnglishVisualKeywords(fallbackTopic) : [];

  const combined: string[] = [];
  for (const word of [...fromCue, ...fromNarration, ...fromTopic]) {
    if (!combined.includes(word)) {
      combined.push(word);
    }
    if (combined.length >= 3) {
      break;
    }
  }

  if (combined.length > 0) {
    return combined.join(" ");
  }

  if (options.contentPresetId && PRESET_FALLBACK_QUERIES[options.contentPresetId]) {
    return PRESET_FALLBACK_QUERIES[options.contentPresetId];
  }

  return "cinematic technology workspace";
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function mapHttpError(
  status: number,
  bodyText: string,
  apiKey: string,
): PexelsClientError {
  const safeDetail = sanitizeErrorText(bodyText.trim(), apiKey)
    .replace(/\s+/g, " ")
    .slice(0, 180);
  const suffix = safeDetail ? ` (${safeDetail})` : "";

  if (status === 401 || status === 403) {
    return new PexelsClientError({
      code: "PEXELS_INVALID_API_KEY",
      message: `Pexels API Key tidak valid atau ditolak (HTTP ${status})${suffix}. Periksa kembali key Anda di Pengaturan.`,
      retryable: false,
    });
  }
  if (status === 429) {
    return new PexelsClientError({
      code: "PEXELS_RATE_LIMIT",
      message: `Batas permintaan Pexels API tercapai (HTTP 429)${suffix}. Tunggu sebentar lalu coba lagi.`,
      retryable: true,
    });
  }
  if (status === 408 || status >= 500) {
    return new PexelsClientError({
      code: "PEXELS_SERVER_ERROR",
      message: `Layanan Pexels API sedang gangguan sementara (HTTP ${status})${suffix}.`,
      retryable: true,
    });
  }

  return new PexelsClientError({
    code: "PEXELS_HTTP_ERROR",
    message: `Pexels API mengembalikan HTTP ${status}${suffix}.`,
    retryable: status >= 500,
  });
}

async function fetchPexelsJson(
  url: string,
  apiKey: string,
  options: {
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<unknown> {
  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    throw new PexelsClientError({
      code: "PEXELS_NO_FETCH",
      message: "API fetch tidak tersedia pada lingkungan ini.",
      retryable: false,
    });
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  const onParentAbort = () => {
    controller.abort();
  };
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      options.signal.addEventListener("abort", onParentAbort, { once: true });
    }
  }

  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Authorization: apiKey,
        Accept: "application/json",
      },
      signal: controller.signal,
    });

    const bodyText = await response.text();
    if (!response.ok) {
      throw mapHttpError(response.status, bodyText, apiKey);
    }

    try {
      return JSON.parse(bodyText);
    } catch {
      throw new PexelsClientError({
        code: "PEXELS_INVALID_RESPONSE",
        message: "Respons Pexels API tidak berupa JSON yang valid.",
        retryable: true,
      });
    }
  } catch (error) {
    if (error instanceof PexelsClientError) {
      throw error;
    }
    throw new PexelsClientError(toPexelsTaskError(error, apiKey));
  } finally {
    clearTimeout(timer);
    if (options.signal) {
      options.signal.removeEventListener("abort", onParentAbort);
    }
  }
}

interface RawPexelsVideoFile {
  file_type?: unknown;
  width?: unknown;
  height?: unknown;
  link?: unknown;
  quality?: unknown;
}

function pickBestVideoFile(
  rawFiles: unknown[],
  orientation: PexelsOrientation,
): { url: string; width: number; height: number } | null {
  const candidates: {
    url: string;
    width: number;
    height: number;
    score: number;
  }[] = [];

  for (const item of rawFiles) {
    if (!isPlainRecord(item)) {
      continue;
    }
    const file = item as RawPexelsVideoFile;
    const url = typeof file.link === "string" ? file.link.trim() : "";
    const fileType =
      typeof file.file_type === "string" ? file.file_type.toLowerCase() : "";
    if (!url || (fileType && !fileType.includes("mp4"))) {
      continue;
    }

    const width =
      typeof file.width === "number" && Number.isFinite(file.width)
        ? file.width
        : 0;
    const height =
      typeof file.height === "number" && Number.isFinite(file.height)
        ? file.height
        : 0;

    const matchesOrientation =
      orientation === "portrait" ? height >= width : width >= height;
    const maxDim = Math.max(width, height);
    let score = matchesOrientation ? 100 : 20;

    // Prioritaskan resolusi HD ringan (720p-1280p) agar render canvas cepat & mulus.
    if (maxDim >= 720 && maxDim <= 1440) {
      score += 50;
    } else if (maxDim > 1440 && maxDim <= 2000) {
      score += 35;
    } else if (maxDim > 0 && maxDim < 720) {
      score += 15;
    } else if (maxDim > 2000) {
      score += 10;
    }

    if (file.quality === "hd") {
      score += 15;
    } else if (file.quality === "sd") {
      score += 10;
    }

    candidates.push({ url, width, height, score });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] ?? null;
}

export async function searchPexelsVideos(
  query: string,
  options: PexelsSearchOptions = {},
): Promise<PexelsMediaItem[]> {
  const apiKey = options.apiKey?.trim() || getPexelsApiKey(options.storage);
  if (!apiKey) {
    throw new PexelsClientError({
      code: "PEXELS_MISSING_API_KEY",
      message:
        "Pexels API Key belum diatur. Tambahkan key di menu Pengaturan atau header untuk mencari B-Roll otomatis.",
      retryable: false,
    });
  }

  const orientation: PexelsOrientation = options.orientation ?? "portrait";
  const perPage = Math.max(1, Math.min(15, options.perPage ?? DEFAULT_PER_PAGE));
  const cleanQuery = query.trim() || "cinematic technology workspace";

  const params = new URLSearchParams({
    query: cleanQuery,
    orientation,
    per_page: String(perPage),
    size: "medium",
  });
  const url = `${PEXELS_VIDEOS_SEARCH_URL}?${params.toString()}`;

  const parsed = await fetchPexelsJson(url, apiKey, options);
  if (!isPlainRecord(parsed) || !Array.isArray(parsed.videos)) {
    return [];
  }

  const results: PexelsMediaItem[] = [];
  for (const rawVideo of parsed.videos) {
    if (!isPlainRecord(rawVideo) || !Array.isArray(rawVideo.video_files)) {
      continue;
    }
    const chosen = pickBestVideoFile(rawVideo.video_files, orientation);
    if (!chosen) {
      continue;
    }

    const id = typeof rawVideo.id === "number" ? rawVideo.id : results.length + 1;
    const previewImageUrl =
      typeof rawVideo.image === "string" ? rawVideo.image : "";
    const durationSeconds =
      typeof rawVideo.duration === "number" && Number.isFinite(rawVideo.duration)
        ? rawVideo.duration
        : undefined;
    const userObj = isPlainRecord(rawVideo.user) ? rawVideo.user : undefined;
    const photographer =
      typeof userObj?.name === "string" && userObj.name.trim()
        ? userObj.name.trim()
        : "Pexels Creator";
    const pexelsUrl =
      typeof rawVideo.url === "string" ? rawVideo.url : "https://www.pexels.com";

    results.push({
      id,
      kind: "video",
      url: chosen.url,
      previewImageUrl,
      width: chosen.width || (typeof rawVideo.width === "number" ? rawVideo.width : 0),
      height:
        chosen.height || (typeof rawVideo.height === "number" ? rawVideo.height : 0),
      ...(durationSeconds !== undefined ? { durationSeconds } : {}),
      orientation,
      photographer,
      pexelsUrl,
      query: cleanQuery,
    });
  }

  return results;
}

export async function searchPexelsPhotos(
  query: string,
  options: PexelsSearchOptions = {},
): Promise<PexelsMediaItem[]> {
  const apiKey = options.apiKey?.trim() || getPexelsApiKey(options.storage);
  if (!apiKey) {
    throw new PexelsClientError({
      code: "PEXELS_MISSING_API_KEY",
      message:
        "Pexels API Key belum diatur. Tambahkan key di menu Pengaturan atau header untuk mencari B-Roll otomatis.",
      retryable: false,
    });
  }

  const orientation: PexelsOrientation = options.orientation ?? "portrait";
  const perPage = Math.max(1, Math.min(15, options.perPage ?? DEFAULT_PER_PAGE));
  const cleanQuery = query.trim() || "cinematic technology workspace";

  const params = new URLSearchParams({
    query: cleanQuery,
    orientation,
    per_page: String(perPage),
  });
  const url = `${PEXELS_PHOTOS_SEARCH_URL}?${params.toString()}`;

  const parsed = await fetchPexelsJson(url, apiKey, options);
  if (!isPlainRecord(parsed) || !Array.isArray(parsed.photos)) {
    return [];
  }

  const results: PexelsMediaItem[] = [];
  for (const rawPhoto of parsed.photos) {
    if (!isPlainRecord(rawPhoto) || !isPlainRecord(rawPhoto.src)) {
      continue;
    }
    const src = rawPhoto.src;
    const mediaUrl =
      (typeof src.large2x === "string" && src.large2x) ||
      (typeof src.large === "string" && src.large) ||
      (typeof src.original === "string" && src.original) ||
      "";
    if (!mediaUrl) {
      continue;
    }
    const previewImageUrl =
      (typeof src.medium === "string" && src.medium) || mediaUrl;

    const id = typeof rawPhoto.id === "number" ? rawPhoto.id : results.length + 1;
    const width =
      typeof rawPhoto.width === "number" && Number.isFinite(rawPhoto.width)
        ? rawPhoto.width
        : 0;
    const height =
      typeof rawPhoto.height === "number" && Number.isFinite(rawPhoto.height)
        ? rawPhoto.height
        : 0;
    const photographer =
      typeof rawPhoto.photographer === "string" && rawPhoto.photographer.trim()
        ? rawPhoto.photographer.trim()
        : "Pexels Photographer";
    const pexelsUrl =
      typeof rawPhoto.url === "string" ? rawPhoto.url : "https://www.pexels.com";

    results.push({
      id,
      kind: "image",
      url: mediaUrl,
      previewImageUrl,
      width,
      height,
      orientation,
      photographer,
      pexelsUrl,
      query: cleanQuery,
    });
  }

  return results;
}

export async function searchPexelsBroll(
  query: string,
  options: PexelsSearchOptions = {},
): Promise<PexelsMediaItem[]> {
  const prefer = options.prefer ?? "auto";

  if (prefer === "image") {
    return searchPexelsPhotos(query, options);
  }

  const videos = await searchPexelsVideos(query, options);
  if (videos.length > 0 || prefer === "video") {
    return videos;
  }

  // Fallback otomatis ke foto HD jika pencarian video tidak menemukan hasil.
  return searchPexelsPhotos(query, options);
}

export function pexelsMediaToSceneVisual(item: PexelsMediaItem): SceneVisualMedia {
  return {
    kind: item.kind,
    source: "pexels",
    url: item.url,
    previewImageUrl: item.previewImageUrl,
    orientation: item.orientation,
    photographer: item.photographer,
    pexelsUrl: item.pexelsUrl,
    query: item.query,
  };
}

export async function searchPexelsForScene(
  scene: Pick<ScriptScene, "visualCue" | "label" | "onScreenText"> & {
    narration?: string;
  },
  durationSeconds: number,
  options: PexelsSearchOptions & {
    fallbackTopic?: string;
    contentPresetId?: ContentPresetId;
  } = {},
): Promise<PexelsMediaItem[]> {
  const orientation =
    options.orientation ?? resolvePexelsOrientationForDuration(durationSeconds);
  const primaryQuery = buildPexelsSearchQuery(
    scene.visualCue || scene.label,
    options.fallbackTopic,
    {
      narration: scene.narration,
      contentPresetId: options.contentPresetId,
    },
  );

  const primaryResults = await searchPexelsBroll(primaryQuery, {
    ...options,
    orientation,
  });
  if (primaryResults.length > 0) {
    return primaryResults;
  }

  // Jika query spesifik tidak menemukan hasil, coba kata kunci dari topik / genre preset.
  const fallbackQuery = buildPexelsSearchQuery(
    options.fallbackTopic ?? "",
    undefined,
    { contentPresetId: options.contentPresetId },
  );
  if (fallbackQuery !== primaryQuery) {
    return searchPexelsBroll(fallbackQuery, {
      ...options,
      orientation,
    });
  }

  return [];
}
