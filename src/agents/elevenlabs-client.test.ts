import {
  DEFAULT_ELEVENLABS_MODEL,
  DEFAULT_ELEVENLABS_VOICE_ID,
  ELEVENLABS_API_BASE_URL,
  ELEVENLABS_API_KEY_STORAGE_KEY,
  ELEVENLABS_PREFS_STORAGE_KEY,
  ELEVENLABS_VOICE_PRESETS,
  ElevenLabsClientError,
  SceneAudioCacheStore,
  clearElevenLabsApiKey,
  generateSceneAudioWithElevenLabs,
  getElevenLabsApiKey,
  getElevenLabsPreferences,
  hasElevenLabsApiKey,
  setElevenLabsApiKey,
  setElevenLabsPreferences,
  subscribeElevenLabsApiKey,
  synthesizeSpeechWithElevenLabs,
  type ElevenLabsStorageLike,
} from "./elevenlabs-client.ts";
import {
  STUDIO_STORAGE_KEY,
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

function createMemoryStorage(): ElevenLabsStorageLike & {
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

function createMockAudioResponse(bytes = [0x49, 0x44, 0x33, 0x03, 0x00]): Response {
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: { "Content-Type": "audio/mpeg" },
  });
}

function createMockJsonError(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("Penyimpanan ElevenLabs API Key terpisah dari snapshot studio-persistence & preferensi suara/model tersimpan", () => {
  const storage = createMemoryStorage();
  const fakeKey = "sk_elevenlabs_secret_test_key_123456";
  let keyNotifications = 0;
  const unsub = subscribeElevenLabsApiKey(() => {
    keyNotifications += 1;
  });

  assert(!hasElevenLabsApiKey(storage), "Awalnya ElevenLabs API Key harus kosong");
  assert(
    setElevenLabsApiKey(`  ${fakeKey}  `, storage),
    "setElevenLabsApiKey harus mengembalikan true",
  );
  assert(
    hasElevenLabsApiKey(storage) && getElevenLabsApiKey(storage) === fakeKey,
    "Key harus tersimpan tanpa spasi tepi",
  );

  // Uji preferensi default suara & model
  const defaultPrefs = getElevenLabsPreferences(storage);
  assert(
    defaultPrefs.voiceId === DEFAULT_ELEVENLABS_VOICE_ID &&
      defaultPrefs.modelId === DEFAULT_ELEVENLABS_MODEL,
    "Preferensi default harus sesuai konstanta default",
  );

  const adamVoiceId = ELEVENLABS_VOICE_PRESETS.find((v) => v.name === "Adam")!.voiceId;
  const savedPrefs = setElevenLabsPreferences(
    { voiceId: adamVoiceId, modelId: "eleven_flash_v2_5" },
    storage,
  );
  assert(
    savedPrefs.voiceId === adamVoiceId &&
      savedPrefs.modelId === "eleven_flash_v2_5",
    "Preferensi suara dan model harus diperbarui",
  );
  assert(
    storage.getItem(ELEVENLABS_PREFS_STORAGE_KEY)?.includes("eleven_flash_v2_5"),
    "Preferensi harus tersimpan pada key localStorage terpisah",
  );

  // Pastikan API key tidak pernah masuk snapshot studio-persistence (termasuk bila ada di event/task)
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const orchestrator = new TaskOrchestrator(store);
  const task = store.createTask({
    projectId: "proj-el-sec",
    role: "voice_artist",
    title: `Uji redaksi ${fakeKey}`,
  });
  store.transitionTask(task.id, "ready", {
    message: `Jangan bocorkan ${fakeKey}`,
  });
  saveStudioSnapshot({ store, eventLog: log, orchestrator }, { storage });

  const studioRaw = storage.getItem(STUDIO_STORAGE_KEY) ?? "";
  assert(
    !studioRaw.includes(fakeKey),
    "Snapshot studio-persistence tidak boleh pernah berisi ElevenLabs API Key (sk_...)",
  );
  assert(
    storage.getItem(ELEVENLABS_API_KEY_STORAGE_KEY) === fakeKey,
    "ElevenLabs API Key harus tersimpan pada key khusus",
  );

  clearElevenLabsApiKey(storage);
  unsub();
  assert(!hasElevenLabsApiKey(storage), "Key harus kosong setelah dihapus");
  assert(
    keyNotifications === 2,
    `Subscriber harus menerima 2 notifikasi, aktual: ${keyNotifications}`,
  );
});

test("synthesizeSpeechWithElevenLabs memanggil POST /v1/text-to-speech/:voiceId dengan header xi-api-key dan mengembalikan Blob audio/mpeg", async () => {
  const fakeKey = "sk_elevenlabs_header_only_778899";
  const voiceId = ELEVENLABS_VOICE_PRESETS[0].voiceId;
  let capturedUrl = "";
  let capturedMethod = "";
  let capturedHeaderKey = "";
  let capturedBody: Record<string, unknown> = {};

  const mockFetch: typeof fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedMethod = init?.method ?? "GET";
    capturedHeaderKey = new Headers(init?.headers).get("xi-api-key") ?? "";
    capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    return createMockAudioResponse([0x49, 0x44, 0x33, 0x04, 0x10, 0x20]);
  };

  const blob = await synthesizeSpeechWithElevenLabs(
    "Selamat datang di Albet AI Studio, ruang produksi video modern Anda.",
    {
      apiKey: fakeKey,
      voiceId,
      modelId: "eleven_multilingual_v2",
      fetchImpl: mockFetch,
    },
  );

  assert(
    capturedMethod === "POST",
    "Sintesis suara harus menggunakan HTTP POST",
  );
  assert(
    capturedUrl.startsWith(
      `${ELEVENLABS_API_BASE_URL}/text-to-speech/${encodeURIComponent(voiceId)}`,
    ),
    `Endpoint harus mengarah ke /v1/text-to-speech/:voiceId, aktual: ${capturedUrl}`,
  );
  assert(
    !capturedUrl.includes(fakeKey),
    "ElevenLabs API Key tidak boleh dikirim lewat query string URL",
  );
  assert(
    capturedHeaderKey === fakeKey,
    "ElevenLabs API Key wajib dikirim melalui header xi-api-key",
  );
  assert(
    capturedBody.model_id === "eleven_multilingual_v2" &&
      capturedBody.text ===
        "Selamat datang di Albet AI Studio, ruang produksi video modern Anda.",
    "Payload JSON harus menyertakan text dan model_id yang sesuai",
  );
  assert(
    blob instanceof Blob && blob.type.includes("audio/mpeg") && blob.size === 6,
    `Hasil harus berupa Blob audio/mpeg valid (6 byte), aktual type=${blob.type} size=${blob.size}`,
  );
});

test("Cache sesi per scene menghindari panggilan fetch duplikat & otomatis regenerasi saat narasi atau suara berubah", async () => {
  const cache = new SceneAudioCacheStore();
  const fakeKey = "sk_elevenlabs_cache_test_555";
  let fetchCalls = 0;
  const getFetchCalls = (): number => fetchCalls;

  const mockFetch: typeof fetch = async () => {
    fetchCalls += 1;
    return createMockAudioResponse([0x49, 0x44, 0x33, fetchCalls]);
  };

  const voiceA = ELEVENLABS_VOICE_PRESETS[0].voiceId;
  const voiceB = ELEVENLABS_VOICE_PRESETS[3].voiceId;

  // 1. Panggilan pertama -> fetch baru
  const first = await generateSceneAudioWithElevenLabs("Halo dunia konten AI.", {
    projectId: "proj-cache",
    sceneNumber: 1,
    apiKey: fakeKey,
    voiceId: voiceA,
    modelId: "eleven_flash_v2_5",
    fetchImpl: mockFetch,
    cache,
  });
  assert(
    !first.fromCache && getFetchCalls() === 1,
    "Panggilan pertama harus memanggil API",
  );

  // 2. Panggilan kedua dengan teks, suara, & model sama -> dari cache
  const second = await generateSceneAudioWithElevenLabs("  Halo dunia konten AI.  ", {
    projectId: "proj-cache",
    sceneNumber: 1,
    apiKey: fakeKey,
    voiceId: voiceA,
    modelId: "eleven_flash_v2_5",
    fetchImpl: mockFetch,
    cache,
  });
  assert(
    second.fromCache && getFetchCalls() === 1,
    "Panggilan ulang dengan narasi & suara identik harus memakai cache sesi tanpa memanggil API",
  );

  // 3. Ubah teks narasi -> cache miss & fetch baru
  const third = await generateSceneAudioWithElevenLabs("Narasi baru setelah disunting.", {
    projectId: "proj-cache",
    sceneNumber: 1,
    apiKey: fakeKey,
    voiceId: voiceA,
    modelId: "eleven_flash_v2_5",
    fetchImpl: mockFetch,
    cache,
  });
  assert(
    !third.fromCache && getFetchCalls() === 2,
    "Perubahan teks narasi harus memicu sintesis ulang",
  );

  // 4. Ubah suara -> cache miss & fetch baru
  const fourth = await generateSceneAudioWithElevenLabs("Narasi baru setelah disunting.", {
    projectId: "proj-cache",
    sceneNumber: 1,
    apiKey: fakeKey,
    voiceId: voiceB,
    modelId: "eleven_flash_v2_5",
    fetchImpl: mockFetch,
    cache,
  });
  assert(
    !fourth.fromCache && getFetchCalls() === 3,
    "Perubahan voiceId harus memicu sintesis ulang",
  );

  const projectMap = cache.getProjectAudioMap("proj-cache");
  assert(
    projectMap[1]?.voiceId === voiceB,
    "Cache proyek harus menyimpan versi audio terbaru untuk Scene 1",
  );
  cache.clearAll();
  assert(
    Object.keys(cache.getProjectAudioMap("proj-cache")).length === 0,
    "clearAll harus mengosongkan seluruh cache audio sesi",
  );
});

test("Pemetaan error ElevenLabs: key kosong/401 non-retryable, 429/network retryable, tanpa kebocoran API key", async () => {
  const secretKey = "sk_elevenlabs_top_secret_invalid_999";

  // 1. Missing API key
  let missingErr: ElevenLabsClientError | null = null;
  try {
    await synthesizeSpeechWithElevenLabs("Halo", {
      storage: createMemoryStorage(),
    });
  } catch (error) {
    if (error instanceof ElevenLabsClientError) {
      missingErr = error;
    }
  }
  assert(
    missingErr?.taskError.code === "ELEVENLABS_MISSING_API_KEY" &&
      missingErr.taskError.retryable === false,
    "API key kosong harus menghasilkan ELEVENLABS_MISSING_API_KEY (retryable: false)",
  );

  // 2. HTTP 401 Invalid API key
  let invalidErr: ElevenLabsClientError | null = null;
  try {
    await synthesizeSpeechWithElevenLabs("Halo", {
      apiKey: secretKey,
      fetchImpl: async () =>
        createMockJsonError(
          { detail: { message: `Invalid xi-api-key: ${secretKey}` } },
          401,
        ),
    });
  } catch (error) {
    if (error instanceof ElevenLabsClientError) {
      invalidErr = error;
    }
  }
  assert(
    invalidErr?.taskError.code === "ELEVENLABS_INVALID_API_KEY" &&
      invalidErr.taskError.retryable === false,
    "HTTP 401 harus menghasilkan ELEVENLABS_INVALID_API_KEY (retryable: false)",
  );
  assert(
    !invalidErr.taskError.message.includes(secretKey),
    "Pesan error 401 tidak boleh membocorkan API key ElevenLabs",
  );

  // 3. HTTP 429 Quota / Rate Limit
  let rateErr: ElevenLabsClientError | null = null;
  try {
    await synthesizeSpeechWithElevenLabs("Halo", {
      apiKey: secretKey,
      fetchImpl: async () =>
        createMockJsonError({ detail: "Quota exceeded" }, 429),
    });
  } catch (error) {
    if (error instanceof ElevenLabsClientError) {
      rateErr = error;
    }
  }
  assert(
    rateErr?.taskError.code === "ELEVENLABS_RATE_LIMIT" &&
      rateErr.taskError.retryable === true,
    "HTTP 429 harus menghasilkan ELEVENLABS_RATE_LIMIT (retryable: true)",
  );

  // 4. Network error
  let netErr: ElevenLabsClientError | null = null;
  try {
    await synthesizeSpeechWithElevenLabs("Halo", {
      apiKey: secretKey,
      fetchImpl: async () => {
        throw new TypeError(`Socket hang up with ${secretKey}`);
      },
    });
  } catch (error) {
    if (error instanceof ElevenLabsClientError) {
      netErr = error;
    }
  }
  assert(
    netErr?.taskError.code === "ELEVENLABS_NETWORK_ERROR" &&
      netErr.taskError.retryable === true,
    "Network error harus menghasilkan ELEVENLABS_NETWORK_ERROR (retryable: true)",
  );
  assert(
    !netErr.taskError.message.includes(secretKey),
    "Pesan network error tidak boleh membocorkan API key",
  );
});

test("Persistensi konfigurasi suara/model ElevenLabs di WorkspaceMediaConfig bertahan setelah reload", async () => {
  const storage = createMemoryStorage();
  const log1 = new TaskEventLog();
  const store1 = new TaskStore(log1);
  const orchestrator1 = new TaskOrchestrator(
    store1,
    deterministicCoreWorkerAdapter,
  );

  const plan = orchestrator1.createProductionPlan({
    topic: "Voiceover AI Natural Bahasa Indonesia",
    durationSeconds: 30,
    tone: "storytelling",
    format: "voice",
  });
  await orchestrator1.runUntilPauseOrDone(plan.projectId);

  const brianVoiceId = ELEVENLABS_VOICE_PRESETS.find((v) => v.name === "Brian")!.voiceId;
  orchestrator1.updateProjectMediaConfig(plan.projectId, {
    aspectRatio: "9:16",
    ttsRate: 1.0,
    ttsEnabled: true,
    showSubtitles: true,
    elevenLabsVoiceId: brianVoiceId,
    elevenLabsModelId: "eleven_flash_v2_5",
  });
  orchestrator1.recordSessionVideoExport(plan.projectId, {
    fileName: "voiceover-ai-9x16.webm",
    aspectRatio: "9:16",
    durationSeconds: 30,
    sizeBytes: 1_240_000,
    hasAudioTrack: true,
  });

  saveStudioSnapshot(
    { store: store1, eventLog: log1, orchestrator: orchestrator1 },
    { storage },
  );

  const log2 = new TaskEventLog();
  const store2 = new TaskStore(log2);
  const orchestrator2 = new TaskOrchestrator(store2);
  const rehydration = rehydrateStudioState(
    { store: store2, eventLog: log2, orchestrator: orchestrator2 },
    { storage },
  );

  assert(rehydration.restored, "Rehydration harus berhasil");
  const mediaConfig = orchestrator2.getProjectArtifacts(plan.projectId)?.mediaConfig;
  assert(
    mediaConfig?.elevenLabsVoiceId === brianVoiceId &&
      mediaConfig?.elevenLabsModelId === "eleven_flash_v2_5",
    "Preferensi suara & model ElevenLabs pada mediaConfig harus bertahan setelah reload",
  );
  assert(
    log2.getSnapshot().some((evt) => evt.message.includes("dengan Audio AI")),
    "Event log ekspor video sesi harus mencatat informasi trek Audio AI",
  );

  orchestrator1.dispose();
  orchestrator2.dispose();
});

test("synthesizeSpeechWithElevenLabs tanpa fetchImpl memanggil globalThis.fetch dengan binding aman (tanpa Illegal invocation)", async () => {
  const originalFetch = globalThis.fetch;
  let calledWithValidThis = false;

  const strictWindowFetch: typeof fetch = async function (
    this: unknown,
  ): Promise<Response> {
    if (this !== globalThis) {
      throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
    }
    calledWithValidThis = true;
    return new Response(new Uint8Array([0x49, 0x44, 0x33, 0x03, 0xaa]), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" },
    });
  };

  globalThis.fetch = strictWindowFetch;
  try {
    const blob = await synthesizeSpeechWithElevenLabs("Halo ElevenLabs!", {
      apiKey: "sk_elevenlabs_strict_fetch_test",
    });
    assert(
      calledWithValidThis && blob instanceof Blob && blob.size === 5,
      "synthesizeSpeechWithElevenLabs tanpa fetchImpl harus memanggil globalThis.fetch tanpa Illegal invocation",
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
    `\nRingkasan verifikasi ElevenLabs AI Voice: ${passed} lulus, ${failed} gagal.`,
  );
  if (failed > 0) {
    throw new Error(`${failed} pengujian gagal.`);
  }
}

await runAll();
