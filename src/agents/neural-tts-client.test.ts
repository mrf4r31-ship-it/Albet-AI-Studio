import {
  DEFAULT_NEURAL_VOICE_ID,
  NEURAL_TTS_BATCH_DELAY_MS,
  NEURAL_TTS_ENDPOINT,
  NEURAL_TTS_PREFS_STORAGE_KEY,
  NEURAL_TTS_RETRY_COUNT,
  NEURAL_TTS_RETRY_DELAY_MS,
  NEURAL_TTS_TIMEOUT_MS,
  NeuralAudioCacheStore,
  NeuralTtsClientError,
  buildNeuralAudioCacheKey,
  clampNeuralTtsRate,
  generateBatchSceneNeuralAudio,
  generateSceneNeuralAudio,
  getNeuralTtsVoicePreference,
  setNeuralTtsVoicePreference,
  subscribeNeuralTtsPreferences,
  synthesizeNeuralSpeech,
  type NeuralTtsStorageLike,
} from "./neural-tts-client.ts";
import {
  rehydrateStudioState,
  saveStudioSnapshot,
} from "./studio-persistence.ts";
import { TaskEventLog } from "./task-event-log.ts";
import {
  TaskOrchestrator,
  deterministicCoreWorkerAdapter,
} from "./task-orchestrator.ts";
import { TaskStore } from "./task-store.ts";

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

function createMemoryStorage(): NeuralTtsStorageLike {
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
  };
}

function createMockMp3Response(bytes = [0x49, 0x44, 0x33, 0x03, 0x01]): Response {
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: { "Content-Type": "audio/mpeg" },
  });
}

function createMockErrorResponse(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("synthesizeNeuralSpeech memanggil POST /api/tts dengan voice & rate dan mengembalikan Blob audio/mpeg", async () => {
  let capturedUrl = "";
  let capturedMethod = "";
  let capturedBody: Record<string, unknown> = {};

  const mockFetch: typeof fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedMethod = init?.method ?? "GET";
    capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    return createMockMp3Response([0x49, 0x44, 0x33, 0x04, 0x10, 0x20, 0x30]);
  };

  const blob = await synthesizeNeuralSpeech(
    "Halo kreator Indonesia, selamat datang di Albet AI Studio!",
    {
      voice: "id-ID-ArdiNeural",
      rate: 1.15,
      fetchImpl: mockFetch,
    },
  );

  assert(capturedUrl === NEURAL_TTS_ENDPOINT, `Endpoint harus /api/tts, aktual: ${capturedUrl}`);
  assert(capturedMethod === "POST", "Metode HTTP harus POST");
  assert(
    capturedBody.text ===
      "Halo kreator Indonesia, selamat datang di Albet AI Studio!",
    "Payload text harus sesuai",
  );
  assert(
    capturedBody.voice === "id-ID-ArdiNeural",
    `Payload voice harus id-ID-ArdiNeural, aktual: ${String(capturedBody.voice)}`,
  );
  assert(capturedBody.rate === 1.15, "Payload rate harus 1.15");
  assert(
    blob instanceof Blob && blob.type.includes("audio/mpeg") && blob.size === 7,
    `Blob hasil harus audio/mpeg 7 byte, aktual type=${blob.type} size=${blob.size}`,
  );
});

test("Cache sesi per scene (sceneId + text + voice + rate): cache hit tanpa fetch ulang, dan miss bila teks/voice/rate berubah", async () => {
  const cache = new NeuralAudioCacheStore();
  let fetchCalls = 0;
  const getFetchCalls = (): number => fetchCalls;

  const mockFetch: typeof fetch = async () => {
    fetchCalls += 1;
    return createMockMp3Response([0x49, 0x44, 0x33, fetchCalls]);
  };

  // 1. Pertama kali -> panggil /api/tts
  const first = await generateSceneNeuralAudio("Hook pembuka video pendek.", {
    projectId: "proj-neural-cache",
    sceneNumber: 1,
    sceneId: "scene_1",
    voice: "id-ID-GadisNeural",
    rate: 1.0,
    fetchImpl: mockFetch,
    cache,
  });
  assert(!first.fromCache && getFetchCalls() === 1, "Panggilan pertama harus memanggil /api/tts");
  assert(
    first.asset.cacheKey ===
      buildNeuralAudioCacheKey("scene_1", "Hook pembuka video pendek.", "id-ID-GadisNeural", 1.0),
    "Cache key harus menggabungkan sceneId + voice + rate + text",
  );

  // 2. Kombinasi sama -> cache hit
  const second = await generateSceneNeuralAudio("  Hook pembuka video pendek.  ", {
    projectId: "proj-neural-cache",
    sceneNumber: 1,
    sceneId: "scene_1",
    voice: "id-ID-GadisNeural",
    rate: 1.0,
    fetchImpl: mockFetch,
    cache,
  });
  assert(
    second.fromCache && getFetchCalls() === 1,
    "Permintaan identik harus langsung mengambil dari cache sesi",
  );

  // 3. Ubah teks -> fetch baru
  const third = await generateSceneNeuralAudio("Hook pembuka versi revisi.", {
    projectId: "proj-neural-cache",
    sceneNumber: 1,
    sceneId: "scene_1",
    voice: "id-ID-GadisNeural",
    rate: 1.0,
    fetchImpl: mockFetch,
    cache,
  });
  assert(!third.fromCache && getFetchCalls() === 2, "Perubahan teks harus memicu fetch baru");

  // 4. Ubah suara Gadis -> Ardi -> fetch baru
  const fourth = await generateSceneNeuralAudio("Hook pembuka versi revisi.", {
    projectId: "proj-neural-cache",
    sceneNumber: 1,
    sceneId: "scene_1",
    voice: "id-ID-ArdiNeural",
    rate: 1.0,
    fetchImpl: mockFetch,
    cache,
  });
  assert(!fourth.fromCache && getFetchCalls() === 3, "Perubahan suara harus memicu fetch baru");

  // 5. Ubah kecepatan 1.0 -> 1.2 -> fetch baru
  const fifth = await generateSceneNeuralAudio("Hook pembuka versi revisi.", {
    projectId: "proj-neural-cache",
    sceneNumber: 1,
    sceneId: "scene_1",
    voice: "id-ID-ArdiNeural",
    rate: 1.2,
    fetchImpl: mockFetch,
    cache,
  });
  assert(!fifth.fromCache && getFetchCalls() === 4, "Perubahan rate harus memicu fetch baru");

  // 6. forceRegenerate -> bypass cache
  const sixth = await generateSceneNeuralAudio("Hook pembuka versi revisi.", {
    projectId: "proj-neural-cache",
    sceneNumber: 1,
    sceneId: "scene_1",
    voice: "id-ID-ArdiNeural",
    rate: 1.2,
    forceRegenerate: true,
    fetchImpl: mockFetch,
    cache,
  });
  assert(!sixth.fromCache && getFetchCalls() === 5, "forceRegenerate harus memanggil /api/tts ulang");

  const projectMap = cache.getProjectAudioMap("proj-neural-cache");
  assert(
    projectMap[1]?.voice === "id-ID-ArdiNeural" && projectMap[1]?.rate === 1.2,
    "Peta audio proyek harus menyimpan versi terbaru Scene 1",
  );
  cache.clearAll();
  assert(
    Object.keys(cache.getProjectAudioMap("proj-neural-cache")).length === 0,
    "clearAll harus mengosongkan cache audio sesi",
  );
});

test("Penanganan error & sinyal fallback: /api/tts 404/network/timeout/502 retryable=true, validasi 400/teks kosong retryable=false", async () => {
  // 1. Teks kosong
  let emptyErr: NeuralTtsClientError | null = null;
  try {
    await synthesizeNeuralSpeech("   ");
  } catch (error) {
    if (error instanceof NeuralTtsClientError) {
      emptyErr = error;
    }
  }
  assert(
    emptyErr?.taskError.code === "NEURAL_TTS_EMPTY_TEXT" &&
      emptyErr.taskError.retryable === false,
    "Teks kosong harus mengembalikan NEURAL_TTS_EMPTY_TEXT (retryable: false)",
  );

  // 2. Endpoint 404 (tidak tersedia -> fallback ke Web Speech API)
  let notFoundErr: NeuralTtsClientError | null = null;
  try {
    await synthesizeNeuralSpeech("Halo", {
      fetchImpl: async () => createMockErrorResponse({ error: "Not found" }, 404),
    });
  } catch (error) {
    if (error instanceof NeuralTtsClientError) {
      notFoundErr = error;
    }
  }
  assert(
    notFoundErr?.taskError.code === "NEURAL_TTS_UNREACHABLE" &&
      notFoundErr.taskError.retryable === true,
    "HTTP 404 harus memetakan ke NEURAL_TTS_UNREACHABLE (retryable: true)",
  );

  // 3. Network error
  let netErr: NeuralTtsClientError | null = null;
  try {
    await synthesizeNeuralSpeech("Halo", {
      fetchImpl: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
  } catch (error) {
    if (error instanceof NeuralTtsClientError) {
      netErr = error;
    }
  }
  assert(
    netErr?.taskError.code === "NEURAL_TTS_UNREACHABLE" &&
      netErr.taskError.retryable === true,
    "Network error harus memetakan ke NEURAL_TTS_UNREACHABLE (retryable: true)",
  );

  // 4. HTTP 413 teks kepanjangan -> retryable: false
  let tooLongErr: NeuralTtsClientError | null = null;
  try {
    await synthesizeNeuralSpeech("Halo", {
      fetchImpl: async () =>
        createMockErrorResponse({ error: "Teks melebihi batas 2000 karakter" }, 413),
    });
  } catch (error) {
    if (error instanceof NeuralTtsClientError) {
      tooLongErr = error;
    }
  }
  assert(
    tooLongErr?.taskError.code === "NEURAL_TTS_BAD_REQUEST" &&
      tooLongErr.taskError.retryable === false,
    "HTTP 413 harus memetakan ke NEURAL_TTS_BAD_REQUEST (retryable: false)",
  );

  // 5. HTTP 502 upstream Edge TTS error -> retryable: true
  let serverErr: NeuralTtsClientError | null = null;
  try {
    await synthesizeNeuralSpeech("Halo", {
      fetchImpl: async () =>
        createMockErrorResponse({ error: "Upstream WS error" }, 502),
    });
  } catch (error) {
    if (error instanceof NeuralTtsClientError) {
      serverErr = error;
    }
  }
  assert(
    serverErr?.taskError.code === "NEURAL_TTS_SERVER_ERROR" &&
      serverErr.taskError.retryable === true,
    "HTTP 502 harus memetakan ke NEURAL_TTS_SERVER_ERROR (retryable: true)",
  );
});

test("Preferensi suara neural, clampNeuralTtsRate, dan persistensi neuralVoiceId di localStorage", async () => {
  assert(clampNeuralTtsRate(0.4) === 0.8, "Rate minimal harus 0.8");
  assert(clampNeuralTtsRate(1.9) === 1.3, "Rate maksimal harus 1.3");
  assert(clampNeuralTtsRate(1.15) === 1.15, "Rate 1.15 harus dipertahankan");

  const storage = createMemoryStorage();
  let prefEvents = 0;
  const unsub = subscribeNeuralTtsPreferences(() => {
    prefEvents += 1;
  });

  assert(
    getNeuralTtsVoicePreference(storage) === DEFAULT_NEURAL_VOICE_ID &&
      DEFAULT_NEURAL_VOICE_ID === "id-ID-ArdiNeural",
    "Default suara neural harus id-ID-ArdiNeural",
  );
  setNeuralTtsVoicePreference("id-ID-GadisNeural", storage);
  unsub();
  assert(
    getNeuralTtsVoicePreference(storage) === "id-ID-GadisNeural" &&
      storage.getItem(NEURAL_TTS_PREFS_STORAGE_KEY)?.includes("id-ID-GadisNeural") &&
      prefEvents === 1,
    "Preferensi suara neural harus tersimpan dan memicu subscriber",
  );

  // Verifikasi neuralVoiceId bertahan di WorkspaceMediaConfig setelah reload
  const log1 = new TaskEventLog();
  const store1 = new TaskStore(log1);
  const orchestrator1 = new TaskOrchestrator(
    store1,
    deterministicCoreWorkerAdapter,
  );
  const plan = orchestrator1.createProductionPlan({
    topic: "Uji Persistensi Suara Neural",
    durationSeconds: 30,
    tone: "edukatif",
    format: "voice",
  });
  await orchestrator1.runUntilPauseOrDone(plan.projectId);

  orchestrator1.updateProjectMediaConfig(plan.projectId, {
    aspectRatio: "9:16",
    ttsRate: 1.1,
    ttsEnabled: true,
    showSubtitles: true,
    neuralVoiceId: "id-ID-ArdiNeural",
  });
  saveStudioSnapshot(
    { store: store1, eventLog: log1, orchestrator: orchestrator1 },
    { storage },
  );

  const log2 = new TaskEventLog();
  const store2 = new TaskStore(log2);
  const orchestrator2 = new TaskOrchestrator(store2);
  const rehydrated = rehydrateStudioState(
    { store: store2, eventLog: log2, orchestrator: orchestrator2 },
    { storage },
  );
  assert(rehydrated.restored, "Rehydration harus berhasil");
  assert(
    orchestrator2.getProjectArtifacts(plan.projectId)?.mediaConfig
      ?.neuralVoiceId === "id-ID-ArdiNeural",
    "neuralVoiceId harus bertahan setelah reload localStorage",
  );

  orchestrator1.dispose();
  orchestrator2.dispose();
});

test("Auto-retry 1x (jeda 1500 ms) khusus pada timeout (AbortError) dan HTTP 5xx, serta tidak retry pada 4xx atau abort user", async () => {
  assert(
    NEURAL_TTS_TIMEOUT_MS === 25_000 &&
      NEURAL_TTS_RETRY_COUNT === 1 &&
      NEURAL_TTS_RETRY_DELAY_MS === 1_500 &&
      NEURAL_TTS_BATCH_DELAY_MS === 500,
    "Konstanta timeout, retry, dan batch delay Edge Neural TTS harus sesuai spesifikasi",
  );

  // 1. Timeout (AbortError) -> retry 1x dengan jeda 1500 ms lalu berhasil
  let timeoutAttempts = 0;
  const timeoutSleeps: number[] = [];
  const timeoutRetryReasons: string[] = [];
  const timeoutBlob = await synthesizeNeuralSpeech("Uji retry timeout.", {
    timeoutMs: 25,
    sleepImpl: async (ms) => {
      timeoutSleeps.push(ms);
    },
    onRetry: (info) => {
      timeoutRetryReasons.push(`${info.reason}:${info.attempt}/${info.maxRetries}:${info.delayMs}`);
    },
    fetchImpl: async (_input, init) => {
      timeoutAttempts += 1;
      if (timeoutAttempts === 1) {
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => {
              const abortErr = new Error("Aborted");
              abortErr.name = "AbortError";
              reject(abortErr);
            },
            { once: true },
          );
        });
      }
      return createMockMp3Response([0x49, 0x44, 0x33, 0x77]);
    },
  });
  assert(
    timeoutAttempts === 2 &&
      timeoutBlob.size === 4 &&
      timeoutSleeps.length === 1 &&
      timeoutSleeps[0] === 1_500 &&
      timeoutRetryReasons[0] === "timeout:1/1:1500",
    `Timeout harus auto-retry 1x setelah 1500 ms, aktual attempts=${timeoutAttempts}, sleeps=${JSON.stringify(timeoutSleeps)}, reasons=${JSON.stringify(timeoutRetryReasons)}`,
  );

  // 2. HTTP 502 / 5xx -> retry 1x dengan jeda 1500 ms lalu berhasil
  let fiveXxAttempts = 0;
  const fiveXxSleeps: number[] = [];
  const fiveXxBlob = await synthesizeNeuralSpeech("Uji retry 5xx.", {
    sleepImpl: async (ms) => {
      fiveXxSleeps.push(ms);
    },
    fetchImpl: async () => {
      fiveXxAttempts += 1;
      if (fiveXxAttempts === 1) {
        return createMockErrorResponse({ error: "Gateway timeout" }, 504);
      }
      return createMockMp3Response([0x49, 0x44, 0x33, 0x88, 0x99]);
    },
  });
  assert(
    fiveXxAttempts === 2 &&
      fiveXxBlob.size === 5 &&
      fiveXxSleeps.length === 1 &&
      fiveXxSleeps[0] === 1_500,
    `HTTP 5xx harus auto-retry 1x setelah 1500 ms, aktual attempts=${fiveXxAttempts}, sleeps=${JSON.stringify(fiveXxSleeps)}`,
  );

  // 3. HTTP 404 tidak boleh di-retry (hanya 1x fetch)
  let notFoundAttempts = 0;
  let notFoundFailed = false;
  try {
    await synthesizeNeuralSpeech("Uji tanpa retry 404.", {
      sleepImpl: async () => {},
      fetchImpl: async () => {
        notFoundAttempts += 1;
        return createMockErrorResponse({ error: "Not found" }, 404);
      },
    });
  } catch (error) {
    notFoundFailed = error instanceof NeuralTtsClientError;
  }
  assert(
    notFoundFailed && notFoundAttempts === 1,
    `HTTP 404 tidak boleh di-retry, aktual attempts=${notFoundAttempts}`,
  );

  // 4. Pembatalan oleh caller AbortSignal tidak boleh di-retry
  const userController = new AbortController();
  let abortedAttempts = 0;
  let abortedCaught = false;
  try {
    await synthesizeNeuralSpeech("Uji abort user.", {
      signal: userController.signal,
      sleepImpl: async () => {},
      fetchImpl: async (_input, init) => {
        abortedAttempts += 1;
        userController.abort();
        if (init?.signal?.aborted) {
          const err = new Error("Aborted by user");
          err.name = "AbortError";
          throw err;
        }
        return createMockMp3Response();
      },
    });
  } catch {
    abortedCaught = true;
  }
  assert(
    abortedCaught && abortedAttempts === 1,
    `Abort dari caller tidak boleh di-retry, aktual attempts=${abortedAttempts}`,
  );
});

test("generateBatchSceneNeuralAudio memberi jeda 500 ms antar request live dan tetap melanjutkan batch jika 1 scene gagal setelah retry", async () => {
  const cache = new NeuralAudioCacheStore();
  const sleepCalls: number[] = [];
  const requestedTexts: string[] = [];

  const mockFetch: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { text?: string };
    const text = body.text ?? "";
    requestedTexts.push(text);
    if (text.includes("Scene 2 gagal")) {
      return createMockErrorResponse({ error: "Upstream WS drop" }, 502);
    }
    return createMockMp3Response([0x49, 0x44, 0x33, requestedTexts.length]);
  };

  const result = await generateBatchSceneNeuralAudio(
    [
      { sceneNumber: 1, narration: "Scene 1 sukses pertama." },
      { sceneNumber: 2, narration: "Scene 2 gagal permanen." },
      { sceneNumber: 3, narration: "Scene 3 harus tetap lanjut." },
      { sceneNumber: 4, narration: "Scene 4 suara manusia dilewati." },
    ],
    {
      projectId: "proj-batch-resilient",
      voice: "id-ID-GadisNeural",
      rate: 1.0,
      skipSceneNumbers: new Set([4]),
      cache,
      fetchImpl: mockFetch,
      sleepImpl: async (ms) => {
        sleepCalls.push(ms);
      },
    },
  );

  assert(
    result.generatedCount === 2 &&
      result.failedCount === 1 &&
      result.preservedCount === 1 &&
      result.failedScenes.length === 1 &&
      result.failedScenes[0]?.sceneNumber === 2,
    `Batch harus menyelesaikan Scene 1 & 3, mencatat Scene 2 gagal, dan mempertahankan Scene 4. Aktual: ${JSON.stringify({
      generated: result.generatedCount,
      failed: result.failedCount,
      preserved: result.preservedCount,
      failedScenes: result.failedScenes.map((s) => s.sceneNumber),
    })}`,
  );

  // Scene 1 -> jeda 500ms -> Scene 2 (attempt 1) -> jeda retry 1500ms -> Scene 2 (attempt 2) -> jeda 500ms -> Scene 3
  assert(
    sleepCalls.length === 3 &&
      sleepCalls[0] === 500 &&
      sleepCalls[1] === 1_500 &&
      sleepCalls[2] === 500,
    `Urutan jeda batch & retry harus [500, 1500, 500], aktual: ${JSON.stringify(sleepCalls)}`,
  );

  const projectMap = cache.getProjectAudioMap("proj-batch-resilient");
  assert(
    Boolean(projectMap[1]) && !projectMap[2] && Boolean(projectMap[3]),
    "Cache audio harus berisi Scene 1 dan Scene 3, sedangkan Scene 2 tidak tersimpan",
  );
  cache.clearAll();
});

test("synthesizeNeuralSpeech tanpa fetchImpl memanggil globalThis.fetch dengan binding aman (tanpa Illegal invocation)", async () => {
  const originalFetch = globalThis.fetch;
  let calledWithValidThis = false;
  let capturedEndpoint = "";

  const strictWindowFetch: typeof fetch = async function (
    this: unknown,
    input: RequestInfo | URL,
  ): Promise<Response> {
    if (this !== globalThis) {
      throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
    }
    calledWithValidThis = true;
    capturedEndpoint = String(input);
    return createMockMp3Response([0x49, 0x44, 0x33, 0x04, 0x22, 0x33]);
  };

  globalThis.fetch = strictWindowFetch;
  try {
    const blob = await synthesizeNeuralSpeech(
      "Uji binding globalThis.fetch tanpa opsi fetchImpl.",
      {
        voice: "id-ID-ArdiNeural",
        rate: 1.0,
      },
    );
    assert(
      calledWithValidThis && capturedEndpoint === NEURAL_TTS_ENDPOINT,
      "globalThis.fetch harus dipanggil dengan receiver globalThis menuju /api/tts",
    );
    assert(
      blob instanceof Blob && blob.size === 6,
      `Blob hasil harus berukuran 6 byte, aktual: ${blob.size}`,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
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

  console.log(
    `\nRingkasan verifikasi Neural TTS (msedge-tts): ${passed} lulus, ${failed} gagal.`,
  );
  if (failed > 0) {
    throw new Error(`${failed} pengujian gagal.`);
  }
}

await runAll();
