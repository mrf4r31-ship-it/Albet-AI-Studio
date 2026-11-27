import {
  AUDIO_SCENE_BREATH_PADDING_SEC,
  computeEffectiveSceneDurationSec,
  computeEffectiveSceneRanges,
  parseWavDurationSeconds,
} from "./audio-duration.ts";
import {
  DEFAULT_ELEVENLABS_MODEL,
  ELEVENLABS_VOICE_PRESETS,
  SceneAudioCacheStore,
} from "./elevenlabs-client.ts";
import {
  DEFAULT_GEMINI_TTS_MODEL,
  GeminiTtsAudioCacheStore,
  pcmL16ToWavBytes,
} from "./gemini-tts-client.ts";
import { NeuralAudioCacheStore } from "./neural-tts-client.ts";
import {
  HumanVoiceAudioStore,
  resolveProjectSceneAudioMap,
} from "./voice-engine-store.ts";
import { pickPreferredIndonesianVoice } from "../features/office/tts-player.ts";
import { computeRenderSceneBoundaries } from "../features/office/video-canvas-renderer.ts";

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

test("parseWavDurationSeconds menghitung durasi asli WAV secara akurat dari header RIFF", () => {
  // 24 kHz, mono, 16-bit = 48.000 byte/detik -> 168.000 byte = 3.5 detik
  const pcm = new Uint8Array(168_000);
  const wav = pcmL16ToWavBytes(pcm, {
    sampleRate: 24_000,
    numChannels: 1,
    bitsPerSample: 16,
  });
  const parsed = parseWavDurationSeconds(wav);
  assert(
    parsed !== null && Math.abs(parsed - 3.5) < 0.0001,
    `Durasi WAV harus 3.5 detik, aktual: ${String(parsed)}`,
  );
  assert(
    parseWavDurationSeconds(new Uint8Array([1, 2, 3, 4])) === null,
    "Byte non-WAV harus mengembalikan null",
  );
});

test("computeEffectiveSceneDurationSec memperpanjang scene agar voiceover tidak terpotong dan memangkas jeda kosong berlebih", () => {
  // Audio lebih panjang dari draf (audio 7.2d, draf 4d, rate 1.0) -> ceil((7.2 + 0.35)*10)/10 = 7.6d
  const extended = computeEffectiveSceneDurationSec({
    fallbackDurationSec: 4,
    audioDurationSec: 7.2,
    targetRate: 1.0,
    bakedRate: 1.0,
  });
  assert(
    extended === 7.6,
    `Scene 4d dengan audio 7.2d pada 1.0x harus menjadi 7.6d, aktual: ${extended}`,
  );

  // Audio lebih pendek dari draf (audio 4.0d, draf 13d, rate 1.0) -> 4.0 + 0.35 = 4.35 -> 4.4d
  const trimmed = computeEffectiveSceneDurationSec({
    fallbackDurationSec: 13,
    audioDurationSec: 4.0,
    targetRate: 1.0,
    bakedRate: 1.0,
  });
  assert(
    trimmed === 4.4,
    `Scene 13d dengan audio 4.0d pada 1.0x harus dipangkas ke 4.4d, aktual: ${trimmed}`,
  );

  // Gemini WAV diputar pada 1.1x (bakedRate 1.0): 6.2 / 1.1 + 0.35 = 5.986 -> 6.0d
  const spedUp = computeEffectiveSceneDurationSec({
    fallbackDurationSec: 8,
    audioDurationSec: 6.2,
    targetRate: 1.1,
    bakedRate: 1.0,
  });
  assert(
    spedUp === 6.0,
    `Audio 6.2d pada 1.1x harus menjadi 6.0d, aktual: ${spedUp}`,
  );

  // Edge Neural MP3 yang sudah di-bake pada 1.1x dan diputar pada 1.1x -> relativeRate 1.0 -> 5.6 + 0.35 = 6.0d
  const bakedEdge = computeEffectiveSceneDurationSec({
    fallbackDurationSec: 8,
    audioDurationSec: 5.6,
    targetRate: 1.1,
    bakedRate: 1.1,
  });
  assert(
    bakedEdge === 6.0,
    `Edge MP3 baked 1.1x berdurasi 5.6d pada 1.1x harus menjadi 6.0d, aktual: ${bakedEdge}`,
  );

  // Rekaman suara manusia menjaga natural rate 1.0x walau ttsRate = 1.3x
  const humanVoice = computeEffectiveSceneDurationSec({
    fallbackDurationSec: 5,
    audioDurationSec: 6.5,
    targetRate: 1.3,
    bakedRate: 1.0,
    preserveNaturalRate: true,
  });
  assert(
    humanVoice === 6.9,
    `Rekaman manusia 6.5d harus tetap 6.9d walau ttsRate=1.3x, aktual: ${humanVoice}`,
  );

  // Tanpa audio -> kembali ke durasi naskah asli
  const noAudio = computeEffectiveSceneDurationSec({
    fallbackDurationSec: 8,
    audioDurationSec: undefined,
    targetRate: 1.1,
  });
  assert(
    noAudio === 8,
    `Scene tanpa audio harus memakai durasi naskah 8d, aktual: ${noAudio}`,
  );
  assert(
    AUDIO_SCENE_BREATH_PADDING_SEC === 0.35,
    "Jeda napas default harus 0.35 detik",
  );
});

test("computeEffectiveSceneRanges dan computeRenderSceneBoundaries menghasilkan timeline preview & ekspor .webm yang identik", () => {
  const scenes = [
    { sceneNumber: 1, durationSeconds: 4 },
    { sceneNumber: 2, durationSeconds: 8 },
    { sceneNumber: 3, durationSeconds: 13 },
    { sceneNumber: 4, durationSeconds: 5 },
  ];

  const previewTimeline = computeEffectiveSceneRanges(scenes, {
    ttsRate: 1.1,
    sceneAudioMeta: {
      1: { durationSeconds: 5.5, bakedRate: 1.0 }, // 5.5/1.1 + 0.35 = 5.35 -> 5.4
      2: { durationSeconds: 9.9, bakedRate: 1.0 }, // 9.9/1.1 + 0.35 = 9.35 -> 9.4
      3: { durationSeconds: 6.0, bakedRate: 1.1 }, // 6.0/1.0 + 0.35 = 6.35 -> 6.4
      4: { durationSeconds: 4.5, bakedRate: 1.0, preserveNaturalRate: true }, // 4.5 + 0.35 = 4.85 -> 4.9
    },
  });

  const renderTimeline = computeRenderSceneBoundaries(scenes, {
    ttsRate: 1.1,
    sceneAudioDurations: {
      1: 5.5,
      2: 9.9,
      3: 6.0,
      4: 4.5,
    },
    sceneAudioRates: {
      1: 1.0,
      2: 1.0,
      3: 1.1,
      4: 1.0,
    },
    sceneAudioPlaybackRates: {
      4: 1.0,
    },
  });

  assert(
    previewTimeline.syncedSceneCount === 4,
    "Keempat scene harus ditandai tersinkron audio",
  );
  assert(
    previewTimeline.totalDurationSeconds === renderTimeline.totalDurationSeconds &&
      previewTimeline.totalDurationSeconds === 26.1,
    `Total durasi preview (${previewTimeline.totalDurationSeconds}) & render (${renderTimeline.totalDurationSeconds}) harus sama-sama 26.1d`,
  );

  for (let i = 0; i < scenes.length; i += 1) {
    const p = previewTimeline.ranges[i];
    const r = renderTimeline.boundaries[i];
    assert(
      p.startSecond === r.start &&
        p.endSecond === r.end &&
        p.durationSeconds === r.duration,
      `Boundary Scene ${i + 1} preview & render harus persis sama`,
    );
  }
});

test("resolveProjectSceneAudioMap menjaga konsistensi mesin & karakter suara (tidak mencampur gender atau cache karakter lama)", () => {
  const scenes = [
    { sceneNumber: 1 },
    { sceneNumber: 2 },
    { sceneNumber: 3 },
    { sceneNumber: 4 },
  ];

  const geminiStore = new GeminiTtsAudioCacheStore();
  const neuralStore = new NeuralAudioCacheStore();
  const elStore = new SceneAudioCacheStore();
  const humanStore = new HumanVoiceAudioStore();

  const dummyWav = new Blob([new Uint8Array(64)], { type: "audio/wav" });
  const dummyMp3 = new Blob([new Uint8Array(64)], { type: "audio/mpeg" });

  // Scene 1: Gemini Puck (Pria), Scene 2: Gemini Kore (Wanita - karakter lama!), Scene 3: Edge Gadis (Wanita - dari sesi lama), Scene 4: Edge Ardi (Pria - fallback dari Gemini Puck)
  geminiStore.setForScene({
    projectId: "proj-cons",
    sceneNumber: 1,
    voiceName: "Puck",
    tone: "energik",
    modelUsed: DEFAULT_GEMINI_TTS_MODEL,
    text: "Scene 1",
    blob: dummyWav,
    sampleRate: 24_000,
    durationSeconds: 4.2,
  });
  geminiStore.setForScene({
    projectId: "proj-cons",
    sceneNumber: 2,
    voiceName: "Kore",
    tone: "energik",
    modelUsed: DEFAULT_GEMINI_TTS_MODEL,
    text: "Scene 2",
    blob: dummyWav,
    sampleRate: 24_000,
    durationSeconds: 5.0,
  });
  neuralStore.setForScene({
    projectId: "proj-cons",
    sceneId: "scene_3",
    sceneNumber: 3,
    voice: "id-ID-GadisNeural",
    rate: 1.0,
    text: "Scene 3",
    blob: dummyMp3,
    durationSeconds: 4.8,
  });
  neuralStore.setForScene({
    projectId: "proj-cons",
    sceneId: "scene_4",
    sceneNumber: 4,
    voice: "id-ID-ArdiNeural",
    rate: 1.0,
    text: "Scene 4",
    blob: dummyMp3,
    durationSeconds: 5.1,
    fallbackFromGeminiVoice: "Puck",
  });

  // 1) Mode Gemini AI Voice dengan karakter Puck (Pria)
  const geminiRes = resolveProjectSceneAudioMap({
    scenes,
    activeVoiceEngine: "gemini_tts",
    activeGeminiVoice: "Puck",
    activeNeuralVoice: "id-ID-GadisNeural",
    activeElevenLabsVoice: ELEVENLABS_VOICE_PRESETS[0].voiceId,
    activeElevenLabsModel: DEFAULT_ELEVENLABS_MODEL,
    hasGeminiKey: true,
    hasElevenLabsKey: false,
    humanVoiceMap: humanStore.getProjectAudioMap("proj-cons"),
    geminiAudioMap: geminiStore.getProjectAudioMap("proj-cons"),
    neuralAudioMap: neuralStore.getProjectAudioMap("proj-cons"),
    elevenLabsAudioMap: elStore.getProjectAudioMap("proj-cons"),
  });

  assert(
    geminiRes.sceneAudioMap[1]?.origin === "gemini_tts" &&
      geminiRes.sceneAudioMap[1]?.durationSeconds === 4.2,
    "Scene 1 (Puck) harus masuk sceneAudioMap beserta durationSeconds",
  );
  assert(
    geminiRes.sceneAudioMap[2] === undefined,
    "Scene 2 (Kore - Wanita) TIDAK boleh tercampur saat karakter aktif Puck (Pria)",
  );
  assert(
    geminiRes.sceneAudioMap[3] === undefined,
    "Scene 3 (Edge Gadis - Wanita non-fallback) TIDAK boleh tercampur saat mode Gemini Puck (Pria)",
  );
  assert(
    geminiRes.sceneAudioMap[4]?.origin === "edge_neural" &&
      geminiRes.sceneAudioMap[4]?.isGeminiFallback === true,
    "Scene 4 (Edge Ardi - Pria hasil fallback Gemini Puck) boleh dipakai & ditandai isGeminiFallback",
  );
  assert(
    geminiRes.hasMixedGeminiFallback &&
      geminiRes.staleCharacterAudioCount === 1 &&
      geminiRes.recommendedEdgeVoice === "id-ID-ArdiNeural" &&
      geminiRes.activeGender === "pria",
    "Harus mendeteksi campuran fallback Gemini, 1 cache karakter lama, dan merekomendasikan id-ID-ArdiNeural (Pria)",
  );

  // 2) Saat user klik 'Samakan Semua Scene ke Edge Neural (Ardi)' -> mode edge_neural + id-ID-ArdiNeural
  const edgeRes = resolveProjectSceneAudioMap({
    scenes,
    activeVoiceEngine: "edge_neural",
    activeGeminiVoice: "Puck",
    activeNeuralVoice: "id-ID-ArdiNeural",
    activeElevenLabsVoice: ELEVENLABS_VOICE_PRESETS[0].voiceId,
    activeElevenLabsModel: DEFAULT_ELEVENLABS_MODEL,
    hasGeminiKey: true,
    hasElevenLabsKey: false,
    humanVoiceMap: humanStore.getProjectAudioMap("proj-cons"),
    geminiAudioMap: geminiStore.getProjectAudioMap("proj-cons"),
    neuralAudioMap: neuralStore.getProjectAudioMap("proj-cons"),
    elevenLabsAudioMap: elStore.getProjectAudioMap("proj-cons"),
  });

  assert(
    edgeRes.sceneAudioMap[1] === undefined &&
      edgeRes.sceneAudioMap[2] === undefined &&
      edgeRes.sceneAudioMap[3] === undefined &&
      edgeRes.sceneAudioMap[4]?.origin === "edge_neural",
    "Di mode Edge Neural (Ardi), hanya audio Edge Ardi yang masuk (Gadis & Gemini tidak bocor)",
  );
  assert(
    edgeRes.staleCharacterAudioCount === 1,
    "Audio Edge Gadis pada Scene 3 harus terhitung sebagai staleCharacterAudioCount=1",
  );

  // 3) Mode Web Speech hanya menyertakan rekaman/upload suara sendiri
  humanStore.setForScene({
    projectId: "proj-cons",
    sceneNumber: 2,
    source: "recording",
    fileName: "mic-scene-2.webm",
    blob: dummyMp3,
    durationSeconds: 3.4,
  });
  const webSpeechRes = resolveProjectSceneAudioMap({
    scenes,
    activeVoiceEngine: "web_speech",
    activeGeminiVoice: "Puck",
    activeNeuralVoice: "id-ID-ArdiNeural",
    activeElevenLabsVoice: ELEVENLABS_VOICE_PRESETS[0].voiceId,
    activeElevenLabsModel: DEFAULT_ELEVENLABS_MODEL,
    hasGeminiKey: true,
    hasElevenLabsKey: false,
    humanVoiceMap: humanStore.getProjectAudioMap("proj-cons"),
    geminiAudioMap: geminiStore.getProjectAudioMap("proj-cons"),
    neuralAudioMap: neuralStore.getProjectAudioMap("proj-cons"),
    elevenLabsAudioMap: elStore.getProjectAudioMap("proj-cons"),
  });
  assert(
    Object.keys(webSpeechRes.sceneAudioMap).length === 1 &&
      webSpeechRes.sceneAudioMap[2]?.origin === "human_recording",
    "Mode Web Speech tidak boleh mencampur cache Gemini/Edge dan hanya mempertahankan suara rekaman manusia",
  );

  geminiStore.clearAll();
  neuralStore.clearAll();
  elStore.clearAll();
  humanStore.clearAll();
});

test("pickPreferredIndonesianVoice menghormati preferensi gender saat memilih suara fallback Web Speech", () => {
  const mockVoices = [
    {
      name: "Microsoft Gadis Online (Natural) - Indonesian (Indonesia)",
      lang: "id-ID",
      voiceURI: "gadis",
      default: true,
      localService: false,
    },
    {
      name: "Microsoft Ardi Online (Natural) - Indonesian (Indonesia)",
      lang: "id-ID",
      voiceURI: "ardi",
      default: false,
      localService: false,
    },
  ] as unknown as SpeechSynthesisVoice[];

  const malePick = pickPreferredIndonesianVoice(mockVoices, "pria");
  const femalePick = pickPreferredIndonesianVoice(mockVoices, "wanita");

  assert(
    malePick?.voiceURI === "ardi",
    `Preferensi pria harus memilih Ardi, aktual: ${malePick?.voiceURI ?? "null"}`,
  );
  assert(
    femalePick?.voiceURI === "gadis",
    `Preferensi wanita harus memilih Gadis, aktual: ${femalePick?.voiceURI ?? "null"}`,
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
    `\nRingkasan verifikasi Audio Duration Sync & Voice Consistency: ${passed} lulus, ${failed} gagal.`,
  );
  if (failed > 0) {
    throw new Error(`${failed} pengujian gagal.`);
  }
}

await runAll();
