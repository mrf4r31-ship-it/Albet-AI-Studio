import {
  DEFAULT_GEMINI_TTS_MODEL,
  DEFAULT_GEMINI_TTS_VOICE,
  GEMINI_TTS_BATCH_DELAY_MS,
  GEMINI_TTS_PREFS_STORAGE_KEY,
  GEMINI_TTS_RATE_LIMIT_BACKOFF_MS,
  GEMINI_TTS_VOICE_PRESETS,
  GeminiTtsAudioCacheStore,
  GeminiTtsClientError,
  buildGeminiTtsCacheKey,
  buildGeminiTtsPrompt,
  generateBatchSceneAudioWithGeminiFallback,
  generateSceneAudioWithGemini,
  getGeminiTtsVoicePreference,
  hasWavRiffHeader,
  isGeminiTtsRateLimitError,
  mapGeminiVoiceToNeuralVoice,
  pcmL16ToWavBlob,
  pcmL16ToWavBytes,
  setGeminiTtsVoicePreference,
  subscribeGeminiTtsPreferences,
  synthesizeSpeechWithGemini,
} from "./gemini-tts-client.ts";
import { setGeminiApiKey, type GeminiStorageLike } from "./gemini-client.ts";
import { NeuralAudioCacheStore } from "./neural-tts-client.ts";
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
import {
  HumanVoiceAudioStore,
  VOICE_ENGINE_PREFS_STORAGE_KEY,
  getVoiceEnginePreference,
  setVoiceEnginePreference,
  subscribeVoiceEnginePreference,
} from "./voice-engine-store.ts";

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

function createMemoryStorage(): GeminiStorageLike {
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

function encodeBytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

function createMockGeminiAudioResponse(
  rawBytes: Uint8Array,
  mimeType = "audio/L16;codec=pcm;rate=24000",
): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: encodeBytesToBase64(rawBytes),
                },
              },
            ],
          },
        },
      ],
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    },
  );
}

function createMockErrorResponse(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("pcmL16ToWavBytes & pcmL16ToWavBlob membentuk header RIFF/WAVE PCM 24kHz 16-bit mono yang valid", async () => {
  // 8 byte = 4 sampel 16-bit signed PCM little-endian
  const pcm = new Uint8Array([0x00, 0x00, 0xff, 0x7f, 0x00, 0x80, 0x34, 0x12]);
  const wav = pcmL16ToWavBytes(pcm, {
    sampleRate: 24_000,
    numChannels: 1,
    bitsPerSample: 16,
  });

  assert(
    wav.byteLength === 44 + pcm.byteLength,
    `Total ukuran WAV harus ${44 + pcm.byteLength} byte, aktual: ${wav.byteLength}`,
  );
  assert(hasWavRiffHeader(wav), "Hasil konversi harus memiliki header RIFF/WAVE");

  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert(readAscii(view, 0, 4) === "RIFF", "ChunkID harus RIFF");
  assert(
    view.getUint32(4, true) === 36 + pcm.byteLength,
    "ChunkSize harus 36 + dataSize",
  );
  assert(readAscii(view, 8, 4) === "WAVE", "Format harus WAVE");
  assert(readAscii(view, 12, 4) === "fmt ", "Subchunk1ID harus 'fmt '");
  assert(view.getUint32(16, true) === 16, "Subchunk1Size PCM harus 16");
  assert(view.getUint16(20, true) === 1, "AudioFormat Linear PCM harus 1");
  assert(view.getUint16(22, true) === 1, "NumChannels harus 1 (mono)");
  assert(view.getUint32(24, true) === 24_000, "SampleRate harus 24000 Hz");
  assert(
    view.getUint32(28, true) === 48_000,
    "ByteRate harus 24000 * 1 * 2 = 48000",
  );
  assert(view.getUint16(32, true) === 2, "BlockAlign harus 2");
  assert(view.getUint16(34, true) === 16, "BitsPerSample harus 16");
  assert(readAscii(view, 36, 4) === "data", "Subchunk2ID harus 'data'");
  assert(
    view.getUint32(40, true) === pcm.byteLength,
    "Subchunk2Size harus sama dengan panjang payload PCM",
  );

  for (let i = 0; i < pcm.byteLength; i += 1) {
    assert(
      wav[44 + i] === pcm[i],
      `Payload byte ke-${i} harus identik dengan PCM asli`,
    );
  }

  // Blob hasil harus audio/wav
  const blob = pcmL16ToWavBlob(pcm);
  assert(
    blob instanceof Blob &&
      blob.type === "audio/wav" &&
      blob.size === 44 + pcm.byteLength,
    `Blob harus audio/wav berukuran ${44 + pcm.byteLength} byte`,
  );

  // Passthrough: jika input sudah ber-header RIFF/WAVE, tidak boleh dibungkus ulang
  const passthroughBlob = pcmL16ToWavBlob(wav);
  assert(
    passthroughBlob.size === wav.byteLength,
    "Audio WAV yang sudah memiliki header RIFF tidak boleh dibungkus ganda",
  );
});

test("synthesizeSpeechWithGemini mengirim responseModalities AUDIO, prebuiltVoiceConfig, gaya tone brief, dan mengonversi PCM ke WAV", async () => {
  const storage = createMemoryStorage();
  const fakeKey = "AIzaSyGeminiTtsTestKey1234567890";
  setGeminiApiKey(fakeKey, storage);

  let capturedUrl = "";
  let capturedHeaders: Record<string, string> = {};
  let capturedBody: Record<string, unknown> = {};

  const samplePcm = new Uint8Array([0x10, 0x00, 0x20, 0x00, 0x30, 0x00, 0x40, 0x00]);
  const mockFetch: typeof fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
    capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<
      string,
      unknown
    >;
    return createMockGeminiAudioResponse(samplePcm, "audio/L16;codec=pcm;rate=24000");
  };

  const result = await synthesizeSpeechWithGemini(
    "Selamat datang di Albet AI Studio!",
    {
      voiceName: "Puck",
      tone: "energik",
      storage,
      fetchImpl: mockFetch,
    },
  );

  assert(
    capturedUrl.includes(`/models/${DEFAULT_GEMINI_TTS_MODEL}:generateContent`),
    `Endpoint harus memakai ${DEFAULT_GEMINI_TTS_MODEL}, aktual: ${capturedUrl}`,
  );
  assert(
    !capturedUrl.includes(fakeKey),
    "API key tidak boleh berada di URL query string",
  );
  assert(
    capturedHeaders["x-goog-api-key"] === fakeKey,
    "Header x-goog-api-key harus dikirim dengan Gemini API Key lokal",
  );

  const genConfig = capturedBody.generationConfig as Record<string, unknown>;
  const modalities = genConfig.responseModalities as string[];
  const speechConfig = genConfig.speechConfig as Record<string, unknown>;
  const voiceConfig = speechConfig.voiceConfig as Record<string, unknown>;
  const prebuilt = voiceConfig.prebuiltVoiceConfig as Record<string, unknown>;
  assert(
    Array.isArray(modalities) && modalities[0] === "AUDIO",
    'generationConfig.responseModalities harus ["AUDIO"]',
  );
  assert(
    prebuilt.voiceName === "Puck",
    `prebuiltVoiceConfig.voiceName harus Puck, aktual: ${String(prebuilt.voiceName)}`,
  );

  const contents = capturedBody.contents as Array<{
    parts: Array<{ text: string }>;
  }>;
  const sentPrompt = contents[0]?.parts[0]?.text ?? "";
  assert(
    sentPrompt === buildGeminiTtsPrompt("Selamat datang di Albet AI Studio!", "energik") &&
      sentPrompt.toLowerCase().includes("energik") &&
      sentPrompt.includes("Bahasa Indonesia"),
    "Prompt harus memuat instruksi intonasi natural sesuai brief.tone",
  );

  assert(
    result.blob.type === "audio/wav" &&
      result.blob.size === 44 + samplePcm.byteLength &&
      result.modelUsed === DEFAULT_GEMINI_TTS_MODEL &&
      result.sampleRate === 24_000,
    "Hasil sintesis harus Blob audio/wav 24kHz yang valid",
  );

  const outBytes = new Uint8Array(await result.blob.arrayBuffer());
  assert(hasWavRiffHeader(outBytes), "Output Blob harus memiliki header WAV RIFF valid");
});

test("Model utama tetap gemini-2.5-flash-preview-tts: retry 1x pada 429 tanpa jatuh ke Pro, fallback Pro hanya 404, dan sanitasi 401", async () => {
  const fakeKey = "AIzaSySecretKeyLeakCheck999999";
  const triedModels: string[] = [];

  // 1) HTTP 404 (model benar-benar tidak ditemukan): boleh fallback ke gemini-2.5-pro-preview-tts
  const mockFallbackFetch: typeof fetch = async (input) => {
    const url = String(input);
    triedModels.push(url);
    if (triedModels.length === 1) {
      return createMockErrorResponse(
        { error: { status: "NOT_FOUND", message: "Model unavailable" } },
        404,
      );
    }
    return createMockGeminiAudioResponse(new Uint8Array([0x01, 0x02, 0x03, 0x04]));
  };

  const fallbackResult = await synthesizeSpeechWithGemini("Halo dunia", {
    apiKey: fakeKey,
    voiceName: "Aoede",
    tone: "santai",
    fetchImpl: mockFallbackFetch,
  });

  assert(
    triedModels.length === 2 &&
      triedModels[0].includes(`/models/${DEFAULT_GEMINI_TTS_MODEL}:generateContent`) &&
      fallbackResult.modelUsed === "gemini-2.5-pro-preview-tts",
    `Saat 404 harus mencoba flash dulu lalu fallback ke pro, aktual: ${fallbackResult.modelUsed}`,
  );

  // 2) HTTP 429 pertama lalu sukses saat retry 1x pada model flash yang SAMA (tidak boleh menyentuh Pro)
  const rateLimitUrls: string[] = [];
  const backoffWaits: number[] = [];
  const retryEvents: Array<{ model: string; attempt: number; delayMs: number }> = [];

  const recoveredResult = await synthesizeSpeechWithGemini("Tes retry 429", {
    apiKey: fakeKey,
    voiceName: "Kore",
    tone: "edukatif",
    sleepImpl: async (ms) => {
      backoffWaits.push(ms);
    },
    onRateLimitRetry: (info) => {
      retryEvents.push({
        model: info.model,
        attempt: info.attempt,
        delayMs: info.delayMs,
      });
    },
    fetchImpl: async (input) => {
      rateLimitUrls.push(String(input));
      if (rateLimitUrls.length === 1) {
        return createMockErrorResponse(
          { error: { status: "RESOURCE_EXHAUSTED", message: "Rate limit hit" } },
          429,
        );
      }
      return createMockGeminiAudioResponse(new Uint8Array([0x09, 0x00, 0x0a, 0x00]));
    },
  });

  assert(
    rateLimitUrls.length === 2 &&
      rateLimitUrls.every((u) =>
        u.includes(`/models/${DEFAULT_GEMINI_TTS_MODEL}:generateContent`),
      ) &&
      rateLimitUrls.every((u) => !u.includes("gemini-2.5-pro-preview-tts")) &&
      recoveredResult.modelUsed === DEFAULT_GEMINI_TTS_MODEL,
    "HTTP 429 harus retry 1x pada gemini-2.5-flash-preview-tts dan dilarang jatuh ke gemini-2.5-pro-preview-tts",
  );
  assert(
    backoffWaits.length === 1 &&
      backoffWaits[0] === GEMINI_TTS_RATE_LIMIT_BACKOFF_MS &&
      retryEvents.length === 1 &&
      retryEvents[0].attempt === 1,
    `Retry 429 harus menunggu backoff ${GEMINI_TTS_RATE_LIMIT_BACKOFF_MS}ms sekali`,
  );

  // 3) HTTP 429 terus-menerus: tepat 2 panggilan ke flash (awal + 1x retry), lalu lempar GEMINI_TTS_RATE_LIMIT tanpa pernah memanggil Pro
  const exhaustedUrls: string[] = [];
  let rateLimitErr: unknown = null;
  try {
    await synthesizeSpeechWithGemini("Kuota habis total", {
      apiKey: fakeKey,
      sleepImpl: async () => {},
      fetchImpl: async (input) => {
        exhaustedUrls.push(String(input));
        return createMockErrorResponse(
          { error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } },
          429,
        );
      },
    });
  } catch (err) {
    rateLimitErr = err;
  }

  assert(
    exhaustedUrls.length === 2 &&
      exhaustedUrls.every((u) =>
        u.includes(`/models/${DEFAULT_GEMINI_TTS_MODEL}:generateContent`),
      ) &&
      exhaustedUrls.every((u) => !u.includes("gemini-2.5-pro-preview-tts")),
    `Saat 429 berulang harus berhenti setelah 1x retry pada flash tanpa jatuh ke Pro, panggilan: ${exhaustedUrls.length}`,
  );
  assert(
    isGeminiTtsRateLimitError(rateLimitErr) &&
      rateLimitErr instanceof GeminiTtsClientError &&
      rateLimitErr.taskError.code === "GEMINI_TTS_RATE_LIMIT",
    "Harus melempar GEMINI_TTS_RATE_LIMIT setelah retry 1x gagal",
  );

  // 4) 401 API Key invalid: tidak boleh fallback dan tidak boleh membocorkan API key
  let authCalls = 0;
  let caughtErr: GeminiTtsClientError | null = null;
  try {
    await synthesizeSpeechWithGemini("Halo", {
      apiKey: fakeKey,
      fetchImpl: async () => {
        authCalls += 1;
        return createMockErrorResponse(
          {
            error: {
              status: "UNAUTHENTICATED",
              message: `API key not valid: ${fakeKey}`,
            },
          },
          401,
        );
      },
    });
  } catch (error) {
    if (error instanceof GeminiTtsClientError) {
      caughtErr = error;
    }
  }

  assert(
    authCalls === 1,
    "Error 401 tidak boleh memicu fallback ke model lain",
  );
  assert(
    caughtErr?.taskError.code === "GEMINI_TTS_INVALID_API_KEY" &&
      caughtErr.taskError.retryable === false &&
      !caughtErr.taskError.message.includes(fakeKey),
    "Error 401 harus non-retryable dan menyensor API key",
  );
});

test("Batch 9 scene: jeda aman ~3 detik antar scene Gemini & auto-fallback cerdas ke Edge Neural TTS (/api/tts) saat 429 di tengah jalan", async () => {
  const geminiCache = new GeminiTtsAudioCacheStore();
  const neuralCache = new NeuralAudioCacheStore();

  // Simulasikan cache Gemini usang pada Scene 3 agar terverifikasi dibersihkan saat fallback ke Edge Neural
  geminiCache.setForScene({
    projectId: "proj-batch-9",
    sceneNumber: 3,
    voiceName: "Puck",
    tone: "energik",
    emotion: "conversational",
    modelUsed: DEFAULT_GEMINI_TTS_MODEL,
    text: "Teks lama sebelum diedit",
    blob: pcmL16ToWavBlob(new Uint8Array([1, 2, 3, 4])),
    sampleRate: 24_000,
  });

  const scenes = Array.from({ length: 9 }, (_, idx) => ({
    sceneNumber: idx + 1,
    narration: `Narasi penting untuk scene ke-${idx + 1} durasi panjang.`,
    emotion: (idx % 2 === 0 ? "enthusiastic" : "authoritative") as
      | "enthusiastic"
      | "authoritative",
    voiceDirection: idx === 2 ? "lebih tegas pada kalimat penutup" : undefined,
  }));

  const sleepLog: number[] = [];
  const geminiRequestUrls: string[] = [];
  const edgePayloads: Array<Record<string, unknown>> = [];
  const progressStages: string[] = [];
  let geminiSuccesses = 0;

  const mockGeminiFetch: typeof fetch = async (input) => {
    const url = String(input);
    geminiRequestUrls.push(url);
    if (geminiSuccesses < 2) {
      geminiSuccesses += 1;
      return createMockGeminiAudioResponse(
        new Uint8Array([geminiSuccesses, 0x00, 0x10, 0x00]),
      );
    }
    return createMockErrorResponse(
      { error: { status: "RESOURCE_EXHAUSTED", message: "Quota limit reached" } },
      429,
    );
  };

  const mockEdgeFetch: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    edgePayloads.push(body);
    return new Response(new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00]), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" },
    });
  };

  const summary = await generateBatchSceneAudioWithGeminiFallback(scenes, {
    projectId: "proj-batch-9",
    voiceName: "Puck",
    tone: "energik",
    edgeRate: 1.05,
    apiKey: "AIzaSyBatchFallbackTest123456",
    geminiCache,
    neuralCache,
    fetchImpl: mockGeminiFetch,
    neuralFetchImpl: mockEdgeFetch,
    sleepImpl: async (ms) => {
      sleepLog.push(ms);
    },
    onProgress: (ev) => {
      progressStages.push(`${ev.stage}:${ev.sceneNumber}`);
    },
  });

  assert(
    mapGeminiVoiceToNeuralVoice("Puck") === "id-ID-ArdiNeural" &&
      mapGeminiVoiceToNeuralVoice("Kore") === "id-ID-GadisNeural",
    "Pemetaan gender suara fallback Gemini -> Edge Neural harus sesuai",
  );
  assert(
    summary.totalScenes === 9 &&
      summary.geminiGeneratedCount === 2 &&
      summary.edgeFallbackCount === 7 &&
      summary.didFallbackToEdge &&
      summary.fallbackTriggeredAtScene === 3 &&
      summary.edgeVoiceUsed === "id-ID-ArdiNeural",
    `Ringkasan batch tidak sesuai: ${JSON.stringify({
      gemini: summary.geminiGeneratedCount,
      edge: summary.edgeFallbackCount,
      trigger: summary.fallbackTriggeredAtScene,
      voice: summary.edgeVoiceUsed,
    })}`,
  );
  assert(
    summary.edgeFallbackScenes.join(",") === "3,4,5,6,7,8,9",
    `Scene fallback harus 3..9, aktual: ${summary.edgeFallbackScenes.join(",")}`,
  );
  // 2 panggilan sukses (scene 1 & 2) + 2 panggilan 429 pada scene 3 (awal + 1x retry), lalu 0 panggilan Gemini lagi untuk scene 4..9
  assert(
    geminiRequestUrls.length === 4 &&
      geminiRequestUrls.every((u) =>
        u.includes(`/models/${DEFAULT_GEMINI_TTS_MODEL}:generateContent`),
      ) &&
      geminiRequestUrls.every((u) => !u.includes("gemini-2.5-pro-preview-tts")),
    `Total panggilan Gemini harus 4 (semua ke flash, tidak pernah ke Pro), aktual: ${geminiRequestUrls.length}`,
  );
  // Jeda tidur: throttle 3s sebelum scene 2, throttle 3s sebelum scene 3, backoff 3s sebelum retry 429 scene 3
  assert(
    sleepLog.length === 3 &&
      sleepLog[0] === GEMINI_TTS_BATCH_DELAY_MS &&
      sleepLog[1] === GEMINI_TTS_BATCH_DELAY_MS &&
      sleepLog[2] === GEMINI_TTS_RATE_LIMIT_BACKOFF_MS,
    `Pola jeda throttle & retry tidak sesuai: ${JSON.stringify(sleepLog)}`,
  );
  // Semua 7 sisa scene ke Edge Neural membawa emotion & voiceDirection yang persis sama
  assert(
    edgePayloads.length === 7 &&
      edgePayloads[0].voice === "id-ID-ArdiNeural" &&
      edgePayloads[0].emotion === "enthusiastic" &&
      edgePayloads[0].voiceDirection === "lebih tegas pada kalimat penutup" &&
      edgePayloads[1].emotion === "authoritative",
    "Payload Edge Neural fallback harus mempertahankan voiceEmotion dan voiceDirection per scene",
  );
  // Cache Gemini usang pada Scene 3 harus sudah dibersihkan agar tidak menimpa audio Edge fallback
  assert(
    geminiCache.getForScene("proj-batch-9", 3) === undefined &&
      Boolean(neuralCache.getForScene("proj-batch-9", "scene_3")) &&
      Object.keys(geminiCache.getProjectAudioMap("proj-batch-9")).length === 2 &&
      Object.keys(neuralCache.getProjectAudioMap("proj-batch-9")).length === 7,
    "Seluruh 9/9 scene harus tersedia (2 di Gemini cache + 7 di Edge Neural cache) tanpa cache usang",
  );
  assert(
    progressStages.includes("throttle_wait:2") &&
      progressStages.includes("retrying_rate_limit:3") &&
      progressStages.includes("fallback_edge:3") &&
      progressStages.includes("fallback_edge:9"),
    `Tahap progres jujur tidak lengkap: ${progressStages.join(", ")}`,
  );

  geminiCache.clearAll();
  neuralCache.clearAll();
});

test("Cache sesi Gemini TTS per scene (hit, miss teks/suara/tone, forceRegenerate) & 4 preset suara tersedia", async () => {
  const voiceNames = GEMINI_TTS_VOICE_PRESETS.map((p) => p.voiceName);
  assert(
    voiceNames.includes("Kore") &&
      voiceNames.includes("Aoede") &&
      voiceNames.includes("Puck") &&
      voiceNames.includes("Charon"),
    "Keempat suara natural (Kore, Aoede, Puck, Charon) wajib tersedia",
  );

  const cache = new GeminiTtsAudioCacheStore();
  let calls = 0;
  const getCalls = (): number => calls;
  const mockFetch: typeof fetch = async () => {
    calls += 1;
    return createMockGeminiAudioResponse(new Uint8Array([calls, 0x00, 0x02, 0x00]));
  };

  const first = await generateSceneAudioWithGemini("Hook pertama yang memikat.", {
    projectId: "proj-gem-tts",
    sceneNumber: 1,
    voiceName: "Kore",
    tone: "profesional",
    apiKey: "AIzaSyCacheTestKey123456",
    fetchImpl: mockFetch,
    cache,
  });
  assert(!first.fromCache && getCalls() === 1, "Panggilan pertama harus fetch API");
  assert(
    first.asset.cacheKey ===
      buildGeminiTtsCacheKey(1, "Hook pertama yang memikat.", "Kore", "profesional"),
    "Cache key harus mencakup scene, suara, tone, dan teks",
  );

  // Cache hit
  const second = await generateSceneAudioWithGemini("  Hook pertama yang memikat.  ", {
    projectId: "proj-gem-tts",
    sceneNumber: 1,
    voiceName: "Kore",
    tone: "profesional",
    apiKey: "AIzaSyCacheTestKey123456",
    fetchImpl: mockFetch,
    cache,
  });
  assert(second.fromCache && getCalls() === 1, "Request identik harus mengambil dari cache");

  // Ganti karakter suara -> cache miss
  const third = await generateSceneAudioWithGemini("Hook pertama yang memikat.", {
    projectId: "proj-gem-tts",
    sceneNumber: 1,
    voiceName: "Charon",
    tone: "profesional",
    apiKey: "AIzaSyCacheTestKey123456",
    fetchImpl: mockFetch,
    cache,
  });
  assert(!third.fromCache && getCalls() === 2, "Ganti karakter suara harus fetch ulang");

  // Ganti tone -> cache miss
  const fourth = await generateSceneAudioWithGemini("Hook pertama yang memikat.", {
    projectId: "proj-gem-tts",
    sceneNumber: 1,
    voiceName: "Charon",
    tone: "storytelling",
    apiKey: "AIzaSyCacheTestKey123456",
    fetchImpl: mockFetch,
    cache,
  });
  assert(!fourth.fromCache && getCalls() === 3, "Ganti tone harus fetch ulang");

  // forceRegenerate -> bypass cache
  const fifth = await generateSceneAudioWithGemini("Hook pertama yang memikat.", {
    projectId: "proj-gem-tts",
    sceneNumber: 1,
    voiceName: "Charon",
    tone: "storytelling",
    forceRegenerate: true,
    apiKey: "AIzaSyCacheTestKey123456",
    fetchImpl: mockFetch,
    cache,
  });
  assert(!fifth.fromCache && getCalls() === 4, "forceRegenerate harus memanggil API ulang");

  cache.clearAll();
  assert(
    Object.keys(cache.getProjectAudioMap("proj-gem-tts")).length === 0,
    "clearAll harus mengosongkan cache Gemini TTS",
  );
});

test("Preferensi Voice Engine, Gemini Voice, HumanVoiceAudioStore, & persistensi WorkspaceMediaConfig", async () => {
  const storage = createMemoryStorage();
  let geminiPrefEvents = 0;
  let enginePrefEvents = 0;

  const unsubGem = subscribeGeminiTtsPreferences(() => {
    geminiPrefEvents += 1;
  });
  const unsubEng = subscribeVoiceEnginePreference(() => {
    enginePrefEvents += 1;
  });

  assert(
    getGeminiTtsVoicePreference(storage) === DEFAULT_GEMINI_TTS_VOICE,
    "Default karakter suara Gemini harus Kore",
  );
  setGeminiTtsVoicePreference("Charon", storage);
  assert(
    getGeminiTtsVoicePreference(storage) === "Charon" &&
      storage.getItem(GEMINI_TTS_PREFS_STORAGE_KEY)?.includes("Charon") &&
      geminiPrefEvents === 1,
    "Preferensi karakter suara Gemini harus tersimpan",
  );

  // Default engine selalu edge_neural (Ardi Edge TTS) agar stabil & konsisten
  assert(
    getVoiceEnginePreference(storage) === "edge_neural",
    "Tanpa preferensi tersimpan, default engine harus edge_neural",
  );
  setGeminiApiKey("AIzaSyEngineDefaultTest12345", storage);
  assert(
    getVoiceEnginePreference(storage) === "edge_neural",
    "Meski Gemini Key aktif, default engine tetap edge_neural hingga user memilih mesin lain",
  );

  setVoiceEnginePreference("elevenlabs", storage);
  assert(
    getVoiceEnginePreference(storage) === "elevenlabs" &&
      storage.getItem(VOICE_ENGINE_PREFS_STORAGE_KEY)?.includes("elevenlabs") &&
      enginePrefEvents === 1,
    "Preferensi mesin suara harus tersimpan dan memicu subscriber",
  );

  unsubGem();
  unsubEng();

  // Uji HumanVoiceAudioStore (rekam mic & upload audio per scene)
  const humanStore = new HumanVoiceAudioStore();
  const micBlob = new Blob([new Uint8Array([1, 2, 3, 4])], {
    type: "audio/webm",
  });
  humanStore.setForScene({
    projectId: "proj-human",
    sceneNumber: 1,
    source: "recording",
    fileName: "rekaman-scene-1.webm",
    blob: micBlob,
    durationSeconds: 4,
  });
  const uploadBlob = new Blob([new Uint8Array([5, 6, 7, 8, 9])], {
    type: "audio/mpeg",
  });
  humanStore.setForScene({
    projectId: "proj-human",
    sceneNumber: 2,
    source: "upload",
    fileName: "narasi-asli.mp3",
    blob: uploadBlob,
  });
  const humanMap = humanStore.getProjectAudioMap("proj-human");
  assert(
    humanMap[1]?.source === "recording" &&
      humanMap[2]?.source === "upload" &&
      humanMap[2]?.fileName === "narasi-asli.mp3",
    "HumanVoiceAudioStore harus menyimpan rekaman mic & upload per scene",
  );
  assert(
    humanStore.removeForScene("proj-human", 1) &&
      !humanStore.getForScene("proj-human", 1),
    "removeForScene harus menghapus suara manusia untuk scene terkait",
  );
  humanStore.clearAll();

  // Uji persistensi voiceEngine & geminiVoiceName di WorkspaceMediaConfig
  const log1 = new TaskEventLog();
  const store1 = new TaskStore(log1);
  const orch1 = new TaskOrchestrator(store1, deterministicCoreWorkerAdapter);
  const plan = orch1.createProductionPlan({
    topic: "Uji Persistensi Gemini Voice",
    durationSeconds: 30,
    tone: "energik",
    format: "voice",
  });
  await orch1.runUntilPauseOrDone(plan.projectId);

  orch1.updateProjectMediaConfig(plan.projectId, {
    aspectRatio: "9:16",
    ttsRate: 1.0,
    ttsEnabled: true,
    showSubtitles: true,
    voiceEngine: "gemini_tts",
    geminiVoiceName: "Puck",
  });
  saveStudioSnapshot(
    { store: store1, eventLog: log1, orchestrator: orch1 },
    { storage },
  );

  const log2 = new TaskEventLog();
  const store2 = new TaskStore(log2);
  const orch2 = new TaskOrchestrator(store2);
  const rehydrated = rehydrateStudioState(
    { store: store2, eventLog: log2, orchestrator: orch2 },
    { storage },
  );
  assert(rehydrated.restored, "Rehydration snapshot harus berhasil");
  const restoredConfig = orch2.getProjectArtifacts(plan.projectId)?.mediaConfig;
  assert(
    restoredConfig?.voiceEngine === "gemini_tts" &&
      restoredConfig?.geminiVoiceName === "Puck",
    "voiceEngine dan geminiVoiceName harus bertahan setelah reload localStorage",
  );

  orch1.dispose();
  orch2.dispose();
});

test("synthesizeSpeechWithGemini & batch fallback tanpa fetchImpl memanggil globalThis.fetch dengan binding aman (tanpa Illegal invocation) dan mengukur durasi WAV", async () => {
  const originalFetch = globalThis.fetch;
  let geminiCalls = 0;
  let edgeCalls = 0;

  // 24 kHz * 16-bit mono = 48.000 byte/detik -> 96.000 byte PCM = tepat 2.0 detik WAV
  const twoSecondPcm = new Uint8Array(96_000);

  const strictWindowFetch: typeof fetch = async function (
    this: unknown,
    input: RequestInfo | URL,
  ): Promise<Response> {
    if (this !== globalThis) {
      throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
    }
    const url = String(input);
    if (url.includes("/api/tts")) {
      edgeCalls += 1;
      return new Response(new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x11]), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg" },
      });
    }
    geminiCalls += 1;
    if (geminiCalls === 1) {
      return createMockGeminiAudioResponse(twoSecondPcm);
    }
    return createMockErrorResponse(
      { error: { status: "RESOURCE_EXHAUSTED", message: "Quota limit reached" } },
      429,
    );
  };

  globalThis.fetch = strictWindowFetch;
  const geminiCache = new GeminiTtsAudioCacheStore();
  const neuralCache = new NeuralAudioCacheStore();

  try {
    const single = await synthesizeSpeechWithGemini("Halo kreator Indonesia!", {
      apiKey: "AIzaSyStrictFetchTest123456",
      voiceName: "Puck",
      tone: "energik",
    });
    assert(
      single.blob.size === 44 + twoSecondPcm.byteLength,
      "WAV hasil harus berisi header 44 byte + PCM 96000 byte",
    );
    assert(
      single.durationSeconds !== undefined &&
        Math.abs(single.durationSeconds - 2.0) < 0.001,
      `Durasi WAV Gemini harus 2.0 detik, aktual: ${String(single.durationSeconds)}`,
    );

    // Reset counter agar scene 1 sukses Gemini, scene 2 kena 429 dan fallback ke Edge Neural memakai globalThis.fetch
    geminiCalls = 0;
    const batch = await generateBatchSceneAudioWithGeminiFallback(
      [
        { sceneNumber: 1, narration: "Scene pertama dengan Gemini." },
        { sceneNumber: 2, narration: "Scene kedua fallback ke Edge Neural." },
      ],
      {
        projectId: "proj-strict-fetch",
        voiceName: "Puck",
        tone: "energik",
        apiKey: "AIzaSyStrictFetchTest123456",
        geminiCache,
        neuralCache,
        batchDelayMs: 0,
        rateLimitRetries: 0,
        sleepImpl: async () => {},
      },
    );

    assert(
      batch.geminiGeneratedCount === 1 &&
        batch.edgeFallbackCount === 1 &&
        edgeCalls === 1,
      `Batch tanpa fetchImpl harus sukses tanpa Illegal invocation (gemini=${batch.geminiGeneratedCount}, edge=${batch.edgeFallbackCount}, edgeCalls=${edgeCalls})`,
    );
    const cachedGemini = geminiCache.getForScene("proj-strict-fetch", 1);
    const cachedEdge = neuralCache.getForScene("proj-strict-fetch", "scene_2");
    assert(
      cachedGemini?.durationSeconds !== undefined &&
        Math.abs(cachedGemini.durationSeconds - 2.0) < 0.001,
      "Asset Gemini di cache harus menyimpan durationSeconds = 2.0",
    );
    assert(
      cachedEdge?.fallbackFromGeminiVoice === "Puck" &&
        cachedEdge.voice === "id-ID-ArdiNeural",
      "Asset Edge fallback harus mencatat fallbackFromGeminiVoice=Puck dengan suara pria id-ID-ArdiNeural",
    );
  } finally {
    globalThis.fetch = originalFetch;
    geminiCache.clearAll();
    neuralCache.clearAll();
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
    `\nRingkasan verifikasi Gemini Native TTS & Voice Engine: ${passed} lulus, ${failed} gagal.`,
  );
  if (failed > 0) {
    throw new Error(`${failed} pengujian gagal.`);
  }
}

await runAll();
