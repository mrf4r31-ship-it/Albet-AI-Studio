/**
 * Headline Thumbnail Utuh (top_text + highlight_text) — satu frasa pendek yang dipecah jadi dua baris.
 *
 * Prinsip:
 * - TIDAK PERNAH memotong judul per kata (`split().slice()`), menghapus stopword, atau menempel
 *   teks clickbait tetap secara acak.
 * - Teks utama dibuat oleh LLM (lihat `src/agents/thumbnail-headline-llm.ts`) lalu divalidasi di sini.
 * - Fallback hanya memakai judul pendek yang UTUH (atau klausa utuh darinya).
 */

export interface ThumbnailHeadlineCopy {
  top_text: string;
  highlight_text: string;
}

export type ThumbnailHeadlineSource = "llm" | "fallback_title";

export interface ThumbnailHeadlineValidation {
  ok: boolean;
  reasons: string[];
}

/** Frasa klise AI yang dilarang muncul di teks thumbnail. */
export const FORBIDDEN_THUMBNAIL_CLICHES =
  /\b(bongkar\s+fakta|bukti\s+nyata|rahasia|salah\s+vs\s+benar|ternyata)\b/gi;

/**
 * Kata sambung / kata bantu yang tidak boleh menjadi kata TERAKHIR baris pertama
 * (dan juga tidak boleh membuka baris kedua atau menutup seluruh headline).
 */
export const DANGLING_THUMBNAIL_CONNECTORS: ReadonlySet<string> = new Set([
  "yang",
  "harus",
  "bisa",
  "akan",
  "untuk",
  "dengan",
  "dari",
  "di",
  "ke",
  "dan",
  "atau",
  "pada",
  "dalam",
  "karena",
  "agar",
  "supaya",
  "jika",
  "kalau",
  "saat",
  "ketika",
  "oleh",
  "sebagai",
  "tentang",
  "sebelum",
  "sesudah",
  "tapi",
  "tetapi",
  "yg",
  "dgn",
  "sama",
]);

const NUMBER_UNITS: ReadonlySet<string> = new Set([
  "juta",
  "ribu",
  "miliar",
  "triliun",
  "menit",
  "detik",
  "jam",
  "hari",
  "minggu",
  "bulan",
  "tahun",
  "persen",
  "kali",
  "x",
  "kg",
  "rb",
  "jt",
]);

export const THUMBNAIL_HEADLINE_MIN_WORDS = 3;
export const THUMBNAIL_HEADLINE_MAX_WORDS = 5;
/** Batas panjang (karakter) per baris agar tetap terbaca di layar HP. */
export const THUMBNAIL_HEADLINE_MAX_TOP_CHARS = 26;
export const THUMBNAIL_HEADLINE_MAX_HIGHLIGHT_CHARS = 22;

/** Batas kata untuk fallback judul utuh (lebih longgar karena tidak boleh dipotong). */
const FALLBACK_MAX_WORDS = 8;

function tokenize(text: string): string[] {
  return text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
}

function bareWord(word: string): string {
  return word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function isConnector(word: string): boolean {
  return DANGLING_THUMBNAIL_CONNECTORS.has(bareWord(word));
}

export function countHeadlineWords(text: string): number {
  return tokenize(text).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export function containsForbiddenThumbnailCliche(text: string): boolean {
  return new RegExp(FORBIDDEN_THUMBNAIL_CLICHES.source, "i").test(text);
}

function stripForbiddenCliches(text: string): string {
  return text.replace(FORBIDDEN_THUMBNAIL_CLICHES, " ").replace(/\s+/g, " ").trim();
}

/** Membersihkan 1 baris headline: tanpa tanda kutip/markdown, huruf kapital, spasi rapi. */
export function normalizeHeadlinePart(text: string): string {
  return text
    .replace(/["“”‘’`*_#]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—,;:.]+|[\s\-–—,;:.]+$/g, "")
    .trim()
    .toUpperCase();
}

/**
 * Membersihkan pasangan headline dari klise AI & format. TIDAK memotong jumlah kata —
 * pemotongan paksa justru menghasilkan kalimat patah. Validasi jumlah kata dilakukan
 * oleh `validateThumbnailHeadline`.
 */
export function sanitizeThumbnailHeadlinePair(
  rawTop: string,
  rawHighlight: string,
): ThumbnailHeadlineCopy {
  return {
    top_text: normalizeHeadlinePart(stripForbiddenCliches(rawTop ?? "")),
    highlight_text: normalizeHeadlinePart(stripForbiddenCliches(rawHighlight ?? "")),
  };
}

/** Validasi ketat sesuai aturan copywriting: 3–5 kata utuh, tanpa klise, tanpa kata sambung menggantung. */
export function validateThumbnailHeadline(
  copy: ThumbnailHeadlineCopy,
  options: { minWords?: number; maxWords?: number } = {},
): ThumbnailHeadlineValidation {
  const minWords = options.minWords ?? THUMBNAIL_HEADLINE_MIN_WORDS;
  const maxWords = options.maxWords ?? THUMBNAIL_HEADLINE_MAX_WORDS;
  const reasons: string[] = [];
  const top = (copy.top_text ?? "").trim();
  const highlight = (copy.highlight_text ?? "").trim();

  if (!top || !highlight) {
    reasons.push("top_text dan highlight_text wajib sama-sama terisi.");
    return { ok: false, reasons };
  }

  const combined = `${top} ${highlight}`;
  const total = countHeadlineWords(combined);
  if (total < minWords || total > maxWords) {
    reasons.push(`Total ${total} kata; wajib ${minWords}-${maxWords} kata gabungan.`);
  }
  if (containsForbiddenThumbnailCliche(combined)) {
    reasons.push(
      'Mengandung klise terlarang ("Bongkar Fakta", "Bukti Nyata", "Rahasia", "Salah vs Benar", "Ternyata").',
    );
  }
  if (/[{}[\]<>]|https?:/i.test(combined)) {
    reasons.push("Mengandung karakter/format yang bukan teks thumbnail.");
  }

  const topWords = tokenize(top);
  const hlWords = tokenize(highlight);
  const lastTop = topWords[topWords.length - 1];
  if (lastTop && isConnector(lastTop)) {
    reasons.push(`Baris pertama berakhir dengan kata sambung "${bareWord(lastTop)}".`);
  }
  if (hlWords[0] && isConnector(hlWords[0])) {
    reasons.push(`Baris kedua dibuka dengan kata sambung "${bareWord(hlWords[0])}".`);
  }
  const lastHl = hlWords[hlWords.length - 1];
  if (lastHl && isConnector(lastHl)) {
    reasons.push(`Headline berakhir menggantung dengan kata "${bareWord(lastHl)}".`);
  }
  if (topWords[0] && isConnector(topWords[0])) {
    reasons.push(`Headline dibuka dengan kata sambung "${bareWord(topWords[0])}".`);
  }
  if (top.length > THUMBNAIL_HEADLINE_MAX_TOP_CHARS || highlight.length > THUMBNAIL_HEADLINE_MAX_HIGHLIGHT_CHARS) {
    reasons.push("Salah satu baris terlalu panjang untuk layar HP.");
  }
  if (top.toLowerCase() === highlight.toLowerCase()) {
    reasons.push("top_text dan highlight_text tidak boleh sama.");
  }

  return { ok: reasons.length === 0, reasons };
}

/** Parse + sanitasi + validasi output JSON LLM. Mengembalikan null bila tidak valid. */
export function parseThumbnailHeadlineJson(
  raw: unknown,
): { copy: ThumbnailHeadlineCopy; validation: ThumbnailHeadlineValidation } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const top = typeof rec.top_text === "string" ? rec.top_text : "";
  const highlight = typeof rec.highlight_text === "string" ? rec.highlight_text : "";
  if (!top.trim() && !highlight.trim()) return null;
  // Klise tidak dibuang diam-diam: dibiarkan agar validasi menolak dan LLM diminta menulis ulang.
  const copy: ThumbnailHeadlineCopy = {
    top_text: normalizeHeadlinePart(top),
    highlight_text: normalizeHeadlinePart(highlight),
  };
  return { copy, validation: validateThumbnailHeadline(copy) };
}

/** Prompt sistem copywriting thumbnail (Bahasa Indonesia). */
export const THUMBNAIL_HEADLINE_SYSTEM_PROMPT = [
  "Kamu adalah copywriter thumbnail YouTube Indonesia berpengalaman.",
  "Tulis SATU frasa pendek yang utuh dan nyambung, lalu pecah menjadi dua baris: top_text dan highlight_text. Keduanya dibaca berurutan sebagai satu kalimat.",
  "ATURAN KETAT:",
  "1. Total 3-5 kata gabungan (top_text + highlight_text). Bukan potongan judul video.",
  "2. Bahasa Indonesia sehari-hari yang tajam & natural, memicu rasa penasaran, dan LANGSUNG berkaitan dengan inti topik/skrip video.",
  '3. top_text = pembuka/konteks (ukuran sedang). highlight_text = inti paling kuat, angka atau hasil (ukuran raksasa).',
  '4. DILARANG mengakhiri baris pertama dengan kata sambung/kata bantu: "yang", "harus", "bisa", "akan", "untuk", "dengan", "dari", "di", "ke". Jangan membuka baris kedua dengan kata-kata itu juga.',
  '5. DILARANG memakai klise: "Bongkar Fakta", "Bukti Nyata", "Rahasia", "Salah vs Benar", "Ternyata".',
  "6. Jangan menyalin judul video apa adanya dan jangan memutus kalimat di tengah.",
  'Contoh BAGUS: {"top_text": "GAJI 5 JUTA", "highlight_text": "CEPAT LUDES?"} | {"top_text": "KESALAHAN FATAL", "highlight_text": "ANAK MUDA"} | {"top_text": "TRIK NAIK GAJI", "highlight_text": "2X LIPAT"}',
  'Contoh BURUK (jangan ditiru): {"top_text": "HAL HARUS", "highlight_text": "BIKIN KAGET!"} karena patah, tidak nyambung dengan topik, dan klise.',
  'Balas HANYA JSON valid tanpa markdown: {"top_text": "...", "highlight_text": "..."}',
].join("\n");

export function buildThumbnailHeadlinePrompt(
  topic: string,
  narration = "",
  options: { angleHint?: string; feedback?: readonly string[]; previousAttempt?: ThumbnailHeadlineCopy } = {},
): string {
  const cleanTopic = topic.replace(/\s+/g, " ").trim();
  const cleanNarration = narration.replace(/\s+/g, " ").trim().slice(0, 600);
  const lines = [
    THUMBNAIL_HEADLINE_SYSTEM_PROMPT,
    "",
    `Judul/topik video: "${cleanTopic}"`,
  ];
  if (cleanNarration) {
    lines.push(`Ringkasan skrip video: "${cleanNarration}"`);
  }
  if (options.angleHint) {
    lines.push(`Sudut pandang headline: ${options.angleHint}`);
  }
  if (options.feedback && options.feedback.length > 0) {
    lines.push(
      "",
      `Percobaan sebelumnya DITOLAK${options.previousAttempt ? ` ("${options.previousAttempt.top_text} ${options.previousAttempt.highlight_text}")` : ""} karena:`,
      ...options.feedback.map((r) => `- ${r}`),
      "Tulis ulang headline baru yang memenuhi semua aturan.",
    );
  }
  lines.push("", 'Kembalikan HANYA JSON: {"top_text": "...", "highlight_text": "..."}');
  return lines.join("\n");
}

// ============================================================================
// FALLBACK: judul pendek UTUH (tanpa slice per kata, tanpa teks acak)
// ============================================================================

function prepareWords(raw: string): string[] {
  const cleaned = normalizeHeadlinePart(
    stripForbiddenCliches(raw.replace(/#\w+/g, " ").replace(/\s+/g, " ")),
  );
  const words = tokenize(cleaned);
  // Buang kata sambung di tepi (bukan di tengah) agar tidak menggantung.
  while (words.length > 0 && isConnector(words[0])) words.shift();
  while (words.length > 0 && isConnector(words[words.length - 1])) words.pop();
  return words;
}

const UNBREAKABLE_BIGRAMS: ReadonlySet<string> = new Set([
  "high value",
  "anak muda",
  "orang lain",
  "anti gagal",
  "anti burnout",
  "side hustle",
  "self improvement",
  "mental baja",
  "zona nyaman",
  "uang dingin",
  "gaji umr",
]);

function isValidSplit(words: readonly string[], topCount: number): boolean {
  if (topCount <= 0 || topCount >= words.length) return false;
  if (isConnector(words[topCount - 1]) || isConnector(words[topCount])) return false;
  // Jangan memisahkan angka dari satuannya ("5" | "JUTA") atau frasa utuh ("HIGH" | "VALUE").
  if (/\d/.test(words[topCount - 1]) && NUMBER_UNITS.has(bareWord(words[topCount]))) return false;
  const pair = `${bareWord(words[topCount - 1])} ${bareWord(words[topCount])}`;
  if (UNBREAKABLE_BIGRAMS.has(pair)) return false;
  return true;
}

function splitWordsIntoCopy(words: readonly string[]): ThumbnailHeadlineCopy {
  const n = words.length;
  if (n === 0) return { top_text: "", highlight_text: "" };
  if (n === 1) return { top_text: "", highlight_text: words[0] };
  if (n === 2) return { top_text: words[0], highlight_text: words[1] };

  // Bila 5 kata dimulai angka ("15 MINDSET HIGH VALUE JOMBLO!"), lebih alami 2 kata atas + 3 kata highlight.
  const startsWithNum = /\d/.test(words[0]);
  const idealHighlight = n >= 7 || (n === 5 && startsWithNum) ? 3 : n >= 4 ? 2 : 1;
  const candidates: number[] = [];
  for (let k = 1; k < n; k += 1) candidates.push(k);
  candidates.sort(
    (a, b) => Math.abs(n - a - idealHighlight) - Math.abs(n - b - idealHighlight) || a - b,
  );
  const chosen = candidates.find((k) => isValidSplit(words, k)) ?? n - idealHighlight;
  return {
    top_text: words.slice(0, chosen).join(" "),
    highlight_text: words.slice(chosen).join(" "),
  };
}

function extractClauses(raw: string): string[] {
  const parts: string[] = [];
  // Pisah pada batas kalimat/klausa utuh (? ! . : ; | , - —) agar judul panjang 2 kalimat tidak jadi 16 kata!
  const splitParts = raw
    .split(/(?<=[?!.])\s+|\s[-–—]\s|[:|;(),]/)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const part of splitParts) {
    // Strip kata pengantar kalimat generik utuh ("Ini 15 Mindset..." -> "15 Mindset...")
    const cleanedPart = part
      .replace(/^(?:ini\s+dia|inilah|ini|begini|ternyata|kenapa|mengapa)\s+/i, "")
      .replace(
        /^(?:begini\s+|ini\s+)?(?:cara|tips|trik|panduan|strategi|langkah)\s+(?:mudah|cepat|ampuh|tepat|efektif|praktis)?\s*(?:mengatur\s+waktu|mengatur|mengelola|membuat|membangun|meningkatkan|mengatasi|menghindari)\s+/i,
        "",
      )
      .replace(
        /^(?:\d+\s+)?hal\s+(?:penting\s+)?yang\s+(?:harus|wajib|perlu)\s+(?:kamu|anda|kita)\s+(?:tahu|ketahui|pahami|siapkan|lakukan|hindari)\s+/i,
        "WAJIB TAHU ",
      )
      .trim();

    if (cleanedPart && cleanedPart.toLowerCase() !== part.toLowerCase()) {
      parts.push(cleanedPart);
    }
    parts.push(part);
  }

  return parts;
}

/**
 * Bila seluruh kalimat tetap > 6 kata tanpa tanda baca, ambil frasa utuh inti yang paling tajam
 * (mis. klausa angka + kata benda atau frasa setelah kata sambung utama) agar thumbnail TIDAK PERNAH
 * menumpahkan 12-16 kata yang meluap keluar kanvas.
 */
function condenseOverlongWords(words: readonly string[]): string[] {
  if (words.length <= 6) return [...words];

  // Prioritas 1: mulai dari angka penting jika ada ("15 MINDSET HIGH VALUE JOMBLO!")
  const numIdx = words.findIndex((w) => /\d/.test(w));
  if (numIdx >= 0 && words.length - numIdx >= 3 && words.length - numIdx <= 6) {
    const slice = words.slice(numIdx);
    while (slice.length > 0 && isConnector(slice[0])) slice.shift();
    while (slice.length > 0 && isConnector(slice[slice.length - 1])) slice.pop();
    if (slice.length >= 3) return slice;
  }

  // Prioritas 2: klausa utuh setelah kata sambung pemisah (sebelum/karena/tanpa/anti/bukan)
  for (let i = words.length - 3; i >= 1; i -= 1) {
    const bw = bareWord(words[i]);
    if (["bukan", "tanpa", "anti", "sebelum", "karena", "bikin", "jadi"].includes(bw)) {
      const tail = words.slice(i);
      if (tail.length >= 3 && tail.length <= 6 && !isConnector(tail[tail.length - 1])) {
        return tail;
      }
    }
  }

  // Prioritas 3: 5 kata terakhir yang bersih dari kata sambung di tepi
  const tail = words.slice(-5);
  while (tail.length > 3 && isConnector(tail[0])) tail.shift();
  while (tail.length > 3 && isConnector(tail[tail.length - 1])) tail.pop();
  return tail;
}

/**
 * Fallback bila LLM tidak tersedia/gagal: memakai judul pendek yang UTUH (atau satu klausa
 * utuh darinya). Judul tidak pernah dipotong acak dan tidak pernah menumpahkan 12+ kata ke kanvas.
 * Prioritas: 3-5 kata → 6 kata → klausa inti utuh 3-6 kata.
 */
export function buildIntactFallbackHeadline(
  candidates: readonly (string | undefined | null)[],
  excludeCombined?: ReadonlySet<string>,
): ThumbnailHeadlineCopy & { source: ThumbnailHeadlineSource } {
  const sources = candidates
    .map((c) => (c ?? "").trim())
    .filter((c) => c.length > 0);

  const phraseSets = sources.map((raw) => ({
    whole: prepareWords(raw),
    clauses: extractClauses(raw).map(prepareWords).filter((c) => c.length > 0),
  }));

  const isExcluded = (copy: ThumbnailHeadlineCopy): boolean => {
    if (!excludeCombined || excludeCombined.size === 0) return false;
    return excludeCombined.has(`${copy.top_text} ${copy.highlight_text}`.trim().toUpperCase());
  };

  const inRange = (w: readonly string[], lo: number, hi: number) => w.length >= lo && w.length <= hi;
  const ranges: ReadonlyArray<[number, number]> = [
    [THUMBNAIL_HEADLINE_MIN_WORDS, THUMBNAIL_HEADLINE_MAX_WORDS],
    [THUMBNAIL_HEADLINE_MAX_WORDS + 1, Math.min(6, FALLBACK_MAX_WORDS)],
    [7, FALLBACK_MAX_WORDS],
  ];

  for (const [lo, hi] of ranges) {
    for (const set of phraseSets) {
      for (const clause of set.clauses) {
        if (
          inRange(clause, lo, hi) &&
          (set.whole.length > THUMBNAIL_HEADLINE_MAX_WORDS || clause.length < set.whole.length)
        ) {
          const copy = splitWordsIntoCopy(clause);
          if (!isExcluded(copy)) {
            return { ...copy, source: "fallback_title" };
          }
        }
      }
      if (inRange(set.whole, lo, hi)) {
        const copy = splitWordsIntoCopy(set.whole);
        if (!isExcluded(copy)) {
          return { ...copy, source: "fallback_title" };
        }
      }
    }
  }

  // Bila kandidat hanya berupa kalimat sangat panjang (>8 kata), ringkas ke klausa inti utuh (maks 6 kata)
  for (const set of phraseSets) {
    const pool = [...set.clauses, set.whole].filter((w) => w.length > 0);
    for (const w of pool) {
      const condensed = condenseOverlongWords(w);
      const copy = splitWordsIntoCopy(condensed);
      if (copy.highlight_text && !isExcluded(copy)) {
        return { ...copy, source: "fallback_title" };
      }
    }
  }

  const first = phraseSets.find((s) => s.whole.length > 0);
  if (first) {
    return { ...splitWordsIntoCopy(condenseOverlongWords(first.whole)), source: "fallback_title" };
  }
  return { top_text: "", highlight_text: "", source: "fallback_title" };
}

/**
 * Menghasilkan 3 variasi headline fallback (A/B/C) yang BERBEDA dari kumpulan judul, hook,
 * dan teks scene proyek agar kartu A/B/C tidak menampilkan teks yang identik.
 */
export function buildDistinctFallbackHeadlineSet(
  candidates: readonly (string | undefined | null)[],
): [
  ThumbnailHeadlineCopy & { source: ThumbnailHeadlineSource },
  ThumbnailHeadlineCopy & { source: ThumbnailHeadlineSource },
  ThumbnailHeadlineCopy & { source: ThumbnailHeadlineSource },
] {
  const used = new Set<string>();
  const picked: Array<ThumbnailHeadlineCopy & { source: ThumbnailHeadlineSource }> = [];

  for (let i = 0; i < 3; i += 1) {
    const next = buildIntactFallbackHeadline(candidates, used);
    const key = `${next.top_text} ${next.highlight_text}`.trim().toUpperCase();
    if (key) {
      used.add(key);
    }
    picked.push(next);
  }

  return [picked[0], picked[1], picked[2]];
}
