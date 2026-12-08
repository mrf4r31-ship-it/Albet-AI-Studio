import {
  AI_IMAGE_DENSITY_OPTIONS,
  AI_IMAGE_STYLE_GROUPS,
  AI_IMAGE_STYLE_PRESETS,
  AiImageClientError,
  DEFAULT_AI_IMAGE_DENSITY,
  DEFAULT_AI_IMAGE_STYLE,
  GLOBAL_NEGATIVE_PROMPT,
  POLLINATIONS_IMAGE_BASE_URL,
  SCENE_DIRECTOR_SYSTEM_PROMPT,
  SceneAiImageCacheStore,
  buildAiImageNegativePrompt,
  buildAiImagePrompt,
  buildDeterministicSceneDirection,
  buildPollinationsImageUrl,
  buildProjectVisualBible,
  buildSceneVisualBeats,
  computeStableSceneSeed,
  countPlannedAiPanels,
  generateBatchSceneAiImages,
  generateSceneAiImage,
  getAiImageStylePreset,
  getAiImageStylesByGroup,
  isBrightAiImageStyle,
  isIndonesianOrAbstractVisualCue,
  isValidAiImageStyleId,
  isValidImageBytesSignature,
  parseAndValidateSceneDirectorJson,
  parseGeminiImageHttpError,
  renderLocalStudioIllustrationSvg,
  resolveAiImageDimensions,
  resolveDefaultAiImageStyleForPreset,
  sanitizeImagePrompt,
  splitNarrationIntoVisualBeats,
  toAiImageTaskError,
} from "./ai-image-client.ts";
import {
  analyzeStyleReferencePixels,
  deleteCustomAiImageStyle,
  saveCustomAiImageStyle,
} from "./custom-image-style-store.ts";
import { resolveActiveSceneMedia } from "./workers/scriptwriter.worker.ts";
import { TaskEventLog } from "./task-event-log.ts";
import { TaskOrchestrator } from "./task-orchestrator.ts";
import { TaskStore } from "./task-store.ts";

let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function runCase(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function createTinyPngBytes(): Uint8Array {
  const binary = atob(TINY_PNG_BASE64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

await runCase(
  "15 Gaya Ilustrasi AI terbagi dalam 3 Kelompok (termasuk 4 Referensi Utama YouTube + 3 Gaya Ekstra) memodifikasi prompt dan rasio 9:16 vs 16:9",
  () => {
    assert(
      AI_IMAGE_STYLE_PRESETS.length === 15,
      `Harus ada tepat 15 gaya ilustrasi AI, aktual: ${AI_IMAGE_STYLE_PRESETS.length}`,
    );
    assert(
      AI_IMAGE_STYLE_GROUPS.length === 3,
      `Harus ada 3 kelompok gaya visual, aktual: ${AI_IMAGE_STYLE_GROUPS.length}`,
    );
    const totalGrouped = AI_IMAGE_STYLE_GROUPS.reduce(
      (sum, g) => sum + getAiImageStylesByGroup(g.id).length,
      0,
    );
    assert(
      totalGrouped === AI_IMAGE_STYLE_PRESETS.length,
      `Semua gaya harus tercakup dalam 3 kelompok (${totalGrouped}/${AI_IMAGE_STYLE_PRESETS.length})`,
    );

    const dimsPortrait = resolveAiImageDimensions("9:16");
    const dimsLandscape = resolveAiImageDimensions("16:9");
    assert(
      dimsPortrait.width === 720 && dimsPortrait.height === 1280,
      `Rasio 9:16 wajib 720x1280, aktual: ${dimsPortrait.width}x${dimsPortrait.height}`,
    );
    assert(
      dimsLandscape.width === 1280 && dimsLandscape.height === 720,
      `Rasio 16:9 wajib 1280x720, aktual: ${dimsLandscape.width}x${dimsLandscape.height}`,
    );

    const baseScene = {
      sceneNumber: 1,
      label: "Hook",
      narration: "Kenapa otak selalu minta scroll ponsel padahal jam 2 pagi?",
      visualCue: "person scrolling smartphone",
      voiceEmotion: "curious" as const,
    };

    const stickmanPrompt = buildAiImagePrompt({
      scene: baseScene,
      topic: "Kebiasaan Scroll Malam",
      styleId: "stickman",
      aspectRatio: "9:16",
    });
    assert(
      stickmanPrompt.toLowerCase().includes("stickman") &&
        stickmanPrompt.includes("720x1280") &&
        stickmanPrompt.includes("9:16") &&
        stickmanPrompt.includes("person scrolling smartphone") &&
        stickmanPrompt.includes("no text"),
      `Prompt Stickman harus menyertakan gaya stickman, ukuran 720x1280, cue, dan aturan tanpa teks: ${stickmanPrompt}`,
    );

    const cartoonPrompt = buildAiImagePrompt({
      scene: baseScene,
      styleId: "cartoon_2d",
      aspectRatio: "16:9",
    });
    assert(
      cartoonPrompt.toLowerCase().includes("2d cartoon") &&
        cartoonPrompt.includes("1280x720") &&
        cartoonPrompt.includes("16:9"),
      `Prompt Kartun 2D harus menyertakan gaya cartoon dan ukuran 1280x720: ${cartoonPrompt}`,
    );

    const editorialPrompt = buildAiImagePrompt({
      scene: baseScene,
      styleId: "editorial_kurzgesagt",
      aspectRatio: "16:9",
    });
    assert(
      editorialPrompt.toLowerCase().includes("kurzgesagt") &&
        editorialPrompt.toLowerCase().includes("flat vector") &&
        editorialPrompt.includes("1280x720"),
      `Prompt Editorial harus menyertakan gaya Kurzgesagt flat vector: ${editorialPrompt}`,
    );

    const cinematicPrompt = buildAiImagePrompt({
      scene: baseScene,
      styleId: "cinematic",
      aspectRatio: "9:16",
    });
    assert(
      cinematicPrompt.toLowerCase().includes("photorealistic") &&
        cinematicPrompt.toLowerCase().includes("volumetric lighting") &&
        cinematicPrompt.includes("720x1280"),
      `Prompt Sinematik harus menyertakan gaya photorealistic & ukuran 720x1280: ${cinematicPrompt}`,
    );

    const animePrompt = buildAiImagePrompt({
      scene: baseScene,
      styleId: "anime_ghibli",
      aspectRatio: "16:9",
    });
    assert(
      animePrompt.toLowerCase().includes("ghibli") &&
        animePrompt.includes("1280x720") &&
        animePrompt.includes("no text"),
      `Prompt Anime Ghibli harus menyertakan gaya Ghibli & ukuran 1280x720: ${animePrompt}`,
    );

    const isoPrompt = buildAiImagePrompt({
      scene: baseScene,
      styleId: "isometric_3d",
      aspectRatio: "16:9",
    });
    assert(
      isoPrompt.toLowerCase().includes("3d clay") &&
        isoPrompt.includes("1280x720"),
      `Prompt 3D Clay/Isometric harus menyertakan gaya 3d clay: ${isoPrompt}`,
    );

    const noirPrompt = buildAiImagePrompt({
      scene: baseScene,
      styleId: "noir_comic",
      aspectRatio: "9:16",
    });
    assert(
      noirPrompt.toLowerCase().includes("noir") &&
        noirPrompt.includes("720x1280"),
      `Prompt Komik Noir harus menyertakan gaya noir: ${noirPrompt}`,
    );

    const watercolorPrompt = buildAiImagePrompt({
      scene: baseScene,
      styleId: "watercolor_book",
      aspectRatio: "16:9",
    });
    assert(
      watercolorPrompt.toLowerCase().includes("watercolor") &&
        watercolorPrompt.includes("1280x720"),
      `Prompt Cat Air harus menyertakan gaya watercolor: ${watercolorPrompt}`,
    );

    const moodyGlowPrompt = buildAiImagePrompt({
      scene: baseScene,
      styleId: "stickman_moody_glow",
      aspectRatio: "16:9",
    });
    assert(
      moodyGlowPrompt.toLowerCase().includes("lightbulb") &&
        moodyGlowPrompt.includes("1280x720") &&
        moodyGlowPrompt.includes("no text"),
      `Prompt Stickman Bohlam harus menyertakan lightbulb & ukuran 1280x720: ${moodyGlowPrompt}`,
    );

    const spotlightPrompt = buildAiImagePrompt({
      scene: baseScene,
      styleId: "stickman_spotlight",
      aspectRatio: "16:9",
    });
    assert(
      spotlightPrompt.toLowerCase().includes("spotlight") &&
        spotlightPrompt.includes("1280x720"),
      `Prompt Stickman Spotlight harus menyertakan spotlight: ${spotlightPrompt}`,
    );

    const pixelCozyPrompt = buildAiImagePrompt({
      scene: baseScene,
      styleId: "pixel_art_cozy",
      aspectRatio: "16:9",
    });
    assert(
      pixelCozyPrompt.toLowerCase().includes("pixel art") &&
        pixelCozyPrompt.includes("1280x720"),
      `Prompt Pixel Art Cozy harus menyertakan pixel art: ${pixelCozyPrompt}`,
    );

    assert(
      resolveDefaultAiImageStyleForPreset("stickman_ai") === "stickman" &&
        resolveDefaultAiImageStyleForPreset("dongeng_anak") === "cartoon_2d" &&
        resolveDefaultAiImageStyleForPreset("animasi_edukasi") ===
          "editorial_kurzgesagt" &&
        resolveDefaultAiImageStyleForPreset("horor_misteri") === "cinematic",
      "Pemetaan gaya default per preset konten harus tepat",
    );
  },
);

await runCase(
  "computeStableSceneSeed konsisten per scene & generateSceneAiImage memanggil Pollinations.ai sesuai dimensi kanvas serta menyimpan cache",
  async () => {
    const seedA1 = computeStableSceneSeed({
      projectId: "proj_1",
      sceneNumber: 2,
      styleId: "stickman",
      aspectRatio: "9:16",
    });
    const seedA2 = computeStableSceneSeed({
      projectId: "proj_1",
      sceneNumber: 2,
      styleId: "stickman",
      aspectRatio: "9:16",
    });
    const seedB = computeStableSceneSeed({
      projectId: "proj_1",
      sceneNumber: 2,
      styleId: "stickman",
      aspectRatio: "9:16",
      variantOffset: 1,
    });
    assert(
      seedA1 === seedA2 && seedA1 > 0 && seedA1 !== seedB,
      "Seed harus deterministik untuk scene sama dan berubah saat regenerate",
    );

    const previewUrl = buildPollinationsImageUrl("stickman reading book", {
      width: 720,
      height: 1280,
      seed: seedA1,
    });
    assert(
      previewUrl.startsWith(POLLINATIONS_IMAGE_BASE_URL) &&
        previewUrl.includes("width=720") &&
        previewUrl.includes("height=1280") &&
        previewUrl.includes(`seed=${seedA1}`),
      `URL Pollinations harus memuat dimensi & seed stabil: ${previewUrl}`,
    );

    const cache = new SceneAiImageCacheStore();
    const capturedUrls: string[] = [];
    let fetchCount = 0;
    const getFetchCount = () => fetchCount;
    const pngBytes = createTinyPngBytes();

    const mockFetch: typeof fetch = async (input) => {
      capturedUrls.push(String(input));
      fetchCount += 1;
      return new Response(new Blob([new Uint8Array(pngBytes)], { type: "image/png" }), {
        status: 200,
        headers: { "Content-Type": "image/png" },
      });
    };

    const scene = {
      sceneNumber: 1,
      label: "Hook",
      narration: "Menabung koin di celengan setiap pagi.",
      onScreenText: "Mulai Menabung",
      visualCue: "counting coins jar",
      voiceEmotion: "enthusiastic" as const,
    };

    const first = await generateSceneAiImage(scene, {
      projectId: "proj_pollinations",
      topic: "Tips Menabung Harian",
      styleId: "cartoon_2d",
      aspectRatio: "16:9",
      fetchImpl: mockFetch,
      cache,
    });

    assert(
      capturedUrls.length === 1 &&
        capturedUrls[0].startsWith(POLLINATIONS_IMAGE_BASE_URL) &&
        capturedUrls[0].includes("width=1280") &&
        capturedUrls[0].includes("height=720") &&
        capturedUrls[0].includes("nologo=true"),
      `Request Pollinations 16:9 harus memakai width=1280&height=720: ${capturedUrls[0]}`,
    );
    assert(
      first.cached === false &&
        first.asset.provider === "pollinations" &&
        first.asset.width === 1280 &&
        first.asset.height === 720 &&
        first.visual.source === "ai_generated" &&
        first.visual.kind === "image" &&
        first.visual.orientation === "landscape" &&
        first.visual.aiStyle === "cartoon_2d",
      "Hasil generate Pollinations harus membentuk SceneVisualMedia ai_generated lengkap",
    );

    // Panggilan kedua memakai cache
    const second = await generateSceneAiImage(scene, {
      projectId: "proj_pollinations",
      topic: "Tips Menabung Harian",
      styleId: "cartoon_2d",
      aspectRatio: "16:9",
      fetchImpl: mockFetch,
      cache,
    });
    assert(
      second.cached === true && getFetchCount() === 1,
      "Panggilan kedua harus memakai cache tanpa fetch ulang",
    );

    // Regenerate memicu seed baru & request baru
    const regen = await generateSceneAiImage(scene, {
      projectId: "proj_pollinations",
      topic: "Tips Menabung Harian",
      styleId: "cartoon_2d",
      aspectRatio: "16:9",
      forceRegenerate: true,
      fetchImpl: mockFetch,
      cache,
    });
    assert(
      regen.cached === false &&
        getFetchCount() === 2 &&
        regen.asset.seed !== first.asset.seed,
      "Regenerate harus menghasilkan seed baru dan memanggil fetch ulang",
    );

    // Pastikan TaskOrchestrator menyimpan visual ai_generated utuh
    const log = new TaskEventLog();
    const store = new TaskStore(log);
    const orchestrator = new TaskOrchestrator(store);
    const plan = orchestrator.createProductionPlan({
      topic: "Tips Menabung Harian",
      durationSeconds: 30,
      tone: "santai",
      format: "voice",
    });
    await orchestrator.runUntilPauseOrDone(plan.projectId);
    const script = orchestrator.getProjectArtifacts(plan.projectId)!.script!;
    const saved = orchestrator.updateProjectScriptScenes(
      plan.projectId,
      script.scenes.map((s, idx) => (idx === 0 ? { ...s, media: regen.visual } : s)),
    );
    assert(
      saved.scenes[0].media?.source === "ai_generated" &&
        saved.scenes[0].media?.aiStyle === "cartoon_2d",
      "TaskOrchestrator harus menyimpan media ai_generated secara utuh",
    );

    cache.clearAll();
  },
);

await runCase(
  "Fallback otomatis ke Gemini Image saat Pollinations gagal & batch generation semua scene",
  async () => {
    const cache = new SceneAiImageCacheStore();
    const fakeGeminiKey = "AIzaSyAiImageFallbackSecret998877";
    const calls: string[] = [];

    const fallbackFetch: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith(POLLINATIONS_IMAGE_BASE_URL)) {
        return new Response("Service Unavailable", { status: 503 });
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
                      data: TINY_PNG_BASE64,
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const res = await generateSceneAiImage(
      {
        sceneNumber: 1,
        label: "Hook",
        narration: "Lorong gelap jam 3 pagi.",
        onScreenText: "Misteri Malam",
        visualCue: "dark hallway door",
      },
      {
        projectId: "proj_fallback",
        styleId: "cinematic",
        aspectRatio: "9:16",
        geminiApiKey: fakeGeminiKey,
        fetchImpl: fallbackFetch,
        cache,
      },
    );

    assert(
      calls.length === 2 &&
        calls[0].startsWith(POLLINATIONS_IMAGE_BASE_URL) &&
        calls[1].includes(":generateContent"),
      "Harus mencoba Pollinations lebih dulu lalu fallback ke Gemini Image saat tersedia API key",
    );
    assert(
      res.asset.provider === "gemini" &&
        res.asset.width === 720 &&
        res.asset.height === 1280 &&
        res.visual.aiStyle === "cinematic",
      "Fallback Gemini Image harus menghasilkan aset 9:16 dengan gaya cinematic",
    );

    // Uji sanitasi error tanpa API key bocor saat keduanya gagal
    let caught: unknown = null;
    try {
      await generateSceneAiImage(
        {
          sceneNumber: 2,
          label: "Uji Error",
          narration: "Tes error",
          onScreenText: "Tes",
          visualCue: "person desk",
        },
        {
          projectId: "proj_err",
          geminiApiKey: fakeGeminiKey,
          fetchImpl: async () =>
            new Response(`Denied for ${fakeGeminiKey}`, { status: 403 }),
          cache,
        },
      );
    } catch (err) {
      caught = err;
    }
    assert(caught instanceof AiImageClientError, "Harus melempar AiImageClientError");
    const taskErr = toAiImageTaskError(caught, fakeGeminiKey);
    assert(
      !taskErr.message.includes(fakeGeminiKey),
      `Pesan error tidak boleh membocorkan API key: ${taskErr.message}`,
    );

    // Uji batch 2 scene via Pollinations
    const pngBytes = createTinyPngBytes();
    const batch = await generateBatchSceneAiImages(
      [
        {
          sceneNumber: 1,
          label: "Scene 1",
          durationSeconds: 5,
          narration: "Satu",
          onScreenText: "Satu",
          visualCue: "stickman checking phone",
        },
        {
          sceneNumber: 2,
          label: "Scene 2",
          durationSeconds: 6,
          narration: "Dua",
          onScreenText: "Dua",
          visualCue: "stickman writing whiteboard",
        },
      ],
      {
        projectId: "proj_batch",
        styleId: "stickman",
        aspectRatio: "9:16",
        batchDelayMs: 0,
        fetchImpl: async () =>
          new Response(new Blob([new Uint8Array(pngBytes)], { type: "image/png" }), {
            status: 200,
            headers: { "Content-Type": "image/png" },
          }),
        cache,
      },
    );

    assert(
      batch.generatedCount === 2 &&
        batch.failedCount === 0 &&
        Boolean(batch.assetsByScene[1]) &&
        Boolean(batch.assetsByScene[2]),
      "Batch AI image harus menghasilkan aset untuk seluruh scene",
    );

    cache.clearAll();
  },
);

await runCase(
  "Parsing error HTTP 429 Gemini bebas raw JSON, circuit-breaker batch, deteksi gaya topik, & fallback Studio Lokal Rp 0",
  async () => {
    assert(
      resolveDefaultAiImageStyleForPreset(
        undefined,
        "3 kesalahan pemula saat belajar coding serta buatkan animasi kartun dan visual pendukung",
      ) === "cartoon_2d",
      "Topik yang meminta animasi kartun harus otomatis memilih gaya cartoon_2d",
    );

    const rawQuotaBody = JSON.stringify({
      error: {
        code: 429,
        status: "RESOURCE_EXHAUSTED",
        message:
          "You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev",
      },
    });
    const parsedQuota = parseGeminiImageHttpError(
      429,
      rawQuotaBody,
      "AIzaSySecretKey1234567890",
      "gemini-2.5-flash-image",
    );
    assert(
      parsedQuota.isQuotaExhausted === true &&
        parsedQuota.error.taskError.code === "GEMINI_IMAGE_QUOTA_EXCEEDED" &&
        parsedQuota.error.taskError.retryable === false &&
        !parsedQuota.error.taskError.message.includes("{") &&
        !parsedQuota.error.taskError.message.includes("AIzaSySecretKey1234567890"),
      `Error HTTP 429 kuota harus bersih tanpa raw JSON / API key: ${parsedQuota.error.taskError.message}`,
    );

    // Uji SVG Studio Lokal untuk 4 gaya (tanpa teks di dalam ilustrasi)
    for (const style of AI_IMAGE_STYLE_PRESETS) {
      const svg = renderLocalStudioIllustrationSvg({
        scene: {
          sceneNumber: 1,
          label: "Hook",
          narration: "3 kesalahan pemula saat belajar coding",
          visualCue: "beginner developer coding bug on laptop",
          voiceEmotion: "curious",
        },
        topic: "3 kesalahan pemula saat belajar coding",
        styleId: style.id,
        aspectRatio: "16:9",
        seed: 12345,
      });
      assert(
        svg.startsWith("<svg") &&
          svg.includes('width="1280"') &&
          svg.includes('height="720"') &&
          !svg.includes("<text"),
        `SVG Studio Lokal gaya ${style.id} harus valid 1280x720 dan bebas elemen <text>`,
      );
    }

    // Uji circuit-breaker batch + fallback Studio Lokal saat Pollinations 403 & Gemini 429 kuota habis
    const cache = new SceneAiImageCacheStore();
    let pollinationsCalls = 0;
    let geminiCalls = 0;
    const quotaFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.startsWith(POLLINATIONS_IMAGE_BASE_URL)) {
        pollinationsCalls += 1;
        return new Response("Forbidden", { status: 403 });
      }
      geminiCalls += 1;
      return new Response(rawQuotaBody, {
        status: 429,
        headers: { "Content-Type": "application/json" },
      });
    };

    const batchScenes = [1, 2, 3, 4].map((num) => ({
      sceneNumber: num,
      label: `Scene ${num}`,
      durationSeconds: 10,
      narration: `Kesalahan coding pemula ke-${num}`,
      onScreenText: `Kesalahan #${num}`,
      visualCue: `developer laptop error ${num}`,
    }));

    const batchRes = await generateBatchSceneAiImages(batchScenes, {
      projectId: "proj_quota_fallback",
      topic: "3 kesalahan pemula saat belajar coding serta animasi kartun",
      styleId: "cartoon_2d",
      aspectRatio: "16:9",
      geminiApiKey: "AIzaSySecretKey1234567890",
      allowLocalFallback: true,
      batchDelayMs: 0,
      fetchImpl: quotaFetch,
      cache,
    });

    assert(
      pollinationsCalls === 1 && geminiCalls === 1,
      `Circuit-breaker batch wajib berhenti menembak API setelah 1x gagal (aktual: pollinations=${pollinationsCalls}, gemini=${geminiCalls})`,
    );
    assert(
      batchRes.failedCount === 0 &&
        batchRes.generatedCount === 4 &&
        batchRes.localFallbackCount === 4 &&
        Boolean(batchRes.externalFallbackReason) &&
        !batchRes.externalFallbackReason!.includes("{"),
      `Seluruh 4 scene harus terisi Studio Lokal tanpa error mentah: failed=${batchRes.failedCount}, local=${batchRes.localFallbackCount}`,
    );
    assert(
      batchRes.assetsByScene[1]?.provider === "local_studio" &&
        batchRes.assetsByScene[4]?.provider === "local_studio",
      "Aset fallback wajib ditandai jujur sebagai provider local_studio",
    );

    cache.clearAll();
  },
);

await runCase(
  "Multi-panel gambar AI (density dynamic/dense) memperbanyak panel relevan topik & resolveActiveSceneMedia memutar urutan panel",
  async () => {
    assert(
      AI_IMAGE_DENSITY_OPTIONS.length === 3,
      "Harus tersedia 3 preset kepadatan panel (standard, dynamic, dense)",
    );

    const longScene = {
      sceneNumber: 1,
      label: "Bab 1 · Realita Guru Honorer",
      durationSeconds: 18,
      narration:
        "Gelar sarjana pendidikan terpampang megah di dinding rumah, tapi slip gaji guru honorer sering kalah dari biaya makan harian, sehingga banyak lulusan terbaik mundur pelan-pelan.",
      onScreenText: "Gelar Pahit Guru Honorer",
      visualCue: "tired Indonesian teacher holding thin paycheck envelope in classroom",
    };

    const parts = splitNarrationIntoVisualBeats(longScene.narration, 3);
    assert(
      parts.length === 3 && parts.every((p) => p.trim().length > 5),
      "splitNarrationIntoVisualBeats wajib memecah narasi menjadi 3 potongan bermakna",
    );

    const beats = buildSceneVisualBeats(longScene, {
      topic: "3 fakta pahit gelar sarjana pendidikan",
      density: "dynamic",
    });
    assert(
      beats.length === 3 && beats[0].beatIndex === 0 && beats[2].beatIndex === 2,
      `Scene 18 detik pada mode dynamic wajib menghasilkan 3 panel visual (aktual: ${beats.length})`,
    );
    assert(
      countPlannedAiPanels([longScene], "dense") === 4,
      "Scene 18 detik pada mode dense wajib merencanakan 4 panel",
    );

    const cache = new SceneAiImageCacheStore();
    const pngBytes = createTinyPngBytes();
    const batchMulti = await generateBatchSceneAiImages([longScene], {
      projectId: "proj_multi_beat",
      topic: "3 fakta pahit gelar sarjana pendidikan",
      styleId: "comic_opinion_2d",
      aspectRatio: "16:9",
      density: "dynamic",
      batchDelayMs: 0,
      fetchImpl: async () =>
        new Response(new Blob([new Uint8Array(pngBytes)], { type: "image/png" }), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        }),
      cache,
    });

    const seq = batchMulti.mediaSequenceByScene[1] ?? [];
    assert(
      batchMulti.totalPanels === 3 &&
        seq.length === 3 &&
        Boolean(seq[0].beatCaption) &&
        seq[0].url !== seq[1].url,
      `Batch mode dynamic wajib menghasilkan 3 panel unik untuk Scene 1 (aktual: ${seq.length})`,
    );

    const beatStart = resolveActiveSceneMedia({ media: seq[0], mediaSequence: seq }, 0.1);
    const beatMid = resolveActiveSceneMedia({ media: seq[0], mediaSequence: seq }, 0.5);
    const beatEnd = resolveActiveSceneMedia({ media: seq[0], mediaSequence: seq }, 0.9);
    assert(
      beatStart.beatIndex === 0 &&
        beatMid.beatIndex === 1 &&
        beatEnd.beatIndex === 2 &&
        beatStart.beatCount === 3,
      "resolveActiveSceneMedia wajib berganti antar panel 0 -> 1 -> 2 sesuai progres narasi",
    );

    cache.clearAll();
  },
);

await runCase(
  "Cloudflare Workers AI (FLUX.1-schnell) menjadi prioritas utama via /api/ai-image saat kredensial tersedia",
  async () => {
    const cache = new SceneAiImageCacheStore();
    let requestedProvider = "";
    let requestedAccountId = "";

    const res = await generateSceneAiImage(
      {
        sceneNumber: 1,
        label: "Hook",
        narration: "Kenapa fokus itu mahal di era notifikasi nonstop?",
        onScreenText: "Fokus Itu Mahal",
        visualCue: "stickman sitting thoughtfully beside glowing amber lightbulb",
        voiceEmotion: "empathetic",
      },
      {
        projectId: "proj_cf_test",
        topic: "Frugal Living",
        styleId: "stickman_moody_glow",
        aspectRatio: "16:9",
        cloudflareAccountId: "0123456789abcdef0123456789abcdef",
        cloudflareApiToken: "cf-test-token-123456",
        cache,
        fetchImpl: async (input, init) => {
          const url = String(input);
          if (url === "/api/ai-image" && typeof init?.body === "string") {
            const parsed = JSON.parse(init.body) as {
              provider?: string;
              accountId?: string;
            };
            requestedProvider = parsed.provider ?? "";
            requestedAccountId = parsed.accountId ?? "";
            return new Response(new Uint8Array(createTinyPngBytes()), {
              status: 200,
              headers: {
                "Content-Type": "image/jpeg",
                "X-Albet-Image-Model": "cloudflare/flux-1-schnell",
              },
            });
          }
          return new Response("Not Found", { status: 404 });
        },
      },
    );

    assert(
      requestedProvider === "cloudflare" &&
        requestedAccountId === "0123456789abcdef0123456789abcdef" &&
        res.asset.provider === "cloudflare" &&
        Boolean(res.visual.photographer?.includes("Cloudflare FLUX")),
      `Harus memanggil provider cloudflare dan melabeli Cloudflare FLUX (aktual: ${requestedProvider}, ${res.asset.provider}, ${res.visual.photographer ?? ""})`,
    );

    cache.clearAll();
  },
);

await runCase(
  "3 Gaya Bawaan Baru (Chalkboard, Paper Cutout, Cyberpunk Neon) + Custom Reference Style Cloner bekerja end-to-end tanpa tag <text>",
  () => {
    const baseScene = {
      sceneNumber: 1,
      label: "Hook",
      narration: "Strategi investasi sederhana agar tabungan tetap bertumbuh setiap bulan.",
      onScreenText: "Strategi Tabungan",
      visualCue: "person reviewing glowing savings chart on desk",
      voiceEmotion: "curious" as const,
    };

    for (const styleId of [
      "chalkboard_sketch",
      "paper_cutout_craft",
      "cyberpunk_neon",
    ] as const) {
      const prompt = buildAiImagePrompt({
        scene: baseScene,
        topic: "Strategi Tabungan",
        styleId,
        aspectRatio: "16:9",
      });
      assert(
        prompt.includes("1280x720") && prompt.includes("no text"),
        `Prompt ${styleId} harus menyertakan 1280x720 dan no text`,
      );
      const svg = renderLocalStudioIllustrationSvg({
        scene: baseScene,
        topic: "Strategi Tabungan",
        styleId,
        aspectRatio: "16:9",
        seed: 42,
      });
      assert(
        svg.includes("<svg") && !svg.includes("<text"),
        `SVG lokal untuk ${styleId} wajib valid dan bebas tag <text>`,
      );
    }

    // Uji analyzer piksel deterministik (Rp 0) untuk gambar referensi sintetis
    const w = 12;
    const h = 8;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      const idx = i * 4;
      rgba[idx] = i % 2 === 0 ? 245 : 32;
      rgba[idx + 1] = i % 2 === 0 ? 228 : 148;
      rgba[idx + 2] = i % 2 === 0 ? 196 : 210;
      rgba[idx + 3] = 255;
    }
    const analysis = analyzeStyleReferencePixels(rgba, w, h);
    assert(
      /^#[0-9a-f]{6}$/i.test(analysis.bgHex) &&
        /^#[0-9a-f]{6}$/i.test(analysis.secondaryHex) &&
        /^#[0-9a-f]{6}$/i.test(analysis.accentHex) &&
        analysis.moodDescriptor.length > 10 &&
        analysis.mediumDescriptor.length > 10,
      "Analyzer piksel referensi wajib menghasilkan 3 warna hex, mood, dan medium",
    );

    // Pasang localStorage sementara di Node.js agar store tersinkronisasi end-to-end
    const memoryMap = new Map<string, string>();
    const prevStorage = Object.getOwnPropertyDescriptor(
      globalThis,
      "localStorage",
    );
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => memoryMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          memoryMap.set(k, v);
        },
        removeItem: (k: string) => {
          memoryMap.delete(k);
        },
      },
    });

    try {
      const saved = saveCustomAiImageStyle({
        id: "custom:komik_pastel_ref",
        label: "Gaya Komik Pastel Referensi",
        shortLabel: "Komik Pastel",
        description: "Kloning otomatis dari screenshot channel referensi.",
        promptDirective:
          "hand-drawn warm pastel editorial comic illustration, crisp dark ink linework, cozy ambient lighting",
        protagonistAnchor:
          "expressive round-headed character in cream sweater, consistent proportions across every panel",
        colorPaletteLock: "warm pastel cream #f5e4c4, sky teal #2094d2, soft ink #1e2430",
        swatches: [analysis.bgHex, analysis.secondaryHex, analysis.accentHex],
        isBrightStyle: true,
        sourceType: "reference_image",
        analysisMode: "local_analyzer",
        createdAt: new Date().toISOString(),
      });

      assert(
        saved.id.startsWith("custom:") && isValidAiImageStyleId(saved.id),
        `ID gaya custom harus valid: ${saved.id}`,
      );
      assert(
        isBrightAiImageStyle(saved.id) === true,
        "isBrightAiImageStyle harus menghormati properti isBrightStyle gaya custom",
      );

      const preset = getAiImageStylePreset(saved.id);
      assert(
        preset.isCustom === true &&
          preset.groupId === "custom_reference" &&
          preset.promptDirective.includes("warm pastel editorial comic"),
        "getAiImageStylePreset wajib mengembalikan preset gaya custom yang tersimpan",
      );

      const bible = buildProjectVisualBible({
        topic: "Strategi Tabungan",
        styleId: saved.id,
        scenes: [baseScene],
      });
      assert(
        bible.protagonistAnchor.includes("cream sweater") &&
          bible.colorPaletteLock.includes("#f5e4c4"),
        "Visual Bible wajib mengunci protagonistAnchor & colorPaletteLock dari gaya custom",
      );

      const customPrompt = buildAiImagePrompt({
        scene: baseScene,
        topic: "Strategi Tabungan",
        styleId: saved.id,
        aspectRatio: "16:9",
        visualBible: bible,
      });
      assert(
        customPrompt.includes("warm pastel editorial comic") &&
          customPrompt.includes("cream sweater"),
        `Prompt gaya custom harus menyertakan arahan & karakter dari referensi: ${customPrompt}`,
      );

      const customSvg = renderLocalStudioIllustrationSvg({
        scene: baseScene,
        topic: "Strategi Tabungan",
        styleId: saved.id,
        aspectRatio: "16:9",
        seed: 77,
      });
      assert(
        customSvg.includes("<svg") && !customSvg.includes("<text"),
        "SVG Studio Lokal untuk gaya custom wajib valid dan bebas tag <text>",
      );

      deleteCustomAiImageStyle(saved.id);
    } finally {
      if (prevStorage) {
        Object.defineProperty(globalThis, "localStorage", prevStorage);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
    }
  },
);

await runCase(
  "onSceneReady progresif & brief aiImageStyle=cartoon_2d sinkron di TaskOrchestrator dengan Ardi Edge TTS (tanpa stickman)",
  async () => {
    const { TaskEventLog } = await import("./task-event-log.ts");
    const { TaskStore } = await import("./task-store.ts");
    const { TaskOrchestrator } = await import("./task-orchestrator.ts");

    const log = new TaskEventLog();
    const store = new TaskStore(log);
    const orchestrator = new TaskOrchestrator(store);
    const plan = orchestrator.createProductionPlan({
      topic: "3 fakta pahit pendidikan di indonesia",
      durationSeconds: 180,
      tone: "edukatif",
      format: "voice",
      contentPresetId: "animasi_edukasi",
      videoStyleCategory: "cartoon_2d",
      aiImageStyle: "cartoon_2d",
      productionMode: "full_ai",
      aspectRatio: "16:9",
    });

    const initialMedia = orchestrator.getProjectArtifacts(plan.projectId)?.mediaConfig;
    assert(
      plan.brief.aiImageStyle === "cartoon_2d" &&
        initialMedia?.voiceEngine === "edge_neural" &&
        initialMedia?.neuralVoiceId === "id-ID-ArdiNeural" &&
        initialMedia?.ttsRate === 1.0 &&
        initialMedia?.cinematic?.visualStyle === "ai_illustration" &&
        initialMedia?.cinematic?.puppetPreset === "none",
      `Brief cartoon_2d harus sinkron ke ai_illustration + puppet none + Ardi Edge TTS, aktual: ${JSON.stringify(initialMedia)}`,
    );

    const readySceneNumbers: number[] = [];
    const batchRes = await generateBatchSceneAiImages(
      [
        {
          sceneNumber: 1,
          label: "Hook",
          durationSeconds: 6,
          narration: "Ijazah tak jamin masa depan di sekolah.",
          onScreenText: "Ijazah Tak Jamin",
          visualCue: "student holding diploma classroom",
        },
        {
          sceneNumber: 2,
          label: "Fakta 1",
          durationSeconds: 6,
          narration: "Kurikulum sering tertinggal dari dunia kerja.",
          onScreenText: "Kurikulum Tertinggal",
          visualCue: "teacher chalkboard books",
        },
      ],
      {
        projectId: plan.projectId,
        topic: plan.brief.topic,
        styleId: "cartoon_2d",
        aspectRatio: "16:9",
        allowLocalFallback: true,
        skipCloudflare: true,
        skipPollinations: true,
        skipHuggingFace: true,
        skipGemini: true,
        batchDelayMs: 0,
        cache: new SceneAiImageCacheStore(),
        onSceneReady: ({ sceneNumber }) => {
          readySceneNumbers.push(sceneNumber);
        },
      },
    );

    assert(
      readySceneNumbers.length === 2 &&
        readySceneNumbers[0] === 1 &&
        readySceneNumbers[1] === 2 &&
        batchRes.assetsByScene[1]?.styleId === "cartoon_2d",
      `onSceneReady harus dipanggil progresif untuk setiap scene dengan gaya cartoon_2d, aktual: ${JSON.stringify(readySceneNumbers)}`,
    );
  },
);

await runCase(
  "Multi-key pool rotation, failover AI Horde gratis, Custom endpoint, & smart cooldown 429 tanpa blokir permanen",
  async () => {
    const { splitAiImageKeyPool } = await import("./ai-image-client.ts");

    const pool = splitAiImageKeyPool("keyA, keyB\nkeyC; keyA");
    assert(
      pool.length === 3 && pool[0] === "keyA" && pool[2] === "keyC",
      `splitAiImageKeyPool harus memecah dan mendeduplikasi multi-key, aktual: ${JSON.stringify(pool)}`,
    );

    // Uji failover otomatis ke AI Horde ketika Pollinations gagal 429
    const pngBytes = createTinyPngBytes();
    const calledProviders: string[] = [];
    const hordeFailoverFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === "/api/ai-image") {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          provider?: string;
        };
        calledProviders.push(String(body.provider));
        if (body.provider === "aihorde") {
          return new Response(new Blob([new Uint8Array(pngBytes)], { type: "image/png" }), {
            status: 200,
            headers: {
              "Content-Type": "image/png",
              "X-Albet-Image-Model": "aihorde/community-sd",
            },
          });
        }
        return new Response(
          JSON.stringify({ code: "POLLINATIONS_RATE_LIMIT", error: "Rate limit" }),
          { status: 429, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("Too Many Requests", { status: 429 });
    };

    const hordeRes = await generateSceneAiImage(
      {
        sceneNumber: 1,
        label: "Hook",
        narration: "Tes failover AI Horde",
        onScreenText: "AI Horde",
        visualCue: "cozy pixel desk lamp",
      },
      {
        projectId: "proj_horde_failover",
        styleId: "pixel_art_cozy",
        aspectRatio: "16:9",
        enableAiHorde: true,
        fetchImpl: hordeFailoverFetch,
        cache: new SceneAiImageCacheStore(),
      },
    );
    assert(
      hordeRes.asset.provider === "aihorde" && calledProviders.includes("aihorde"),
      `Saat Pollinations 429, sistem harus failover otomatis ke AI Horde, aktual provider=${hordeRes.asset.provider}`,
    );

    // Uji Custom endpoint menjadi prioritas tertinggi (#1)
    let customCalled = false;
    const customRes = await generateSceneAiImage(
      {
        sceneNumber: 1,
        label: "Custom",
        narration: "Tes custom unlimited",
        onScreenText: "Custom",
        visualCue: "cartoon classroom",
      },
      {
        projectId: "proj_custom_unlimited",
        styleId: "cartoon_2d",
        aspectRatio: "16:9",
        customEndpointUrl: "https://api.together.xyz/v1/images/generations",
        customApiKey: "tgp_v1_fake_key",
        customModel: "black-forest-labs/FLUX.1-schnell-Free",
        fetchImpl: async (input, init) => {
          const url = String(input);
          const body = JSON.parse(String(init?.body ?? "{}")) as { provider?: string };
          if (url === "/api/ai-image" && body.provider === "custom") {
            customCalled = true;
            return new Response(new Blob([new Uint8Array(pngBytes)], { type: "image/png" }), {
              status: 200,
              headers: {
                "Content-Type": "image/png",
                "X-Albet-Image-Model": "custom/black-forest-labs/FLUX.1-schnell-Free",
              },
            });
          }
          throw new Error(`Unexpected call: ${url}`);
        },
        cache: new SceneAiImageCacheStore(),
      },
    );
    assert(
      customCalled && customRes.asset.provider === "custom",
      "Endpoint Custom/Together AI harus menjadi prioritas #1 sebelum provider lain",
    );
  },
);

await runCase(
  "Circuit-breaker terisolasi: GEMINI_IMAGE_QUOTA_EXCEEDED hanya memblokir Gemini, tidak mematikan Pollinations untuk scene berikutnya",
  async () => {
    const cache = new SceneAiImageCacheStore();
    const pngBytes = createTinyPngBytes();
    let pollAttempts = 0;
    let gemAttempts = 0;
    const rawQuotaBody = JSON.stringify({
      error: {
        code: 429,
        status: "RESOURCE_EXHAUSTED",
        message: "You exceeded your current quota, please check your plan and billing details.",
      },
    });

    const isolatedFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.startsWith(POLLINATIONS_IMAGE_BASE_URL)) {
        pollAttempts += 1;
        // Scene 1 gagal sementara 503 -> jatuh ke Gemini yang kuotanya 0 -> Scene 2 & 3 Pollinations sukses!
        if (pollAttempts === 1) {
          return new Response("Temporary Busy", { status: 503 });
        }
        return new Response(new Blob([new Uint8Array(pngBytes)], { type: "image/png" }), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });
      }
      gemAttempts += 1;
      return new Response(rawQuotaBody, {
        status: 429,
        headers: { "Content-Type": "application/json" },
      });
    };

    const scenes = [1, 2, 3].map((num) => ({
      sceneNumber: num,
      label: `Scene ${num}`,
      durationSeconds: 8,
      narration: `Narasi isolasi circuit breaker scene ${num}`,
      onScreenText: `Scene ${num}`,
      visualCue: `pixel art cozy desk scene ${num}`,
    }));

    const res = await generateBatchSceneAiImages(scenes, {
      projectId: "proj_isolated_cb",
      topic: "Uji isolasi kuota Gemini",
      styleId: "pixel_art_cozy",
      aspectRatio: "16:9",
      geminiApiKey: "AIzaSyIsolatedTestKey12345",
      allowLocalFallback: true,
      batchDelayMs: 0,
      fetchImpl: isolatedFetch,
      cache,
    });

    assert(
      gemAttempts === 1,
      `Gemini kuota habis wajib diblokir setelah 1x gagal (aktual: ${gemAttempts})`,
    );
    assert(
      pollAttempts === 3 &&
        res.assetsByScene[2]?.provider === "pollinations" &&
        res.assetsByScene[3]?.provider === "pollinations",
      `Pollinations wajib tetap hidup untuk scene 2 & 3 setelah Gemini 429 (pollAttempts=${pollAttempts}, s2=${res.assetsByScene[2]?.provider}, s3=${res.assetsByScene[3]?.provider})`,
    );

    cache.clearAll();
  },
);

await runCase(
  "Semua 15 gaya Gambar AI menegakkan 1 panel tunggal (bebas pemicu komik multi-panel), sinkron dengan topik di scene bridging, dan default memakai Anime 2D + 16:9 + Ardi",
  async () => {
    assert(
      DEFAULT_AI_IMAGE_STYLE === "anime_ghibli" &&
        DEFAULT_AI_IMAGE_DENSITY === "standard",
      `Default gaya & densitas wajib anime_ghibli + standard, aktual: ${DEFAULT_AI_IMAGE_STYLE} / ${DEFAULT_AI_IMAGE_DENSITY}`,
    );

    const bridgingScene = {
      sceneNumber: 5,
      label: "Bridging ke Bab 2",
      onScreenText: "Masalah Kedua Menanti",
      narration: "Namun itu baru awalnya, jebakan ini sering terjadi setiap hari.",
      visualCue: "Split screen masalah umum dan dampaknya",
      voiceEmotion: "curious" as const,
    };

    const topic = "Strategi Investasi Saham Pemula Anti Rugi";
    const forbiddenPositiveTriggers = [
      "across all panels",
      "in every panel",
      "every single panel",
      "webcomic",
      "two-sided contrast",
      "reveal panel",
    ];

    for (const preset of AI_IMAGE_STYLE_PRESETS) {
      const prompt = buildAiImagePrompt({
        scene: bridgingScene,
        topic,
        styleId: preset.id,
        aspectRatio: "16:9",
      });
      const lower = prompt.toLowerCase();
      const positivePart = lower.split("clean single full-bleed standalone composition")[0] ?? lower;

      assert(
        lower.includes("clean single full-bleed standalone composition") &&
          lower.includes("16:9 widescreen"),
        `Gaya ${preset.id} wajib menyertakan aturan single full-bleed frame & 16:9 widescreen: ${prompt}`,
      );
      assert(
        lower.includes("no multi-panel layout") &&
          lower.includes("no comic grid") &&
          lower.includes("no split screen"),
        `Gaya ${preset.id} wajib melarang multi-panel/comic grid/split screen: ${prompt}`,
      );
      for (const bad of forbiddenPositiveTriggers) {
        assert(
          !positivePart.includes(bad),
          `Bagian positif prompt gaya ${preset.id} tidak boleh mengandung pemicu multi-panel "${bad}": ${positivePart}`,
        );
      }
      assert(
        !positivePart.includes("split screen"),
        `visualCue lama "Split screen" wajib dibersihkan dari bagian positif prompt (${preset.id}): ${positivePart}`,
      );
      assert(
        !lower.includes("investasi") &&
          (lower.includes("financial") || lower.includes("investing") || lower.includes("coins")),
        `Scene bridging wajib sinkron dengan topik investasi dalam Bahasa Inggris (tanpa kata Indonesia bocor) (${preset.id}): ${prompt}`,
      );
    }

    const log = new TaskEventLog();
    const store = new TaskStore(log);
    const orchestrator = new TaskOrchestrator(store);
    const defaultPlan = orchestrator.createProductionPlan({
      topic,
      durationSeconds: 180,
      tone: "edukatif",
      format: "voice",
    });
    const media = orchestrator.getProjectArtifacts(defaultPlan.projectId)?.mediaConfig;
    assert(
      media?.aspectRatio === "16:9" &&
        media?.voiceEngine === "edge_neural" &&
        media?.neuralVoiceId === "id-ID-ArdiNeural" &&
        media?.cinematic?.visualStyle === "ai_illustration" &&
        media?.cinematic?.editingStyle === "comic_mascot" &&
        media?.cinematic?.puppetPreset === "chibi_comic",
      `Default proyek baru wajib 16:9 + ai_illustration + comic_mascot + chibi_comic + Ardi Edge TTS, aktual: ${JSON.stringify(media)}`,
    );
  },
);

await runCase(
  "Anti-bug ilustrasi AI: saring cue Indonesia abstrak, kunci ketajaman anatomi, validasi magic bytes gambar, & negative prompt lengkap",
  () => {
    assert(
      isIndonesianOrAbstractVisualCue("Kartu metrik utama dengan penekanan angka kunci") === true,
      "Cue UI Bahasa Indonesia harus terdeteksi agar tidak bocor mentah ke generator gambar",
    );
    assert(
      isIndonesianOrAbstractVisualCue("focused creator editing video timeline in sunlit studio") ===
        false,
      "Cue Bahasa Inggris konkret harus diterima",
    );

    const prompt = buildAiImagePrompt({
      scene: {
        sceneNumber: 2,
        label: "Bab 1",
        narration: "Banyak kreator YouTube bingung kenapa thumbnail sepi klik padahal videonya bagus.",
        visualCue: "Kartu metrik utama dengan penekanan angka kunci",
        voiceEmotion: "curious",
      },
      topic: "Cara Bikin Thumbnail YouTube Bikin Penasaran",
      styleId: "anime_ghibli",
      aspectRatio: "16:9",
    });

    assert(
      !prompt.toLowerCase().includes("kartu metrik utama"),
      `Frasa UI Indonesia mentah tidak boleh bocor ke prompt: ${prompt}`,
    );
    assert(
      prompt.toLowerCase().startsWith("studio ghibli 2d anime art style") &&
        prompt.toLowerCase().includes("off-center composition") &&
        prompt.toLowerCase().includes("bottom-right corner") &&
        prompt.toLowerCase().includes("no text") &&
        !prompt.toLowerCase().includes("modern korean manhwa") &&
        !prompt.toLowerCase().includes("five-finger hands"),
      `Prompt Ghibli wajib diawali Studio Ghibli 2D, menyertakan safe-zone maskot, bebas manhwa hardcoded, dan bebas pemicu close-up tangan: ${prompt}`,
    );
    assert(
      prompt.toLowerCase().includes("creator") || prompt.toLowerCase().includes("studio"),
      `Prompt wajib selaras dengan narasi topik YouTube/thumbnail: ${prompt}`,
    );

    const beats = buildSceneVisualBeats(
      {
        sceneNumber: 3,
        label: "Fakta Utama",
        durationSeconds: 12,
        narration:
          "Pertama, gaji sering habis karena belanja impulsif. Kedua, catat pengeluaran harian di buku tabungan.",
        onScreenText: "Gaji Bocor Halus",
        visualCue: "young professional checking budget notebook at wooden desk",
        voiceEmotion: "conversational",
      },
      { topic: "Cara Mengatur Gaji Bulanan", density: "dynamic" },
    );
    assert(
      beats.length >= 2 &&
        beats.every((b) => !b.beatVisualCue.includes('focusing on "')),
      `Beat visual tidak boleh menyisipkan kutipan teks Indonesia mentah: ${JSON.stringify(beats)}`,
    );

    const neg = buildAiImageNegativePrompt("anime_ghibli");
    assert(
      neg.startsWith(GLOBAL_NEGATIVE_PROMPT) &&
        neg.includes("deformed hands") &&
        neg.includes("extra fingers") &&
        neg.includes("gibberish text") &&
        neg.includes("dark gloomy fog"),
      `Negative prompt Ghibli wajib memuat GLOBAL_NEGATIVE_PROMPT + anti-dark-gloomy-fog: ${neg}`,
    );

    const dirtyPrompt = sanitizeImagePrompt(
      'Close-up of hands holding "GAJI BOCOR" with glowing financial chart monitor',
    );
    assert(
      !dirtyPrompt.includes('"') &&
        !dirtyPrompt.toLowerCase().includes("financial chart monitor") &&
        dirtyPrompt.toLowerCase().includes("glowing screen with abstract blurred shapes, no readable text") &&
        !dirtyPrompt.toLowerCase().includes("modern korean manhwa"),
      `sanitizeImagePrompt wajib menghapus tanda kutip, mengganti chart/close-up tangan, & tidak menempel paksaan manhwa: ${dirtyPrompt}`,
    );

    const parsedDir = parseAndValidateSceneDirectorJson(
      '```json\n{"scene_id":"scene-01","visual_concept":"Dompet kosong","image_prompt":"medium wide shot of an empty leather wallet on a wooden desk, dim moody evening lighting"}\n```',
    );
    assert(
      parsedDir !== null &&
        parsedDir.scene_id === "scene-01" &&
        parsedDir.visual_concept === "Dompet kosong" &&
        parsedDir.image_prompt.includes("empty leather wallet"),
      `Parser JSON Scene Director gagal: ${JSON.stringify(parsedDir)}`,
    );

    const gajiBocorScene = buildDeterministicSceneDirection({
      sceneId: "scene-01",
      narration: "Kenapa gaji bocor terus padahal baru pertengahan bulan?",
      topic: "Cara Mengatur Gaji Bulanan",
      aspectRatio: "16:9",
    });
    assert(
      gajiBocorScene.image_prompt.toLowerCase().includes("empty leather wallet") &&
        !gajiBocorScene.image_prompt.toLowerCase().includes("modern korean manhwa") &&
        SCENE_DIRECTOR_SYSTEM_PROMPT.includes("gaji bocor"),
      `Metafora visual gaji bocor wajib konkret & bebas paksaan manhwa: ${gajiBocorScene.image_prompt}`,
    );

    assert(
      isValidImageBytesSignature(createTinyPngBytes()) === true,
      "Signature PNG valid harus lulus",
    );
    assert(
      isValidImageBytesSignature(
        new TextEncoder().encode("<!DOCTYPE html><html>Error 503</html>"),
      ) === false,
      "Halaman HTML error harus ditolak oleh isValidImageBytesSignature",
    );
  },
);

await runCase(
  "Cache local_studio tidak memblokir upgrade otomatis ke Gambar AI asli & hasLiveObjectUrl mendeteksi blob basi",
  async () => {
    const cache = new SceneAiImageCacheStore();
    let callCount = 0;
    const mockFetch = (async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response("busy", { status: 503 });
      }
      return new Response(new Blob([new Uint8Array(createTinyPngBytes())], { type: "image/png" }), {
        status: 200,
        headers: { "Content-Type": "image/png" },
      });
    }) as unknown as typeof fetch;

    const sceneInput = {
      sceneNumber: 1,
      label: "Hook",
      narration: "Kerja terus tapi hasil segitu saja.",
      onScreenText: "Kerja Terus?",
      visualCue: "tired young worker at sunlit wooden desk",
      voiceEmotion: "curious" as const,
    };

    const first = await generateSceneAiImage(sceneInput, {
      projectId: "proj-upgrade-test",
      topic: "Kerja Keras vs Kerja Cerdas",
      styleId: "anime_ghibli",
      aspectRatio: "16:9",
      allowLocalFallback: true,
      skipAiHorde: true,
      fetchImpl: mockFetch,
      cache,
    });
    assert(
      first.asset.provider === "local_studio",
      `Percobaan pertama saat upstream 503 harus fallback local_studio, aktual: ${first.asset.provider}`,
    );
    assert(
      cache.hasLiveObjectUrl(first.asset.objectUrl) === true &&
        cache.hasLiveObjectUrl("blob:https://albet.test/dead-url") === false,
      "hasLiveObjectUrl wajib membedakan blob aktif vs blob basi pasca-refresh",
    );

    const upgraded = await generateSceneAiImage(sceneInput, {
      projectId: "proj-upgrade-test",
      topic: "Kerja Keras vs Kerja Cerdas",
      styleId: "anime_ghibli",
      aspectRatio: "16:9",
      allowLocalFallback: true,
      skipAiHorde: true,
      fetchImpl: mockFetch,
      cache,
    });
    assert(
      upgraded.asset.provider === "pollinations" && upgraded.cached === false,
      `Percobaan ulang tidak boleh terjebak cache local_studio; harus otomatis upgrade ke gambar AI asli, aktual: ${upgraded.asset.provider} (cached=${upgraded.cached})`,
    );
  },
);

await runCase(
  "Prioritas Style Dropdown (Ghibli di awal tanpa dark moody/manhwa) & terjemahan konkret topik 'Lengan Kecil?' bebas kata Indonesia",
  () => {
    const ghibliPrompt = buildAiImagePrompt({
      scene: {
        sceneNumber: 1,
        label: "Hook",
        narration:
          "Kenapa lengan kecil susah besar padahal sudah cari jalan keluar dengan latihan setiap hari?",
        visualCue: "Lengan kecil dan latihan dumbbell",
        voiceEmotion: "curious",
      },
      topic: "Lengan Kecil?",
      styleId: "anime_ghibli",
      aspectRatio: "16:9",
    });

    const lowerPrompt = ghibliPrompt.toLowerCase();
    assert(
      lowerPrompt.startsWith("studio ghibli 2d anime art style, warm golden sunlight"),
      `Prompt Ghibli wajib menempatkan style dropdown di BAGIAN PALING AWAL: ${ghibliPrompt}`,
    );
    assert(
      !lowerPrompt.includes("modern korean manhwa") &&
        !lowerPrompt.includes("dark moody") &&
        !lowerPrompt.includes("cohesive moody atmospheric lighting"),
      `Prompt Ghibli tidak boleh ditimpa suffix hardcoded manhwa/dark moody: ${ghibliPrompt}`,
    );
    assert(
      lowerPrompt.includes("gym") &&
        lowerPrompt.includes("dumbbell") &&
        !lowerPrompt.includes("city avenue"),
      `Topik 'Lengan Kecil?' wajib diterjemahkan ke adegan gym/dumbbell (bukan jalanan kota): ${ghibliPrompt}`,
    );
    assert(
      !lowerPrompt.includes("lengan") &&
        !lowerPrompt.includes("kecil") &&
        !lowerPrompt.includes("jalan"),
      `Tidak boleh ada kata Bahasa Indonesia yang lolos ke prompt: ${ghibliPrompt}`,
    );

    const pollinationsUrl = buildPollinationsImageUrl(ghibliPrompt, {
      width: 1280,
      height: 720,
      seed: 123456,
    });
    const decodedUrl = decodeURIComponent(pollinationsUrl).toLowerCase();
    assert(
      decodedUrl.includes("studio ghibli 2d anime art style") &&
        decodedUrl.includes("gym") &&
        !decodedUrl.includes("modern korean manhwa") &&
        !decodedUrl.includes("lengan") &&
        !decodedUrl.includes("kecil"),
      `URL Pollinations wajib menjaga style Ghibli di awal & 100% bebas kata Indonesia: ${decodedUrl}`,
    );
  },
);

console.log(
  `\nRingkasan verifikasi AI Image Client: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} kasus uji ai-image-client gagal.`);
}
