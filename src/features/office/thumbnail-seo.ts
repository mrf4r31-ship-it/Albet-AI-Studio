import type {
  ThumbnailArchetype,
  ThumbnailAspect,
  ThumbnailDocument,
  ThumbnailSpec,
} from "./thumbnail-engine.ts";

export interface ThumbnailSeoVariation {
  id: "A" | "B" | "C";
  angleLabel: string;
  ctrTrigger: string;
  spec: ThumbnailSpec;
  companionTitle: string;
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
  const numbers = [
    ...topic.matchAll(/\b\d+(?:[.,]\d+)?\s*(?:menit|detik|jam|hari|tahun|%|x|ribu|juta)?\b/gi),
  ]
    .map((m) => m[0].trim())
    .filter(Boolean);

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

function toCompactHook(words: readonly string[], maxWords = 2, maxChars = 16): string {
  const joined = words
    .filter(Boolean)
    .slice(0, maxWords)
    .join(" ")
    .toUpperCase()
    .trim();
  if (joined.length <= maxChars) {
    return joined;
  }
  return joined.slice(0, maxChars).trim();
}

/**
 * Menyusun paket lengkap 3 Variasi Thumbnail Relevan Topik (A/B/C) + Unsur SEO
 * (Keyword Utama, Nama File SEO, Alt-Text, Judul Pendamping Anti-Duplikat, & Tag SEO).
 */
export function buildSeoThumbnailPackage(input: {
  topic: string;
  narration?: string;
  aspect?: ThumbnailAspect;
  backgroundImageUrl?: string;
}): ThumbnailSeoPackage {
  const topic = input.topic.trim() || "Strategi Produktivitas Kerja Cepat";
  const aspect: ThumbnailAspect = input.aspect ?? "16:9";
  const { primaryKeyword, secondaryKeywords, numbers } =
    extractThumbnailSeoKeywords(topic, input.narration ?? "");

  const keyTokens = primaryKeyword
    .split(" ")
    .filter((w) => w.length >= 2)
    .map((w) => w.toUpperCase());
  const secondaryTokens = secondaryKeywords.map((w) => w.toUpperCase());
  const mainNum = numbers[0]?.toUpperCase();

  // Variasi A: Data/Angka Kontras + Keyword Inti (Editorial Cutout)
  const varATop = mainNum
    ? toCompactHook([mainNum, keyTokens[0] ?? "FAKTA"], 2, 16)
    : toCompactHook(keyTokens.slice(0, 2), 2, 16) || "FAKTA NYATA";
  const varAAccent =
    toCompactHook(
      mainNum ? keyTokens.slice(1, 3) : secondaryTokens.slice(1, 3),
      2,
      16,
    ) || "TERBUKTI AMPUH";

  // Variasi B: Rasa Penasaran / Kontras Masalah vs Solusi (Split VS)
  const varBTop =
    toCompactHook([keyTokens[0] ?? "CARA", "SALAH?"], 2, 16) || "MASIH SALAH?";
  const varBAccent =
    toCompactHook(["INI", keyTokens[1] ?? secondaryTokens[0] ?? "SOLUSINYA"], 2, 16) ||
    "INI CARANYA";

  // Variasi C: Bukti Cepat & Keunggulan Hasil (Proof Magnifier)
  const varCTop =
    toCompactHook(["RAHASIA", keyTokens[0] ?? "FOKUS"], 2, 16) || "RAHASIA CEPAT";
  const varCAccent =
    toCompactHook(
      mainNum ? [mainNum, "BERHASIL"] : [keyTokens[1] ?? "HASIL", "2X LIPAT"],
      2,
      16,
    ) || "HASIL 2X LIPAT";

  const makeSpec = (
    archetype: ThumbnailArchetype,
    headlineTop: string,
    headlineAccent: string,
    badgeText: string,
    accentColor: string,
  ): ThumbnailSpec => ({
    aspect,
    archetype,
    headlineTop,
    headlineAccent,
    badgeText,
    accentColor,
    showSafeZone: false,
    ...(input.backgroundImageUrl
      ? { backgroundImageUrl: input.backgroundImageUrl }
      : {}),
  });

  const cleanTopicTitle = topic.length > 68 ? `${topic.slice(0, 65).trim()}...` : topic;
  const companionTitleA = `${cleanTopicTitle} (${mainNum ? `Bukti ${mainNum}` : "Panduan Lengkap"})`;
  const companionTitleB = `Jangan Salah Lagi! ${cleanTopicTitle}`;
  const companionTitleC = `Rahasia ${primaryKeyword
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")}: ${cleanTopicTitle}`;

  const variations: [
    ThumbnailSeoVariation,
    ThumbnailSeoVariation,
    ThumbnailSeoVariation,
  ] = [
    {
      id: "A",
      angleLabel: "A · Data & Keyword Utama",
      ctrTrigger: "Angka/fakta relevan langsung + keyword pencarian utama",
      spec: makeSpec(
        "editorial_cutout",
        varATop,
        varAAccent,
        mainNum ? `DATA ${mainNum}`.slice(0, 14) : "WAJIB TAHU",
        "#facc15",
      ),
      companionTitle: companionTitleA.slice(0, 95),
    },
    {
      id: "B",
      angleLabel: "B · Kontras Masalah vs Solusi",
      ctrTrigger: "Pemicu penasaran (Salah vs Benar) tanpa duplikasi judul",
      spec: makeSpec(
        "split_vs",
        varBTop,
        varBAccent,
        "JANGAN SALAH",
        "#f43f5e",
      ),
      companionTitle: companionTitleB.slice(0, 95),
    },
    {
      id: "C",
      angleLabel: "C · Bukti & Hasil Cepat",
      ctrTrigger: "Janji hasil konkret + fokus kaca pembesar visual",
      spec: makeSpec(
        "proof_magnifier",
        varCTop,
        varCAccent,
        "TERBUKTI",
        "#34d399",
      ),
      companionTitle: companionTitleC.slice(0, 95),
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

  // 4. Visual Relevan Terpasang (20 poin)
  const hasVisualLayer =
    Boolean(doc.background.imageUrl) ||
    doc.layers.some((l) => l.visible && l.kind === "image" && Boolean(l.imageUrl));

  // 5. Kontras Scrim & Safe-Zone Durasi YouTube (15 poin)
  const hasGoodContrast =
    doc.background.scrimMode !== "none" ||
    doc.layers.some((l) => l.visible && l.kind === "text" && l.strokeWidth >= 6);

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
