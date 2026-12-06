import { EMPLOYEE_ROLES } from "./agent-types.ts";
import {
  EMPLOYEE_SKILL_PROFILES,
  getEmployeePresetDirective,
} from "./employee-skills.ts";
import { REFERENCE_STYLE_PRESETS } from "./reference-style-dna.ts";
import {
  buildDeterministicSocialCopyPack,
  generateSocialCopyWithAi,
} from "./social-caption-client.ts";
import { TaskStore } from "./task-store.ts";
import {
  analyzeReferenceThumbnailPixels,
  buildCuriosityThumbnailVisualPrompt,
  buildThumbnailSpecFromReference,
  deconstructReferenceThumbnailToDocument,
  generateAiThumbnailBackgroundFromReference,
} from "./thumbnail-reference-client.ts";
import {
  buildSeoThumbnailPackage,
  evaluateThumbnailSeoScore,
} from "../features/office/thumbnail-seo.ts";
import {
  OFFICE_WAYPOINTS,
  createInitialOfficeSimulation,
  findOfficePath,
} from "../features/office/office-simulation.ts";
import {
  buildThumbnailVariations,
  createNewShapeLayer,
  createNewTextLayer,
  createThumbnailDocumentFromSpec,
  hitTestThumbnailLayer,
} from "../features/office/thumbnail-engine.ts";

let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message} (actual=${String(actual)}, expected=${String(expected)})`,
    );
  }
}

async function runCase(
  name: string,
  fn: () => void | Promise<void>,
): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(error instanceof Error ? error.stack : String(error));
  }
}

await runCase(
  "Karyawan AI baru social_publisher terintegrasi di seluruh single source of truth",
  () => {
    assertEqual(EMPLOYEE_ROLES.length, 11, "Total karyawan AI harus 11");
    assert(
      EMPLOYEE_ROLES.includes("social_publisher"),
      "social_publisher harus ada di EMPLOYEE_ROLES",
    );

    const profile = EMPLOYEE_SKILL_PROFILES.social_publisher;
    assertEqual(
      profile.displayName,
      "Social Publisher",
      "Nama tampilan harus Social Publisher",
    );
    assert(profile.coreSkills.length >= 3, "Core skills minimal 3");
    assert(profile.qualityBenchmarks.length >= 2, "Benchmarks minimal 2");
    assert(profile.masteryRating >= 95, "Mastery rating minimal 95");
    assert(
      getEmployeePresetDirective("social_publisher", "animasi_edukasi").length > 20,
      "Arahan preset social_publisher harus informatif",
    );

    assert(Boolean(OFFICE_WAYPOINTS.social_publisher), "Waypoint harus ada");
    const path = findOfficePath("quality_control", "social_publisher");
    assert(path.length >= 1, "Path QC -> Social Publisher harus valid");

    const sim = createInitialOfficeSimulation(1_000);
    assert(Boolean(sim.agents.social_publisher), "Agent simulasi harus ada");

    const store = new TaskStore();
    const summaries = store.getRoleSummaries();
    assertEqual(summaries.length, 11, "TaskStore harus merangkum 11 role");
    assert(
      summaries.some((s) => s.role === "social_publisher"),
      "Summary social_publisher harus ada",
    );
  },
);

await runCase(
  "buildDeterministicSocialCopyPack menghasilkan caption anti-AI, hashtag & pinned comment untuk 3 platform",
  () => {
    const pack = buildDeterministicSocialCopyPack({
      topic: "3 kesalahan pemula saat belajar coding",
      format: "reels",
      videoStyle: "cartoon_2d",
      sceneNarrations: [
        "Banyak pemula langsung loncat ke framework berat sebelum paham logika dasar.",
        "Mulai dari proyek kecil 30 menit sehari agar skill coding nempel cepat.",
      ],
    });

    assertEqual(pack.mode, "DEMO", "Mode fallback harus DEMO");
    assertEqual(
      pack.providerUsed,
      "local_deterministic",
      "Provider harus local_deterministic",
    );
    assert(pack.youtube.title.includes("#Shorts"), "Judul Reels YT harus ada #Shorts");
    assert(
      pack.youtube.hashtags.every((t) => t.startsWith("#")),
      "Semua hashtag harus berawalan #",
    );
    assert(pack.tiktok.caption.length > 20, "Caption TikTok harus terisi");
    assert(
      pack.instagram_reels.pinnedComment.length > 10,
      "Pinned comment IG Reels harus terisi",
    );
    assert(
      !/di era digital|tidak dapat dipungkiri/i.test(pack.youtube.caption),
      "Caption wajib bebas klise AI",
    );
  },
);

await runCase(
  "generateSocialCopyWithAi mendukung Claude & fallback jujur sambil menyembunyikan API key saat error",
  async () => {
    const mockClaudeJson = JSON.stringify({
      youtube: {
        title: "Stop Belajar Coding Begini! 3 Jebakan Pemula",
        caption:
          "Tiga kebiasaan ini bikin progres coding jalan di tempat. Simak cara perbaikannya!",
        hashtags: ["#BelajarCoding", "#Shorts", "#ProgrammerPemula"],
        pinnedComment: "Kamu paling sering kena jebakan nomor berapa?",
      },
      tiktok: {
        title: "3 Kesalahan Fatal Pemula Coding",
        caption: "Jangan cuma nonton tutorial tanpa praktik. Save biar nggak lupa!",
        hashtags: ["#CodingIndonesia", "#FYP"],
        pinnedComment: "Bahasa pemrograman pertamamu apa?",
      },
      instagram_reels: {
        title: "Cara Benar Mulai Belajar Coding",
        caption:
          "Fokus bangun 1 proyek kecil dulu daripada koleksi 10 kursus.\n\nSimpan Reels ini!",
        hashtags: ["#ReelsIndonesia", "#TipsCoding"],
        pinnedComment: "Tulis target proyek pertamamu di komentar!",
      },
    });

    const aiResult = await generateSocialCopyWithAi(
      { topic: "3 kesalahan pemula belajar coding", format: "reels" },
      {
        provider: "claude",
        claudeApiKey: "sk-ant-test-secret-1234567890",
        useProxy: false,
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              model: "claude-sonnet-4-5-20250929",
              content: [{ type: "text", text: mockClaudeJson }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      },
    );

    assertEqual(aiResult.mode, "AI", "Mode AI harus aktif");
    assertEqual(aiResult.providerUsed, "claude", "Provider harus claude");
    assertEqual(
      aiResult.youtube.title,
      "Stop Belajar Coding Begini! 3 Jebakan Pemula",
      "Judul YouTube harus sesuai respons Claude",
    );
    assertEqual(
      aiResult.tiktok.pinnedComment,
      "Bahasa pemrograman pertamamu apa?",
      "Pinned comment TikTok harus sesuai respons Claude",
    );

    const secretKey = "sk-ant-supersecret-99999999";
    const fallbackResult = await generateSocialCopyWithAi(
      { topic: "Tips manajemen waktu", format: "youtube" },
      {
        provider: "claude",
        claudeApiKey: secretKey,
        useProxy: false,
        allowFallback: true,
        fetchImpl: async () =>
          new Response(`Quota exceeded for key ${secretKey}`, { status: 429 }),
      },
    );

    assertEqual(fallbackResult.mode, "DEMO", "Fallback 429 harus DEMO jujur");
    const reason = fallbackResult.fallbackReason ?? "";
    assert(reason.length > 0, "Alasan fallback wajib dicatat");
    assert(!reason.includes(secretKey), "API key wajib disensor dari fallbackReason");
  },
);

await runCase(
  "analyzeReferenceThumbnailPixels & buildThumbnailSpecFromReference mengkloning palet, rasio & arketipe referensi",
  () => {
    const pixels = new Uint8ClampedArray([
      220, 38, 38, 255, 220, 38, 38, 255, 15, 23, 82, 255, 15, 23, 82, 255,
      250, 204, 21, 255, 200, 30, 30, 255, 10, 18, 60, 255, 12, 20, 70, 255,
    ]);

    const analysis = analyzeReferenceThumbnailPixels({
      fileName: "ref-review-vs.png",
      naturalWidth: 1280,
      naturalHeight: 720,
      sampleWidth: 4,
      sampleHeight: 2,
      pixels,
    });

    assertEqual(analysis.aspectRatio, "16:9", "Rasio gambar harus 16:9");
    assertEqual(analysis.splitContrastDetected, true, "Harus deteksi kontras split kiri/kanan");
    assertEqual(analysis.suggestedArchetype, "split_vs", "Arketipe harus split_vs");
    assert(/^#[0-9a-f]{6}$/.test(analysis.dominantBgColor), "Bg dominan harus hex valid");
    assert(/^#[0-9a-f]{6}$/.test(analysis.accentColor), "Aksen harus hex valid");

    const specFromImg = buildThumbnailSpecFromReference({
      topic: "Perbandingan AI Gemini vs Claude untuk Konten",
      imageRefAnalysis: analysis,
    });
    assertEqual(specFromImg.archetype, "split_vs", "Spec harus mengikuti arketipe referensi");
    assertEqual(specFromImg.accentColor, analysis.accentColor, "Aksen harus cocok");
    assertEqual(specFromImg.customBgPrimary, analysis.dominantBgColor, "Bg utama harus cocok");
    assert(
      Boolean(specFromImg.referenceLabel?.includes("ref-review-vs.png")),
      "Label referensi harus tersimpan",
    );

    const variations = buildThumbnailVariations(specFromImg);
    assertEqual(variations.length, 3, "Harus menghasilkan 3 variasi A/B");
    assertEqual(
      variations[0].archetype,
      "split_vs",
      "Variasi A wajib memakai arketipe referensi",
    );
    assertEqual(
      variations[0].customBgPrimary,
      analysis.dominantBgColor,
      "Variasi harus mempertahankan warna latar referensi",
    );

    const cartoonDna = REFERENCE_STYLE_PRESETS.find(
      (p) => p.recommendedStyleCategory === "cartoon_2d",
    );
    assert(Boolean(cartoonDna), "Preset cartoon_2d harus tersedia");
    const specFromVideo = buildThumbnailSpecFromReference({
      topic: "Kenapa Fokus Hilang Dalam 5 Detik",
      videoRefDna: cartoonDna,
    });
    assertEqual(
      specFromVideo.aspect,
      cartoonDna!.aspectRatio,
      "Rasio harus mengikuti DNA video referensi",
    );
    assertEqual(
      specFromVideo.archetype,
      "depth_text_behind",
      "Cartoon 2D harus memilih depth_text_behind",
    );
  },
);

await runCase(
  "generateAiThumbnailBackgroundFromReference mengirim multimodal Gemini Image & fallback aman saat 429",
  async () => {
    const dummySpec = buildThumbnailSpecFromReference({
      topic: "Belajar Coding Cepat",
      fallbackAspect: "16:9",
    });
    const refAnalysis = analyzeReferenceThumbnailPixels({
      fileName: "ref.jpg",
      naturalWidth: 1280,
      naturalHeight: 720,
      sampleWidth: 2,
      sampleHeight: 1,
      pixels: new Uint8ClampedArray([15, 23, 42, 255, 250, 204, 21, 255]),
    });
    refAnalysis.referenceDataUrl = "data:image/jpeg;base64,AAAA";

    let sentInlineData = false;
    const multimodalRes = await generateAiThumbnailBackgroundFromReference({
      topic: "Belajar Coding Cepat",
      spec: dummySpec,
      imageRefAnalysis: refAnalysis,
      geminiApiKey: "AIzaSyMockKeyForThumbnailTest12345",
      fetchImpl: async (_url, init) => {
        const bodyStr = typeof init?.body === "string" ? init.body : "";
        if (bodyStr.includes("inlineData")) {
          sentInlineData = true;
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: "image/png",
                        data: "iVBORw0KGgo=",
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    assertEqual(sentInlineData, true, "Harus mengirim gambar referensi sebagai inlineData");
    assertEqual(
      multimodalRes.providerUsed,
      "gemini_reference_multimodal",
      "Provider harus gemini_reference_multimodal",
    );
    assertEqual(multimodalRes.isFallback, false, "Bukan fallback saat Gemini sukses");
    assert(
      multimodalRes.imageUrl.startsWith("data:image/png;base64,"),
      "Output harus data URL PNG",
    );

    const fallbackRes = await generateAiThumbnailBackgroundFromReference({
      topic: "Belajar Coding Cepat",
      spec: dummySpec,
      imageRefAnalysis: refAnalysis,
      geminiApiKey: "AIzaSyMockKeyForThumbnailTest12345",
      fetchImpl: async () => new Response("Quota exceeded", { status: 429 }),
    });

    assertEqual(
      fallbackRes.providerUsed,
      "local_vector_studio",
      "Saat 429 harus fallback ke local_vector_studio",
    );
    assertEqual(fallbackRes.isFallback, true, "isFallback harus true");
    assert(
      fallbackRes.imageUrl.startsWith("data:image/svg+xml") ||
        fallbackRes.imageUrl.startsWith("blob:"),
      "Fallback lokal harus menghasilkan URL ilustrasi vektor valid (blob:/data:)",
    );
  },
);

await runCase(
  "ThumbnailDocument berlapis: bongkar referensi, hit-test layer teks & shape, serta tambah/edit layer tanpa bug",
  async () => {
    const fakeFile = new File(["dummy"], "thumb-ref-frugal.png", {
      type: "image/png",
    });

    const deconstructed = await deconstructReferenceThumbnailToDocument({
      file: fakeFile,
      topic: "Cara Diam-Diam Jadi Kaya Lewat Frugal Living",
      fallbackAspect: "16:9",
      storage: null,
    });

    assertEqual(
      deconstructed.analysisMode,
      "local_analyzer",
      "Tanpa API key harus memakai local_analyzer deterministik Rp 0",
    );
    assert(
      deconstructed.document.layers.length >= 3,
      "Dokumen bongkaran harus memiliki minimal 3 layer (badge, judul, sorotan/panah)",
    );

    const textLayer = deconstructed.document.layers.find(
      (l) => l.kind === "text",
    );
    assert(Boolean(textLayer), "Wajib ada minimal 1 text layer editable");

    const hit = hitTestThumbnailLayer(
      deconstructed.document,
      textLayer!.x * 1280,
      textLayer!.y * 720,
      1280,
      720,
      null,
    );
    assert(
      hit !== null && hit.id === textLayer!.id,
      "Hit-test pada koordinat pusat layer teks harus mengenai layer tersebut secara akurat",
    );

    const extraText = createNewTextLayer({
      text: "BARU DIEDIT",
      x: 0.72,
      y: 0.25,
    });
    const coverPatch = createNewShapeLayer("rect_patch", {
      x: 0.25,
      y: 0.8,
      color: "#111827",
    });
    const doc2 = createThumbnailDocumentFromSpec(
      buildThumbnailSpecFromReference({
        topic: "30 Hari Pakai Linux",
        fallbackAspect: "16:9",
      }),
    );
    doc2.layers.push(extraText, coverPatch);
    const hitNew = hitTestThumbnailLayer(
      doc2,
      extraText.x * 1280,
      extraText.y * 720,
      1280,
      720,
      null,
    );
    assertEqual(
      hitNew?.id,
      extraText.id,
      "Layer teks tambahan harus langsung bisa diklik & diseret via hit-test",
    );

    // Uji paket Curiosity Thumbnail A/B/C + layout spesifik per arketipe + prompt AI High-CTR
    const seoPkg = buildSeoThumbnailPackage({
      topic: "Cara Mengatur Gaji 5 Juta Anti Bocor Halus",
      narration: "Ternyata 90% orang gagal menabung karena pengeluaran kecil setiap hari.",
      aspect: "16:9",
      backgroundImageUrl: "blob:mock-curiosity-bg",
    });
    assertEqual(seoPkg.variations.length, 3, "Wajib ada 3 variasi curiosity A/B/C");
    assert(
      seoPkg.variations.every((v) => v.visualHookDirective.length > 30),
      "Setiap variasi wajib memiliki visualHookDirective penasaran untuk AI image",
    );

    const docVs = createThumbnailDocumentFromSpec(seoPkg.variations[1].spec);
    assert(
      docVs.layers.some((l) => l.kind === "text" && l.text === "VS"),
      "Arketipe split_vs wajib menghasilkan layer badge VS kontras di tengah",
    );

    const docProof = createThumbnailDocumentFromSpec(seoPkg.variations[2].spec);
    assert(
      docProof.layers.some((l) => l.kind === "shape" && l.shapeKind === "circle_focus"),
      "Arketipe proof_magnifier wajib menghasilkan lingkaran fokus misteri (circle_focus)",
    );

    const audit = evaluateThumbnailSeoScore(
      createThumbnailDocumentFromSpec(seoPkg.variations[0].spec, {
        backgroundImageUrl: "blob:mock-curiosity-bg",
      }),
      seoPkg.topic,
      seoPkg.variations[0].companionTitle,
    );
    assert(
      audit.score >= 80,
      `Skor SEO & CTR thumbnail penasaran wajib >= 80, aktual: ${audit.score}`,
    );

    const curiosityPrompt = buildCuriosityThumbnailVisualPrompt({
      topic: seoPkg.topic,
      narration: "Ternyata 90% orang gagal menabung karena pengeluaran kecil.",
      spec: seoPkg.variations[0].spec,
      aiStyleId: "anime_ghibli",
      visualHookDirective: seoPkg.variations[0].visualHookDirective,
    });
    assert(
      curiosityPrompt.toLowerCase().includes("zero text") &&
        curiosityPrompt.toLowerCase().includes("negative space") &&
        (curiosityPrompt.toLowerCase().includes("rupiah") ||
          curiosityPrompt.toLowerCase().includes("savings") ||
          curiosityPrompt.toLowerCase().includes("paycheck")),
      `Prompt thumbnail penasaran harus sinkron topik & bebas teks: ${curiosityPrompt}`,
    );

    // Regression test: topik listicle "3 fakta pahit Indonesia 2026" TIDAK BOLEH menghasilkan teks ambigu "CUMA 3 ?" atau "PAHIT CUAN"!
    const bitterPkg = buildSeoThumbnailPackage({
      topic: "3 fakta pahit Indonesia 2026",
      narration: "Ekonomi dan gaji masyarakat menghadapi tantangan besar di 2026.",
      aspect: "16:9",
      backgroundImageUrl: "blob:mock-bg",
    });
    const allBitterTexts = bitterPkg.variations
      .map((v) => `${v.spec.badgeText} ${v.spec.headlineTop} ${v.spec.headlineAccent}`)
      .join(" | ");
    assert(
      !allBitterTexts.includes("CUMA 3") &&
        !allBitterTexts.includes("PAHIT CUAN") &&
        !allBitterTexts.includes("3 BIKIN KAGET"),
      `Teks thumbnail tidak boleh ambigu/ngaco: ${allBitterTexts}`,
    );
    assert(
      bitterPkg.variations[0].spec.headlineTop.includes("INDONESIA") &&
        bitterPkg.variations[0].spec.headlineTop.includes("2026"),
      `Variasi A harus memuat subjek nyata "INDONESIA 2026", aktual: ${bitterPkg.variations[0].spec.headlineTop}`,
    );
  },
);

console.log(
  `\nRingkasan verifikasi Social Publisher & Thumbnail Cloner: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} pengujian gagal.`);
}
