import type {
  ThumbnailArchetype,
  ThumbnailAspect,
  ThumbnailDocument,
  ThumbnailSpec,
} from "./thumbnail-engine.ts";
import type { AnimeHostExpression } from "./puppet-engine.ts";

export interface ThumbnailSeoVariation {
  id: "A" | "B" | "C";
  angleLabel: string;
  ctrTrigger: string;
  spec: ThumbnailSpec;
  companionTitle: string;
  /** Arahan visual pemicu penasaran khusus untuk generator gambar AI thumbnail */
  visualHookDirective: string;
}

export interface ThumbnailSeoAuditCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
  weight: number;
}

export interface ThumbnailSeoAuditResult {
  score: number;
  grade: "S" | "A" | "B" | "C";
  checks: ThumbnailSeoAuditCheck[];
}

export interface ThumbnailSeoPackage {
  topic: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  seoFilename: string;
  altText: string;
  companionTitle: string;
  seoTags: string[];
  variations: [
    ThumbnailSeoVariation,
    ThumbnailSeoVariation,
    ThumbnailSeoVariation,
  ];
}

const ID_STOPWORDS = new Set([
  "yang",
  "dan",
  "di",
  "ke",
  "dari",
  "untuk",
  "pada",
  "dengan",
  "adalah",
  "ini",
  "itu",
  "atau",
  "jika",
  "kalau",
  "akan",
  "bisa",
  "agar",
  "supaya",
  "tidak",
  "tak",
  "dalam",
  "oleh",
  "sebagai",
  "tentang",
  "saat",
  "ketika",
  "kamu",
  "anda",
  "kita",
  "mereka",
  "saya",
  "aku",
  "nya",
  "lebih",
  "paling",
  "sangat",
  "hanya",
  "sudah",
  "belum",
  "jadi",
  "buat",
  "bikin",
]);

function normalizeWords(text: string): string[] {
  return text
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w.length >= 2);
}

/**
 * Mengekstrak kata kunci SEO utama & kata kunci pendukung yang benar-benar relevan
 * dari topik video dan naskah scene.
 */
export function extractThumbnailSeoKeywords(
  topic: string,
  narration = "",
): { primaryKeyword: string; secondaryKeywords: string[]; numbers: string[] } {
  const topicWords = normalizeWords(topic);
  const meaningfulTopic = topicWords.filter(
    (w) => !ID_STOPWORDS.has(w.toLowerCase()),
  );
  const combinedForNumbers = `${topic} ${narration}`;
  const numbers = Array.from(
    new Set(
      [
        ...combinedForNumbers.matchAll(
          /\b\d+(?:[.,]\d+)?\s*(?:menit|detik|jam|hari|tahun|%|x|ribu|juta|miliar)?\b/gi,
        ),
      ]
        .map((m) => m[0].trim())
        .filter((n) => n.length >= 1 && n.length <= 14),
    ),
  );

  const primaryParts = (
    meaningfulTopic.length >= 2 ? meaningfulTopic : topicWords
  ).slice(0, 3);
  const primaryKeyword =
    primaryParts.join(" ").toLowerCase() || "strategi konten viral";

  const seen = new Set<string>([primaryKeyword]);
  const secondaryKeywords: string[] = [];

  for (const word of meaningfulTopic) {
    const clean = word.toLowerCase();
    if (clean.length >= 3 && !seen.has(clean)) {
      seen.add(clean);
      secondaryKeywords.push(clean);
    }
    if (secondaryKeywords.length >= 5) break;
  }

  if (narration.trim() && secondaryKeywords.length < 6) {
    const narrWords = normalizeWords(narration).filter(
      (w) => w.length >= 4 && !ID_STOPWORDS.has(w.toLowerCase()),
    );
    const freq = new Map<string, number>();
    for (const w of narrWords) {
      const low = w.toLowerCase();
      freq.set(low, (freq.get(low) ?? 0) + 1);
    }
    const sorted = [...freq.entries()].sort((a, b) => b[1] - a[1]);
    for (const [kw] of sorted) {
      if (!seen.has(kw)) {
        seen.add(kw);
        secondaryKeywords.push(kw);
      }
      if (secondaryKeywords.length >= 7) break;
    }
  }

  return { primaryKeyword, secondaryKeywords, numbers };
}

/**
 * Membuat nama berkas PNG ramah SEO YouTube/Google (lowercase, hyphenated, memuat keyword utama).
 */
export function buildSeoThumbnailFilename(
  topic: string,
  variationId: "A" | "B" | "C" = "A",
  aspect: ThumbnailAspect = "16:9",
): string {
  const { primaryKeyword, secondaryKeywords } = extractThumbnailSeoKeywords(topic);
  const baseSlug = `${primaryKeyword} ${secondaryKeywords.slice(0, 2).join(" ")}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  const formatTag = aspect === "9:16" ? "shorts" : "youtube";
  return `${baseSlug || "albet-ai-studio"}-${formatTag}-thumbnail-${variationId.toLowerCase()}.png`;
}

function toCompactHook(words: readonly string[], maxWords = 3, maxChars = 16): string {
  const tokens = words
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, maxWords);
  const kept: string[] = [];
  for (const tok of tokens) {
    const candidate = [...kept, tok].join(" ").toUpperCase();
    if (candidate.length <= maxChars) {
      kept.push(tok.toUpperCase());
    } else {
      break;
    }
  }
  if (kept.length > 0) {
    return kept.join(" ");
  }
  return (tokens[0] ?? "").toUpperCase().slice(0, maxChars).trim();
}

const GENERIC_NON_SUBJECT_WORDS = new Set([
  "fakta",
  "pahit",
  "manis",
  "cara",
  "tips",
  "trik",
  "rahasia",
  "kesalahan",
  "fatal",
  "alasan",
  "tanda",
  "langkah",
  "strategi",
  "panduan",
  "metode",
  "kebiasaan",
  "kecil",
  "besar",
  "orang",
  "gagal",
  "sukses",
  "cepat",
  "ampuh",
  "efektif",
  "nyata",
  "terbesar",
  "tersembunyi",
  "jarang",
  "disadari",
  "dibahas",
  "perbandingan",
  "eksperimen",
  "bedah",
  "stop",
  "jangan",
  "lakukan",
  "kenapa",
  "mengapa",
  "bagaimana",
  "ternyata",
  "bikin",
  "membuat",
  "mengatur",
  "anti",
  "tanpa",
  "untuk",
  "pemula",
  "hari",
  "sehari",
  "praktis",
  "lengkap",
]);

interface ParsedTopicElements {
  /** Subjek nyata topik (mis. "INDONESIA 2026", "GAJI 5 JUTA", "KONTEN YOUTUBE") */
  subjectPhrase: string;
  /** Kata inti subjek utama (mis. "INDONESIA", "GAJI", "YOUTUBE") */
  subjectCore: string;
  /** Tahun bila ada di topik (mis. "2026") */
  yearToken: string | null;
  /** Angka + satuan waktu/nilai yang bermakna utuh (mis. "15 MENIT", "90%", "5 JUTA") */
  unitMetric: string | null;
  /** Frasa jumlah daftar utuh (mis. "3 FAKTA PAHIT", "5 KESALAHAN") — TIDAK PERNAH dipisah jadi "CUMA 3 ?" */
  listPhrase: string | null;
  /** Kategori psikologi topik */
  category:
    | "bitter_truth"
    | "finance"
    | "warning"
    | "productivity"
    | "tech_creator"
    | "mystery_history"
    | "general";
}

function parseTopicForClearThumbnail(
  topic: string,
  narration: string,
): ParsedTopicElements {
  const cleanTopic = topic.replace(/\s+/g, " ").trim();
  const topicLower = cleanTopic.toLowerCase();
  const combinedLower = `${topicLower} ${narration.toLowerCase()}`;

  const yearMatch = cleanTopic.match(/\b(20[2-3]\d)\b/);
  const yearToken = yearMatch ? yearMatch[1] : null;

  // Hanya ambil angka yang memiliki SATUAN jelas (menit/jam/hari/%/x/juta/ribu/rp), BUKAN angka jumlah daftar polos seperti "3" atau tahun "2026"!
  const unitMatch = cleanTopic.match(
    /\b(\d+(?:[.,]\d+)?\s*(?:menit|detik|jam|hari|minggu|bulan|%|x|ribu|juta|miliar))\b/i,
  );
  const unitMetric = unitMatch ? unitMatch[1].replace(/\s+/g, " ").toUpperCase() : null;

  // Deteksi frasa listicle utuh seperti "3 fakta pahit", "5 kesalahan fatal", "7 tanda"
  const listMatch = cleanTopic.match(
    /\b(\d{1,2})\s+(fakta(?:\s+pahit|\s+gelap|\s+unik|\s+aneh)?|kesalahan(?:\s+fatal)?|alasan|tanda|kebiasaan|cara|rahasia|langkah|jebakan)\b/i,
  );
  const listPhrase = listMatch
    ? `${listMatch[1]} ${listMatch[2]}`
        .toUpperCase()
        .split(/\s+/)
        .slice(0, 3)
        .join(" ")
    : null;

  // Ekstrak kata subjek NYATA (hindari kata generik seperti "fakta", "pahit", "cara", angka polos)
  const topicWords = normalizeWords(cleanTopic);
  const subjectWords = topicWords.filter((w) => {
    const low = w.toLowerCase();
    if (ID_STOPWORDS.has(low) || GENERIC_NON_SUBJECT_WORDS.has(low)) return false;
    if (/^\d+$/.test(w)) return false;
    return w.length >= 2;
  });

  const subjectCore = (
    subjectWords[0] ??
    topicWords.find((w) => !ID_STOPWORDS.has(w.toLowerCase()) && !/^\d+$/.test(w)) ??
    "TOPIK"
  ).toUpperCase();

  const secondSubject = subjectWords[1]?.toUpperCase() ?? null;
  const subjectPhrase = (() => {
    if (yearToken && subjectCore !== yearToken) {
      return toCompactHook([subjectCore, yearToken], 2, 18);
    }
    if (secondSubject) {
      return toCompactHook([subjectCore, secondSubject], 2, 18);
    }
    return toCompactHook([subjectCore], 1, 18);
  })();

  // Klasifikasi topik berdasarkan JUDUL TOPIK dulu agar tidak meleset gara-gara 1 kata di narasi!
  let category: ParsedTopicElements["category"] = "general";
  if (/(fakta\s+pahit|pahit|kenyataan|realita|krisis|indonesia|negara|ekonomi\s+ri|rakyat|sosial|pendidikan|pengangguran|phk|kemiskinan)/.test(topicLower)) {
    category = "bitter_truth";
  } else if (/(gaji|uang|kaya|investasi|saham|utang|hemat|frugal|bisnis|cuan|finansial|rupiah|tabung|menabung)/.test(topicLower)) {
    category = "finance";
  } else if (/(waktu|menit|jam|fokus|belajar|produktivitas|otak|tidur|kebiasaan|habit)/.test(topicLower)) {
    category = "productivity";
  } else if (/(kesalahan|jebakan|bahaya|rugi|gagal|salah|penipuan|scam|burnout|stres|racun|rusak|stop)/.test(topicLower)) {
    category = "warning";
  } else if (/(youtube|viral|konten|ai|algoritma|coding|teknologi|automasi|otomasi|affiliate|tiktok)/.test(topicLower)) {
    category = "tech_creator";
  } else if (/(sejarah|misteri|horor|sains|tersembunyi|konspirasi|aneh|eksperimen)/.test(combinedLower)) {
    category = "mystery_history";
  }

  return {
    subjectPhrase,
    subjectCore,
    yearToken,
    unitMetric,
    listPhrase,
    category,
  };
}

/**
 * Menyusun paket lengkap 3 Variasi Thumbnail JELAS, SPESIFIK TOPIK, & PENASARAN (A/B/C) + Unsur SEO.
 * Menjamin TIDAK PERNAH membuat teks ambigu seperti "CUMA 3 ?" atau gabungan kata ngaco seperti "PAHIT CUAN".
 */
export function buildSeoThumbnailPackage(input: {
  topic: string;
  narration?: string;
  aspect?: ThumbnailAspect;
  backgroundImageUrl?: string;
}): ThumbnailSeoPackage {
  const topic = input.topic.trim() || "Strategi Produktivitas Kerja Cepat";
  const narration = input.narration ?? "";
  const aspect: ThumbnailAspect = input.aspect ?? "16:9";
  const { primaryKeyword, secondaryKeywords } = extractThumbnailSeoKeywords(
    topic,
    narration,
  );
  const parsed = parseTopicForClearThumbnail(topic, narration);

  const sub = parsed.subjectPhrase; // mis. "INDONESIA 2026" atau "KONTEN YOUTUBE"
  const yr = parsed.yearToken;
  const metric = parsed.unitMetric; // mis. "15 MENIT", "5 JUTA", "90%"
  const listBadge = parsed.listPhrase; // mis. "3 FAKTA PAHIT", "5 KESALAHAN"

  // Bangun 3 variasi kalimat UTUH, JELAS maknanya, 100% selaras topik, & kuat curiosity gap-nya!
  let varA: { badge: string; top: string; accent: string };
  let varB: { badge: string; top: string; accent: string };
  let varC: { badge: string; top: string; accent: string };

  if (parsed.category === "bitter_truth") {
    varA = {
      badge: listBadge || "FAKTA PAHIT",
      top: sub, // mis. "INDONESIA 2026"
      accent: "BIKIN KAGET!", // Jelas: "3 FAKTA PAHIT | INDONESIA 2026 BIKIN KAGET!"
    };
    varB = {
      badge: "JANJI VS REALITA",
      top: "YANG DIKIRA ✕",
      accent: yr ? `REALITA ${yr} ✓` : "REALITANYA! ✓",
    };
    varC = {
      badge: "WAJIB SIAP-SIAP",
      top: yr ? `NASIB ${yr}?` : `${parsed.subjectCore}?`,
      accent: "DATA ASLINYA!",
    };
  } else if (parsed.category === "finance") {
    varA = {
      badge: listBadge || (metric ? `DATA ${metric}` : "BONGKAR FAKTA"),
      top: metric ? `${parsed.subjectCore} ${metric}` : sub,
      accent: "TERNYATA BOCOR!",
    };
    varB = {
      badge: "BEDANYA JAUH",
      top: "CARA BOROS ✕",
      accent: "TRIK HEMAT ✓",
    };
    varC = {
      badge: "BUKTI NYATA",
      top: `RAHASIA ${parsed.subjectCore}`,
      accent: "CEPAT NAIK!",
    };
  } else if (parsed.category === "warning") {
    varA = {
      badge: listBadge || "JANGAN KENA",
      top: metric ? `CUMA ${metric}?` : "STOP CARA INI!",
      accent: sub,
    };
    varB = {
      badge: "SALAH VS BENAR",
      top: "CARA LAMA ✕",
      accent: "SOLUSI AMAN ✓",
    };
    varC = {
      badge: "DAMPAK NYATA",
      top: `JEBAKAN ${parsed.subjectCore}`,
      accent: "BIKIN RUGI!",
    };
  } else if (parsed.category === "tech_creator") {
    varA = {
      badge: listBadge || "TRIK RAHASIA",
      top: metric ? `CUMA ${metric}?` : "TERNYATA INI!",
      accent: sub,
    };
    varB = {
      badge: "BEDANYA JAUH",
      top: "CARA LAMA ✕",
      accent: "TRIK BARU ✓",
    };
    varC = {
      badge: "BUKTI NYATA",
      top: `RAHASIA ${parsed.subjectCore}`,
      accent: "HASIL MELEDAK!",
    };
  } else if (parsed.category === "productivity") {
    varA = {
      badge: listBadge || (metric ? `FAKTA ${metric}` : "JARANG TAHU"),
      top: metric ? `CUMA ${metric}?` : "STOP CARA LAMA!",
      accent: sub,
    };
    varB = {
      badge: "SALAH VS BENAR",
      top: "CAPEK DOANG ✕",
      accent: "FOKUS CEPAT ✓",
    };
    varC = {
      badge: "BUKTI NYATA",
      top: `EFEK ${metric || parsed.subjectCore}`,
      accent: "BERUBAH TOTAL!",
    };
  } else {
    varA = {
      badge: listBadge || "JARANG DIBAHAS",
      top: sub,
      accent: "BIKIN KAGET!",
    };
    varB = {
      badge: "MITOS VS FAKTA",
      top: "MITOS LAMA ✕",
      accent: "FAKTA NYATA ✓",
    };
    varC = {
      badge: "BUKTI NYATA",
      top: `RAHASIA ${parsed.subjectCore}`,
      accent: "TERBONGKAR!",
    };
  }

  const varATop = toCompactHook([varA.top], 3, 18);
  const varAAccent = toCompactHook([varA.accent], 3, 18);
  const varBTop = toCompactHook([varB.top], 3, 18);
  const varBAccent = toCompactHook([varB.accent], 3, 18);
  const varCTop = toCompactHook([varC.top], 3, 18);
  const varCAccent = toCompactHook([varC.accent], 3, 18);

  const makeSpec = (
    archetype: ThumbnailArchetype,
    headlineTop: string,
    headlineAccent: string,
    badgeText: string,
    accentColor: string,
    mascotEmotion: AnimeHostExpression,
  ): ThumbnailSpec => ({
    aspect,
    archetype,
    headlineTop,
    headlineAccent,
    badgeText,
    accentColor,
    mascotEmotion,
    showSafeZone: false,
    ...(input.backgroundImageUrl
      ? { backgroundImageUrl: input.backgroundImageUrl }
      : {}),
  });

  const varAEmotion: AnimeHostExpression =
    parsed.category === "bitter_truth" ||
    parsed.category === "finance" ||
    parsed.category === "warning"
      ? "shocked"
      : "idea";

  const cleanTopicTitle = topic.length > 66 ? `${topic.slice(0, 63).trim()}...` : topic;
  const companionTitleA = `${cleanTopicTitle} (${listBadge ? "Bongkar Fakta Nyata" : metric ? `Bukti ${metric}` : "Fakta Mengejutkan!"})`;
  const companionTitleB = `Jangan Salah Lagi! ${cleanTopicTitle}`;
  const companionTitleC = `Ternyata Ini Realita ${sub}: ${cleanTopicTitle}`;

  const variations: [
    ThumbnailSeoVariation,
    ThumbnailSeoVariation,
    ThumbnailSeoVariation,
  ] = [
    {
      id: "A",
      angleLabel: "A · Kejutan & Fakta Jelas",
      ctrTrigger:
        "Langsung menyebut subjek nyata topik + ekspresi kaget/ide + pemicu penasaran tanpa ambigu",
      spec: makeSpec(
        "editorial_cutout",
        varATop,
        varAAccent,
        varA.badge.slice(0, 16),
        "#facc15",
        varAEmotion,
      ),
      companionTitle: companionTitleA.slice(0, 95),
      visualHookDirective:
        "dramatic Studio Ghibli warm golden-hour scene with a vivid topic prop glowing on the right half, clean dark uncluttered negative space on the left half for bold YouTube typography",
    },
    {
      id: "B",
      angleLabel: "B · Kontras Ekspektasi vs Realita",
      ctrTrigger:
        "Perbandingan diagonal merah vs hijau yang langsung dipahami dalam 1 detik",
      spec: makeSpec(
        "split_vs",
        varBTop,
        varBAccent,
        varB.badge.slice(0, 16),
        "#f43f5e",
        "authoritative",
      ),
      companionTitle: companionTitleB.slice(0, 95),
      visualHookDirective:
        "dramatic dual-lighting contrast scene: left half bathed in tense crimson-red shadows showing struggle and illusion, right half illuminated in vibrant golden-emerald clarity showing reality and breakthrough, high-energy YouTube comparison thumbnail",
    },
    {
      id: "C",
      angleLabel: "C · Misteri & Bukti Nyata",
      ctrTrigger:
        "Sorotan lingkaran fokus + ekspresi penasaran + pertanyaan spesifik topik yang bikin wajib klik",
      spec: makeSpec(
        "proof_magnifier",
        varCTop,
        varCAccent,
        varC.badge.slice(0, 16),
        "#22d3ee",
        "curious",
      ),
      companionTitle: companionTitleC.slice(0, 95),
      visualHookDirective:
        "mysterious dramatic spotlight illuminating a single intriguing glowing topic clue object strictly on the right half against deep moody dark shadows, clean dark negative space on left half, intense cinematic suspense thumbnail lighting",
    },
  ];

  const seoTags = Array.from(
    new Set([
      primaryKeyword,
      ...secondaryKeywords.slice(0, 5),
      `${primaryKeyword} indonesia`,
      `tips ${primaryKeyword}`,
      aspect === "9:16" ? "youtube shorts indonesia" : "edukasi youtube indonesia",
    ]),
  ).slice(0, 10);

  const seoFilename = buildSeoThumbnailFilename(topic, "A", aspect);
  const altText = `Thumbnail ${aspect === "9:16" ? "YouTube Shorts" : "YouTube"} tentang ${topic} — menyoroti ${primaryKeyword} dengan teks kontras tinggi "${varATop} ${varAAccent}".`;

  return {
    topic,
    primaryKeyword,
    secondaryKeywords,
    seoFilename,
    altText,
    companionTitle: companionTitleA.slice(0, 95),
    seoTags,
    variations,
  };
}

/**
 * Audit deterministik skor SEO & CTR Thumbnail (0–100) berdasarkan isi dokumen kanvas nyata.
 */
export function evaluateThumbnailSeoScore(
  doc: ThumbnailDocument,
  topic: string,
  companionTitle?: string,
): ThumbnailSeoAuditResult {
  const { primaryKeyword, secondaryKeywords, numbers } =
    extractThumbnailSeoKeywords(topic);
  const visibleTexts = doc.layers
    .filter((l) => l.visible && l.kind === "text")
    .map((l) => (l.kind === "text" ? l.text.trim() : ""))
    .filter(Boolean);
  const combinedText = visibleTexts.join(" ").trim();
  const combinedLower = combinedText.toLowerCase();
  const wordList = normalizeWords(combinedText);

  // 1. Relevansi Keyword Topik (25 poin)
  const keywordTokens = [
    ...primaryKeyword.split(" "),
    ...secondaryKeywords.slice(0, 4),
    ...numbers.map((n) => n.toLowerCase()),
  ].filter((t) => t.length >= 2);
  const matchedKeywords = keywordTokens.filter((kw) =>
    combinedLower.includes(kw),
  );
  const hasKeywordMatch = matchedKeywords.length >= 1;

  // 2. Keterbacaan Mobile <= 5 kata hook total (20 poin)
  const conciseHook = wordList.length >= 2 && wordList.length <= 6;

  // 3. Anti-Duplikasi Judul Video (20 poin)
  const titleRef = (companionTitle || topic).toLowerCase().trim();
  const titleWords = new Set(normalizeWords(titleRef));
  const overlapCount = wordList.filter((w) => titleWords.has(w.toLowerCase())).length;
  const overlapRatio =
    titleWords.size > 0 ? overlapCount / Math.max(1, titleWords.size) : 0;
  const notFullDuplicate = combinedLower.length > 0 && overlapRatio < 0.85;

  // 4. Visual Relevan / Maskot Ekspresif Terpasang (20 poin)
  const hasVisualLayer =
    Boolean(doc.background.imageUrl) ||
    doc.layers.some(
      (l) =>
        l.visible &&
        l.kind === "image" &&
        (Boolean(l.imageUrl) || Boolean(l.mascotPreset)),
    );

  // 5. Kontras Scrim & Bebas Zona Durasi YouTube 10:24 (pojok kanan bawah x > 78%, y > 78%) (15 poin)
  const textBlockedByDuration = doc.layers.some(
    (l) => l.visible && l.kind === "text" && l.x > 0.78 && l.y > 0.78,
  );
  const hasGoodContrast =
    !textBlockedByDuration &&
    (doc.background.scrimMode !== "none" ||
      doc.layers.some((l) => l.visible && l.kind === "text" && l.strokeWidth >= 6));

  const checks: ThumbnailSeoAuditCheck[] = [
    {
      id: "keyword_relevance",
      label: "Relevansi Keyword Topik",
      passed: hasKeywordMatch,
      detail: hasKeywordMatch
        ? `Memuat keyword relevan: "${matchedKeywords[0]}"`
        : `Tambahkan 1 kata kunci dari "${primaryKeyword}" ke teks thumbnail.`,
      weight: 25,
    },
    {
      id: "mobile_readability",
      label: "Hook Ringkas Layar HP (2–6 kata)",
      passed: conciseHook,
      detail: conciseHook
        ? `${wordList.length} kata — terbaca tajam di layar HP 160×90 px.`
        : `Saat ini ${wordList.length} kata — idealnya 2–6 kata singkat & tajam.`,
      weight: 20,
    },
    {
      id: "title_complement",
      label: "Melengkapi Judul SEO (Anti-Duplikat)",
      passed: notFullDuplicate,
      detail: notFullDuplicate
        ? "Teks thumbnail melengkapi judul video tanpa menyalin utuh."
        : "Hindari menyalin seluruh judul video ke thumbnail.",
      weight: 20,
    },
    {
      id: "relevant_visual",
      label: "Latar / Visual Topik Terpasang",
      passed: hasVisualLayer,
      detail: hasVisualLayer
        ? "Menggunakan visual relevan proyek (bukan latar polos)."
        : "Pasang latar gambar AI / frame scene agar CTR jauh lebih tinggi.",
      weight: 20,
    },
    {
      id: "contrast_safezone",
      label: "Kontras Tinggi & Outline Tajam",
      passed: hasGoodContrast,
      detail: hasGoodContrast
        ? "Scrim gelap / outline teks aktif untuk kontras tinggi."
        : "Aktifkan Scrim Gelap atau Outline Teks >= 6px.",
      weight: 15,
    },
  ];

  const score = checks.reduce(
    (sum, item) => sum + (item.passed ? item.weight : 0),
    0,
  );
  const grade: ThumbnailSeoAuditResult["grade"] =
    score >= 90 ? "S" : score >= 75 ? "A" : score >= 55 ? "B" : "C";

  return { score, grade, checks };
}
