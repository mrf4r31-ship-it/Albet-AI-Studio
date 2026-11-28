import { isValidPuppetPresetId } from "./cinematic-types.ts";
import { getContentPresetById, isValidContentPresetId } from "./content-presets.ts";
import {
  AI_ILLUSTRATION_STYLE_PRESETS,
  AiImageCacheStore,
  DEFAULT_GEMINI_IMAGE_MODEL,
  GeminiImageClientError,
  buildStickmanIllustrationPrompt,
  generateBatchSceneIllustrationsWithGemini,
  generateSceneIllustrationWithGemini,
  toGeminiImageTaskError,
} from "./gemini-image-client.ts";
import { TaskEventLog } from "./task-event-log.ts";
import { TaskOrchestrator } from "./task-orchestrator.ts";
import { TaskStore } from "./task-store.ts";
import {
  detectSceneIllustrationTheme,
  getIllustrationThemeLabel,
} from "../features/office/scene-illustrations.ts";
import { getSceneGradientPreset } from "../features/office/video-canvas-renderer.ts";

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

// 1x1 PNG minimal valid dalam Base64
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

await runCase(
  "Preset stickman_ai, puppet stickman_sketch, gradien sketch-paper, & tema kanvas stickman_story terintegrasi penuh",
  async () => {
    assert(isValidContentPresetId("stickman_ai"), "Preset stickman_ai harus valid");
    assert(
      isValidPuppetPresetId("stickman_sketch"),
      "Puppet stickman_sketch harus valid",
    );
    assert(
      getSceneGradientPreset(0, "sketch-paper").id === "sketch-paper",
      "Gradien sketch-paper harus tersedia",
    );

    const preset = getContentPresetById("stickman_ai")!;
    assert(
      preset.puppetPreset === "stickman_sketch" &&
        preset.preferredAiImageStyle === "stickman_whiteboard" &&
        preset.defaultSfx === "marker_scribble",
      "Konfigurasi preset stickman_ai harus cocok",
    );

    const log = new TaskEventLog();
    const store = new TaskStore(log);
    const orchestrator = new TaskOrchestrator(store);
    const plan = orchestrator.createProductionPlan({
      topic: "Kenapa Otak Suka Nunda Tugas Sampai Mepet Deadline?",
      durationSeconds: 45,
      tone: "santai",
      format: "voice",
      contentPresetId: "stickman_ai",
    });

    const initialMedia = orchestrator.getProjectArtifacts(plan.projectId)?.mediaConfig;
    assert(
      initialMedia?.cinematic?.puppetPreset === "stickman_sketch" &&
        initialMedia?.geminiVoiceName === "Puck",
      "TaskOrchestrator harus menerapkan puppet stickman_sketch dan suara Puck untuk preset stickman_ai",
    );

    await orchestrator.runUntilPauseOrDone(plan.projectId);
    const script = orchestrator.getProjectArtifacts(plan.projectId)?.script;
    assert(Boolean(script && script.scenes.length === 5), "Scriptwriter stickman_ai harus menghasilkan 5 scene (45d)");
    assert(
      script!.scenes[0].visualCue.toLowerCase().includes("stickman"),
      "visualCue scene preset stickman_ai harus mendeskripsikan adegan stickman",
    );

    const theme = detectSceneIllustrationTheme(script!.scenes[0], 0, script!.scenes.length);
    assert(
      theme === "stickman_story" && getIllustrationThemeLabel(theme) === "Animasi Stickman",
      `Tema kanvas harus terdeteksi stickman_story, aktual: ${theme}`,
    );
  },
);

await runCase(
  "buildStickmanIllustrationPrompt menghasilkan prompt 3 gaya Stickman bebas teks & aman untuk subtitle",
  () => {
    assert(
      AI_ILLUSTRATION_STYLE_PRESETS.length === 3,
      "Harus ada tepat 3 gaya ilustrasi Stickman AI",
    );
    for (const style of AI_ILLUSTRATION_STYLE_PRESETS) {
      const prompt = buildStickmanIllustrationPrompt({
        scene: {
          sceneNumber: 1,
          label: "Hook Stickman",
          narration: "Otak bilang tidur, tangan tetap scroll.",
          onScreenText: "Kenapa Susah Tidur?",
          visualCue: "Stickman ngantuk pegang HP jam 2 pagi",
          voiceEmotion: "curious",
        },
        topic: "Susah Tidur Karena Scroll",
        styleId: style.id,
        aspectRatio: "9:16",
      });
      assert(
        prompt.includes("9:16 vertical") &&
          prompt.toLowerCase().includes("stickman") &&
          prompt.includes("Do NOT draw any words"),
        `Prompt gaya ${style.id} harus menyertakan rasio, stickman, dan larangan teks: ${prompt}`,
      );
    }
  },
);

await runCase(
  "generateSceneIllustrationWithGemini memanggil Gemini Image REST API, menyimpan cache, & lulus simpan ke TaskOrchestrator",
  async () => {
    const cache = new AiImageCacheStore();
    const fakeKey = "AIzaSyStickmanImageTestKey987654321";
    let fetchCalls = 0;
    let capturedUrl = "";
    let capturedBody: Record<string, unknown> = {};
    let capturedKeyHeader = "";

    const mockFetch: typeof fetch = async (input, init) => {
      fetchCalls += 1;
      capturedUrl = String(input);
      capturedKeyHeader = new Headers(init?.headers).get("x-goog-api-key") ?? "";
      capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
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

    const sampleScene = {
      sceneNumber: 1,
      label: "Hook",
      durationSeconds: 5,
      narration: "Kenapa otak selalu cari alasan menunda?",
      onScreenText: "Kenapa Suka Menunda?",
      visualCue: "Stickman kebingungan melihat tumpukan tugas",
      voiceEmotion: "curious" as const,
    };

    const first = await generateSceneIllustrationWithGemini(sampleScene, {
      projectId: "proj_stick_test",
      topic: "Kebiasaan Menunda",
      styleId: "stickman_whiteboard",
      aspectRatio: "9:16",
      apiKey: fakeKey,
      fetchImpl: mockFetch,
      cache,
    });

    assert(fetchCalls === 1, "Panggilan pertama harus melakukan 1 request fetch");
    assert(
      capturedUrl.includes(`/models/${DEFAULT_GEMINI_IMAGE_MODEL}:generateContent`),
      `Harus memakai model ${DEFAULT_GEMINI_IMAGE_MODEL}, aktual: ${capturedUrl}`,
    );
    assert(capturedKeyHeader === fakeKey, "Header x-goog-api-key wajib dikirim");
    const genCfg = capturedBody.generationConfig as Record<string, unknown>;
    const imgCfg = genCfg.imageConfig as Record<string, unknown>;
    assert(
      Array.isArray(genCfg.responseModalities) &&
        genCfg.responseModalities[0] === "IMAGE" &&
        imgCfg.aspectRatio === "9:16",
      "generationConfig harus menyertakan responseModalities IMAGE & imageConfig.aspectRatio 9:16",
    );
    assert(
      first.cached === false &&
        first.visual.source === "ai_generated" &&
        first.visual.kind === "image" &&
        first.visual.aiStyle === "stickman_whiteboard" &&
        first.asset.blob.type === "image/png",
      "Hasil generate harus berbentuk SceneVisualMedia ai_generated bertipe image/png",
    );

    // Panggilan kedua dengan parameter sama harus mengambil dari cache tanpa fetch ulang
    const second = await generateSceneIllustrationWithGemini(sampleScene, {
      projectId: "proj_stick_test",
      topic: "Kebiasaan Menunda",
      styleId: "stickman_whiteboard",
      aspectRatio: "9:16",
      apiKey: fakeKey,
      fetchImpl: mockFetch,
      cache,
    });
    assert(
      second.cached === true && fetchCalls === 1,
      "Panggilan kedua untuk scene & gaya sama harus menggunakan cache sesi",
    );

    // Pastikan TaskOrchestrator.updateProjectScriptScenes menerima media source: "ai_generated"
    const log = new TaskEventLog();
    const store = new TaskStore(log);
    const orchestrator = new TaskOrchestrator(store);
    const plan = orchestrator.createProductionPlan({
      topic: "Kebiasaan Menunda",
      durationSeconds: 30,
      tone: "santai",
      format: "voice",
      contentPresetId: "stickman_ai",
    });
    await orchestrator.runUntilPauseOrDone(plan.projectId);
    const currentScript = orchestrator.getProjectArtifacts(plan.projectId)!.script!;
    const saved = orchestrator.updateProjectScriptScenes(
      plan.projectId,
      currentScript.scenes.map((s, idx) =>
        idx === 0 ? { ...s, media: first.visual } : s,
      ),
    );
    assert(
      saved.scenes[0].media?.source === "ai_generated" &&
        saved.scenes[0].media?.aiStyle === "stickman_whiteboard",
      "TaskOrchestrator harus menyimpan media ai_generated secara utuh",
    );

    cache.clearAll();
  },
);

await runCase(
  "Batch generation & sanitasi error Gemini Image (401 non-retryable tanpa bocor key)",
  async () => {
    const cache = new AiImageCacheStore();
    const fakeKey = "AIzaSySecretKeyNeverLeak999888";

    const fail401Fetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          error: {
            status: "PERMISSION_DENIED",
            message: `Invalid key ${fakeKey}`,
          },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      );

    let caughtError: unknown = null;
    try {
      await generateSceneIllustrationWithGemini(
        {
          sceneNumber: 1,
          label: "Hook",
          narration: "Tes error",
          onScreenText: "Tes",
          visualCue: "Stickman",
        },
        {
          projectId: "proj_err",
          apiKey: fakeKey,
          fetchImpl: fail401Fetch,
          cache,
        },
      );
    } catch (err) {
      caughtError = err;
    }

    assert(caughtError instanceof GeminiImageClientError, "Harus melempar GeminiImageClientError");
    const taskErr = toGeminiImageTaskError(caughtError, fakeKey);
    assert(
      taskErr.code === "GEMINI_IMAGE_INVALID_API_KEY" &&
        taskErr.retryable === false &&
        !taskErr.message.includes(fakeKey),
      `Error 401 harus non-retryable dan tidak membocorkan API key: ${taskErr.message}`,
    );

    // Uji batch 2 scene sukses
    const okFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: "image/png", data: TINY_PNG_BASE64 } }],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const batch = await generateBatchSceneIllustrationsWithGemini(
      [
        {
          sceneNumber: 1,
          label: "Hook",
          durationSeconds: 5,
          narration: "Adegan satu",
          onScreenText: "Satu",
          visualCue: "Stickman satu",
        },
        {
          sceneNumber: 2,
          label: "Solusi",
          durationSeconds: 10,
          narration: "Adegan dua",
          onScreenText: "Dua",
          visualCue: "Stickman dua",
        },
      ],
      {
        projectId: "proj_batch_ok",
        apiKey: fakeKey,
        styleId: "stickman_comic",
        aspectRatio: "16:9",
        batchDelayMs: 0,
        fetchImpl: okFetch,
        cache,
      },
    );

    assert(
      batch.generatedCount === 2 &&
        batch.failedCount === 0 &&
        Boolean(batch.assetsByScene[1]) &&
        Boolean(batch.assetsByScene[2]),
      "Batch ilustrasi AI harus menghasilkan aset untuk seluruh scene",
    );

    cache.clearAll();
  },
);

console.log(
  `\nRingkasan verifikasi Preset Stickman & Gemini AI Image: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} kasus uji gemini-image-client gagal.`);
}
