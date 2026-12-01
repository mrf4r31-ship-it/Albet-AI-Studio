import {
  CLAUDE_API_URL,
  MultiLlmClientError,
  generateScriptWithActiveLlm,
  getMultiLlmStatusSnapshot,
  setActiveLlmProvider,
  setClaudeApiKey,
  setOpenAiCompatApiKey,
  setOpenAiCompatBaseUrl,
  setOpenAiCompatModel,
} from "./multi-llm-client.ts";
import {
  REFERENCE_STYLE_PRESETS,
  VIDEO_STYLE_CATEGORIES,
  getVideoStyleCategoryById,
} from "./reference-style-dna.ts";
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

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

const SAMPLE_SCRIPT_JSON = JSON.stringify({
  hooks: [
    {
      id: "hook_1",
      angle: "Kontras masalah",
      text: "Tiga kesalahan ini bikin pemula menyerah coding di minggu pertama.",
      estimatedSeconds: 4,
    },
    {
      id: "hook_2",
      angle: "Pertanyaan langsung",
      text: "Kenapa belajar coding berbulan-bulan tapi masih bingung bikin satu aplikasi?",
      estimatedSeconds: 4,
    },
    {
      id: "hook_3",
      angle: "Janji hasil",
      text: "Hindari tiga jebakan ini agar progres coding kamu naik dua kali lipat.",
      estimatedSeconds: 4,
    },
  ],
  scenes: [
    {
      sceneNumber: 1,
      label: "Hook Pembuka",
      durationSeconds: 7,
      narration: "Tiga kesalahan ini bikin pemula menyerah coding di minggu pertama.",
      onScreenText: "3 Jebakan Coding Pemula",
      visualCue: "cartoon developer confused laptop",
      voiceEmotion: "curious",
      layoutType: "fullscreen",
      sfxTrigger: "sub_drop",
    },
    {
      sceneNumber: 2,
      label: "Kesalahan Pertama",
      durationSeconds: 8,
      narration: "Pertama, terlalu lama menonton tutorial tanpa menulis satu baris kode sendiri.",
      onScreenText: "Stop Tutorial Hell",
      visualCue: "cartoon person watching videos",
      voiceEmotion: "empathetic",
      layoutType: "infographic_slide",
      slidePoints: ["Tonton 20 menit", "Praktik 40 menit"],
      sfxTrigger: "soft_pop",
    },
    {
      sceneNumber: 3,
      label: "Kesalahan Kedua",
      durationSeconds: 8,
      narration: "Kedua, menghafal sintaks padahal programmer senior pun membaca dokumentasi.",
      onScreenText: "Pahami Logika Bukan Hafalan",
      visualCue: "cartoon programmer reading book",
      voiceEmotion: "conversational",
      layoutType: "notes_callout",
      sfxTrigger: "whoosh",
    },
    {
      sceneNumber: 4,
      label: "Penutup & CTA",
      durationSeconds: 7,
      narration: "Mulai bangun proyek mini hari ini, tulis di komentar bahasa pertamamu.",
      onScreenText: "Bangun Proyek Mini",
      visualCue: "cartoon developer smiling rocket",
      voiceEmotion: "enthusiastic",
      layoutType: "fullscreen",
      sfxTrigger: "sparkle_chime",
    },
  ],
});

await runCase(
  "Claude (Anthropic) menghasilkan naskah sesuai Reference Style DNA & menyensor API key saat error",
  async () => {
    const storage = createMemoryStorage();
    const fakeClaudeKey = "sk-ant-api03-SecretClaudeKey998877";
    setClaudeApiKey(fakeClaudeKey, storage);
    setActiveLlmProvider("claude", storage);

    const status = getMultiLlmStatusSnapshot(storage);
    assert(
      status.activeProvider === "claude" &&
        status.hasClaudeKey === true &&
        status.resolvedProvider === "claude",
      "Status Multi-LLM harus memilih Claude saat API key tersimpan",
    );

    let capturedUrl = "";
    let capturedBody = "";
    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedBody = String(init?.body ?? "");
      return new Response(
        JSON.stringify({
          content: [{ type: "text", text: SAMPLE_SCRIPT_JSON }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const refDna = REFERENCE_STYLE_PRESETS[2]; // cartoon_explainer
    const result = await generateScriptWithActiveLlm(
      {
        topic: "3 kesalahan pemula belajar coding",
        durationSeconds: 30,
        tone: "edukatif",
        format: "voice",
        videoStyleCategory: "cartoon_2d",
        aspectRatio: "9:16",
        referenceStyleDna: refDna,
      },
      { storage, fetchImpl: mockFetch, useProxy: false },
    );

    assert(
      capturedUrl === CLAUDE_API_URL &&
        capturedBody.includes("Animasi Kartun 2D") &&
        capturedBody.includes(refDna.fileName),
      "Prompt Claude wajib menyertakan Video Style Category dan Reference Style DNA",
    );
    assert(
      result.modelUsed.startsWith("claude/") &&
        result.hooks.length === 3 &&
        result.scenes.length === 4 &&
        result.totalDurationSeconds === 30,
      "Hasil naskah Claude harus valid 3 hook, 4 scene, total tepat 30d",
    );

    let caught: unknown = null;
    try {
      await generateScriptWithActiveLlm(
        {
          topic: "Uji error Claude",
          durationSeconds: 30,
          tone: "santai",
          format: "voice",
        },
        {
          storage,
          useProxy: false,
          fetchImpl: async () =>
            new Response(
              JSON.stringify({ error: { message: `Invalid key ${fakeClaudeKey}` } }),
              { status: 401 },
            ),
        },
      );
    } catch (err) {
      caught = err;
    }
    assert(
      caught instanceof MultiLlmClientError &&
        caught.taskError.code === "CLAUDE_INVALID_API_KEY" &&
        !caught.taskError.message.includes(fakeClaudeKey),
      "Error Claude 401 harus non-retryable dan tidak membocorkan API key",
    );
  },
);

await runCase(
  "OpenAI / OpenRouter / Custom Compatible menghasilkan naskah terstruktur via /chat/completions",
  async () => {
    const storage = createMemoryStorage();
    setOpenAiCompatBaseUrl("https://openrouter.ai/api/v1", storage);
    setOpenAiCompatModel("anthropic/claude-3.7-sonnet", storage);
    setOpenAiCompatApiKey("sk-or-v1-test-openrouter-key", storage);
    setActiveLlmProvider("openai_compatible", storage);

    let capturedUrl = "";
    let capturedAuth = "";
    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      capturedAuth = headers.Authorization ?? "";
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: SAMPLE_SCRIPT_JSON } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const result = await generateScriptWithActiveLlm(
      {
        topic: "3 kesalahan pemula belajar coding",
        durationSeconds: 30,
        tone: "profesional",
        format: "voice",
        videoStyleCategory: "illustration_3d",
      },
      { storage, fetchImpl: mockFetch, useProxy: false },
    );

    assert(
      capturedUrl === "https://openrouter.ai/api/v1/chat/completions" &&
        capturedAuth === "Bearer sk-or-v1-test-openrouter-key" &&
        result.modelUsed === "anthropic/claude-3.7-sonnet" &&
        result.totalDurationSeconds === 30,
      "OpenAI-compatible client harus memanggil /chat/completions dan mem-parse naskah valid",
    );
  },
);

await runCase(
  "Auto-Pilot Penuh di TaskOrchestrator otomatis menyetujui Gate 1, menerapkan Reference Style DNA & lulus QC",
  async () => {
    assert(
      VIDEO_STYLE_CATEGORIES.length === 6 &&
        getVideoStyleCategoryById("cartoon_2d").aiImageStyle === "cartoon_2d",
      "Harus tersedia tepat 6 kategori style video dengan pemetaan engine & AI style akurat",
    );

    const log = new TaskEventLog();
    const store = new TaskStore(log);
    const orchestrator = new TaskOrchestrator(store);
    const refDna = REFERENCE_STYLE_PRESETS[2]; // cartoon_explainer

    const plan = orchestrator.createProductionPlan({
      topic: "3 kesalahan pemula saat belajar coding animasi kartun",
      durationSeconds: 30,
      tone: "edukatif",
      format: "voice",
      videoStyleCategory: "cartoon_2d",
      productionMode: "full_ai",
      aspectRatio: "9:16",
      referenceStyleDna: refDna,
      autoPilot: true,
    });

    const finalAction = await orchestrator.runUntilPauseOrDone(plan.projectId);
    const tasks = store.getTasksByProject(plan.projectId);
    const artifacts = orchestrator.getProjectArtifacts(plan.projectId);
    const events = log.getEvents();

    assert(
      finalAction.kind === "idle" &&
        finalAction.reason === "completed" &&
        tasks.length === 5 &&
        tasks.every((t) => t.status === "completed"),
      `Auto-Pilot harus menyelesaikan seluruh 5 tahap hingga completed tanpa tersangkut waiting_user`,
    );
    assert(
      artifacts?.qcReport?.passed === true &&
        artifacts?.mediaConfig?.aspectRatio === "9:16" &&
        artifacts?.mediaConfig?.cinematic?.visualStyle === "ai_illustration" &&
        artifacts?.mediaConfig?.cinematic?.editingStyle === "story_illustration",
      "MediaConfig dan QC harus tersinkron dengan videoStyleCategory cartoon_2d & Reference DNA",
    );
    assert(
      events.some(
        (ev) =>
          ev.type === "approval" &&
          ev.message.includes("Auto-Pilot CEO menyetujui"),
      ),
      "Auto-Pilot wajib mencatat event approval jujur di TaskEventLog",
    );
  },
);

console.log(
  `\nRingkasan verifikasi Multi-LLM & Auto-Pilot: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} kasus uji multi-llm-and-autopilot gagal.`);
}
