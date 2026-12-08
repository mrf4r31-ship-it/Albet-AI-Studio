import type {
  ThumbnailArchetype,
  ThumbnailAspect,
  ThumbnailDocument,
  ThumbnailSpec,
} from "./thumbnail-engine.ts";
import type { AnimeHostExpression } from "./puppet-engine.ts";
import {
  buildDistinctFallbackHeadlineSet,
  containsForbiddenThumbnailCliche,
  countHeadlineWords,
  normalizeHeadlinePart,
  type ThumbnailHeadlineCopy,
} from "./thumbnail-headline.ts";

export {
  FORBIDDEN_THUMBNAIL_CLICHES,
  THUMBNAIL_HEADLINE_SYSTEM_PROMPT,
  buildIntactFallbackHeadline,
  buildThumbnailHeadlinePrompt,
  sanitizeThumbnailHeadlinePair,
  validateThumbnailHeadline,
  type ThumbnailHeadlineCopy,
} from "./thumbnail-headline.ts";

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

interface ParsedTopicElements {
  /** Tahun bila ada di topik (mis. "2026") */
  yearToken: string | null;
  /** Angka + satuan waktu/nilai yang bermakna utuh (mis. "15 MENIT", "90%", "5 JUTA") */
  unitMetric: string | null;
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
    yearToken,
    unitMetric,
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
  /** Headline hasil LLM (urutan A, B, C) yang sudah divalidasi; bila kosong dipakai klausa utuh. */
  headlines?: readonly (ThumbnailHeadlineCopy | null | undefined)[];
  /** Kandidat frasa utuh dari hook / onScreenText naskah agar variasi A/B/C unik & singkat. */
  fallbackCandidates?: readonly (string | undefined | null)[];
}): ThumbnailSeoPackage {
  const topic = input.topic.trim() || "Strategi Produktivitas Kerja Cepat";
  const narration = input.narration ?? "";
  const aspect: ThumbnailAspect = input.aspect ?? "16:9";
  const { primaryKeyword, secondaryKeywords } = extractThumbnailSeoKeywords(
    topic,
    narration,
  );
  const parsed = parseTopicForClearThumbnail(topic, narration);

  const metric = parsed.unitMetric; // mis. "15 MENIT", "5 JUTA", "90%"

  // Headline TIDAK dipotong/ditempel acak. Prioritas: hasil LLM (input.headlines) yang sudah divalidasi,
  // lalu 3 klausa pendek utuh yang BERBEDA dari topik + hook + teks layar proyek.
  const intactFallbacks = buildDistinctFallbackHeadlineSet([
    topic,
    ...(input.fallbackCandidates ?? []),
  ]);
  const pickHeadline = (idx: number): ThumbnailHeadlineCopy => {
    const supplied = input.headlines?.[idx];
    if (
      supplied &&
      supplied.top_text.trim() &&
      supplied.highlight_text.trim() &&
      !containsForbiddenThumbnailCliche(`${supplied.top_text} ${supplied.highlight_text}`)
    ) {
      return {
        top_text: normalizeHeadlinePart(supplied.top_text),
        highlight_text: normalizeHeadlinePart(supplied.highlight_text),
      };
    }
    const fb = intactFallbacks[idx] ?? intactFallbacks[0];
    return { top_text: fb.top_text, highlight_text: fb.highlight_text };
  };

  const pairA = pickHeadline(0);
  const pairB = pickHeadline(1);
  const pairC = pickHeadline(2);

  const varATop = pairA.top_text;
  const varAAccent = pairA.highlight_text;
  const varBTop = pairB.top_text;
  const varBAccent = pairB.highlight_text;
  const varCTop = pairC.top_text;
  const varCAccent = pairC.highlight_text;

  const makeSpec = (
    archetype: ThumbnailArchetype,
    topText: string,
    highlightText: string,
    accentColor: string,
    mascotEmotion: AnimeHostExpression,
  ): ThumbnailSpec => ({
    aspect,
    archetype,
    headlineTop: topText,
    headlineAccent: highlightText,
    top_text: topText,
    highlight_text: highlightText,
    badgeText: "",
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

  const trimWordSafe = (raw: string, maxLen: number): string => {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (clean.length <= maxLen) return clean;
    const cut = clean.slice(0, maxLen - 1);
    const lastSpace = cut.lastIndexOf(" ");
    const safe = lastSpace > maxLen * 0.55 ? cut.slice(0, lastSpace) : cut;
    return `${safe.replace(/[\s,.;:!?-]+$/, "")}…`;
  };
  const companionTitleA = metric
    ? trimWordSafe(`${topic} — Panduan Lengkap (${metric})`, 92)
    : trimWordSafe(topic, 92);
  const companionTitleB =
    topic.length > 62
      ? trimWordSafe(topic, 92)
      : trimWordSafe(`${topic} | Kebiasaan yang Sering Salah`, 92);
  const companionTitleC =
    topic.length > 62
      ? trimWordSafe(topic, 92)
      : trimWordSafe(`${topic} | Poin Penting & Contoh Nyata`, 92);

  const variations: [
    ThumbnailSeoVariation,
    ThumbnailSeoVariation,
    ThumbnailSeoVariation,
  ] = [
    {
      id: "A",
      angleLabel: "A · Hook Tajam & Curiosity Gap",
      ctrTrigger:
        "2-4 kata natural dengan hirarki ukuran tegas (highlight 38% lebih besar) & tanpa badge klise",
      spec: makeSpec(
        "editorial_cutout",
        varATop,
        varAAccent,
        "#facc15",
        varAEmotion,
      ),
      companionTitle: companionTitleA.slice(0, 95),
      visualHookDirective:
        "dramatic Studio Ghibli warm golden-hour scene with a vivid topic prop glowing on the right half, clean dark uncluttered negative space on the left half for bold YouTube typography",
    },
    {
      id: "B",
      angleLabel: "B · Kontras VS Proporsional",
      ctrTrigger:
        "Perbandingan diagonal merah vs hijau + maskot kanan lebih besar & seimbang dalam 1 detik",
      spec: makeSpec(
        "split_vs",
        varBTop,
        varBAccent,
        "#f43f5e",
        "authoritative",
      ),
      companionTitle: companionTitleB.slice(0, 95),
      visualHookDirective:
        "dramatic dual-lighting contrast scene: left half bathed in tense crimson-red shadows showing struggle and illusion, right half illuminated in vibrant golden-emerald clarity showing reality and breakthrough, high-energy YouTube comparison thumbnail",
    },
    {
      id: "C",
      angleLabel: "C · Sorotan Fokus & Angka Kuat",
      ctrTrigger:
        "Lingkaran sorotan tajam + ekspresi penasaran + angka/kata inti raksasa yang bikin wajib klik",
      spec: makeSpec(
        "proof_magnifier",
        varCTop,
        varCAccent,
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

  // 2. Keterbacaan Mobile <= 4-5 kata hook total & bebas klise AI (20 poin)
  const hasForbiddenCliche = containsForbiddenThumbnailCliche(combinedText);
  const headlineWordCount = countHeadlineWords(combinedText);
  const conciseHook = headlineWordCount >= 2 && headlineWordCount <= 8 && !hasForbiddenCliche;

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

  // 5. Kontras Scrim / Multi-Layer Soft Drop-Shadow & Bebas Zona Durasi YouTube 10:24 (15 poin)
  const textBlockedByDuration = doc.layers.some(
    (l) => l.visible && l.kind === "text" && l.x > 0.78 && l.y > 0.78,
  );
  const hasGoodContrast =
    !textBlockedByDuration &&
    (doc.background.scrimMode !== "none" ||
      doc.layers.some(
        (l) => l.visible && l.kind === "text" && (l.shadow || l.strokeWidth >= 2),
      ));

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
      label: "Hook Ringkas Layar HP (3–5 kata ideal, Bebas Klise AI)",
      passed: conciseHook,
      detail: hasForbiddenCliche
        ? 'Hindari kata klise AI ("Bongkar Fakta", "Bukti Nyata", "Rahasia", "Salah vs Benar", "Ternyata").'
        : conciseHook
          ? `${headlineWordCount} kata — langsung terbaca di layar HP 160×90 px.`
          : `Saat ini ${headlineWordCount} kata — idealnya 3–5 kata utuh & punchy.`,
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
      label: "Kontras Tinggi & Soft Drop-Shadow",
      passed: hasGoodContrast,
      detail: hasGoodContrast
        ? "Scrim gelap & multi-layer soft drop-shadow aktif untuk keterbacaan bersih."
        : "Aktifkan Scrim Gelap atau Soft Drop-Shadow pada teks.",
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
