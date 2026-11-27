import {
  SceneAudioCacheStore,
  buildElevenLabsAudioCacheKey,
  generateSceneAudioWithElevenLabs,
  setElevenLabsApiKey,
  synthesizeSpeechWithElevenLabs,
} from "./elevenlabs-client.ts";
import { setGeminiApiKey } from "./gemini-client.ts";
import {
  GeminiTtsAudioCacheStore,
  buildGeminiTtsCacheKey,
  buildGeminiTtsPrompt,
  generateSceneAudioWithGemini,
} from "./gemini-tts-client.ts";
import {
  NeuralAudioCacheStore,
  buildNeuralAudioCacheKey,
  generateSceneNeuralAudio,
} from "./neural-tts-client.ts";
import {
  rehydrateStudioState,
  saveStudioSnapshot,
  type StorageLike,
} from "./studio-persistence.ts";
import { TaskEventLog } from "./task-event-log.ts";
import {
  TaskOrchestrator,
  deterministicCoreWorkerAdapter,
} from "./task-orchestrator.ts";
import { TaskStore } from "./task-store.ts";
import {
  VOICE_EMOTION_IDS,
  VOICE_EMOTION_PRESETS,
  buildEdgeSsmlBody,
  buildEdgeSsmlDocument,
  detectSceneVoiceEmotion,
  resolveEdgeEmotionProsody,
  resolveElevenLabsVoiceSettings,
  resolveSceneVoiceEmotion,
  resolveWebSpeechProsody,
} from "./voice-emotion.ts";
import {
  LAST_VOICE_PREFS_STORAGE_KEY,
  buildDefaultWorkspaceMediaConfig,
  getLastUsedVoicePreferences,
  normalizeVoiceEngineId,
  resolveDefaultVoicePreferences,
  resolveSafeVoiceEngine,
  saveLastUsedVoicePreferences,
  subscribeLastUsedVoicePreferences,
} from "./voice-engine-store.ts";
import { speakText } from "../features/office/tts-player.ts";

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

function createMemoryStorage(): StorageLike {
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

test("detectSceneVoiceEmotion mendeteksi otomatis Hook (curious), Masalah (empathetic), Solusi (enthusiastic), Studi Kasus (conversational), dan CTA (authoritative)", () => {
  assert(
    VOICE_EMOTION_IDS.length === 5 && VOICE_EMOTION_PRESETS.length === 5,
    "Harus tersedia tepat 5 preset emosi suara",
  );

  // 1. Hook / pertanyaan pembuka -> curious
  const hookEmotion = detectSceneVoiceEmotion(
    {
      sceneNumber: 1,
      label: "Hook Pembuka",
      narration: "Pernah nggak video kamu sepi penonton padahal sudah edit berjam-jam?",
    },
    "edukatif",
  );
  assert(
    hookEmotion === "curious",
    `Hook Pembuka harus terdeteksi 'curious', aktual: ${hookEmotion}`,
  );

  // 2. Masalah / kesalahan umum -> empathetic
  const problemEmotion = detectSceneVoiceEmotion(
    {
      sceneNumber: 2,
      label: "Masalah & Kesalahan Umum",
      narration: "Banyak kreator sering gagal di 3 detik pertama karena terlalu kaku...",
    },
    "edukatif",
  );
  assert(
    problemEmotion === "empathetic",
    `Masalah harus terdeteksi 'empathetic', aktual: ${problemEmotion}`,
  );

  // 3. Poin utama / solusi -> enthusiastic
  const solutionEmotion = detectSceneVoiceEmotion(
    {
      sceneNumber: 3,
      label: "Inti Solusi & Langkah Cepat",
      narration: "Langsung praktik 3 trik simpel ini supaya retensi naik drastis!",
    },
    "energik",
  );
  assert(
    solutionEmotion === "enthusiastic",
    `Solusi harus terdeteksi 'enthusiastic', aktual: ${solutionEmotion}`,
  );

  // 4. Penjelasan / studi kasus -> conversational
  const caseStudyEmotion = detectSceneVoiceEmotion(
    {
      sceneNumber: 4,
      label: "Studi Kasus & Penjelasan",
      narration: "Misalnya saat bikin konten harian, kamu bisa mulai cerita dari pengalaman pribadi.",
    },
    "santai",
  );
  assert(
    caseStudyEmotion === "conversational",
    `Studi Kasus harus terdeteksi 'conversational', aktual: ${caseStudyEmotion}`,
  );

  // 5. CTA penutup / fakta penting -> authoritative
  const ctaEmotion = detectSceneVoiceEmotion(
    {
      sceneNumber: 5,
      label: "CTA Penutup",
      narration: "Simpan panduan ini dan mulai terapkan di video berikutnya hari ini.",
    },
    "edukatif",
  );
  assert(
    ctaEmotion === "authoritative",
    `CTA Penutup harus terdeteksi 'authoritative', aktual: ${ctaEmotion}`,
  );

  const factEmotion = detectSceneVoiceEmotion(
    {
      sceneNumber: 2,
      label: "Fakta Penting",
      narration: "Data menunjukkan 70 persen penonton memutuskan lanjut menonton dalam 3 detik.",
    },
    "profesional",
  );
  assert(
    factEmotion === "authoritative",
    `Fakta Penting harus terdeteksi 'authoritative', aktual: ${factEmotion}`,
  );
});

test("detectSceneVoiceEmotion mengenali tanda baca (?, !, ...) serta resolveSceneVoiceEmotion menghormati override manual", () => {
  assert(
    detectSceneVoiceEmotion(
      { label: "Segmen 1", narration: "Kenapa audiens langsung skip video kita?" },
      "santai",
    ) === "curious",
    "Tanda tanya (?) harus terdeteksi sebagai curious",
  );

  assert(
    detectSceneVoiceEmotion(
      { label: "Segmen 2", narration: "Kadang rasanya bikin konten tiap hari itu melelahkan..." },
      "santai",
    ) === "empathetic",
    "Elipsis (...) bernuansa empati harus terdeteksi sebagai empathetic",
  );

  assert(
    detectSceneVoiceEmotion(
      { label: "Segmen 3", narration: "Hasilnya langsung kelihatan sejak hari pertama!" },
      "energik",
    ) === "enthusiastic",
    "Tanda seru (!) energik harus terdeteksi sebagai enthusiastic",
  );

  const manualResolved = resolveSceneVoiceEmotion(
    {
      label: "Hook Pembuka",
      narration: "Sudah siap mencoba cara baru?",
      voiceEmotion: "authoritative",
    },
    "santai",
  );
  assert(
    manualResolved === "authoritative",
    "Override manual voiceEmotion harus diprioritaskan di atas deteksi otomatis",
  );
});

test("Director Prompt Gemini TTS menyertakan gaya kreator YouTube/TikTok, variasi nada/jeda, aturan hanya baca kutipan, dan cache invalidasi per emosi", async () => {
  const prompt = buildGeminiTtsPrompt(
    "Kenapa hook 3 detik itu penting banget? Yuk kita bedah bareng.",
    "santai",
    "curious",
  );

  assert(
    prompt.includes("YouTube/TikTok Indonesia") &&
      prompt.includes("JANGAN dibacakan") &&
      prompt.includes("HANYA bacakan teks narasi di dalam tanda kutip") &&
      prompt.includes("Penasaran & Menggugah") &&
      prompt.includes('"Kenapa hook 3 detik itu penting banget? Yuk kita bedah bareng."'),
    "Director Prompt Gemini TTS harus mencakup instruksi kreator Indonesia, emosi scene, aturan kutipan, dan teks terbungkus kutip",
  );

  const cache = new GeminiTtsAudioCacheStore();
  let calls = 0;
  const getCalls = (): number => calls;
  const mockFetch: typeof fetch = async () => {
    calls += 1;
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    mimeType: "audio/L16;codec=pcm;rate=24000",
                    data: encodeBytesToBase64(new Uint8Array([calls, 0, 1, 0])),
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

  const first = await generateSceneAudioWithGemini("Halo kreator!", {
    projectId: "proj-emo-cache",
    sceneNumber: 1,
    voiceName: "Kore",
    tone: "santai",
    emotion: "curious",
    apiKey: "AIzaSyEmotionCacheTest1234",
    fetchImpl: mockFetch,
    cache,
  });
  assert(!first.fromCache && getCalls() === 1, "Panggilan pertama harus fetch");

  const changedEmotion = await generateSceneAudioWithGemini("Halo kreator!", {
    projectId: "proj-emo-cache",
    sceneNumber: 1,
    voiceName: "Kore",
    tone: "santai",
    emotion: "authoritative",
    apiKey: "AIzaSyEmotionCacheTest1234",
    fetchImpl: mockFetch,
    cache,
  });
  assert(
    !changedEmotion.fromCache && getCalls() === 2,
    "Perubahan emotion harus memicu regenerasi audio Gemini TTS",
  );
  cache.clearAll();
});

test("Edge Neural TTS (api/tts.ts & neural-tts-client.ts): SSML <prosody pitch rate>, jeda mikro antar kalimat, dan pengiriman emotion pada POST /api/tts", async () => {
  const enthusiasticProsody = resolveEdgeEmotionProsody("enthusiastic", 1.0);
  const empatheticProsody = resolveEdgeEmotionProsody("empathetic", 1.0);
  const curiousProsody = resolveEdgeEmotionProsody("curious", 1.0);

  assert(
    enthusiasticProsody.pitch.startsWith("+") &&
      enthusiasticProsody.rate === "+5%",
    `Prosody enthusiastic harus lebih cerah & cepat, aktual: ${JSON.stringify(enthusiasticProsody)}`,
  );
  assert(
    empatheticProsody.pitch.startsWith("-") &&
      empatheticProsody.rate === "-5%",
    `Prosody empathetic harus lebih tenang & hangat, aktual: ${JSON.stringify(empatheticProsody)}`,
  );
  assert(
    curiousProsody.pitch.startsWith("+"),
    `Prosody curious harus lebih cerah, aktual: ${JSON.stringify(curiousProsody)}`,
  );

  const ssmlBody = buildEdgeSsmlBody(
    "Kenapa sering gagal? Tenang... Kita bisa perbaiki <script> & strategi sekarang.",
    "empathetic",
  );
  assert(
    ssmlBody.includes("&lt;script&gt;") &&
      ssmlBody.includes("&amp;") &&
      ssmlBody.includes('<break time="280ms"/>') &&
      ssmlBody.includes('<break time="320ms"/>'),
    `SSML body harus escape XML dan menyisipkan jeda mikro alami, aktual: ${ssmlBody}`,
  );

  const ssmlDoc = buildEdgeSsmlDocument({
    text: "Halo teman! Mari mulai sekarang.",
    voice: "id-ID-ArdiNeural",
    rate: 1.0,
    emotion: "enthusiastic",
  });
  assert(
    ssmlDoc.includes('<prosody pitch="+5Hz" rate="+5%">') &&
      ssmlDoc.includes('<break time="180ms"/>') &&
      ssmlDoc.includes('name="id-ID-ArdiNeural"'),
    `SSML document harus memuat prosody pitch/rate dan micro-pause, aktual: ${ssmlDoc}`,
  );

  // Verifikasi neural-tts-client mengirim emotion di body POST /api/tts dan memisahkan cache per emotion
  const neuralCache = new NeuralAudioCacheStore();
  const capturedEmotions: unknown[] = [];
  const mockEdgeFetch: typeof fetch = async (_input, init) => {
    const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<
      string,
      unknown
    >;
    capturedEmotions.push(parsed.emotion);
    return new Response(new Uint8Array([0x49, 0x44, 0x33, capturedEmotions.length]), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" },
    });
  };

  const r1 = await generateSceneNeuralAudio("Coba tes emosi.", {
    projectId: "proj-edge-emo",
    sceneNumber: 1,
    voice: "id-ID-GadisNeural",
    rate: 1.0,
    emotion: "curious",
    fetchImpl: mockEdgeFetch,
    cache: neuralCache,
  });
  const r2 = await generateSceneNeuralAudio("Coba tes emosi.", {
    projectId: "proj-edge-emo",
    sceneNumber: 1,
    voice: "id-ID-GadisNeural",
    rate: 1.0,
    emotion: "empathetic",
    fetchImpl: mockEdgeFetch,
    cache: neuralCache,
  });
  assert(
    !r1.fromCache &&
      !r2.fromCache &&
      capturedEmotions[0] === "curious" &&
      capturedEmotions[1] === "empathetic",
    "POST /api/tts harus mengirim parameter emotion dan memisahkan cache per emosi",
  );
  neuralCache.clearAll();
});

test("Field opsional voiceEmotion pada ScriptScene bertahan setelah simpan TaskOrchestrator & reload localStorage", async () => {
  const storage = createMemoryStorage();
  const log1 = new TaskEventLog();
  const store1 = new TaskStore(log1);
  const orch1 = new TaskOrchestrator(store1, deterministicCoreWorkerAdapter);
  const plan = orch1.createProductionPlan({
    topic: "Persistensi Emosi Suara",
    durationSeconds: 30,
    tone: "edukatif",
    format: "voice",
  });
  await orch1.runUntilPauseOrDone(plan.projectId);

  const script = orch1.getProjectArtifacts(plan.projectId)?.script;
  assert(script && script.scenes.length >= 2, "Script harus memiliki scene");

  const editedScenes = script.scenes.map((scene, idx) =>
    idx === 0
      ? { ...scene, voiceEmotion: "curious" as const }
      : idx === 1
        ? { ...scene, voiceEmotion: "empathetic" as const }
        : scene,
  );
  orch1.updateProjectScriptScenes(plan.projectId, editedScenes);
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

  const restoredScenes =
    orch2.getProjectArtifacts(plan.projectId)?.script?.scenes ?? [];
  assert(
    restoredScenes[0]?.voiceEmotion === "curious" &&
      restoredScenes[1]?.voiceEmotion === "empathetic",
    "voiceEmotion manual per scene harus bertahan setelah reload localStorage",
  );

  orch1.dispose();
  orch2.dispose();
});

test("Persistensi suara terakhir di localStorage (voiceEngine, karakter per mesin, webSpeechVoiceURI, ttsRate) & fallback aman tanpa API key", () => {
  const storage = createMemoryStorage();
  let notifications = 0;
  const unsub = subscribeLastUsedVoicePreferences(() => {
    notifications += 1;
  });

  assert(
    normalizeVoiceEngineId("gemini") === "gemini_tts" &&
      normalizeVoiceEngineId("edge") === "edge_neural" &&
      normalizeVoiceEngineId("elevenlabs") === "elevenlabs" &&
      normalizeVoiceEngineId("webspeech") === "web_speech",
    "normalizeVoiceEngineId harus mendukung alias pendek dan canonical ID",
  );

  // Simpan preferensi lengkap saat user memilih suara & kecepatan
  const saved = saveLastUsedVoicePreferences(
    {
      voiceEngine: "gemini_tts",
      geminiVoice: "Puck",
      edgeVoice: "id-ID-ArdiNeural",
      elevenLabsVoice: "nPczCjzI2devNBz1zQrb",
      elevenLabsModel: "eleven_flash_v2_5",
      webSpeechVoiceURI: "Microsoft Gadis Online (Natural) - Indonesian",
      ttsRate: 1.15,
    },
    storage,
  );
  unsub();

  assert(notifications >= 1, "Subscriber preferensi suara terakhir harus dipanggil");
  assert(
    Boolean(storage.getItem(LAST_VOICE_PREFS_STORAGE_KEY)),
    "Preferensi suara terakhir harus tersimpan di LAST_VOICE_PREFS_STORAGE_KEY",
  );
  assert(
    saved.voiceEngine === "gemini_tts" &&
      saved.geminiVoice === "Puck" &&
      saved.edgeVoice === "id-ID-ArdiNeural" &&
      saved.elevenLabsVoice === "nPczCjzI2devNBz1zQrb" &&
      saved.webSpeechVoiceURI ===
        "Microsoft Gadis Online (Natural) - Indonesian" &&
      saved.ttsRate === 1.15,
    "Seluruh field preferensi suara terakhir harus tersimpan akurat",
  );

  const reloaded = getLastUsedVoicePreferences(storage);
  assert(
    reloaded.voiceEngine === "gemini_tts" &&
      reloaded.geminiVoice === "Puck" &&
      reloaded.edgeVoice === "id-ID-ArdiNeural" &&
      reloaded.webSpeechVoiceURI ===
        "Microsoft Gadis Online (Natural) - Indonesian" &&
      reloaded.ttsRate === 1.15,
    "getLastUsedVoicePreferences harus memulihkan seluruh preferensi dari localStorage",
  );

  // Tanpa Gemini API Key, membuka proyek baru harus fallback aman ke Edge Neural TTS tanpa error
  const resolvedWithoutKey = resolveDefaultVoicePreferences(storage);
  assert(
    resolvedWithoutKey.didFallback === true &&
      resolvedWithoutKey.preferredVoiceEngine === "gemini_tts" &&
      resolvedWithoutKey.voiceEngine === "edge_neural",
    "Tanpa Gemini API Key, default proyek baru harus fallback aman ke edge_neural",
  );

  const fallbackToWebSpeech = resolveSafeVoiceEngine("elevenlabs", {
    storage,
    edgeAvailable: false,
  });
  assert(
    fallbackToWebSpeech.didFallback && fallbackToWebSpeech.engine === "web_speech",
    "Bila ElevenLabs key kosong dan Edge tidak tersedia, harus fallback aman ke web_speech",
  );

  const newProjectMediaConfig = buildDefaultWorkspaceMediaConfig(
    30,
    undefined,
    storage,
  );
  assert(
    newProjectMediaConfig.voiceEngine === "edge_neural" &&
      newProjectMediaConfig.geminiVoiceName === "Puck" &&
      newProjectMediaConfig.neuralVoiceId === "id-ID-ArdiNeural" &&
      newProjectMediaConfig.elevenLabsVoiceId === "nPczCjzI2devNBz1zQrb" &&
      newProjectMediaConfig.ttsVoiceURI ===
        "Microsoft Gadis Online (Natural) - Indonesian" &&
      newProjectMediaConfig.ttsRate === 1.15,
    "Proyek baru tanpa mediaConfig harus otomatis mewarisi karakter suara terakhir, ttsRate, serta fallback aman",
  );

  // Setelah Gemini API Key diisi, mesin terakhir gemini_tts langsung aktif tanpa fallback
  setGeminiApiKey("AIzaSyValidLastVoiceKey12345", storage);
  const configWithGeminiKey = buildDefaultWorkspaceMediaConfig(
    180,
    undefined,
    storage,
  );
  assert(
    configWithGeminiKey.voiceEngine === "gemini_tts" &&
      configWithGeminiKey.aspectRatio === "16:9" &&
      configWithGeminiKey.geminiVoiceName === "Puck",
    "Setelah Gemini Key tersedia, proyek baru harus langsung memakai gemini_tts + karakter terakhir",
  );

  // Cek ElevenLabs dengan & tanpa key
  saveLastUsedVoicePreferences({ voiceEngine: "elevenlabs" }, storage);
  assert(
    resolveDefaultVoicePreferences(storage).voiceEngine === "edge_neural",
    "ElevenLabs tanpa key harus fallback ke edge_neural",
  );
  setElevenLabsApiKey("sk_elevenlabs_valid_key_123456", storage);
  assert(
    resolveDefaultVoicePreferences(storage).voiceEngine === "elevenlabs",
    "ElevenLabs dengan key aktif harus langsung dipakai",
  );
});

test("Gemini Native TTS & Edge Neural TTS mendukung voiceDirection kustom pada prompt, SSML prosody, payload API, dan cache key", async () => {
  // 1. Gemini Director Prompt + cache key dengan voiceDirection
  const dirText = "lebih antusias di awal, pelankan sedikit di kalimat terakhir";
  const prompt = buildGeminiTtsPrompt(
    "Ini rahasia editing cepat yang wajib kamu coba.",
    "edukatif",
    "enthusiastic",
    dirText,
  );
  assert(
    prompt.includes(dirText) &&
      prompt.includes("HANYA bacakan teks narasi di dalam tanda kutip") &&
      prompt.includes('"Ini rahasia editing cepat yang wajib kamu coba."'),
    "Director Prompt Gemini TTS harus menggabungkan voiceDirection kustom dan tetap menegaskan aturan kutipan",
  );

  const gemKeyA = buildGeminiTtsCacheKey(
    1,
    "Halo",
    "Kore",
    "edukatif",
    "enthusiastic",
    "pelan dan tenang",
  );
  const gemKeyB = buildGeminiTtsCacheKey(
    1,
    "Halo",
    "Kore",
    "edukatif",
    "enthusiastic",
    "cepat dan enerjik",
  );
  assert(
    gemKeyA !== gemKeyB && gemKeyA.includes("dir:pelan dan tenang"),
    "Cache key Gemini TTS harus menyertakan voiceDirection",
  );

  // 2. Edge Neural TTS SSML prosody berdasarkan kata kunci voiceDirection
  const slowEdge = resolveEdgeEmotionProsody(
    "conversational",
    1.0,
    "pelan dan tenang",
  );
  const fastEdge = resolveEdgeEmotionProsody(
    "conversational",
    1.0,
    "cepat dan enerjik",
  );
  const firmEdge = resolveEdgeEmotionProsody(
    "conversational",
    1.0,
    "tegas dan mantap",
  );
  assert(
    Number.parseInt(slowEdge.rate, 10) < 0,
    `Arahan 'pelan dan tenang' harus menurunkan rate Edge TTS, aktual: ${slowEdge.rate}`,
  );
  assert(
    Number.parseInt(fastEdge.rate, 10) > 0 &&
      Number.parseInt(fastEdge.pitch, 10) > 1,
    `Arahan 'cepat dan enerjik' harus menaikkan rate & pitch Edge TTS, aktual: ${JSON.stringify(fastEdge)}`,
  );
  assert(
    Number.parseInt(firmEdge.pitch, 10) < 0,
    `Arahan 'tegas dan mantap' harus menurunkan pitch Edge TTS, aktual: ${firmEdge.pitch}`,
  );

  const ssmlWithDir = buildEdgeSsmlDocument({
    text: "Halo teman. Mari dengarkan.",
    voice: "id-ID-GadisNeural",
    rate: 1.0,
    emotion: "conversational",
    voiceDirection: "pelan dan tenang",
  });
  assert(
    ssmlWithDir.includes(`rate="${slowEdge.rate}"`) &&
      ssmlWithDir.includes(`pitch="${slowEdge.pitch}"`),
    `SSML document Edge harus menyertakan prosody hasil voiceDirection, aktual: ${ssmlWithDir}`,
  );

  const edgeKeyA = buildNeuralAudioCacheKey(
    "scene_1",
    "Halo",
    "id-ID-GadisNeural",
    1.0,
    "conversational",
    "pelan",
  );
  const edgeKeyB = buildNeuralAudioCacheKey(
    "scene_1",
    "Halo",
    "id-ID-GadisNeural",
    1.0,
    "conversational",
    "cepat",
  );
  assert(edgeKeyA !== edgeKeyB, "Cache key Edge Neural TTS harus menyertakan voiceDirection");

  // Pastikan POST /api/tts mengirim voiceDirection dan invalidasi cache saat berubah
  const neuralCache = new NeuralAudioCacheStore();
  const sentDirections: unknown[] = [];
  const mockEdgeFetch: typeof fetch = async (_input, init) => {
    const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    sentDirections.push(parsed.voiceDirection);
    return new Response(new Uint8Array([0x49, 0x44, 0x33, sentDirections.length]), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" },
    });
  };
  await generateSceneNeuralAudio("Halo dunia.", {
    projectId: "proj-edge-dir",
    sceneNumber: 1,
    voice: "id-ID-GadisNeural",
    rate: 1.0,
    emotion: "conversational",
    voiceDirection: "pelan dan tenang",
    fetchImpl: mockEdgeFetch,
    cache: neuralCache,
  });
  const secondDir = await generateSceneNeuralAudio("Halo dunia.", {
    projectId: "proj-edge-dir",
    sceneNumber: 1,
    voice: "id-ID-GadisNeural",
    rate: 1.0,
    emotion: "conversational",
    voiceDirection: "cepat dan enerjik",
    fetchImpl: mockEdgeFetch,
    cache: neuralCache,
  });
  assert(
    !secondDir.fromCache &&
      sentDirections[0] === "pelan dan tenang" &&
      sentDirections[1] === "cepat dan enerjik",
    "POST /api/tts harus meneruskan voiceDirection dan memisahkan cache per arahan",
  );
  neuralCache.clearAll();
});

test("ElevenLabs memetakan voiceEmotion & voiceDirection ke voice_settings dinamis serta menyertakannya di cache key", async () => {
  const enthusiasticSettings = resolveElevenLabsVoiceSettings("enthusiastic");
  const curiousSettings = resolveElevenLabsVoiceSettings("curious");
  const authoritativeSettings = resolveElevenLabsVoiceSettings("authoritative");
  const whisperSettings = resolveElevenLabsVoiceSettings(
    "empathetic",
    "berbisik pelan dan lembut",
  );

  assert(
    enthusiasticSettings.style > authoritativeSettings.style &&
      curiousSettings.style > authoritativeSettings.style,
    "Emosi enthusiastic & curious harus memakai style ElevenLabs lebih tinggi daripada authoritative",
  );
  assert(
    authoritativeSettings.stability > enthusiasticSettings.stability &&
      authoritativeSettings.stability > curiousSettings.stability,
    "Emosi authoritative harus memakai stability lebih mantap daripada enthusiastic/curious",
  );
  assert(
    whisperSettings.use_speaker_boost === false &&
      whisperSettings.stability >= 0.7,
    "Arahan berbisik/pelan harus menurunkan speaker boost dan menaikkan stability",
  );

  // Verifikasi payload synthesizeSpeechWithElevenLabs & cache invalidation
  const capturedSettings: Array<Record<string, unknown>> = [];
  const mockFetch: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    capturedSettings.push(body.voice_settings as Record<string, unknown>);
    return new Response(new Uint8Array([0x49, 0x44, 0x33, capturedSettings.length]), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" },
    });
  };

  await synthesizeSpeechWithElevenLabs("Yuk mulai sekarang!", {
    apiKey: "sk_elevenlabs_emotion_test_1234",
    emotion: "enthusiastic",
    voiceDirection: "lebih enerjik dan ekspresif",
    fetchImpl: mockFetch,
  });
  const sent = capturedSettings[0];
  const expected = resolveElevenLabsVoiceSettings(
    "enthusiastic",
    "lebih enerjik dan ekspresif",
  );
  assert(
    sent.stability === expected.stability &&
      sent.similarity_boost === expected.similarity_boost &&
      sent.style === expected.style &&
      sent.use_speaker_boost === expected.use_speaker_boost,
    `Payload voice_settings ElevenLabs harus sesuai pemetaan emosi & arahan, aktual: ${JSON.stringify(sent)}`,
  );

  const cache = new SceneAudioCacheStore();
  const r1 = await generateSceneAudioWithElevenLabs("Kalimat narasi sama.", {
    projectId: "proj-el-emo",
    sceneNumber: 1,
    apiKey: "sk_elevenlabs_emotion_test_1234",
    emotion: "curious",
    voiceDirection: "pelan di akhir",
    fetchImpl: mockFetch,
    cache,
  });
  const r2 = await generateSceneAudioWithElevenLabs("Kalimat narasi sama.", {
    projectId: "proj-el-emo",
    sceneNumber: 1,
    apiKey: "sk_elevenlabs_emotion_test_1234",
    emotion: "curious",
    voiceDirection: "pelan di akhir",
    fetchImpl: mockFetch,
    cache,
  });
  const r3 = await generateSceneAudioWithElevenLabs("Kalimat narasi sama.", {
    projectId: "proj-el-emo",
    sceneNumber: 1,
    apiKey: "sk_elevenlabs_emotion_test_1234",
    emotion: "authoritative",
    voiceDirection: "pelan di akhir",
    fetchImpl: mockFetch,
    cache,
  });
  const r4 = await generateSceneAudioWithElevenLabs("Kalimat narasi sama.", {
    projectId: "proj-el-emo",
    sceneNumber: 1,
    apiKey: "sk_elevenlabs_emotion_test_1234",
    emotion: "authoritative",
    voiceDirection: "tegas dan cepat",
    fetchImpl: mockFetch,
    cache,
  });
  assert(
    !r1.fromCache &&
      r2.fromCache &&
      !r3.fromCache &&
      !r4.fromCache &&
      r1.asset.cacheKey ===
        buildElevenLabsAudioCacheKey(
          r1.asset.voiceId,
          r1.asset.modelId,
          "Kalimat narasi sama.",
          "curious",
          "pelan di akhir",
        ),
    "Cache ElevenLabs harus hit untuk kombinasi identik dan miss saat emotion atau voiceDirection berubah",
  );
  cache.clearAll();
});

test("Web Speech API (tts-player.ts) menyesuaikan pitch & rate secara halus mengikuti voiceEmotion dan kata kunci voiceDirection", () => {
  const enthusiastic = resolveWebSpeechProsody({
    baseRate: 1.0,
    emotion: "enthusiastic",
  });
  const empathetic = resolveWebSpeechProsody({
    baseRate: 1.0,
    emotion: "empathetic",
  });
  const authoritative = resolveWebSpeechProsody({
    baseRate: 1.0,
    emotion: "authoritative",
  });
  const slowDirected = resolveWebSpeechProsody({
    baseRate: 1.0,
    emotion: "conversational",
    voiceDirection: "pelan dan tenang",
  });
  const fastDirected = resolveWebSpeechProsody({
    baseRate: 1.0,
    emotion: "conversational",
    voiceDirection: "cepat dan enerjik",
  });
  const firmDirected = resolveWebSpeechProsody({
    baseRate: 1.0,
    emotion: "conversational",
    voiceDirection: "tegas dan berat",
  });

  assert(
    enthusiastic.pitch > 1.0 && enthusiastic.rate > 1.0,
    `Web Speech enthusiastic harus menaikkan pitch & rate secara halus, aktual: ${JSON.stringify(enthusiastic)}`,
  );
  assert(
    empathetic.rate < 1.0 && empathetic.pitch < 1.0,
    `Web Speech empathetic harus melambatkan rate & melembutkan pitch, aktual: ${JSON.stringify(empathetic)}`,
  );
  assert(
    authoritative.pitch < 1.0,
    `Web Speech authoritative harus menurunkan pitch, aktual: ${JSON.stringify(authoritative)}`,
  );
  assert(
    slowDirected.rate < 1.0 &&
      fastDirected.rate > 1.0 &&
      fastDirected.pitch > slowDirected.pitch &&
      firmDirected.pitch < 1.0,
    "Web Speech prosody harus merespons kata kunci voiceDirection (pelan/cepat/tegas)",
  );

  // Uji integrasi speakText dengan mock SpeechSynthesisUtterance & window.speechSynthesis
  const spokenUtterances: Array<{ text: string; rate: number; pitch: number }> =
    [];
  class MockUtterance {
    text: string;
    rate = 1;
    pitch = 1;
    volume = 1;
    lang = "";
    voice: unknown = null;
    onstart: (() => void) | null = null;
    onend: (() => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevUtterance = (globalThis as Record<string, unknown>)
    .SpeechSynthesisUtterance;
  try {
    (globalThis as Record<string, unknown>).SpeechSynthesisUtterance =
      MockUtterance;
    (globalThis as Record<string, unknown>).window = {
      speechSynthesis: {
        getVoices: () => [],
        cancel: () => {},
        speak: (u: MockUtterance) => {
          spokenUtterances.push({ text: u.text, rate: u.rate, pitch: u.pitch });
        },
        speaking: false,
      },
    };

    const ok = speakText("Halo kreator Indonesia!", {
      rate: 1.0,
      emotion: "enthusiastic",
      voiceDirection: "cepat dan semangat",
    });
    assert(ok && spokenUtterances.length === 1, "speakText harus menjalankan utterance");
    const expected = resolveWebSpeechProsody({
      baseRate: 1.0,
      emotion: "enthusiastic",
      voiceDirection: "cepat dan semangat",
    });
    assert(
      spokenUtterances[0].rate === expected.rate &&
        spokenUtterances[0].pitch === expected.pitch,
      `speakText harus menerapkan rate & pitch hasil pemetaan emosi/arahan, aktual: ${JSON.stringify(spokenUtterances[0])}`,
    );
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
    if (prevUtterance === undefined) {
      delete (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;
    } else {
      (globalThis as Record<string, unknown>).SpeechSynthesisUtterance =
        prevUtterance;
    }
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
    `\nRingkasan verifikasi Deteksi Emosi & Prosody Suara: ${passed} lulus, ${failed} gagal.`,
  );
  if (failed > 0) {
    throw new Error(`${failed} pengujian gagal.`);
  }
}

await runAll();
