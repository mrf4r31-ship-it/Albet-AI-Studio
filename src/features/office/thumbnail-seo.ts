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

function detectCuriosityAngle(
  topic: string,
  narration: string,
): {
  shockPrefix: string;
  shockBadge: string;
  vsLeftLabel: string;
  vsRightLabel: string;
  mysteryHook: string;
  mysteryPayoff: string;
} {
  const combined = `${topic} ${narration}`.toLowerCase();
  if (/(gaji|uang|kaya|investasi|saham|utang|hemat|frugal|bisnis|cuan|ekonomi|finansial|rupiah)/.test(combined)) {
    return {
      shockPrefix: "TERNYATA BOCOR!",
      shockBadge: "BONGKAR FAKTA",
      vsLeftLabel: "SALAH ✕",
      vsRightLabel: "CUAN ✓",
      mysteryHook: "RAHASIA",
      mysteryPayoff: "DISEMBUNYIKAN!",
    };
  }
  if (/(kesalahan|jebakan|bahaya|rugi|gagal|salah|penipuan|scam|burnout|stres|racun|rusak)/.test(combined)) {
    return {
      shockPrefix: "STOP SEKARANG!",
      shockBadge: "JANGAN KENA",
      vsLeftLabel: "JEBAKAN ✕",
      vsRightLabel: "AMAN ✓",
      mysteryHook: "EFEKNYA",
      mysteryPayoff: "BIKIN KAGET!",
    };
  }
  if (/(waktu|menit|jam|cepat|fokus|belajar|produktivitas|otak|tidur|kebiasaan|habit)/.test(combined)) {
    return {
      shockPrefix: "90% SALAH!",
      shockBadge: "JARANG TAHU",
      vsLeftLabel: "CAPEK ✕",
      vsRightLabel: "CEPAT ✓",
      mysteryHook: "KENAPA",
      mysteryPayoff: "EFEKNYA GILA?",
    };
  }
  if (/(sejarah|misteri|horor|fakta|sains|tersembunyi|konspirasi|aneh|eksperimen)/.test(combined)) {
    return {
      shockPrefix: "TERBONGKAR!",
      shockBadge: "FAKTA ANEH",
      vsLeftLabel: "MITOS ✕",
      vsRightLabel: "NYATA ✓",
      mysteryHook: "KENAPA",
      mysteryPayoff: "BISA GINI?!",
    };
  }
  if (/(youtube|viral|konten|ai|algoritma|coding|teknologi|affiliate|tiktok)/.test(combined)) {
    return {
      shockPrefix: "TERNYATA INI!",
      shockBadge: "TRIK RAHASIA",
      vsLeftLabel: "SEPI ✕",
      vsRightLabel: "MELEDAK ✓",
      mysteryHook: "RAHASIA",
      mysteryPayoff: "JARANG DIBAHAS",
    };
  }
  return {
    shockPrefix: "TERNYATA SALAH!",
    shockBadge: "JARANG TAHU",
    vsLeftLabel: "SALAH ✕",
    vsRightLabel: "BENAR ✓",
    mysteryHook: "KENAPA",
    mysteryPayoff: "BARU TAHU?!",
  };
}

/**
 * Menyusun paket lengkap 3 Variasi Thumbnail Penasaran & Relevan Topik (A/B/C) + Unsur SEO
 * (Keyword Utama, Nama File SEO, Alt-Text, Judul Pendamping Anti-Duplikat, Visual Hook, & Tag SEO).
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
  const { primaryKeyword, secondaryKeywords, numbers } =
    extractThumbnailSeoKeywords(topic, narration);
  const angle = detectCuriosityAngle(topic, narration);

  const keyTokens = primaryKeyword
    .split(" ")
    .filter((w) => w.length >= 2)
    .map((w) => w.toUpperCase());
  const secondaryTokens = secondaryKeywords.map((w) => w.toUpperCase());
  const mainNum = numbers[0]?.toUpperCase();
  const coreWord = keyTokens[0] ?? secondaryTokens[0] ?? "FAKTA";
  const secondWord = keyTokens[1] ?? secondaryTokens[1] ?? "";

  // Variasi A: Curiosity Shock + Keyword Inti (Editorial Cutout — klik penasaran tertinggi)
  const varATop = mainNum
    ? toCompactHook(["CUMA", mainNum, "?"], 3, 16)
    : toCompactHook([angle.shockPrefix], 2, 16);
  const varAAccent = mainNum
    ? toCompactHook([coreWord, "TERBONGKAR!"], 2, 16)
    : toCompactHook([coreWord, secondWord || "TERBONGKAR!"], 2, 16);

  // Variasi B: Kontras Ekstrem Masalah vs Solusi (Split VS)
  const varBTop = toCompactHook([coreWord, angle.vsLeftLabel], 2, 16);
  const varBAccent = toCompactHook(
    [secondWord || "TRIK", angle.vsRightLabel],
    2,
    16,
  );

  // Variasi C: Open-Loop Misteri & Bukti Mengejutkan (Proof Magnifier)
  const varCTop = toCompactHook([angle.mysteryHook, coreWord], 2, 16);
  const varCAccent = mainNum
    ? toCompactHook([mainNum, "BIKIN KAGET!"], 3, 16)
    : toCompactHook([angle.mysteryPayoff], 2, 16);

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

  const cleanTopicTitle = topic.length > 66 ? `${topic.slice(0, 63).trim()}...` : topic;
  const companionTitleA = `${cleanTopicTitle} (${mainNum ? `Fakta ${mainNum} yang Jarang Dibahas` : "Fakta Mengejutkan!"})`;
  const companionTitleB = `Jangan Salah Lagi! ${cleanTopicTitle}`;
  const companionTitleC = `Ternyata Ini Rahasia ${primaryKeyword
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")} — ${cleanTopicTitle}`;

  const variations: [
    ThumbnailSeoVariation,
    ThumbnailSeoVariation,
    ThumbnailSeoVariation,
  ] = [
    {
      id: "A",
      angleLabel: "A · Kejutan & Curiosity Gap",
      ctrTrigger:
        "Memicu penasaran seketika lewat kontras fakta tersembunyi + keyword inti",
      spec: makeSpec(
        "editorial_cutout",
        varATop,
        varAAccent,
        mainNum ? `FAKTA ${mainNum}`.slice(0, 14) : angle.shockBadge,
        "#facc15",
      ),
      companionTitle: companionTitleA.slice(0, 95),
      visualHookDirective:
        "dramatic wide-eyed shocked expressive character on the right reacting to a glowing surprising topic prop, intense warm-golden and cool-cyan rim lighting, high micro-contrast, clean dark negative space on left for bold typography",
    },
    {
      id: "B",
      angleLabel: "B · Kontras Ekstrem (Salah vs Benar)",
      ctrTrigger:
        "Dual-kontras visual merah vs hijau yang memaksa penonton cek mana yang benar",
      spec: makeSpec(
        "split_vs",
        varBTop,
        varBAccent,
        "BEDANYA JAUH",
        "#f43f5e",
      ),
      companionTitle: companionTitleB.slice(0, 95),
      visualHookDirective:
        "dramatic dual-lighting contrast scene: left half bathed in tense crimson-red shadows showing struggle and chaos, right half illuminated in vibrant golden-emerald clarity showing breakthrough triumph, high-energy YouTube comparison thumbnail",
    },
    {
      id: "C",
      angleLabel: "C · Misteri & Bukti Mengejutkan",
      ctrTrigger:
        "Sorotan lingkaran fokus + pertanyaan terbuka yang bikin penonton wajib klik",
      spec: makeSpec(
        "proof_magnifier",
        varCTop,
        varCAccent,
        "BUKTI NYATA",
        "#22d3ee",
      ),
      companionTitle: companionTitleC.slice(0, 95),
      visualHookDirective:
        "mysterious dramatic close-up spotlight illuminating a single intriguing glowing topic clue object on the right side against deep moody dark shadows, curious silhouette peering in, intense cinematic suspense thumbnail lighting",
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
