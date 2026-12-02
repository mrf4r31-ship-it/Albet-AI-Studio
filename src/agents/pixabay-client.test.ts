import {
  PIXABAY_API_KEY_STORAGE_KEY,
  PIXABAY_PHOTOS_SEARCH_URL,
  PIXABAY_VIDEOS_SEARCH_URL,
  PixabayClientError,
  buildPixabaySearchQuery,
  clearPixabayApiKey,
  getPixabayApiKey,
  hasPixabayApiKey,
  pixabayMediaToSceneVisual,
  resolvePixabayOrientationForDuration,
  searchPixabayBroll,
  searchPixabayForScene,
  searchPixabayIllustrations,
  searchPixabayVideos,
  setPixabayApiKey,
  subscribePixabayApiKey,
  type PixabayStorageLike,
} from "./pixabay-client.ts";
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

function createMemoryStorage(): PixabayStorageLike & {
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

test("Penyimpanan Pixabay API Key terpisah dari snapshot studio-persistence dan memberi notifikasi subscriber", () => {
  const storage = createMemoryStorage();
  const fakeKey = "12345678-pixabaysecretkey99887766";
  let notifications = 0;
  const unsubscribe = subscribePixabayApiKey(() => {
    notifications += 1;
  });

  assert(!hasPixabayApiKey(storage), "Awalnya Pixabay API Key harus kosong");
  assert(
    setPixabayApiKey(`  ${fakeKey}  `, storage),
    "setPixabayApiKey harus mengembalikan true",
  );
  assert(
    hasPixabayApiKey(storage),
    "hasPixabayApiKey harus true setelah disimpan",
  );
  assert(
    getPixabayApiKey(storage) === fakeKey,
    "getPixabayApiKey harus mengembalikan key tanpa spasi tepi",
  );

  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const orchestrator = new TaskOrchestrator(store);
  saveStudioSnapshot({ store, eventLog: log, orchestrator }, { storage });

  const studioRaw = storage.getItem(STUDIO_STORAGE_KEY) ?? "";
  assert(
    !studioRaw.includes(fakeKey),
    "Snapshot studio-persistence tidak boleh pernah menyimpan Pixabay API Key",
  );
  assert(
    storage.getItem(PIXABAY_API_KEY_STORAGE_KEY) === fakeKey,
    "Pixabay API Key harus tersimpan di key localStorage terpisah",
  );

  clearPixabayApiKey(storage);
  unsubscribe();
  assert(
    !hasPixabayApiKey(storage),
    "Pixabay API Key harus kosong setelah dihapus",
  );
  assert(
    notifications === 2,
    `Subscriber harus menerima 2 notifikasi (set & clear), aktual: ${notifications}`,
  );
});

test("resolvePixabayOrientationForDuration & buildPixabaySearchQuery bekerja konsisten", () => {
  assert(
    resolvePixabayOrientationForDuration(30) === "portrait",
    "30d harus portrait (9:16)",
  );
  assert(
    resolvePixabayOrientationForDuration(60) === "portrait",
    "60d harus portrait (9:16)",
  );
  assert(
    resolvePixabayOrientationForDuration(180) === "landscape",
    "180d (3m) harus landscape (16:9)",
  );

  const q1 = buildPixabaySearchQuery(
    "Suasana kantor teknologi modern dengan tim diskusi di layar laptop",
  );
  assert(
    q1.includes("office") || q1.includes("technology") || q1.includes("laptop"),
    `Query harus memetakan kata visual Indonesia ke kata kunci Inggris, aktual: "${q1}"`,
  );
  assert(q1.length <= 100, "Query Pixabay tidak boleh melebihi 100 karakter");

  const q2 = buildPixabaySearchQuery("", "");
  assert(
    q2 === "cinematic technology workspace",
    `Fallback default harus aman jika keduanya kosong, aktual: "${q2}"`,
  );

  // Pastikan kata abstrak seperti foundation/success dibersihkan dan cue konkret 2-3 kata dipertahankan
  const q3 = buildPixabaySearchQuery(
    "foundation success strategy",
    "Tips Menabung Uang Koin",
  );
  assert(
    !q3.includes("foundation") &&
      !q3.includes("success") &&
      !q3.includes("strategy") &&
      (q3.includes("coins") || q3.includes("money") || q3.includes("jar")),
    `Query Pixabay wajib membuang kata abstrak dan mengambil subjek visual konkret, aktual: "${q3}"`,
  );

  const q4 = buildPixabaySearchQuery("counting coins wallet", "Strategi Sukses");
  assert(
    q4 === "counting coins wallet",
    `Cue konkret 3 kata harus dipertahankan apa adanya tanpa ditimpa kata abstrak, aktual: "${q4}"`,
  );
});

test("searchPixabayVideos memanggil endpoint video Pixabay, menjaga per_page >= 3, dan memilih rendisi HD terbaik", async () => {
  const fakeKey = "55443322-pixabay_video_key_abc";
  let capturedUrl = "";

  const mockFetch: typeof fetch = async (input) => {
    capturedUrl = String(input);
    return createJsonResponse({
      total: 2,
      totalHits: 2,
      hits: [
        {
          id: 7001,
          pageURL: "https://pixabay.com/videos/id-7001/",
          duration: 14,
          user: "BimaMotion",
          videos: {
            large: {
              url: "https://cdn.pixabay.com/video/7001-1920x1080.mp4",
              width: 1920,
              height: 1080,
              thumbnail: "https://cdn.pixabay.com/video/7001-large.jpg",
            },
            medium: {
              url: "https://cdn.pixabay.com/video/7001-1280x720.mp4",
              width: 1280,
              height: 720,
              thumbnail: "https://cdn.pixabay.com/video/7001-medium.jpg",
            },
          },
        },
        {
          id: 7002,
          pageURL: "https://pixabay.com/videos/id-7002/",
          duration: 9,
          user: "SariVertical",
          videos: {
            medium: {
              url: "https://cdn.pixabay.com/video/7002-720x1280.mp4",
              width: 720,
              height: 1280,
              thumbnail: "https://cdn.pixabay.com/video/7002-portrait.jpg",
            },
            tiny: {
              url: "https://cdn.pixabay.com/video/7002-360x640.mp4",
              width: 360,
              height: 640,
              thumbnail: "https://cdn.pixabay.com/video/7002-tiny.jpg",
            },
          },
        },
      ],
    });
  };

  const results = await searchPixabayVideos("neon office workspace", {
    apiKey: fakeKey,
    orientation: "portrait",
    perPage: 1, // Harus di-clamp minimal 3 oleh klien sesuai batas Pixabay API
    fetchImpl: mockFetch,
  });

  assert(
    capturedUrl.startsWith(PIXABAY_VIDEOS_SEARCH_URL),
    "Endpoint harus memanggil Pixabay Videos API",
  );
  assert(
    capturedUrl.includes("per_page=3"),
    `per_page harus di-clamp ke minimal 3 untuk Pixabay API, aktual URL: ${capturedUrl}`,
  );
  assert(results.length === 2, "Harus mengembalikan 2 video B-Roll");
  assert(
    results[0].id === 7002 &&
      results[0].url === "https://cdn.pixabay.com/video/7002-720x1280.mp4",
    `Video portrait HD harus diprioritaskan paling atas, aktual: ${results[0].id} (${results[0].url})`,
  );
  assert(
    results[0].photographer === "SariVertical" &&
      results[0].previewImageUrl ===
        "https://cdn.pixabay.com/video/7002-portrait.jpg" &&
      results[0].kind === "video",
    "Metadata kreator, thumbnail, dan jenis video harus terpeta",
  );
});

test("searchPixabayBroll & searchPixabayForScene fallback otomatis dari video ke foto HD saat video kosong", async () => {
  const calls: string[] = [];
  const fakeKey = "77889900-pixabay_fallback_key_xyz";

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith(PIXABAY_VIDEOS_SEARCH_URL)) {
      return createJsonResponse({ total: 0, totalHits: 0, hits: [] });
    }
    if (url.startsWith(PIXABAY_PHOTOS_SEARCH_URL)) {
      return createJsonResponse({
        total: 1,
        totalHits: 1,
        hits: [
          {
            id: 808,
            pageURL: "https://pixabay.com/photos/studio-808/",
            user: "RendraPhoto",
            imageWidth: 1920,
            imageHeight: 1080,
            largeImageURL: "https://cdn.pixabay.com/photo/808-large.jpg",
            webformatURL: "https://cdn.pixabay.com/photo/808-web.jpg",
          },
        ],
      });
    }
    throw new Error(`URL tidak terduga: ${url}`);
  };

  const results = await searchPixabayForScene(
    {
      label: "Bab 1: Strategi",
      onScreenText: "Strategi Konten",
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
      calls[0].startsWith(PIXABAY_VIDEOS_SEARCH_URL) &&
      calls[1].startsWith(PIXABAY_PHOTOS_SEARCH_URL),
    "Harus mencoba videos terlebih dulu lalu otomatis fallback ke photos",
  );
  assert(
    calls[1].includes("orientation=horizontal") &&
      calls[1].includes("image_type=photo"),
    "Durasi 180d (3m) harus menggunakan orientation=horizontal & image_type=photo pada endpoint foto",
  );
  assert(
    results.length === 1 && results[0].kind === "image",
    "Hasil fallback harus berupa foto HD",
  );
  assert(
    results[0].url === "https://cdn.pixabay.com/photo/808-large.jpg" &&
      results[0].previewImageUrl === "https://cdn.pixabay.com/photo/808-web.jpg",
    "URL foto HD harus memakai largeImageURL dan preview webformatURL",
  );
});

test("Pemetaan error Pixabay: key kosong/400 invalid key non-retryable, 429/network retryable, dan API key selalu tersanitasi", async () => {
  const secretKey = "99112233-pixabay_super_secret_key";

  // 1. Missing API key
  let missingErr: PixabayClientError | null = null;
  try {
    await searchPixabayBroll("workspace", { storage: createMemoryStorage() });
  } catch (error) {
    if (error instanceof PixabayClientError) {
      missingErr = error;
    }
  }
  assert(
    missingErr?.taskError.code === "PIXABAY_MISSING_API_KEY" &&
      missingErr.taskError.retryable === false,
    "Key kosong harus menghasilkan PIXABAY_MISSING_API_KEY (retryable: false)",
  );

  // 2. HTTP 400 Invalid API key (format error umum Pixabay)
  let invalidErr: PixabayClientError | null = null;
  try {
    await searchPixabayVideos("office", {
      apiKey: secretKey,
      fetchImpl: async () =>
        new Response(
          `[ERROR 400] Invalid API key: ${secretKey} at https://pixabay.com/api/videos/?key=${secretKey}&q=office`,
          { status: 400 },
        ),
    });
  } catch (error) {
    if (error instanceof PixabayClientError) {
      invalidErr = error;
    }
  }
  assert(
    invalidErr?.taskError.code === "PIXABAY_INVALID_API_KEY" &&
      invalidErr.taskError.retryable === false,
    "HTTP 400 Invalid API key harus menghasilkan PIXABAY_INVALID_API_KEY (retryable: false)",
  );
  assert(
    !invalidErr.taskError.message.includes(secretKey),
    "Pesan error Pixabay tidak boleh membocorkan API key",
  );

  // 3. HTTP 429 Rate Limit
  let rateErr: PixabayClientError | null = null;
  try {
    await searchPixabayVideos("office", {
      apiKey: secretKey,
      fetchImpl: async () => new Response("Rate limit exceeded", { status: 429 }),
    });
  } catch (error) {
    if (error instanceof PixabayClientError) {
      rateErr = error;
    }
  }
  assert(
    rateErr?.taskError.code === "PIXABAY_RATE_LIMIT" &&
      rateErr.taskError.retryable === true,
    "HTTP 429 harus menghasilkan PIXABAY_RATE_LIMIT (retryable: true)",
  );

  // 4. Network error yang mengandung URL penuh + ?key=...
  let netErr: PixabayClientError | null = null;
  try {
    await searchPixabayVideos("office", {
      apiKey: secretKey,
      fetchImpl: async () => {
        throw new TypeError(
          `Failed to fetch https://pixabay.com/api/videos/?key=${secretKey}&q=office`,
        );
      },
    });
  } catch (error) {
    if (error instanceof PixabayClientError) {
      netErr = error;
    }
  }
  assert(
    netErr?.taskError.code === "PIXABAY_NETWORK_ERROR" &&
      netErr.taskError.retryable === true,
    "Network error harus retryable: true",
  );
  assert(
    !netErr.taskError.message.includes(secretKey),
    "Pesan network error tidak boleh membocorkan API key dari query URL",
  );
});

test("Persistensi SceneVisualMedia Pixabay tersimpan dan dipulihkan utuh lewat studio-persistence", async () => {
  const storage = createMemoryStorage();
  const log1 = new TaskEventLog();
  const store1 = new TaskStore(log1);
  const orchestrator1 = new TaskOrchestrator(
    store1,
    deterministicCoreWorkerAdapter,
  );

  const plan = orchestrator1.createProductionPlan({
    topic: "B-Roll Pixabay Otomatis",
    durationSeconds: 30,
    tone: "edukatif",
    format: "voice",
  });
  await orchestrator1.runUntilPauseOrDone(plan.projectId);

  const draft = orchestrator1.getProjectArtifacts(plan.projectId)!.script!;
  const pixabayVisual = pixabayMediaToSceneVisual({
    id: 314,
    kind: "video",
    url: "https://cdn.pixabay.com/video/314-720x1280.mp4",
    previewImageUrl: "https://cdn.pixabay.com/video/314-thumb.jpg",
    width: 720,
    height: 1280,
    orientation: "portrait",
    photographer: "ArifVisual",
    pixabayUrl: "https://pixabay.com/videos/id-314/",
    query: "technology workspace",
  });

  const updatedScenes = draft.scenes.map((scene, idx) =>
    idx === 0 ? { ...scene, media: pixabayVisual } : scene,
  );
  orchestrator1.updateProjectScriptScenes(plan.projectId, updatedScenes);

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
  const restoredMedia =
    orchestrator2.getProjectArtifacts(plan.projectId)?.script?.scenes[0]?.media;
  assert(
    restoredMedia?.source === "pixabay" &&
      restoredMedia.url === "https://cdn.pixabay.com/video/314-720x1280.mp4" &&
      restoredMedia.pixabayUrl === "https://pixabay.com/videos/id-314/",
    "Media B-Roll Pixabay (source, url, pixabayUrl) harus bertahan setelah reload",
  );

  orchestrator1.dispose();
  orchestrator2.dispose();
});

test("searchPixabayIllustrations memanggil image_type=illustration dan menandai mediaSubType=illustration", async () => {
  const calledUrls: string[] = [];
  const items = await searchPixabayIllustrations("teacher classroom desk", {
    apiKey: "px-illus-key",
    orientation: "landscape",
    perPage: 6,
    fetchImpl: async (input) => {
      calledUrls.push(String(input));
      return new Response(
        JSON.stringify({
          hits: [
            {
              id: 701,
              largeImageURL: "https://cdn.pixabay.com/illus/701.png",
              webformatURL: "https://cdn.pixabay.com/illus/701_web.png",
              imageWidth: 1280,
              imageHeight: 720,
              user: "VectorArtist",
              pageURL: "https://pixabay.com/illustrations/id-701/",
            },
            {
              id: 702,
              largeImageURL: "https://cdn.pixabay.com/illus/702.png",
              webformatURL: "https://cdn.pixabay.com/illus/702_web.png",
              imageWidth: 1280,
              imageHeight: 720,
              user: "ComicArtist",
              pageURL: "https://pixabay.com/illustrations/id-702/",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });

  assert(
    calledUrls.length === 1 &&
      calledUrls[0].includes("image_type=illustration") &&
      calledUrls[0].includes("orientation=horizontal"),
    `URL harus memakai image_type=illustration & orientation=horizontal: ${calledUrls[0]}`,
  );
  assert(
    items.length === 2 &&
      items[0].mediaSubType === "illustration" &&
      pixabayMediaToSceneVisual(items[0]).mediaSubType === "illustration",
    "Hasil Ilustrasi Pixabay wajib ditandai mediaSubType=illustration",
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
    `\nRingkasan verifikasi Pixabay Client: ${passed} lulus, ${failed} gagal.`,
  );
  if (failed > 0) {
    throw new Error(`${failed} pengujian gagal.`);
  }
}

await runAll();
