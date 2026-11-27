import {
  PEXELS_API_KEY_STORAGE_KEY,
  PEXELS_PHOTOS_SEARCH_URL,
  PEXELS_VIDEOS_SEARCH_URL,
  PexelsClientError,
  buildPexelsSearchQuery,
  clearPexelsApiKey,
  getPexelsApiKey,
  hasPexelsApiKey,
  pexelsMediaToSceneVisual,
  resolvePexelsOrientationForDuration,
  searchPexelsBroll,
  searchPexelsForScene,
  searchPexelsVideos,
  setPexelsApiKey,
  subscribePexelsApiKey,
  type PexelsStorageLike,
} from "./pexels-client.ts";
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
import {
  clampTtsRate,
  pickPreferredIndonesianVoice,
} from "../features/office/tts-player.ts";
import {
  getActiveSubtitleChunk,
  getSceneGradientPreset,
  splitSubtitleChunks,
} from "../features/office/video-canvas-renderer.ts";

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

function createMemoryStorage(): PexelsStorageLike & {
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

function createJsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("Penyimpanan Pexels API Key terpisah dari snapshot studio-persistence dan memberi notifikasi subscriber", () => {
  const storage = createMemoryStorage();
  const fakeKey = "pexels_secret_test_key_99887766";
  let notifications = 0;
  const unsubscribe = subscribePexelsApiKey(() => {
    notifications += 1;
  });

  assert(!hasPexelsApiKey(storage), "Awalnya Pexels API Key harus kosong");
  assert(
    setPexelsApiKey(`  ${fakeKey}  `, storage),
    "setPexelsApiKey harus mengembalikan true",
  );
  assert(hasPexelsApiKey(storage), "hasPexelsApiKey harus true setelah disimpan");
  assert(
    getPexelsApiKey(storage) === fakeKey,
    "getPexelsApiKey harus mengembalikan key tanpa spasi tepi",
  );

  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const orchestrator = new TaskOrchestrator(store);
  saveStudioSnapshot({ store, eventLog: log, orchestrator }, { storage });

  const studioRaw = storage.getItem(STUDIO_STORAGE_KEY) ?? "";
  assert(
    !studioRaw.includes(fakeKey),
    "Snapshot studio-persistence tidak boleh pernah menyimpan Pexels API Key",
  );
  assert(
    storage.getItem(PEXELS_API_KEY_STORAGE_KEY) === fakeKey,
    "Pexels API Key harus tersimpan di key localStorage terpisah",
  );

  clearPexelsApiKey(storage);
  unsubscribe();
  assert(!hasPexelsApiKey(storage), "Pexels API Key harus kosong setelah dihapus");
  assert(
    notifications === 2,
    `Subscriber harus menerima 2 notifikasi (set & clear), aktual: ${notifications}`,
  );
});

test("resolvePexelsOrientationForDuration memetakan 15d-60d ke portrait dan 3m-5m ke landscape", () => {
  assert(
    resolvePexelsOrientationForDuration(15) === "portrait",
    "15d harus portrait (9:16)",
  );
  assert(
    resolvePexelsOrientationForDuration(30) === "portrait",
    "30d harus portrait (9:16)",
  );
  assert(
    resolvePexelsOrientationForDuration(45) === "portrait",
    "45d harus portrait (9:16)",
  );
  assert(
    resolvePexelsOrientationForDuration(60) === "portrait",
    "60d harus portrait (9:16)",
  );
  assert(
    resolvePexelsOrientationForDuration(180) === "landscape",
    "180d (3m) harus landscape (16:9)",
  );
  assert(
    resolvePexelsOrientationForDuration(300) === "landscape",
    "300d (5m) harus landscape (16:9)",
  );
});

test("buildPexelsSearchQuery mengekstrak kata kunci visual bahasa Indonesia/Inggris dengan fallback rapi", () => {
  const q1 = buildPexelsSearchQuery(
    "Split screen perbandingan alur kerja tim di kantor modern (sinkron ritme narasi)",
  );
  assert(
    q1.includes("workspace") || q1.includes("office") || q1.includes("team"),
    `Query harus memetakan kata visual Indonesia ke kata kunci Pexels, aktual: "${q1}"`,
  );

  const q2 = buildPexelsSearchQuery("   ", "Strategi Bisnis Kopi");
  assert(
    q2.includes("coffee") && q2.includes("business"),
    `Fallback topik harus dipakai saat visualCue kosong, aktual: "${q2}"`,
  );

  const q3 = buildPexelsSearchQuery("", "");
  assert(
    q3 === "cinematic technology workspace",
    `Fallback default harus aman jika keduanya kosong, aktual: "${q3}"`,
  );
});

test("searchPexelsVideos mengirim Authorization header, memilih MP4 HD sesuai orientasi, tanpa membocorkan key di URL", async () => {
  const fakeKey = "pexels_auth_header_only_123456";
  let capturedUrl = "";
  let capturedAuth = "";

  const mockFetch: typeof fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedAuth = new Headers(init?.headers).get("Authorization") ?? "";
    return createJsonResponse({
      videos: [
        {
          id: 9001,
          width: 1080,
          height: 1920,
          duration: 12,
          image: "https://images.pexels.com/videos/9001/thumb.jpg",
          url: "https://www.pexels.com/video/9001/",
          user: { name: "Dina Visual" },
          video_files: [
            {
              file_type: "video/mp4",
              width: 3840,
              height: 2160,
              quality: "uhd",
              link: "https://videos.pexels.com/9001-uhd-landscape.mp4",
            },
            {
              file_type: "video/mp4",
              width: 720,
              height: 1280,
              quality: "hd",
              link: "https://videos.pexels.com/9001-hd-portrait.mp4",
            },
          ],
        },
      ],
    });
  };

  const results = await searchPexelsVideos("neon office workspace", {
    apiKey: fakeKey,
    orientation: "portrait",
    perPage: 3,
    fetchImpl: mockFetch,
  });

  assert(
    capturedUrl.startsWith(PEXELS_VIDEOS_SEARCH_URL),
    "Endpoint harus memanggil Pexels Videos Search",
  );
  assert(
    capturedUrl.includes("orientation=portrait"),
    "Query URL harus menyertakan orientation=portrait",
  );
  assert(
    !capturedUrl.includes(fakeKey),
    "Pexels API Key tidak boleh dikirim lewat query string URL",
  );
  assert(
    capturedAuth === fakeKey,
    "Pexels API Key wajib dikirim melalui header Authorization",
  );
  assert(results.length === 1, "Harus mengembalikan 1 video B-Roll");
  assert(
    results[0].url === "https://videos.pexels.com/9001-hd-portrait.mp4",
    `Harus memilih stream MP4 HD portrait yang tepat, aktual: ${results[0].url}`,
  );
  assert(
    results[0].photographer === "Dina Visual" && results[0].kind === "video",
    "Metadata kreator dan jenis video harus terpeta",
  );
});

test("searchPexelsBroll & searchPexelsForScene fallback otomatis dari video ke foto HD saat video kosong", async () => {
  const calls: string[] = [];
  const fakeKey = "pexels_fallback_photo_key_777";

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith(PEXELS_VIDEOS_SEARCH_URL)) {
      return createJsonResponse({ videos: [] });
    }
    if (url.startsWith(PEXELS_PHOTOS_SEARCH_URL)) {
      return createJsonResponse({
        photos: [
          {
            id: 505,
            width: 1920,
            height: 1080,
            photographer: "Raka Lens",
            url: "https://www.pexels.com/photo/505/",
            src: {
              large2x: "https://images.pexels.com/photos/505/large2x.jpg",
              medium: "https://images.pexels.com/photos/505/medium.jpg",
            },
          },
        ],
      });
    }
    throw new Error(`URL tidak terduga: ${url}`);
  };

  const results = await searchPexelsForScene(
    {
      label: "Bab 1: Strategi",
      onScreenText: "Strategi YouTube",
      visualCue: "Diagram strategi bisnis modern di layar laptop",
    },
    180,
    {
      apiKey: fakeKey,
      fetchImpl: mockFetch,
    },
  );

  assert(
    calls.length === 2 &&
      calls[0].startsWith(PEXELS_VIDEOS_SEARCH_URL) &&
      calls[1].startsWith(PEXELS_PHOTOS_SEARCH_URL),
    "Harus mencoba videos terlebih dulu lalu otomatis fallback ke photos",
  );
  assert(
    calls[0].includes("orientation=landscape") &&
      calls[1].includes("orientation=landscape"),
    "Durasi 180d (3m) harus menggunakan orientation=landscape",
  );
  assert(results.length === 1 && results[0].kind === "image", "Hasil fallback harus berupa foto HD");
  assert(
    results[0].url === "https://images.pexels.com/photos/505/large2x.jpg",
    "URL foto HD harus memakai src.large2x",
  );
});

test("Pemetaan error Pexels: key kosong/401 non-retryable, 429/network retryable, dan key tidak pernah bocor", async () => {
  const secretKey = "pexels_super_secret_invalid_key_999";

  // 1. Missing API key
  let missingErr: PexelsClientError | null = null;
  try {
    await searchPexelsBroll("workspace", { storage: createMemoryStorage() });
  } catch (error) {
    if (error instanceof PexelsClientError) {
      missingErr = error;
    }
  }
  assert(
    missingErr?.taskError.code === "PEXELS_MISSING_API_KEY" &&
      missingErr.taskError.retryable === false,
    "Key kosong harus menghasilkan PEXELS_MISSING_API_KEY (retryable: false)",
  );

  // 2. HTTP 401 Invalid API key
  let invalidErr: PexelsClientError | null = null;
  try {
    await searchPexelsVideos("office", {
      apiKey: secretKey,
      fetchImpl: async () =>
        createJsonResponse({ error: `Invalid key ${secretKey}` }, 401),
    });
  } catch (error) {
    if (error instanceof PexelsClientError) {
      invalidErr = error;
    }
  }
  assert(
    invalidErr?.taskError.code === "PEXELS_INVALID_API_KEY" &&
      invalidErr.taskError.retryable === false,
    "HTTP 401 harus menghasilkan PEXELS_INVALID_API_KEY (retryable: false)",
  );
  assert(
    !invalidErr.taskError.message.includes(secretKey),
    "Pesan error Pexels tidak boleh membocorkan API key",
  );

  // 3. HTTP 429 Rate Limit
  let rateErr: PexelsClientError | null = null;
  try {
    await searchPexelsVideos("office", {
      apiKey: secretKey,
      fetchImpl: async () => createJsonResponse({ error: "Rate limit" }, 429),
    });
  } catch (error) {
    if (error instanceof PexelsClientError) {
      rateErr = error;
    }
  }
  assert(
    rateErr?.taskError.code === "PEXELS_RATE_LIMIT" &&
      rateErr.taskError.retryable === true,
    "HTTP 429 harus menghasilkan PEXELS_RATE_LIMIT (retryable: true)",
  );

  // 4. Network error
  let netErr: PexelsClientError | null = null;
  try {
    await searchPexelsVideos("office", {
      apiKey: secretKey,
      fetchImpl: async () => {
        throw new TypeError(`Network failure for ${secretKey}`);
      },
    });
  } catch (error) {
    if (error instanceof PexelsClientError) {
      netErr = error;
    }
  }
  assert(
    netErr?.taskError.code === "PEXELS_NETWORK_ERROR" &&
      netErr.taskError.retryable === true,
    "Network error harus retryable: true",
  );
  assert(
    !netErr.taskError.message.includes(secretKey),
    "Pesan network error tidak boleh membocorkan API key",
  );
});

test("Persistensi non-blob: URL Pexels & mediaConfig tersimpan di localStorage, sementara blob: URL sesi disaring aman", async () => {
  const storage = createMemoryStorage();
  const log1 = new TaskEventLog();
  const store1 = new TaskStore(log1);
  const orchestrator1 = new TaskOrchestrator(
    store1,
    deterministicCoreWorkerAdapter,
  );

  const plan = orchestrator1.createProductionPlan({
    topic: "Preview Video & B-Roll Studio",
    durationSeconds: 30,
    tone: "edukatif",
    format: "voice",
  });
  await orchestrator1.runUntilPauseOrDone(plan.projectId);

  const draft = orchestrator1.getProjectArtifacts(plan.projectId)!.script!;
  const pexelsVisual = pexelsMediaToSceneVisual({
    id: 42,
    kind: "video",
    url: "https://videos.pexels.com/42-hd.mp4",
    previewImageUrl: "https://images.pexels.com/42.jpg",
    width: 720,
    height: 1280,
    orientation: "portrait",
    photographer: "Nadia Studio",
    pexelsUrl: "https://www.pexels.com/video/42/",
    query: "studio neon",
  });

  const updatedScenes = draft.scenes.map((scene, idx) => {
    if (idx === 0) {
      return { ...scene, media: pexelsVisual };
    }
    if (idx === 1) {
      return {
        ...scene,
        media: {
          kind: "image" as const,
          source: "upload" as const,
          url: "blob:http://localhost:5173/transient-upload-123",
          fileName: "lokal.png",
        },
      };
    }
    return scene;
  });

  orchestrator1.updateProjectScriptScenes(plan.projectId, updatedScenes, {
    mediaConfig: {
      aspectRatio: "9:16",
      ttsRate: 1.2,
      ttsVoiceURI: "Google Bahasa Indonesia",
      ttsEnabled: true,
      showSubtitles: true,
    },
  });
  orchestrator1.recordSessionVideoExport(plan.projectId, {
    fileName: "preview-video-9x16.webm",
    aspectRatio: "9:16",
    durationSeconds: 30,
    sizeBytes: 512_000,
  });

  saveStudioSnapshot(
    { store: store1, eventLog: log1, orchestrator: orchestrator1 },
    { storage },
  );

  const rawSaved = storage.getItem(STUDIO_STORAGE_KEY) ?? "";
  assert(
    rawSaved.includes("https://videos.pexels.com/42-hd.mp4"),
    "URL HTTPS Pexels harus tersimpan di localStorage",
  );
  assert(
    !rawSaved.includes("blob:http://localhost:5173/transient-upload-123"),
    "URL blob: lokal sesi tidak boleh ditulis ke localStorage",
  );
  assert(
    rawSaved.includes("session://video/"),
    "Referensi ekspor video sesi harus tercatat di outputRefs TaskStore",
  );

  // Rehydrate di instance baru
  const log2 = new TaskEventLog();
  const store2 = new TaskStore(log2);
  const orchestrator2 = new TaskOrchestrator(store2);
  const rehydration = rehydrateStudioState(
    { store: store2, eventLog: log2, orchestrator: orchestrator2 },
    { storage },
  );

  assert(rehydration.restored, "Rehydration harus berhasil");
  const restoredArtifacts = orchestrator2.getProjectArtifacts(plan.projectId);
  assert(
    restoredArtifacts?.script?.scenes[0]?.media?.url ===
      "https://videos.pexels.com/42-hd.mp4",
    "URL B-Roll Pexels pada Scene 1 harus bertahan setelah reload",
  );
  assert(
    restoredArtifacts?.script?.scenes[1]?.media === undefined,
    "Media blob: sementara pada Scene 2 harus hilang bersih setelah reload",
  );
  assert(
    restoredArtifacts?.mediaConfig?.aspectRatio === "9:16" &&
      restoredArtifacts?.mediaConfig?.ttsRate === 1.2 &&
      restoredArtifacts?.mediaConfig?.ttsVoiceURI === "Google Bahasa Indonesia",
    "Konfigurasi rasio & kecepatan TTS harus bertahan setelah reload",
  );
  orchestrator1.dispose();
  orchestrator2.dispose();
});

test("Utilitas TTS (clampTtsRate, pilih suara id-ID) & subtitle chunking bekerja deterministik", () => {
  assert(clampTtsRate(0.5) === 0.8, "Kecepatan TTS minimal harus 0.8x");
  assert(clampTtsRate(2.0) === 1.3, "Kecepatan TTS maksimal harus 1.3x");
  assert(clampTtsRate(1.1) === 1.1, "Kecepatan 1.1x harus dipertahankan");

  const picked = pickPreferredIndonesianVoice([
    {
      voiceURI: "en-us",
      name: "English US",
      lang: "en-US",
      default: true,
      localService: true,
    } as SpeechSynthesisVoice,
    {
      voiceURI: "id-google",
      name: "Google Bahasa Indonesia",
      lang: "id-ID",
      default: false,
      localService: false,
    } as SpeechSynthesisVoice,
  ]);
  assert(
    picked?.lang === "id-ID",
    "Harus memprioritaskan suara bahasa Indonesia (id-ID)",
  );

  const chunks = splitSubtitleChunks(
    "Langkah pertama untuk membangun sistem konten yang konsisten adalah menentukan hook yang tajam sejak detik awal.",
    6,
  );
  assert(chunks.length >= 2, "Narasi panjang harus dipecah menjadi beberapa potongan subtitle");
  assert(
    getActiveSubtitleChunk(chunks.join(" "), 0.05, 6) === chunks[0],
    "Awal scene harus menampilkan potongan subtitle pertama",
  );
  assert(
    getSceneGradientPreset(0).id === "neon-violet",
    "Preset gradien fallback harus deterministik",
  );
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
    `\nRingkasan verifikasi Pexels & Media Workspace: ${passed} lulus, ${failed} gagal.`,
  );
  if (failed > 0) {
    throw new Error(`${failed} pengujian gagal.`);
  }
}

await runAll();
