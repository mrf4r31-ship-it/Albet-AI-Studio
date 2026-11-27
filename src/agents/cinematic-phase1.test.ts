import {
  BANNED_AI_CLICHES,
  calculateHumanFeelScore,
  detectAiCliches,
  extractInfographicPoints,
  polishScenesAntiAi,
  resolveSceneFoleySfx,
  resolveSceneLayoutType,
  sanitizeAntiAiText,
  toSpokenTtsText,
} from "./anti-ai-rules.ts";
import {
  DEFAULT_CINEMATIC_CONFIG,
  normalizeCinematicConfig,
} from "./cinematic-types.ts";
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
import { computeJCutVoiceSchedule } from "../features/office/cinematic-audio-engine.ts";
import {
  buildTimedSubtitleWords,
  computeHandheldDrift,
  computeSpringOvershoot,
  getActiveKineticSubtitleLine,
} from "../features/office/fx-organic.ts";
import {
  extractAudioLipSyncEnvelope,
  getMouthLevelAt,
} from "../features/office/puppet-engine.ts";
import {
  computeSyncedInfographicStep,
  detectSceneIllustrationTheme,
} from "../features/office/scene-illustrations.ts";
import {
  buildAntiAiThumbnailSpecFromTopic,
  buildThumbnailVariations,
} from "../features/office/thumbnail-engine.ts";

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

test("Anti-AI Rules mendeteksi dan menghapus klise AI Indonesia serta memoles gaya lisan TTS", () => {
  assert(
    BANNED_AI_CLICHES.length >= 25,
    `Minimal 25 klise AI terdaftar, aktual: ${BANNED_AI_CLICHES.length}`,
  );

  const robotic =
    "Di era digital saat ini, tidak dapat dipungkiri bahwa AI membantu workflow Wi-Fi dan VPN.";
  const found = detectAiCliches(robotic);
  assert(
    found.length >= 2,
    `Harus mendeteksi minimal 2 klise AI, aktual: ${found.join(", ")}`,
  );

  const cleaned = sanitizeAntiAiText(robotic);
  assert(
    cleaned.changed &&
      !cleaned.sanitized.toLowerCase().includes("di era digital saat ini") &&
      !cleaned.sanitized.toLowerCase().includes("tidak dapat dipungkiri"),
    `Klise harus terganti dengan bahasa natural: "${cleaned.sanitized}"`,
  );

  const spoken = toSpokenTtsText(robotic, "curious");
  assert(
    spoken.includes("A I") &&
      spoken.includes("Waifai") &&
      spoken.includes("V P N") &&
      spoken.endsWith("?"),
    `Versi lisan TTS harus ramah pelafalan: "${spoken}"`,
  );

  const polished = polishScenesAntiAi([
    {
      sceneNumber: 1,
      label: "Hook",
      durationSeconds: 4,
      narration: "Tanpa berlama-lama lagi, mari kita simak bersama rahasianya!",
      onScreenText: "Rahasia Fokus",
      visualCue: "Close-up",
    },
  ]);
  assert(
    polished.totalClichesFixed === 2 &&
      polished.affectedSceneNumbers.join(",") === "1",
    "polishScenesAntiAi harus menghitung dan memperbaiki klise pada scene terkait",
  );
});

test("extractInfographicPoints, resolveSceneLayoutType, dan resolveSceneFoleySfx memilih layout & SFX kontekstual", () => {
  const scenes = [
    {
      sceneNumber: 1,
      label: "Hook Pembuka",
      durationSeconds: 4,
      narration: "Stop begadang sekarang juga!",
      onScreenText: "STOP BEGADANG!",
      visualCue: "Hook",
    },
    {
      sceneNumber: 2,
      label: "Masalah & Kesalahan Umum",
      durationSeconds: 7,
      narration: "Banyak orang lupa istirahat sehingga fokus bocor.",
      onScreenText: "Kesalahan Fatal",
      visualCue: "Problem",
    },
    {
      sceneNumber: 3,
      label: "3 Langkah Inti",
      durationSeconds: 10,
      narration:
        "Terapkan pola ini: tentukan target jelas, eksekusi 25 menit, lalu evaluasi cepat.",
      onScreenText: "3 Langkah Fokus",
      visualCue: "Steps",
    },
    {
      sceneNumber: 4,
      label: "CTA Penutup",
      durationSeconds: 5,
      narration: "Simpan panduan ini dan coba hari ini.",
      onScreenText: "Mulai Hari Ini",
      visualCue: "CTA",
    },
  ];

  const points = extractInfographicPoints(scenes[2]);
  assert(
    points.length === 3,
    `Harus mengekstrak 3 poin infografis, aktual: ${JSON.stringify(points)}`,
  );
  assert(
    resolveSceneLayoutType(scenes[0], 0, 4, "9:16") === "fullscreen" &&
      resolveSceneLayoutType(scenes[1], 1, 4, "9:16") === "notes_callout" &&
      resolveSceneLayoutType(scenes[2], 2, 4, "9:16") === "infographic_slide",
    "Layout otomatis harus memetakan Hook->fullscreen, Masalah->notes_callout, Langkah->infographic_slide",
  );
  assert(
    resolveSceneFoleySfx(scenes[0], 0, 4, "9:16") === "sub_drop" &&
      resolveSceneFoleySfx(scenes[1], 1, 4, "9:16") === "marker_scribble" &&
      resolveSceneFoleySfx(scenes[2], 2, 4, "9:16") === "soft_pop" &&
      resolveSceneFoleySfx(scenes[3], 3, 4, "9:16") === "tape_stop",
    "SFX otomatis harus memetakan sub_drop, marker_scribble, soft_pop, dan tape_stop secara kontekstual",
  );
});

test("Human-Feel Meter memberi skor tinggi saat audio/FX sinematik aktif & bebas klise, dan turun saat ada klise AI", () => {
  const cleanScenes = [
    {
      sceneNumber: 1,
      label: "Hook",
      durationSeconds: 4,
      narration: "Stop dulu! Pernah merasa fokus hilang dalam 5 menit?",
      onScreenText: "STOP FOKUS BOCOR!",
      visualCue: "Hook",
    },
    {
      sceneNumber: 2,
      label: "3 Langkah Solusi",
      durationSeconds: 9,
      narration: "Coba tiga langkah: matikan notifikasi, pasang timer, lalu review hasil.",
      onScreenText: "3 Langkah Fokus",
      visualCue: "Infographic",
    },
  ];

  const highScore = calculateHumanFeelScore({
    scenes: cleanScenes,
    readyAudioCount: 2,
    mediaConfig: {
      aspectRatio: "9:16",
      ttsRate: 1.0,
      ttsEnabled: true,
      showSubtitles: true,
      cinematic: { ...DEFAULT_CINEMATIC_CONFIG },
    },
  });

  const roboticScenes = cleanScenes.map((s, idx) =>
    idx === 0
      ? {
          ...s,
          narration:
            "Di era digital saat ini, selamat datang kembali di channel kami, tidak dapat dipungkiri hal ini sangat penting untuk diperhatikan.",
        }
      : s,
  );
  const lowScore = calculateHumanFeelScore({
    scenes: roboticScenes,
    readyAudioCount: 0,
    mediaConfig: {
      aspectRatio: "9:16",
      ttsRate: 1.0,
      ttsEnabled: true,
      showSubtitles: true,
      cinematic: normalizeCinematicConfig({
        studioVoiceEq: false,
        foleySfxEnabled: false,
        bgmPreset: "none",
        handheldStrength: 0,
        filmGrainStrength: 0,
        subtitleStyle: "classic_pill",
      }),
    },
  });

  assert(
    highScore.score >= 90 && highScore.grade === "S" && highScore.clicheCount === 0,
    `Konfigurasi penuh bebas klise harus mencapai Grade S (>=90), aktual: ${highScore.score} (${highScore.grade})`,
  );
  assert(
    lowScore.score < 55 && lowScore.clicheCount >= 3,
    `Naskah klise tanpa FX harus mendapat skor rendah (<55), aktual: ${lowScore.score} (klise=${lowScore.clicheCount})`,
  );
});

test("FX Organik (Handheld Drift, Spring Overshoot, Kinetic Subtitle Word-by-Word) dan J-Cut Voice Schedule akurat", () => {
  const zeroDrift = computeHandheldDrift(1.5, 0);
  const activeDrift = computeHandheldDrift(1.5, 0.65);
  assert(
    zeroDrift.xRatio === 0 &&
      zeroDrift.yRatio === 0 &&
      (activeDrift.xRatio !== 0 || activeDrift.yRatio !== 0),
    "Handheld drift harus 0 saat strength=0 dan bergerak organik saat strength>0",
  );

  const springStart = computeSpringOvershoot(0);
  const springMid = computeSpringOvershoot(0.45);
  const springEnd = computeSpringOvershoot(1);
  assert(
    springStart === 0 && springMid > 0.95 && springEnd === 1,
    `Spring overshoot harus mulai dari 0, melenting di tengah (${springMid}), dan menetap di 1`,
  );

  const words = buildTimedSubtitleWords("Stop! Ini rahasia fokus 10x lebih cepat.");
  assert(
    words[0]?.highlight === "danger" &&
      words.some((w) => w.text.toLowerCase().startsWith("rahasia") && w.highlight === "accent"),
    "Kata bahaya ('Stop!') dan kata aksen ('rahasia') harus terklasifikasi otomatis",
  );

  const lineEarly = getActiveKineticSubtitleLine(
    "Stop! Ini rahasia fokus 10x lebih cepat.",
    0.05,
    5,
  );
  const lineLate = getActiveKineticSubtitleLine(
    "Stop! Ini rahasia fokus 10x lebih cepat.",
    0.92,
    5,
  );
  assert(
    lineEarly !== null &&
      lineEarly.activeWordIndex === 0 &&
      lineLate !== null &&
      lineLate.activeWordIndex === lineLate.words.length - 1,
    "Indeks kata aktif Kinetic Subtitle harus bergerak presisi dari awal hingga akhir scene",
  );

  // J-Cut 180ms: Scene 1 selesai bicara di 4.0s pada boundary 4.4s -> Scene 2 boleh masuk di 4.22s (0.18s sebelum cut 4.4s) tanpa menabrak Scene 1!
  const jCut = computeJCutVoiceSchedule(
    [
      { start: 0, end: 4.4, duration: 4.4 },
      { start: 4.4, end: 9.8, duration: 5.4 },
    ],
    new Map([
      [0, 4.0],
      [1, 5.0],
    ]),
    180,
  );
  const s1 = jCut.get(0);
  const s2 = jCut.get(1);
  assert(
    s1 !== undefined &&
      s2 !== undefined &&
      s1.startSec === 0 &&
      s2.startSec < 4.4 &&
      s2.startSec >= s1.speechEndSec + 0.08,
    `J-Cut harus memajukan Scene 2 sebelum 4.4s tanpa menabrak akhir ucapan Scene 1 (${s1?.speechEndSec}s -> ${s2?.startSec}s)`,
  );
});

test("Persistensi konfigurasi Cinematic FX & layoutType/sfxTrigger per scene bertahan setelah reload localStorage", async () => {
  const storage = createMemoryStorage();
  const log1 = new TaskEventLog();
  const store1 = new TaskStore(log1);
  const orch1 = new TaskOrchestrator(store1, deterministicCoreWorkerAdapter);

  const plan = orch1.createProductionPlan({
    topic: "Strategi Konten Sinematik",
    durationSeconds: 30,
    tone: "energik",
    format: "voice",
  });
  await orch1.runUntilPauseOrDone(plan.projectId);

  const script = orch1.getProjectArtifacts(plan.projectId)!.script!;
  orch1.updateProjectScriptScenes(
    plan.projectId,
    script.scenes.map((scene, idx) =>
      idx === 1
        ? {
            ...scene,
            layoutType: "infographic_slide",
            slidePoints: ["Poin pertama cepat", "Poin kedua tajam"],
            sfxTrigger: "marker_scribble",
          }
        : scene,
    ),
    {
      mediaConfig: {
        aspectRatio: "9:16",
        ttsRate: 1.0,
        ttsEnabled: true,
        showSubtitles: true,
        cinematic: normalizeCinematicConfig({
          colorGrade: "cyber_neon",
          subtitleStyle: "kinetic_glow",
          bgmPreset: "tech_pulse",
          studioVoiceEq: true,
          foleySfxEnabled: true,
          bgmAutoDucking: true,
          jCutOverlapMs: 180,
        }),
      },
    },
  );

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
  assert(rehydrated.restored, "Snapshot studio harus berhasil direhidrasi");

  const restored = orch2.getProjectArtifacts(plan.projectId);
  assert(
    restored?.mediaConfig?.cinematic?.colorGrade === "cyber_neon" &&
      restored?.mediaConfig?.cinematic?.subtitleStyle === "kinetic_glow" &&
      restored?.mediaConfig?.cinematic?.bgmPreset === "tech_pulse",
    "Konfigurasi CinematicProductionConfig harus bertahan setelah reload",
  );
  const restoredScene2 = restored?.script?.scenes[1];
  assert(
    restoredScene2?.layoutType === "infographic_slide" &&
      restoredScene2?.sfxTrigger === "marker_scribble" &&
      restoredScene2?.slidePoints?.length === 2,
    "layoutType, sfxTrigger, dan slidePoints per scene harus bertahan setelah reload",
  );

  orch1.dispose();
  orch2.dispose();
});

test("Ilustrasi kontekstual, sinkronisasi poin infografis, 2D Puppet Lip-Sync envelope, dan Anti-AI Thumbnail Spec bekerja presisi", () => {
  assert(
    detectSceneIllustrationTheme({
      label: "Solusi",
      narration: "Aktifkan VPN dan data seluler agar privasi aman dari Wi-Fi publik.",
      onScreenText: "Gunakan VPN Resmi!",
      visualCue: "Shield",
    }) === "security_shield",
    "Topik VPN/Wi-Fi harus memilih tema ilustrasi security_shield",
  );
  assert(
    detectSceneIllustrationTheme({
      label: "Pertumbuhan",
      narration: "Strategi retensi menaikkan profit dan views 3x.",
      onScreenText: "Grafik Naik",
      visualCue: "Chart",
    }) === "growth_chart",
    "Topik retensi/profit harus memilih tema growth_chart",
  );

  // Sinkronisasi poin infografis terhadap progres penjelasan (sceneProgress)
  const early = computeSyncedInfographicStep(3, 0.1);
  const mid = computeSyncedInfographicStep(3, 0.45);
  const late = computeSyncedInfographicStep(3, 0.8);
  assert(
    early.activeIndex === 0 &&
      early.getPointReveal(2) === 0 &&
      mid.activeIndex === 1 &&
      late.activeIndex === 2 &&
      late.getPointReveal(2) > 0.5,
    "Poin infografis harus muncul & menyorot bertahap mengikuti progres penjelasan (0 -> 1 -> 2)",
  );

  // 2D Puppet Lip-Sync RMS envelope (0.5s diam lalu 0.5s suara keras)
  const sampleRate = 16_000;
  const pcm = new Float32Array(sampleRate);
  for (let i = sampleRate / 2; i < sampleRate; i += 1) {
    pcm[i] = Math.sin(i * 0.08) * 0.45;
  }
  const fakeBuffer = {
    sampleRate,
    getChannelData: () => pcm,
  } as unknown as AudioBuffer;
  const env = extractAudioLipSyncEnvelope(fakeBuffer, 1 / 30);
  const silentMouth = getMouthLevelAt(env, 0.2);
  const talkingMouth = getMouthLevelAt(env, 0.75);
  assert(
    silentMouth === 0 && talkingMouth > 0.5,
    `Mulut 2D Puppet harus tertutup saat diam (${silentMouth}) dan terbuka sinkron saat berbicara (${talkingMouth})`,
  );

  // Anti-AI Thumbnail Spec & 3 Variasi A/B
  const spec = buildAntiAiThumbnailSpecFromTopic(
    "Bahaya Wi-Fi Publik untuk Data Bank Anda",
    "16:9",
  );
  const vars = buildThumbnailVariations(spec);
  assert(
    spec.headlineTop.length > 0 &&
      spec.headlineAccent.length > 0 &&
      vars.length === 3 &&
      vars[0].archetype === "editorial_cutout" &&
      vars[1].archetype === "depth_text_behind" &&
      vars[2].archetype === "split_vs",
    "Thumbnail Lab harus menghasilkan spec 2-4 kata & 3 variasi archetype A/B",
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
    `\nRingkasan verifikasi Fase 1 (Cinematic Audio + Organic FX + Anti-AI): ${passed} lulus, ${failed} gagal.`,
  );
  if (failed > 0) {
    throw new Error(`${failed} pengujian gagal.`);
  }
}

await runAll();
