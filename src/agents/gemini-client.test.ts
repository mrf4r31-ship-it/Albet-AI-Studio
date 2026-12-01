import {
  sanitizeNarration,
  sanitizeOnScreenText,
} from "./anti-ai-rules.ts";
import {
  GEMINI_API_BASE_URL,
  GEMINI_API_KEY_STORAGE_KEY,
  GeminiClientError,
  clearDiscoveredGeminiModelsCache,
  clearGeminiApiKey,
  discoverAvailableGeminiModels,
  generateScriptWithGemini,
  getGeminiApiKey,
  hasGeminiApiKey,
  setGeminiApiKey,
  type GeminiStorageLike,
} from "./gemini-client.ts";
import {
  STUDIO_STORAGE_KEY,
  saveStudioSnapshot,
} from "./studio-persistence.ts";
import { TaskEventLog } from "./task-event-log.ts";
import {
  TaskOrchestrator,
  deterministicCoreWorkerAdapter,
  productionWorkerAdapter,
  type OrchestratorWorkerAdapter,
} from "./task-orchestrator.ts";
import { TaskStore } from "./task-store.ts";
import {
  runScriptwriterWorker,
  type WorkerBriefInput,
} from "./workers/scriptwriter.worker.ts";

let passed = 0;
let failed = 0;

interface RegisteredTest {
  name: string;
  fn: () => void | Promise<void>;
}

const tests: RegisteredTest[] = [];

function test(name: string, fn: () => void | Promise<void>): void {
  tests.push({ name, fn });
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function createMemoryStorage(): GeminiStorageLike & {
  dump(): Record<string, string>;
} {
  const data = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      data.set(key, value);
    },
    removeItem(key: string): void {
      data.delete(key);
    },
    dump(): Record<string, string> {
      return Object.fromEntries(data.entries());
    },
  };
}

function createMockGeminiResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SAMPLE_MODELS_LIST_PAYLOAD = {
  models: [
    {
      name: "models/text-embedding-004",
      supportedGenerationMethods: ["embedContent"],
    },
    {
      name: "models/gemini-2.5-pro",
      supportedGenerationMethods: ["generateContent"],
    },
    {
      name: "models/gemini-2.5-flash-lite",
      supportedGenerationMethods: ["generateContent"],
    },
    {
      name: "models/gemini-3.8-flash",
      supportedGenerationMethods: ["generateContent"],
    },
    {
      name: "models/gemini-3.8-flash-lite",
      supportedGenerationMethods: ["generateContent"],
    },
    {
      name: "models/gemini-2.5-flash-image",
      supportedGenerationMethods: ["generateContent"],
    },
  ],
};

const SAMPLE_BRIEF: WorkerBriefInput = {
  topic: "Automasi Produksi Video Pendek",
  durationSeconds: 30,
  tone: "edukatif",
  format: "voice",
};

const VALID_AI_SCRIPT_JSON = {
  hooks: [
    {
      id: "ai_hook_1",
      angle: "Pertanyaan tajam",
      text: "Kenapa tim kecil bisa merilis 10 video pendek seminggu tanpa lembur?",
      estimatedSeconds: 4,
    },
    {
      id: "ai_hook_2",
      angle: "Kontras masalah",
      text: "Berhenti menulis ulang brief yang sama setiap kali produksi video.",
      estimatedSeconds: 4,
    },
    {
      id: "ai_hook_3",
      angle: "Manfaat cepat",
      text: "Ini alur 30 detik untuk memangkas separuh waktu produksi video Anda.",
      estimatedSeconds: 4,
    },
  ],
  scenes: [
    {
      sceneNumber: 1,
      label: "Hook Pembuka",
      durationSeconds: 4,
      narration: "Kenapa tim kecil bisa merilis 10 video pendek seminggu tanpa lembur?",
      onScreenText: "10 Video/Minggu Tanpa Lembur",
      visualCue: "Judul besar kontras neon dengan transisi cepat",
    },
    {
      sceneNumber: 2,
      label: "Akar Masalah",
      durationSeconds: 8,
      narration: "Sebagian besar waktu habis bukan di editing, tapi di brief yang tidak terstruktur.",
      onScreenText: "Hambatan Utama: Brief Berantakan",
      visualCue: "Perbandingan layar catatan acak vs kerangka terstruktur",
    },
    {
      sceneNumber: 3,
      label: "Solusi Terarah",
      durationSeconds: 13,
      narration: "Kunci hook dulu, pecah scene sesuai durasi, lalu validasi otomatis sebelum render.",
      onScreenText: "3 Tahap: Hook -> Scene -> QC",
      visualCue: "Diagram alur 3 tahap dengan penanda waktu per scene",
    },
    {
      sceneNumber: 4,
      label: "CTA Penutup",
      durationSeconds: 5,
      narration: "Coba alur ini di Albet AI Studio untuk proyek video Anda hari ini.",
      onScreenText: "Mulai di Albet AI Studio",
      visualCue: "End-card Albet AI Studio dengan ajakan aksi jelas",
    },
  ],
};

test("Penyimpanan API Key terpisah dari snapshot studio-persistence dan dapat dihapus", () => {
  const storage = createMemoryStorage();
  const fakeKey = "AIzaSyFakeTestKeyForIsolation123456";

  assert(!hasGeminiApiKey(storage), "Awalnya API key harus kosong");
  assert(setGeminiApiKey(`  ${fakeKey}  `, storage), "setGeminiApiKey harus berhasil");
  assert(hasGeminiApiKey(storage), "hasGeminiApiKey harus true setelah disimpan");
  assert(getGeminiApiKey(storage) === fakeKey, "API key harus tersimpan tanpa spasi tepi");

  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const orchestrator = new TaskOrchestrator(store);
  saveStudioSnapshot({ store, eventLog: log, orchestrator }, { storage });

  const studioRaw = storage.getItem(STUDIO_STORAGE_KEY) ?? "";
  assert(
    !studioRaw.includes(fakeKey),
    "Snapshot studio-persistence tidak boleh pernah berisi Gemini API Key",
  );
  assert(
    storage.getItem(GEMINI_API_KEY_STORAGE_KEY) === fakeKey,
    "API key hanya tersimpan di key localStorage terpisah",
  );

  clearGeminiApiKey(storage);
  assert(!hasGeminiApiKey(storage), "hasGeminiApiKey harus false setelah dihapus");
  assert(getGeminiApiKey(storage) === null, "getGeminiApiKey harus null setelah dihapus");
});

test("Auto-discovery model memilih flash terbaru, menyaring non-generateContent/image, dan men-cache hasil di memori", async () => {
  clearDiscoveredGeminiModelsCache();
  let discoveryCalls = 0;
  let capturedHeaderKey = "";

  const discoveryFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    assert(url === GEMINI_API_BASE_URL, "Discovery harus memanggil GET /v1beta/models");
    assert((init?.method ?? "GET") === "GET", "Discovery harus menggunakan metode GET");
    capturedHeaderKey = new Headers(init?.headers).get("x-goog-api-key") ?? "";
    discoveryCalls += 1;
    return createMockGeminiResponse(SAMPLE_MODELS_LIST_PAYLOAD);
  };

  const fakeKey = "AIzaSyDiscoveryCacheKey111222";
  const firstList = await discoverAvailableGeminiModels(fakeKey, {
    fetchImpl: discoveryFetch,
  });
  const secondList = await discoverAvailableGeminiModels(fakeKey, {
    fetchImpl: discoveryFetch,
  });

  assert(discoveryCalls === 1, "Hasil discovery harus di-cache di memori selama sesi");
  assert(capturedHeaderKey === fakeKey, "Header x-goog-api-key wajib dikirim saat discovery");
  assert(
    firstList[0] === "gemini-3.8-flash-lite" &&
      firstList[1] === "gemini-3.8-flash" &&
      firstList[2] === "gemini-2.5-flash-lite" &&
      firstList[3] === "gemini-2.5-pro",
    `Urutan prioritas model tidak sesuai: ${firstList.join(", ")}`,
  );
  assert(
    !firstList.includes("text-embedding-004") &&
      !firstList.includes("gemini-2.5-flash-image"),
    "Model embedding/image harus disaring dari daftar kandidat",
  );
  assert(
    secondList.length === firstList.length,
    "Hasil cache harus konsisten dengan panggilan pertama",
  );
});

test("Mode AI (auto-discovery + mock fetch): ringan tanpa thinkingConfig/responseSchema dan lulus pipeline QC", async () => {
  clearDiscoveredGeminiModelsCache();
  let discoveryCount = 0;
  let capturedGenerateUrl = "";
  let capturedHeaderKey = "";
  let capturedGenConfig: Record<string, unknown> = {};

  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    capturedHeaderKey = headers.get("x-goog-api-key") ?? "";

    if (url === GEMINI_API_BASE_URL && (init?.method ?? "GET") === "GET") {
      discoveryCount += 1;
      return createMockGeminiResponse(SAMPLE_MODELS_LIST_PAYLOAD);
    }

    capturedGenerateUrl = url;
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      generationConfig?: Record<string, unknown>;
    };
    capturedGenConfig = body.generationConfig ?? {};

    return createMockGeminiResponse({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(VALID_AI_SCRIPT_JSON) }],
          },
        },
      ],
    });
  };

  const fakeKey = "AIzaSyMockSuccessKey987654321";
  const aiResult = await generateScriptWithGemini(SAMPLE_BRIEF, {
    apiKey: fakeKey,
    fetchImpl: mockFetch,
  });

  assert(discoveryCount === 1, "Discovery harus dipanggil sekali sebelum generate");
  assert(
    capturedGenerateUrl.includes("gemini-3.8-flash-lite:generateContent"),
    `Endpoint harus memanggil model prioritas teratas hasil discovery, aktual: ${capturedGenerateUrl}`,
  );
  assert(
    !capturedGenerateUrl.includes(fakeKey),
    "API key tidak boleh dikirim lewat query string URL",
  );
  assert(
    capturedHeaderKey === fakeKey,
    "API key harus dikirim lewat header x-goog-api-key",
  );
  assert(
    capturedGenConfig.responseMimeType === "application/json",
    "Request harus meminta responseMimeType application/json",
  );
  assert(
    !("thinkingConfig" in capturedGenConfig),
    "generationConfig tidak boleh mengirim thinkingConfig",
  );
  assert(
    !("responseSchema" in capturedGenConfig),
    "generationConfig tidak boleh mengirim responseSchema berlapis",
  );
  assert(aiResult.hooks.length === 3, "Gemini result harus memiliki 3 hook");
  assert(
    aiResult.totalDurationSeconds === SAMPLE_BRIEF.durationSeconds,
    "Total durasi scene harus tepat 30 detik",
  );

  // Uji integrasi penuh lewat TaskOrchestrator + async worker adapter (memanfaatkan cache discovery).
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const aiAdapter: OrchestratorWorkerAdapter = {
    async execute(task, context) {
      if (task.role === "scriptwriter") {
        const result = await runScriptwriterWorker({
          task,
          brief: context.brief,
          isApproved: context.isApproved,
          existingScript: context.artifacts.script,
          geminiOptions: {
            apiKey: fakeKey,
            fetchImpl: mockFetch,
          },
        });
        return {
          nextStatus: result.nextStatus,
          stepLabel: result.stepLabel,
          outputRef: result.outputRef,
          outputMessage: result.outputMessage,
          transitionMessage: result.transitionMessage,
          error: result.error,
          ...(result.artifact ? { artifactsPatch: { script: result.artifact } } : {}),
        };
      }
      return deterministicCoreWorkerAdapter.execute(task, context);
    },
  };

  const orchestrator = new TaskOrchestrator(store, aiAdapter);
  const plan = orchestrator.createProductionPlan(SAMPLE_BRIEF);
  const paused = await orchestrator.runUntilPauseOrDone(plan.projectId);

  assert(discoveryCount === 1, "Panggilan kedua dengan API key sama harus memakai cache discovery");
  assert(
    paused.kind === "waiting_user" && paused.task.role === "scriptwriter",
    "Pipeline mode AI harus berhenti di waiting_user untuk persetujuan CEO",
  );

  const draftScript = orchestrator.getProjectArtifacts(plan.projectId)?.script;
  assert(draftScript?.mode === "AI", "Artefak naskah harus bertanda mode AI");
  assert(
    draftScript?.modelUsed === "gemini-3.8-flash-lite",
    `Artefak naskah harus mencatat modelUsed gemini-3.8-flash-lite, aktual: ${draftScript?.modelUsed}`,
  );
  assert(
    draftScript?.outputRef.startsWith("ai://script/"),
    "outputRef mode AI harus memakai skema ai://script/",
  );

  orchestrator.approveTask(paused.task.id, "Setuju draf AI", { stepDelayMs: 600 });
  orchestrator.stopAutoRunner(plan.projectId);
  await orchestrator.runUntilPauseOrDone(plan.projectId);

  const finalArtifacts = orchestrator.getProjectArtifacts(plan.projectId);
  assert(finalArtifacts?.script?.mode === "AI", "Naskah final harus tetap bertanda mode AI");
  assert(finalArtifacts?.script?.approved === true, "Naskah final AI harus berstatus approved");
  assert(
    finalArtifacts?.qcReport?.passed === true,
    "Pipeline downstream (video_editor + QC) harus lulus untuk naskah mode AI",
  );
  orchestrator.dispose();
});

test("Pemetaan error Gemini: network & rate-limit retryable=true; API key tidak valid retryable=false tanpa bocor key", async () => {
  clearDiscoveredGeminiModelsCache();
  const secretKey = "AIzaSySecretInvalidKey000111222";

  // 1. Network error -> retryable: true
  let networkError: GeminiClientError | null = null;
  try {
    await generateScriptWithGemini(SAMPLE_BRIEF, {
      apiKey: secretKey,
      fetchImpl: async () => {
        throw new TypeError(`Failed to fetch with ${secretKey}`);
      },
    });
  } catch (error) {
    if (error instanceof GeminiClientError) {
      networkError = error;
    }
  }
  assert(networkError !== null, "Error jaringan harus melempar GeminiClientError");
  assert(
    networkError.taskError.code === "GEMINI_NETWORK_ERROR" &&
      networkError.taskError.retryable === true,
    "Error jaringan harus bertanda retryable: true",
  );
  assert(
    !networkError.taskError.message.includes(secretKey),
    "Pesan error jaringan tidak boleh membocorkan API key",
  );

  // 2. HTTP 429 Rate Limit -> retryable: true
  clearDiscoveredGeminiModelsCache();
  let rateLimitError: GeminiClientError | null = null;
  try {
    await generateScriptWithGemini(SAMPLE_BRIEF, {
      apiKey: secretKey,
      fetchImpl: async (input, init) => {
        if (String(input) === GEMINI_API_BASE_URL && (init?.method ?? "GET") === "GET") {
          return createMockGeminiResponse(SAMPLE_MODELS_LIST_PAYLOAD);
        }
        return createMockGeminiResponse(
          { error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } },
          429,
        );
      },
    });
  } catch (error) {
    if (error instanceof GeminiClientError) {
      rateLimitError = error;
    }
  }
  assert(rateLimitError !== null, "HTTP 429 harus melempar GeminiClientError");
  assert(
    rateLimitError.taskError.code === "GEMINI_RATE_LIMIT" &&
      rateLimitError.taskError.retryable === true,
    "HTTP 429 rate-limit harus bertanda retryable: true",
  );

  // 3. HTTP 400 API_KEY_INVALID -> retryable: false (dan melalui scriptwriter worker)
  clearDiscoveredGeminiModelsCache();
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const scriptTask = store.createTask({
    projectId: "proj-invalid-key",
    role: "scriptwriter",
    title: "Uji Key Tidak Valid",
  });

  const failedResult = await runScriptwriterWorker({
    task: scriptTask,
    brief: SAMPLE_BRIEF,
    isApproved: false,
    geminiOptions: {
      apiKey: secretKey,
      fetchImpl: async () =>
        createMockGeminiResponse(
          {
            error: {
              code: 400,
              status: "INVALID_ARGUMENT",
              message: `API key not valid: ${secretKey}`,
            },
          },
          400,
        ),
    },
  });

  assert(failedResult.nextStatus === "failed", "Key tidak valid harus menghasilkan status failed");
  assert(
    failedResult.error?.code === "GEMINI_INVALID_API_KEY" &&
      failedResult.error.retryable === false,
    "API key tidak valid harus bertanda retryable: false",
  );
  assert(
    !failedResult.error.message.includes(secretKey) &&
      !failedResult.transitionMessage.includes(secretKey),
    "API key tidak boleh bocor pada TaskError maupun transitionMessage",
  );
});

test("Fallback otomatis ke Mode DEMO saat Gemini API Key kosong tanpa memanggil fetch", async () => {
  const emptyStorage = createMemoryStorage();
  let fetchCalled = false;
  const guardFetch: typeof fetch = async () => {
    fetchCalled = true;
    throw new Error("fetch tidak boleh dipanggil pada Mode DEMO");
  };

  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const scriptTask = store.createTask({
    projectId: "proj-demo-fallback",
    role: "scriptwriter",
    title: "Draft Fallback DEMO",
  });

  // Mode produksi (default): tanpa key harus gagal jujur, bukan diam-diam memakai template DEMO.
  const productionResult = await runScriptwriterWorker({
    task: scriptTask,
    brief: SAMPLE_BRIEF,
    isApproved: false,
    geminiOptions: {
      storage: emptyStorage,
      fetchImpl: guardFetch,
    },
  });
  assert(
    productionResult.nextStatus === "failed" &&
      productionResult.error?.code === "GEMINI_API_KEY_MISSING" &&
      productionResult.error.retryable === true &&
      !productionResult.artifact,
    "Mode produksi tanpa API key harus failed (GEMINI_API_KEY_MISSING, retryable) tanpa artefak DEMO",
  );

  const result = await runScriptwriterWorker({
    task: scriptTask,
    brief: SAMPLE_BRIEF,
    isApproved: false,
    allowDemoFallback: true,
    geminiOptions: {
      storage: emptyStorage,
      fetchImpl: guardFetch,
    },
  });

  assert(!fetchCalled, "Mode DEMO tidak boleh memanggil endpoint fetch Gemini");
  assert(result.nextStatus === "waiting_user", "Draft DEMO harus berhenti di waiting_user");
  assert(result.artifact?.mode === "DEMO", "Artefak fallback harus bertanda mode DEMO");
  assert(
    result.artifact?.outputRef.startsWith("demo://script/"),
    "outputRef fallback harus memakai skema demo://script/",
  );
  assert(result.artifact?.hooks.length === 3, "Fallback DEMO harus menghasilkan 3 hook");
  assert(
    result.artifact?.totalDurationSeconds === SAMPLE_BRIEF.durationSeconds,
    "Total durasi fallback DEMO harus tepat 30 detik",
  );
});

test("Fallback dinamis antar model hasil discovery saat model teratas timeout/404", async () => {
  clearDiscoveredGeminiModelsCache();
  const triedGenerateUrls: string[] = [];
  const fakeKey = "AIzaSyMockDynamicFallbackKey555";

  const fallbackFetch: typeof fetch = async (input, init) => {
    const url = String(input);

    if (url === GEMINI_API_BASE_URL && (init?.method ?? "GET") === "GET") {
      return createMockGeminiResponse({
        models: [
          {
            name: "models/gemini-4.0-flash-lite",
            supportedGenerationMethods: ["generateContent"],
          },
          {
            name: "models/gemini-3.8-flash-lite",
            supportedGenerationMethods: ["generateContent"],
          },
          {
            name: "models/gemini-2.5-flash-lite",
            supportedGenerationMethods: ["generateContent"],
          },
        ],
      });
    }

    triedGenerateUrls.push(url);

    if (url.includes("gemini-3.8-flash-lite:")) {
      const abortErr = new Error("Request timed out");
      abortErr.name = "AbortError";
      throw abortErr;
    }

    if (url.includes("gemini-2.5-flash-lite:")) {
      return createMockGeminiResponse(
        {
          error: {
            code: 404,
            status: "NOT_FOUND",
            message: "Model deprecated",
          },
        },
        404,
      );
    }

    return createMockGeminiResponse({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(VALID_AI_SCRIPT_JSON) }],
          },
        },
      ],
    });
  };

  const result = await generateScriptWithGemini(SAMPLE_BRIEF, {
    apiKey: fakeKey,
    fetchImpl: fallbackFetch,
  });

  assert(
    triedGenerateUrls.length === 3,
    `Seharusnya mencoba 3 model hasil discovery berurutan, aktual: ${triedGenerateUrls.length}`,
  );
  assert(
    triedGenerateUrls[0].includes("gemini-3.8-flash-lite:generateContent") &&
      triedGenerateUrls[1].includes("gemini-2.5-flash-lite:generateContent") &&
      triedGenerateUrls[2].includes("gemini-4.0-flash-lite:generateContent"),
    `Urutan fallback dinamis tidak sesuai: ${triedGenerateUrls.join(" -> ")}`,
  );
  assert(
    result.model === "gemini-4.0-flash-lite",
    `Model akhir yang berhasil harus gemini-4.0-flash-lite, aktual: ${result.model}`,
  );
});

test("Fallback dinamis berpindah model saat menerima HTTP 503 (high demand) dan HTTP 429 (rate limit)", async () => {
  clearDiscoveredGeminiModelsCache();
  const triedGenerateUrls: string[] = [];
  const fakeKey = "AIzaSyMockHighDemandFallback777";

  const highDemandFetch: typeof fetch = async (input, init) => {
    const url = String(input);

    if (url === GEMINI_API_BASE_URL && (init?.method ?? "GET") === "GET") {
      return createMockGeminiResponse({
        models: [
          {
            name: "models/gemini-3.8-flash-lite",
            supportedGenerationMethods: ["generateContent"],
          },
          {
            name: "models/gemini-3.8-flash",
            supportedGenerationMethods: ["generateContent"],
          },
          {
            name: "models/gemini-2.5-flash-lite",
            supportedGenerationMethods: ["generateContent"],
          },
        ],
      });
    }

    triedGenerateUrls.push(url);

    if (url.includes("gemini-3.8-flash-lite:")) {
      return createMockGeminiResponse(
        {
          error: {
            code: 503,
            status: "UNAVAILABLE",
            message: "The model is overloaded. Please try again later.",
          },
        },
        503,
      );
    }

    if (url.includes("gemini-3.8-flash:") && !url.includes("flash-lite")) {
      return createMockGeminiResponse(
        {
          error: {
            code: 429,
            status: "RESOURCE_EXHAUSTED",
            message: "Rate limit exceeded for model",
          },
        },
        429,
      );
    }

    return createMockGeminiResponse({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(VALID_AI_SCRIPT_JSON) }],
          },
        },
      ],
    });
  };

  const result = await generateScriptWithGemini(SAMPLE_BRIEF, {
    apiKey: fakeKey,
    fetchImpl: highDemandFetch,
  });

  assert(
    triedGenerateUrls.length === 3,
    `Seharusnya mencoba 3 model berurutan saat 503 & 429, aktual: ${triedGenerateUrls.length}`,
  );
  assert(
    triedGenerateUrls[0].includes("gemini-3.8-flash-lite:generateContent") &&
      triedGenerateUrls[1].includes("gemini-3.8-flash:generateContent") &&
      triedGenerateUrls[2].includes("gemini-2.5-flash-lite:generateContent"),
    `Urutan fallback 503/429 tidak sesuai: ${triedGenerateUrls.join(" -> ")}`,
  );
  assert(
    result.model === "gemini-2.5-flash-lite" &&
      result.modelUsed === "gemini-2.5-flash-lite",
    `Model akhir yang berhasil harus tercatat di modelUsed sebagai gemini-2.5-flash-lite, aktual: ${result.modelUsed}`,
  );
});

test("Fallback otomatis hingga 6 model aktif berbeda: 5 model gagal (503/429/timeout/404) -> model ke-6 berhasil & tercatat di modelUsed", async () => {
  clearDiscoveredGeminiModelsCache();
  const triedModels: string[] = [];
  const fakeKey = "AIzaSyMockSixModelFallback888";

  const sixModelFetch: typeof fetch = async (input, init) => {
    const url = String(input);

    if (url === GEMINI_API_BASE_URL && (init?.method ?? "GET") === "GET") {
      return createMockGeminiResponse({
        models: [
          { name: "models/gemini-3.8-flash-lite", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-3.8-flash", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-2.5-flash-lite", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-2.0-flash-lite", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-2.0-flash", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-2.5-pro", supportedGenerationMethods: ["generateContent"] },
        ],
      });
    }

    const match = url.match(/models\/([^:]+):generateContent/);
    const currentModel = match ? decodeURIComponent(match[1]) : "unknown";
    triedModels.push(currentModel);

    if (triedModels.length === 1) {
      return createMockGeminiResponse(
        { error: { code: 503, status: "UNAVAILABLE", message: "High demand" } },
        503,
      );
    }
    if (triedModels.length === 2) {
      return createMockGeminiResponse(
        { error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Quota limit" } },
        429,
      );
    }
    if (triedModels.length === 3) {
      const abortErr = new Error("Timeout");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    if (triedModels.length === 4 || triedModels.length === 5) {
      return createMockGeminiResponse(
        { error: { code: 404, status: "NOT_FOUND", message: "Not found" } },
        404,
      );
    }

    return createMockGeminiResponse({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(VALID_AI_SCRIPT_JSON) }],
          },
        },
      ],
    });
  };

  const result = await generateScriptWithGemini(SAMPLE_BRIEF, {
    apiKey: fakeKey,
    fetchImpl: sixModelFetch,
  });

  assert(
    triedModels.length === 6 && new Set(triedModels).size === 6,
    `Seharusnya mencoba 6 model aktif berbeda, aktual: ${triedModels.join(", ")}`,
  );
  assert(
    result.modelUsed === "gemini-2.0-flash",
    `Model ke-6 yang berhasil harus tercatat di modelUsed sebagai gemini-2.0-flash, aktual: ${result.modelUsed}`,
  );
});

test("Parser toleran: ekstrak JSON di dalam teks/markdown fence + trailing comma + sinonim field & fallback saat respons non-JSON", async () => {
  clearDiscoveredGeminiModelsCache();
  const triedModels: string[] = [];
  const fakeKey = "AIzaSyMockTolerantParser999";

  const wrappedSynonymResponse = [
    "Berikut adalah draf naskah video pendek dalam format JSON:",
    "```json",
    "{",
    '  "hookOptions": [',
    '    "Masih buang waktu 3 jam sehari untuk menulis naskah video?",',
    '    { "hook": "Satu perubahan brief ini bikin produksi video 2x lebih cepat." },',
    "  ],",
    '  "script": [',
    "    {",
    '      "title": "Pembuka",',
    '      "voiceover": "Masih buang waktu 3 jam sehari untuk menulis naskah video?",',
    '      "screenText": "Hemat 3 Jam Produksi",',
    '      "visualDirection": "Close-up stopwatch dengan teks neon",',
    '      "duration": 5,',
    "    },",
    "    {",
    '      "voiceoverText": "Pecah produksi jadi hook, poin inti, dan validasi QC otomatis.",',
    '      "caption": "3 Tahap Otomatis",',
    '      "visualPrompt": "Grafik alur kerja 3 kartu bergerak",',
    "    },",
    "    {",
    '      "text": "Coba sekarang di Albet AI Studio dan rasakan bedanya.",',
    '      "caption": "Coba Albet AI Studio",',
    '      "visual": "End-card logo Albet AI Studio",',
    '      "duration": "7 detik",',
    "    },",
    "  ],",
    "}",
    "```",
    "Semoga membantu!",
  ].join("\n");

  const tolerantFetch: typeof fetch = async (input, init) => {
    const url = String(input);

    if (url === GEMINI_API_BASE_URL && (init?.method ?? "GET") === "GET") {
      return createMockGeminiResponse({
        models: [
          { name: "models/gemini-3.8-flash-lite", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-3.8-flash", supportedGenerationMethods: ["generateContent"] },
        ],
      });
    }

    const match = url.match(/models\/([^:]+):generateContent/);
    const currentModel = match ? decodeURIComponent(match[1]) : "unknown";
    triedModels.push(currentModel);

    // Model pertama mengembalikan teks biasa non-JSON -> harus fallback ke model kedua.
    if (triedModels.length === 1) {
      return createMockGeminiResponse({
        candidates: [
          {
            content: {
              parts: [{ text: "Maaf, saya hanya bisa menjawab dalam bentuk paragraf biasa." }],
            },
          },
        ],
      });
    }

    // Model kedua mengembalikan teks + markdown fence + trailing comma + variasi nama field.
    return createMockGeminiResponse({
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: "Berpikir dulu sebelum menyusun JSON..." },
              { text: wrappedSynonymResponse },
            ],
          },
        },
      ],
    });
  };

  const result = await generateScriptWithGemini(SAMPLE_BRIEF, {
    apiKey: fakeKey,
    fetchImpl: tolerantFetch,
  });

  assert(
    triedModels.length === 2 &&
      triedModels[0] === "gemini-3.8-flash-lite" &&
      triedModels[1] === "gemini-3.8-flash",
    `Model non-JSON harus memicu fallback ke kandidat berikutnya, aktual: ${triedModels.join(" -> ")}`,
  );
  assert(
    result.modelUsed === "gemini-3.8-flash",
    `Model yang berhasil harus tercatat sebagai gemini-3.8-flash, aktual: ${result.modelUsed}`,
  );
  assert(
    result.hooks.length === 3,
    `Hook yang hanya 2 item wajib dilengkapi otomatis menjadi 3, aktual: ${result.hooks.length}`,
  );
  assert(
    result.hooks[0].text.includes("3 jam sehari") &&
      result.hooks[1].text.includes("2x lebih cepat"),
    "Hook dari string maupun objek { hook } harus terbaca utuh",
  );
  assert(
    result.scenes.length === 3,
    `Daftar scene dari properti script harus terbaca (3 scene), aktual: ${result.scenes.length}`,
  );
  assert(
    result.scenes[0].narration.includes("3 jam sehari") &&
      result.scenes[0].onScreenText === "Hemat 3 Jam Produksi" &&
      result.scenes[0].visualCue.includes("stopwatch"),
    "Sinonim voiceover, screenText, dan visualDirection harus dipetakan benar",
  );
  assert(
    result.scenes[1].narration.includes("validasi QC otomatis") &&
      result.scenes[1].onScreenText === "3 Tahap Otomatis" &&
      result.scenes[1].visualCue.includes("Grafik alur kerja"),
    "Sinonim voiceoverText, caption, dan visualPrompt harus dipetakan benar",
  );
  assert(
    result.totalDurationSeconds === SAMPLE_BRIEF.durationSeconds,
    `Total durasi scene harus dinormalisasi tepat ke ${SAMPLE_BRIEF.durationSeconds}d, aktual: ${result.totalDurationSeconds}d`,
  );
});

test("Gemini client mendukung durasi YouTube panjang (3m / 180d & 5m / 300d) dengan prompt bab terstruktur dan normalisasi durasi", async () => {
  clearDiscoveredGeminiModelsCache();
  const fakeKey = "AIzaSyFakeLongFormYoutubeKey123456";
  let capturedPrompt = "";

  const longFormBrief: WorkerBriefInput = {
    topic: "Membangun Alur Produksi Video AI Skala Tim",
    durationSeconds: 180,
    tone: "profesional",
    format: "voice",
  };

  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url === GEMINI_API_BASE_URL) {
      return createMockGeminiResponse(SAMPLE_MODELS_LIST_PAYLOAD, 200);
    }

    if (typeof init?.body === "string") {
      const parsedBody = JSON.parse(init.body) as {
        contents?: { parts?: { text?: string }[] }[];
      };
      capturedPrompt = parsedBody.contents?.[0]?.parts?.[0]?.text ?? "";
    }

    const nineScenes = Array.from({ length: 9 }, (_, index) => ({
      sceneNumber: index + 1,
      label:
        index === 0
          ? "Hook Pembuka"
          : index === 1
            ? "Intro & Peta Pembahasan"
            : index === 8
              ? "Ringkasan & CTA Penutup"
              : `Bab ${index - 1}: Strategi Inti`,
      durationSeconds: 20,
      narration: `Narasi terstruktur untuk bagian ${index + 1}.`,
      onScreenText: `Judul Bagian ${index + 1}`,
      visualCue: `Arahan visual YouTube bagian ${index + 1}`,
    }));

    return createMockGeminiResponse(
      {
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    hooks: VALID_AI_SCRIPT_JSON.hooks,
                    scenes: nineScenes,
                  }),
                },
              ],
            },
          },
        ],
      },
      200,
    );
  };

  const result = await generateScriptWithGemini(longFormBrief, {
    apiKey: fakeKey,
    fetchImpl: mockFetch,
  });

  assert(
    capturedPrompt.includes("YouTube berdurasi panjang") &&
      capturedPrompt.includes("9 scene") &&
      capturedPrompt.includes("Bab 1"),
    "Prompt Gemini untuk 180d wajib meminta struktur YouTube berdurasi panjang (9 scene & bab terstruktur)",
  );
  assert(
    result.scenes.length === 9,
    `Hasil Gemini 3m harus memiliki 9 scene, aktual: ${result.scenes.length}`,
  );
  assert(
    result.totalDurationSeconds === 180,
    `Total durasi hasil Gemini 3m harus tepat 180d, aktual: ${result.totalDurationSeconds}d`,
  );
});

test("sanitizeNarration & sanitizeOnScreenText membersihkan awalan HOOK:, label scene, dan instruksi panggung (maks 5 kata)", () => {
  const cleanNar1 = sanitizeNarration(
    "Empati & Refleksi Diri: [tersenyum] Pernah merasa lelah padahal baru mulai hari? (jeda 1 detik)",
    "Empati & Refleksi Diri",
  );
  assert(
    !/^empati|\[tersenyum\]|\(jeda/i.test(cleanNar1) &&
      cleanNar1.includes("Pernah merasa lelah"),
    `Narasi harus bersih dari label struktur & instruksi panggung, aktual: "${cleanNar1}"`,
  );

  const cleanNar2 = sanitizeNarration(
    "Pergeseran Sudut Pandang: Fokus bukan soal jam kerja panjang, tapi ritme istirahat.",
    "Pergeseran Sudut Pandang",
  );
  assert(
    !cleanNar2.toLowerCase().startsWith("pergeseran sudut pandang") &&
      cleanNar2.includes("Fokus bukan soal jam kerja"),
    `Label scene harus terhapus dari awal narasi, aktual: "${cleanNar2}"`,
  );

  const cleanNar3 = sanitizeNarration(
    "HOOK: (nada berbisik) Rahasia kecil ini jarang dibahas orang.",
    "Hook Pembuka",
  );
  assert(
    !/hook:/i.test(cleanNar3) && !/berbisik/i.test(cleanNar3),
    `HOOK: dan instruksi suara harus terhapus dari narasi, aktual: "${cleanNar3}"`,
  );

  const cleanOst1 = sanitizeOnScreenText(
    "HOOK: Cara Mengatur Keuangan Pribadi Anak Muda Modern Biar Cepat Kaya",
    "Hook Pembuka",
    5,
  );
  const ost1Words = cleanOst1.split(/\s+/).filter(Boolean);
  assert(
    !/^hook:/i.test(cleanOst1) && ost1Words.length <= 5 && ost1Words.length > 0,
    `onScreenText harus tanpa HOOK: dan maks 5 kata, aktual: "${cleanOst1}" (${ost1Words.length} kata)`,
  );

  const cleanOst2 = sanitizeOnScreenText(
    "Pergeseran Sudut Pandang: Ubah Cara Pikir Kamu Sekarang Juga",
    "Pergeseran Sudut Pandang",
    5,
  );
  const ost2Words = cleanOst2.split(/\s+/).filter(Boolean);
  assert(
    !cleanOst2.toLowerCase().includes("pergeseran sudut pandang") &&
      ost2Words.length <= 5,
    `Judul scene tidak boleh bocor ke onScreenText, aktual: "${cleanOst2}"`,
  );
});

test("Respons Gemini dengan awalan HOOK:/judul scene dibersihkan sebelum masuk ke artefak dan TaskStore", async () => {
  clearDiscoveredGeminiModelsCache();
  const fakeKey = "AIzaSyMockSanitizeLeakKey321";

  const leakyPayload = {
    hooks: VALID_AI_SCRIPT_JSON.hooks,
    scenes: [
      {
        sceneNumber: 1,
        label: "Hook Pembuka",
        durationSeconds: 4,
        narration: "HOOK: [nada antusias] Kenapa banyak orang kehabisan energi sebelum siang?",
        onScreenText: "HOOK: Energi Habis Sebelum Siang Hari Banget",
        visualCue: "tired person office desk",
      },
      {
        sceneNumber: 2,
        label: "Empati & Refleksi Diri",
        durationSeconds: 10,
        narration: "Empati & Refleksi Diri: Kamu tidak malas, hanya pola kerjamu terlalu padat.",
        onScreenText: "Empati & Refleksi Diri: Pola Kerja Terlalu Padat Sekali",
        visualCue: "person looking window coffee",
      },
      {
        sceneNumber: 3,
        label: "Pergeseran Sudut Pandang",
        durationSeconds: 11,
        narration: "Pergeseran Sudut Pandang: (jeda 1 detik) Ubah target harian jadi tiga blok fokus singkat.",
        onScreenText: "TOP POIN: Tiga Blok Fokus Singkat Harian",
        visualCue: "hands writing timer notebook",
      },
      {
        sceneNumber: 4,
        label: "CTA Penutup",
        durationSeconds: 5,
        narration: "CTA Penutup: Blok waktu mana yang paling cocok untukmu besok pagi?",
        onScreenText: "CTA: Pilih Blok Fokusmu",
        visualCue: "person smiling desk morning",
      },
    ],
  };

  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url === GEMINI_API_BASE_URL && (init?.method ?? "GET") === "GET") {
      return createMockGeminiResponse({
        models: [
          {
            name: "models/gemini-2.5-flash",
            supportedGenerationMethods: ["generateContent"],
          },
        ],
      });
    }
    return createMockGeminiResponse({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(leakyPayload) }],
          },
        },
      ],
    });
  };

  const result = await generateScriptWithGemini(SAMPLE_BRIEF, {
    apiKey: fakeKey,
    fetchImpl: mockFetch,
  });

  for (const scene of result.scenes) {
    assert(
      !/^(hook|top\s*poin|cta|empati|pergeseran)/i.test(scene.narration) &&
        !/\[nada|\(jeda/i.test(scene.narration),
      `Narasi Scene ${scene.sceneNumber} tidak boleh mengandung label struktur/instruksi, aktual: "${scene.narration}"`,
    );
    const words = scene.onScreenText.split(/\s+/).filter(Boolean);
    assert(
      !/^(hook|top\s*poin|cta|empati|pergeseran)/i.test(scene.onScreenText) &&
        words.length <= 5,
      `onScreenText Scene ${scene.sceneNumber} harus bersih & maks 5 kata, aktual: "${scene.onScreenText}"`,
    );
  }

  // Pastikan updateProjectScriptScenes di TaskOrchestrator juga menyaring ulang sebelum menyimpan ke store.
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const orchestrator = new TaskOrchestrator(store, deterministicCoreWorkerAdapter);
  const plan = orchestrator.createProductionPlan(SAMPLE_BRIEF);
  await orchestrator.runUntilPauseOrDone(plan.projectId);
  const current = orchestrator.getProjectArtifacts(plan.projectId)?.script;
  assert(Boolean(current), "Draf naskah harus tersedia untuk uji updateProjectScriptScenes");

  const updated = orchestrator.updateProjectScriptScenes(
    plan.projectId,
    current!.scenes.map((scene, idx) =>
      idx === 0
        ? {
            ...scene,
            narration: "HOOK: [tersenyum] Ini kalimat pembuka yang bersih.",
            onScreenText: "HOOK: Teks Layar Sangat Panjang Sekali Melebihi Batas",
          }
        : scene,
    ),
  );
  assert(
    !/^hook:|\[tersenyum\]/i.test(updated.scenes[0].narration),
    `updateProjectScriptScenes wajib membersihkan narasi, aktual: "${updated.scenes[0].narration}"`,
  );
  assert(
    !/^hook:/i.test(updated.scenes[0].onScreenText) &&
      updated.scenes[0].onScreenText.split(/\s+/).filter(Boolean).length <= 5,
    `updateProjectScriptScenes wajib membersihkan onScreenText (maks 5 kata), aktual: "${updated.scenes[0].onScreenText}"`,
  );
});

test("Error API Gemini (401/403, 429, jaringan) diteruskan secara jujur di Scriptwriter & TaskOrchestrator tanpa fallback diam-diam ke template DEMO", async () => {
  clearDiscoveredGeminiModelsCache();
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const task = store.createTask({
    projectId: "proj-honest-errors",
    role: "scriptwriter",
    title: "Uji Error Jujur",
  });

  // 1. HTTP 401 -> GEMINI_INVALID_API_KEY, tidak menghasilkan artefak DEMO
  const res401 = await runScriptwriterWorker({
    task,
    brief: SAMPLE_BRIEF,
    isApproved: false,
    geminiOptions: {
      apiKey: "AIzaSyInvalid401SecretKey999",
      fetchImpl: async () =>
        createMockGeminiResponse(
          { error: { code: 401, status: "UNAUTHENTICATED", message: "API key not valid" } },
          401,
        ),
    },
  });
  assert(
    res401.nextStatus === "failed" &&
      res401.error?.code === "GEMINI_INVALID_API_KEY" &&
      res401.error.message.includes("401") &&
      !res401.error.message.includes("AIzaSyInvalid401SecretKey999") &&
      !res401.artifact,
    `HTTP 401 harus gagal jujur tanpa bocor key & tanpa artefak DEMO, aktual: ${JSON.stringify(res401.error)}`,
  );

  // 2. HTTP 429 -> GEMINI_RATE_LIMIT, retryable: true, tanpa artefak DEMO
  clearDiscoveredGeminiModelsCache();
  const res429 = await runScriptwriterWorker({
    task,
    brief: SAMPLE_BRIEF,
    isApproved: false,
    geminiOptions: {
      apiKey: "AIzaSyQuota429Key888",
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url === GEMINI_API_BASE_URL && (init?.method ?? "GET") === "GET") {
          return createMockGeminiResponse({
            models: [
              { name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] },
            ],
          });
        }
        return createMockGeminiResponse(
          { error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } },
          429,
        );
      },
    },
  });
  assert(
    res429.nextStatus === "failed" &&
      res429.error?.code === "GEMINI_RATE_LIMIT" &&
      res429.error.retryable === true &&
      !res429.artifact,
    `HTTP 429 harus gagal jujur (GEMINI_RATE_LIMIT, retryable) tanpa artefak DEMO`,
  );

  // 3. Error jaringan -> GEMINI_NETWORK_ERROR, retryable: true, tanpa artefak DEMO
  clearDiscoveredGeminiModelsCache();
  const resNet = await runScriptwriterWorker({
    task,
    brief: SAMPLE_BRIEF,
    isApproved: false,
    geminiOptions: {
      apiKey: "AIzaSyNetworkErrKey777",
      fetchImpl: async () => {
        throw new Error("Failed to fetch");
      },
    },
  });
  assert(
    resNet.nextStatus === "failed" &&
      resNet.error?.code === "GEMINI_NETWORK_ERROR" &&
      resNet.error.retryable === true &&
      !resNet.artifact,
    `Error jaringan harus gagal jujur (GEMINI_NETWORK_ERROR, retryable) tanpa artefak DEMO`,
  );

  // 4. TaskOrchestrator mode produksi tanpa API key berhenti failed (tidak membuat template DEMO)
  //    dan regenerateFailedProduction menjadwalkan ulang tugas gagal.
  const prodLog = new TaskEventLog();
  const prodStore = new TaskStore(prodLog);
  const prodOrchestrator = new TaskOrchestrator(prodStore, productionWorkerAdapter);
  const plan = prodOrchestrator.createProductionPlan(SAMPLE_BRIEF);
  const stopped = await prodOrchestrator.runUntilPauseOrDone(plan.projectId);
  assert(
    stopped.kind === "failed" &&
      stopped.task.role === "scriptwriter" &&
      stopped.task.error?.code === "GEMINI_API_KEY_MISSING",
    `Pipeline produksi tanpa API key harus berhenti di failed (GEMINI_API_KEY_MISSING), aktual: ${stopped.kind}`,
  );
  assert(
    !prodOrchestrator.getProjectArtifacts(plan.projectId)?.script,
    "Pipeline produksi yang gagal tidak boleh menyimpan artefak naskah DEMO",
  );
  const regenerated = prodOrchestrator.regenerateFailedProduction(plan.projectId, {
    stepDelayMs: 60_000,
  });
  assert(
    regenerated.task.status === "ready",
    `regenerateFailedProduction harus memindahkan task gagal retryable ke ready, aktual: ${regenerated.task.status}`,
  );
  prodOrchestrator.dispose();
});

async function runAll(): Promise<void> {
  for (const item of tests) {
    try {
      await item.fn();
      passed += 1;
      console.log(`PASS: ${item.name}`);
    } catch (error) {
      failed += 1;
      console.error(`FAIL: ${item.name}`);
      console.error(" ", error instanceof Error ? error.message : error);
    }
  }

  console.log(`\nRingkasan verifikasi Gemini client: ${passed} lulus, ${failed} gagal.`);
  if (failed > 0) {
    throw new Error(`${failed} pengujian Gemini client gagal.`);
  }
}

await runAll();
