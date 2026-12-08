import {
  BANNED_AI_CLICHES,
  calculateHumanFeelScore,
  detectAiCliches,
  evaluateViralProductionChecklist,
  extractInfographicPoints,
  polishScenesAntiAi,
  resolveSceneFoleySfx,
  resolveSceneLayoutType,
  sanitizeAntiAiText,
  toSpokenTtsText,
} from "./anti-ai-rules.ts";
import {
  DEFAULT_CINEMATIC_CONFIG,
  isValidFoleySfxType,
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
import {
  SFX_REFERENCE_LINEAR_GAIN,
  computeJCutVoiceSchedule,
  computeSilenceDropWindows,
  planInteractiveSceneSfxCues,
  resolveMusicSwitchPresetForProgress,
  resolveProportionalSfxGain,
} from "../features/office/cinematic-audio-engine.ts";
import {
  buildTimedSubtitleWords,
  computeCameraImpactShake,
  computeHandheldDrift,
  computePatternInterruptScale,
  computeSpringOvershoot,
  generateProjectSrt,
  getActiveKineticSubtitleLine,
  getSubtitleAnchorYRatio,
  resolveSubtitleMaxWords,
} from "../features/office/fx-organic.ts";
import {
  computeNaturalBlinkAmount,
  computeOrganicSpeechMouthLevel,
  extractAudioLipSyncEnvelope,
  getMouthLevelAt,
  getPuppetAnchorPosition,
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

test("Standar Produksi Konten Viral: 8-poin QC Checklist, Micro-Shake, Pattern Interrupt, Silence Drop, & Music Switch (>45d)", () => {
  // 1. Deteksi basa-basi & transisi datar
  const flatCliches = detectAiCliches(
    "Halo guys kembali lagi bersama kami! Selanjutnya kita akan membahas rahasia ini. Jangan lupa like dan subscribe!",
  );
  assert(
    flatCliches.length >= 3,
    `Harus mendeteksi basa-basi pembuka, transisi datar, dan CTA generik (aktual: ${flatCliches.length})`,
  );

  // 2. Micro-Shake (0.15-0.25s) & Pattern Interrupt (>4.2s)
  const shakeActive = computeCameraImpactShake(0.08, true);
  const shakeEnded = computeCameraImpactShake(0.35, true);
  assert(
    (shakeActive.xRatio !== 0 || shakeActive.yRatio !== 0) &&
      shakeEnded.xRatio === 0 &&
      shakeEnded.yRatio === 0,
    "Micro-Shake harus aktif singkat (<0.22s) lalu mereda tepat ke 0",
  );

  const piShort = computePatternInterruptScale(2.0, 3.5);
  const piLong = computePatternInterruptScale(3.45, 8.0);
  assert(
    piShort === 1 && piLong > 1.01,
    `Pattern Interrupt harus menyuntikkan micro-zoom pada scene >4.2s (short=${piShort}, long=${piLong})`,
  );

  // 3. Silence Drop sebelum klimaks & Music Switch untuk video > 45 detik
  const drops = computeSilenceDropWindows(
    [
      { start: 0, end: 5, duration: 5 },
      { start: 5, end: 12, duration: 7 },
      { start: 12, end: 18, duration: 6 },
    ],
    true,
  );
  assert(
    drops.length === 1 && drops[0].startSec < 12 && drops[0].endSec >= 12,
    "Silence Drop harus tepat menjeda BGM ~0.85s sebelum scene klimaks",
  );

  const swShort = resolveMusicSwitchPresetForProgress("lofi_vinyl", 0.5, 30, true);
  const swMid = resolveMusicSwitchPresetForProgress("lofi_vinyl", 0.5, 60, true);
  const swEnd = resolveMusicSwitchPresetForProgress("tense_minimal", 0.85, 60, true);
  assert(
    swShort === "lofi_vinyl" && swMid === "tech_pulse" && swEnd === "cinematic_ambient",
    `Music Switch harus tetap untuk <=45s (${swShort}) dan berganti nuansa antar babak untuk >45s (${swMid} -> ${swEnd})`,
  );

  // 4. 8-poin Checklist QC Standar Viral lulus penuh pada produksi rapi
  const viralScenes = [
    {
      sceneNumber: 1,
      label: "Hook Pembuka",
      durationSeconds: 4,
      narration: "Jangan abaikan ketukan pintu jam tiga pagi ini...",
      onScreenText: "Jangan Tidur Jam 3!",
      visualCue: "Lorong kos gelap dengan pintu kayu (dark hallway door)",
      layoutType: "fullscreen" as const,
    },
    {
      sceneNumber: 2,
      label: "Konflik & Bukti",
      durationSeconds: 7,
      narration: "Namun itu baru awalnya... suara langkah pelan makin mendekati kamar.",
      onScreenText: "Langkah Makin Mendekat",
      visualCue: "Bayangan di bawah celah pintu (shadow under door)",
      layoutType: "notes_callout" as const,
    },
    {
      sceneNumber: 3,
      label: "Payoff & CTA",
      durationSeconds: 4,
      narration: "Sampai pagi tak ada jejak sama sekali. Pernah mengalami hal serupa? Tulis di komentar!",
      onScreenText: "Siapa di Balik Pintu?",
      visualCue: "Pintu terbuka ke koridor kosong (empty corridor morning)",
      layoutType: "fullscreen" as const,
    },
  ];
  const qcPass = evaluateViralProductionChecklist({
    scenes: viralScenes,
    readyAudioCount: 3,
    mediaConfig: {
      aspectRatio: "9:16",
      ttsRate: 0.95,
      ttsEnabled: true,
      showSubtitles: true,
      cinematic: normalizeCinematicConfig({
        ...DEFAULT_CINEMATIC_CONFIG,
        silenceDropEnabled: true,
        musicSwitchEnabled: true,
      }),
    },
  });
  assert(
    qcPass.allPassed && qcPass.passedCount === 8 && qcPass.totalCount === 8,
    `Produksi sesuai standar viral harus lulus 8/8 QC (aktual: ${qcPass.passedCount}/${qcPass.totalCount}, gagal: ${qcPass.checks
      .filter((c) => !c.passed)
      .map((c) => `${c.id}:${c.detail}`)
      .join(" | ")})`,
  );
});

test("SFX Interaktif momen naskah (-12 dB), Subtitle Zona Aman 3-4 kata, dan Avatar Floating + Kedipan Natural", () => {
  assert(
    isValidFoleySfxType("riser_impact"),
    "Tipe SFX riser_impact harus tervalidasi",
  );

  const defaultSfxGain = resolveProportionalSfxGain(0.55);
  const maxSfxGain = resolveProportionalSfxGain(1.0);
  assert(
    defaultSfxGain > 0.15 &&
      defaultSfxGain <= SFX_REFERENCE_LINEAR_GAIN * 1.1 &&
      maxSfxGain <= 0.28,
    `Volume SFX harus proporsional -12 dB di bawah narator (default=${defaultSfxGain}, max=${maxSfxGain})`,
  );

  const momentScenes = [
    {
      sceneNumber: 1,
      label: "Hook Pembuka",
      durationSeconds: 4,
      narration: "Stop scroll! Rahasia produktif ini jarang dibahas.",
      onScreenText: "Rahasia Produktif",
      visualCue: "Hook",
    },
    {
      sceneNumber: 2,
      label: "Penjelasan",
      durationSeconds: 5,
      narration: "Atur jadwal blok fokus selama dua puluh lima menit.",
      onScreenText: "Blok Fokus 25 Menit",
      visualCue: "Work",
    },
    {
      sceneNumber: 3,
      label: "Klimaks & Solusi",
      durationSeconds: 5,
      narration: "Hasilnya fokus langsung meningkat tanpa burnout.",
      onScreenText: "Fokus Meningkat",
      visualCue: "Climax",
    },
  ];
  const cues = planInteractiveSceneSfxCues({
    scenes: momentScenes,
    boundaries: [
      { sceneNumber: 1, start: 0, end: 4, duration: 4 },
      { sceneNumber: 2, start: 4, end: 9, duration: 5 },
      { sceneNumber: 3, start: 9, end: 14, duration: 5 },
    ],
    aspectRatio: "9:16",
    cinematic: normalizeCinematicConfig({
      ...DEFAULT_CINEMATIC_CONFIG,
      foleySfxEnabled: true,
    }),
  });

  assert(
    cues.some((c) => c.sceneIndex === 0 && c.type === "riser_impact" && c.reason === "hook_riser_impact"),
    "Scene 1 (Hook) harus memicu riser_impact",
  );
  assert(
    cues.some((c) => c.sceneIndex === 2 && c.type === "riser_impact" && c.reason === "climax_riser_impact"),
    "Scene klimaks harus memicu riser_impact",
  );
  assert(
    cues.some((c) => c.sceneIndex === 1 && c.type === "whoosh" && c.reason === "scene_transition_whoosh"),
    "Pergantian scene normal harus memicu whoosh lembut",
  );
  assert(
    cues.some((c) => c.type === "soft_pop" && (c.reason === "onscreen_text_pop" || c.reason === "keyword_pop")),
    "Kemunculan onScreenText atau kata kunci penting harus memicu soft_pop halus",
  );

  // Subtitle zona aman dan maksimal 3-4 kata per baris
  const y916 = getSubtitleAnchorYRatio(true);
  const y169 = getSubtitleAnchorYRatio(false);
  assert(
    y916 >= 0.62 && y916 <= 0.72 && Math.abs(y169 - 0.78) < 0.001,
    `Zona aman subtitle harus 62%-72% untuk 9:16 (got ${y916}) dan 78% untuk 16:9 (got ${y169})`,
  );
  const compactLine = getActiveKineticSubtitleLine(
    "Satu dua tiga empat lima enam tujuh delapan",
    0.5,
    3,
  );
  assert(
    compactLine !== null && compactLine.words.length <= 3,
    `Subtitle 9:16 harus dibatasi maksimal 3 kata per baris (aktual: ${compactLine?.words.length})`,
  );

  // Posisi avatar floating aman (tidak menabrak judul atas maupun subtitle tengah-bawah) & kedipan natural
  const portraitAnchor = getPuppetAnchorPosition(720, 1280, true);
  assert(
    portraitAnchor.cx < 720 * 0.3 &&
      portraitAnchor.cy > 1280 * 0.42 &&
      portraitAnchor.cy < 1280 * 0.62,
    `Avatar 9:16 harus berada di sudut floating aman (cx=${portraitAnchor.cx}, cy=${portraitAnchor.cy})`,
  );
  assert(
    computeNaturalBlinkAmount(1.0) === 0 &&
      computeNaturalBlinkAmount(3.325) > 0.8 &&
      computeNaturalBlinkAmount(15.1) > 0.6,
    "Kedipan avatar harus 0 saat mata terbuka, > 0.8 di puncak kedipan, dan mendukung variasi ritme double-blink alami",
  );
  // Verifikasi kurva bicara organik memiliki jeda napas (menutup halus, tidak stuck terbuka terus)
  const organicTalk = computeOrganicSpeechMouthLevel(0.45, true);
  const organicPause = computeOrganicSpeechMouthLevel(1.61, true);
  assert(
    organicTalk > 0.1 && organicPause < 0.08,
    `Ritme bicara organik harus terbuka saat bicara (${organicTalk}) dan menutup lembut di jeda frasa (${organicPause})`,
  );
  // Verifikasi interpolasi linear halus antar frame pada getMouthLevelAt
  const interpMid = getMouthLevelAt({ stepSec: 0.1, levels: [0, 1] }, 0.05);
  assert(
    Math.abs(interpMid - 0.5) < 0.01,
    `getMouthLevelAt harus menginterpolasi halus antar frame (aktual: ${interpMid})`,
  );

  // Verifikasi preset subtitle baru (dynamic_shorts & clean_longform), chunking 9:16 vs 16:9, & ekspor .srt bersih
  assert(
    resolveSubtitleMaxWords(true, "dynamic_shorts") <= 4 &&
      resolveSubtitleMaxWords(false, "clean_longform") >= 6,
    "Chunking harus <= 4 kata untuk 9:16 dynamic_shorts dan mendukung 5-8 kata/baris untuk 16:9 clean_longform",
  );
  assert(
    getSubtitleAnchorYRatio(true, "dynamic_shorts") <= 0.72,
    "Safe zone 9:16 wajib menghindari 20% area paling bawah layar",
  );
  const srtOut = generateProjectSrt(
    [
      {
        narration:
          "Gaji lima juta bisa cepat habis kalau tidak punya batas pengeluaran harian yang jelas.",
        startSec: 0,
        endSec: 5.5,
      },
    ],
    { isPortrait: false, style: "clean_longform" },
  );
  assert(
    /^1\n00:00:00,\d{3} --> 00:00:0\d,\d{3}\n/.test(srtOut) &&
      !srtOut.includes("{\\k") &&
      !srtOut.includes("<"),
    `Ekspor softsub .srt harus valid dan bebas tag ASS/HTML: ${srtOut}`,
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
