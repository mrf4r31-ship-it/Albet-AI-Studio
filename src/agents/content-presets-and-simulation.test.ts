import { EMPLOYEE_ROLES } from "./agent-types.ts";
import {
  BGM_PRESET_OPTIONS,
  FOLEY_SFX_OPTIONS,
  isValidBgmPresetId,
  isValidFoleySfxType,
} from "./cinematic-types.ts";
import {
  CONTENT_PRESETS,
  CONTENT_PRESET_CATEGORIES,
  getContentPresetById,
  isValidContentPresetId,
} from "./content-presets.ts";
import {
  buildTeamBriefingForPreset,
  getEmployeePresetDirective,
  getEmployeeSkillProfile,
} from "./employee-skills.ts";
import { TaskEventLog } from "./task-event-log.ts";
import { TaskOrchestrator } from "./task-orchestrator.ts";
import { TaskStore } from "./task-store.ts";
import {
  DEFAULT_OFFICE_3D_CAMERA,
  project3DPoint,
  simPercentToWorld,
} from "../features/office/office-3d-renderer.ts";
import {
  OFFICE_WAYPOINTS,
  createInitialOfficeSimulation,
  findOfficePath,
  stepOfficeSimulation,
  syncOfficeSimulationWithTasks,
  triggerTeamBriefing,
} from "../features/office/office-simulation.ts";
import { detectSceneIllustrationTheme } from "../features/office/scene-illustrations.ts";
import {
  buildTimedSubtitleWords,
  computeVoiceSyncedProgress,
  countIndonesianSyllables,
  detectSpeechBoundsFromSamples,
} from "../features/office/fx-organic.ts";
import {
  computeCameraMotionTransform,
  getSceneGradientPreset,
} from "../features/office/video-canvas-renderer.ts";
import { buildPexelsSearchQuery } from "./pexels-client.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message} (actual=${JSON.stringify(actual)}, expected=${JSON.stringify(expected)})`,
    );
  }
}

let passed = 0;
let failed = 0;

async function runCase(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

await runCase(
  "Seluruh 16 preset jenis konten (termasuk Stickman AI, Paper-Cutout & Stickman 3D) tersedia lengkap dengan konfigurasi Rp 0",
  () => {
    assertEqual(CONTENT_PRESETS.length, 16, "Harus ada tepat 16 preset konten");
    assertEqual(CONTENT_PRESET_CATEGORIES.length, 4, "Harus ada 4 kategori konten");

    for (const preset of CONTENT_PRESETS) {
      assertEqual(isValidContentPresetId(preset.id), true, `Preset ${preset.id} harus valid`);
      assert(preset.storyStructure.length >= 4, `Alur ${preset.id} minimal 4 tahap`);
      assert(preset.voiceEmotions.length >= 2, `Emosi suara ${preset.id} minimal 2`);
      assert(
        preset.recommendedTtsRate >= 0.85 && preset.recommendedTtsRate <= 1.2,
        `Tempo bicara ${preset.id} harus dalam rentang wajar`,
      );
      assert(preset.zeroCostWorkflow.length >= 2, `Workflow Rp 0 ${preset.id} wajib diisi`);
      assert(preset.exampleTopic.trim().length > 10, `Contoh topik ${preset.id} wajib terisi`);
    }

    const horor = getContentPresetById("horor_misteri");
    assertEqual(horor?.recommendedTtsRate, 0.9, "Tempo horor harus 0.9x");
    assertEqual(horor?.bgmPreset, "tense_minimal", "BGM horor harus tense_minimal");
  },
);

await runCase(
  "Seluruh 10 karyawan memiliki Skill Profile Rp 0 & arahan kontekstual per preset",
  () => {
    for (const role of EMPLOYEE_ROLES) {
      const profile = getEmployeeSkillProfile(role);
      assertEqual(profile.role, role, `Role ${role} harus cocok`);
      assert(profile.coreSkills.length >= 3, `Karyawan ${role} minimal punya 3 skill Rp 0`);
      assert(profile.collaborationPeers.length >= 2, `Karyawan ${role} minimal punya 2 rekan kolaborasi`);

      const directive = getEmployeePresetDirective(role, "animasi_edukasi");
      assert(directive.length > 20, `Arahan preset ${role} wajib informatif`);
    }

    const briefing = buildTeamBriefingForPreset("dongeng_anak");
    assertEqual(briefing.length, EMPLOYEE_ROLES.length, "Briefing harus mencakup seluruh 10 karyawan");
  },
);

await runCase(
  "TaskOrchestrator menerapkan preset konten MD ke mediaConfig, Scriptwriter, & Animator AI",
  async () => {
    const log = new TaskEventLog();
    const store = new TaskStore(log);
    const orchestrator = new TaskOrchestrator(store);

    const plan = orchestrator.createProductionPlan({
      topic: "Misteri Ketukan Pintu Jam 3 Pagi di Kamar Kos",
      durationSeconds: 60,
      tone: "storytelling",
      format: "voice",
      contentPresetId: "horor_misteri",
    });

    const initialArtifacts = orchestrator.getProjectArtifacts(plan.projectId);
    assertEqual(initialArtifacts?.mediaConfig?.aspectRatio, "9:16", "Rasio horor harus 9:16");
    assertEqual(initialArtifacts?.mediaConfig?.ttsRate, 0.9, "TTS rate horor harus 0.9x");
    assertEqual(
      initialArtifacts?.mediaConfig?.cinematic?.bgmPreset,
      "tense_minimal",
      "BGM horor harus tense_minimal",
    );

    // Jalankan Manager -> Scriptwriter (waiting_user)
    await orchestrator.runUntilPauseOrDone(plan.projectId);

    const afterScript = orchestrator.getProjectArtifacts(plan.projectId);
    assertEqual(afterScript?.plan?.contentPresetId, "horor_misteri", "Plan harus menyimpan preset");
    assertEqual(afterScript?.plan?.teamBriefing?.length, 11, "Plan harus menyimpan briefing 11 divisi");
    assertEqual(afterScript?.script?.contentPresetId, "horor_misteri", "Script harus menyimpan preset");
    assertEqual(afterScript?.script?.scenes[1]?.sfxTrigger, "heartbeat_thud", "SFX horor harus heartbeat_thud");

    const scriptTask = store
      .getAllTasks()
      .find((t) => t.projectId === plan.projectId && t.role === "scriptwriter");
    assert(scriptTask, "Task scriptwriter wajib ditemukan");

    orchestrator.approveTask(scriptTask.id, undefined, { stepDelayMs: 999999 });
    orchestrator.stopAutoRunner(plan.projectId);
    await orchestrator.runUntilPauseOrDone(plan.projectId);

    const finalArtifacts = orchestrator.getProjectArtifacts(plan.projectId);
    assertEqual(
      finalArtifacts?.animationPlan?.scenes[0]?.motionOverlay,
      "spotlight-glow",
      "Overlay horor harus spotlight-glow",
    );
    assertEqual(finalArtifacts?.qcReport?.passed, true, "QC harus lulus");
  },
);

await runCase(
  "Simulasi Kantor: pathfinding koridor, handoff otomatis antar karyawan, briefing Hub, & gerak langkah",
  async () => {
    const path = findOfficePath("researcher", "quality_control");
    assert(path.length >= 2, "Path harus melewati koridor, bukan lompatan kosong");

    const log = new TaskEventLog();
    const store = new TaskStore(log);
    const orchestrator = new TaskOrchestrator(store);
    const plan = orchestrator.createProductionPlan({
      topic: "3 Cara Cepat Fokus Kerja",
      durationSeconds: 30,
      tone: "energik",
      format: "voice",
      contentPresetId: "listicle",
    });

    let sim = createInitialOfficeSimulation(1000);
    // Catat state awal tasks
    sim = syncOfficeSimulationWithTasks(
      sim,
      store.getAllTasks(),
      store.getRoleSummaries(),
      "listicle",
      1100,
    );

    // Jalankan Manager sampai selesai -> harus memicu handoff Manager -> Scriptwriter
    await orchestrator.runNextStep(plan.projectId); // promote manager
    await orchestrator.runNextStep(plan.projectId); // start manager
    await orchestrator.runNextStep(plan.projectId); // complete manager

    sim = syncOfficeSimulationWithTasks(
      sim,
      store.getAllTasks(),
      store.getRoleSummaries(),
      "listicle",
      1500,
    );

    assertEqual(sim.agents.manager.activity, "walking_to_peer", "Manager harus berjalan ke rekan");
    assertEqual(sim.agents.manager.targetPeer, "scriptwriter", "Tujuan handoff harus scriptwriter");
    assert(sim.agents.manager.path.length > 0, "Manager harus punya jalur koridor");
    assert(
      sim.activeLinks.some((l) => l.fromRole === "manager" && l.toRole === "scriptwriter"),
      "Garis kolaborasi Manager -> Scriptwriter harus aktif",
    );

    const startX = sim.agents.manager.x;
    const startY = sim.agents.manager.y;

    // Majukan simulasi 10 frame -> posisi Manager harus benar-benar berpindah
    for (let step = 0; step < 10; step += 1) {
      sim = stepOfficeSimulation(sim, 0.1, 1600 + step * 100, {
        allowAmbientChat: false,
        activePresetId: "listicle",
      });
    }
    const movedDist = Math.hypot(
      sim.agents.manager.x - startX,
      sim.agents.manager.y - startY,
    );
    assert(movedDist > 2, `Manager harus bergerak menyusuri lantai (moved=${movedDist})`);

    // Uji tombol Briefing Tim di Holo Hub
    sim = triggerTeamBriefing(sim, "listicle", 3000);
    assertEqual(sim.agents.researcher.activity, "presenting_hub", "Peneliti harus menuju Holo Hub");
    assert(sim.agents.researcher.path.length > 0, "Peneliti harus punya jalur menuju Holo Hub");
    const lastPt = sim.agents.researcher.path[sim.agents.researcher.path.length - 1];
    assert(
      Math.hypot(
        lastPt.x - OFFICE_WAYPOINTS.central_hub.x,
        lastPt.y - OFFICE_WAYPOINTS.central_hub.y,
      ) < 16,
      "Tujuan akhir briefing harus berada di sekitar Holo Hub",
    );
  },
);

await runCase(
  "Kantor 3D Orbit Projection, 6 BGM, 9 SFX, 12 Ilustrasi Genre & Mastery Skill",
  () => {
    assert(BGM_PRESET_OPTIONS.length >= 7, "Minimal 6 BGM prosedural + none");
    assert(FOLEY_SFX_OPTIONS.length >= 10, "Minimal 9 Foley SFX prosedural + none");
    assertEqual(isValidBgmPresetId("playful_acoustic"), true, "BGM playful_acoustic valid");
    assertEqual(isValidBgmPresetId("epic_orchestral"), true, "BGM epic_orchestral valid");
    assertEqual(isValidFoleySfxType("sparkle_chime"), true, "SFX sparkle_chime valid");
    assertEqual(isValidFoleySfxType("heartbeat_thud"), true, "SFX heartbeat_thud valid");
    assertEqual(isValidFoleySfxType("news_sting"), true, "SFX news_sting valid");

    assertEqual(
      detectSceneIllustrationTheme({
        label: "Dongeng",
        narration: "Kisah kancil kecil dan jembatan pelangi",
        onScreenText: "Dongeng Anak",
        visualCue: "cerita rakyat",
      }),
      "storybook_magic",
      "Tema dongeng harus storybook_magic",
    );
    assertEqual(
      detectSceneIllustrationTheme({
        label: "Teror",
        narration: "Misteri ketukan pintu jam 3 pagi di kamar kos",
        onScreenText: "Horor",
        visualCue: "bayangan gelap",
      }),
      "horror_mystery",
      "Tema horor harus horror_mystery",
    );
    assertEqual(
      detectSceneIllustrationTheme({
        label: "Komparasi",
        narration: "Review perbandingan kelebihan vs kekurangan laptop",
        onScreenText: "A vs B",
        visualCue: "split screen",
      }),
      "compare_vs",
      "Tema komparasi harus compare_vs",
    );
    assertEqual(
      detectSceneIllustrationTheme({
        label: "Breaking",
        narration: "Berita headline update gadget minggu ini",
        onScreenText: "Tech Update",
        visualCue: "siaran",
      }),
      "news_broadcast",
      "Tema berita harus news_broadcast",
    );

    // Uji proyeksi 3D & rotasi orbit kamera
    const wPos = simPercentToWorld(OFFICE_WAYPOINTS.researcher.x, OFFICE_WAYPOINTS.researcher.y);
    const pIso = project3DPoint(wPos.wx, wPos.wy, 1.5, DEFAULT_OFFICE_3D_CAMERA, 960, 540);
    const pOrbited = project3DPoint(
      wPos.wx,
      wPos.wy,
      1.5,
      { ...DEFAULT_OFFICE_3D_CAMERA, yawRad: DEFAULT_OFFICE_3D_CAMERA.yawRad + 0.6 },
      960,
      540,
    );
    assert(
      Math.hypot(pIso.x - pOrbited.x, pIso.y - pOrbited.y) > 20,
      "Proyeksi 3D harus berubah signifikan saat kamera di-orbit",
    );

    for (const role of EMPLOYEE_ROLES) {
      const p = getEmployeeSkillProfile(role);
      assert(p.masteryRating >= 95, `Mastery ${role} harus >= 95%`);
      assert(p.qualityBenchmarks.length >= 2, `Quality benchmarks ${role} wajib terisi`);
    }
  },
);

await runCase(
  "Sinkronisasi Subtitle Suku Kata + Deteksi Speech Bounds PCM + Curved Camera Easing",
  () => {
    assert(
      countIndonesianSyllables("mengoptimalkan") > countIndonesianSyllables("di"),
      "Kata bersuku kata panjang harus berbobot lebih besar daripada kata pendek",
    );

    const words = buildTimedSubtitleWords("Di sini... konfigurasi selesai.");
    assertEqual(words.length, 4, "Harus ada 4 kata bertiming");
    const spanSini = words[1].endRatio - words[1].startRatio;
    const spanDi = words[0].endRatio - words[0].startRatio;
    assert(
      spanSini > spanDi * 1.8,
      "Kata dengan jeda elipsis (...) harus memiliki rentang waktu lebih panjang",
    );

    // Simulasikan audio 2.0 detik @ 1000Hz: 0.2s silence -> 1.4s speech -> 0.4s trailing silence
    const sampleRate = 1000;
    const samples = new Float32Array(2000);
    for (let i = 200; i < 1600; i += 1) {
      samples[i] = Math.sin(i * 0.25) * 0.45;
    }
    const bounds = detectSpeechBoundsFromSamples(samples, sampleRate);
    assert(
      bounds.speechStartSec >= 0.18 && bounds.speechStartSec <= 0.24,
      `speechStartSec harus mendekati 0.20s (got ${bounds.speechStartSec})`,
    );
    assert(
      bounds.speechEndSec >= 1.56 && bounds.speechEndSec <= 1.64,
      `speechEndSec harus mendekati 1.60s (got ${bounds.speechEndSec})`,
    );

    // Saat elapsed = 0.20s (awal bicara), progress = 0; saat 1.60s (akhir bicara sebelum jeda 0.4s), progress = 1
    assertEqual(computeVoiceSyncedProgress(0.18, 2.0, bounds), 0, "Sebelum bicara progress harus 0");
    assertEqual(computeVoiceSyncedProgress(1.65, 2.0, bounds), 1, "Setelah bicara selesai progress harus 1");
    const midProgress = computeVoiceSyncedProgress(0.9, 2.0, bounds);
    assert(midProgress > 0.45 && midProgress < 0.55, `Tengah bicara harus ~0.5 (got ${midProgress})`);

    // Curved camera motion dengan opening punch-in settle
    const camStart = computeCameraMotionTransform("ken-burns-in", 0, 0);
    const camSettle = computeCameraMotionTransform("ken-burns-in", 0.1, 0.5);
    assert(
      camStart.scale > 1.04 && camSettle.scale < camStart.scale + 0.02,
      "Kamera pembuka harus memiliki punch-in settle halus",
    );

    // Regression: B-Roll query harus terjemahkan ke Inggris & buang kata dekorasi UI ("warna", "cerah", "pop")
    const horrorQuery = buildPexelsSearchQuery(
      "Warna gelap kontras tinggi — Ketukan pintu kamar malam (dark corridor)",
      "Misteri Ketukan Pintu Jam 3 Pagi di Kamar Kos",
      { contentPresetId: "horor_misteri" },
    );
    assert(
      !horrorQuery.includes("warna") &&
        !horrorQuery.includes("ketukan") &&
        (horrorQuery.includes("dark") ||
          horrorQuery.includes("door") ||
          horrorQuery.includes("mysterious") ||
          horrorQuery.includes("night")),
      `Query horor harus berbahasa Inggris & relevan (got "${horrorQuery}")`,
    );

    const fairyQuery = buildPexelsSearchQuery(
      "Warna cerah hangat, tipografi bulat Pop Bounce",
      "Kisah Kancil Kecil dan Jembatan Pelangi",
      { contentPresetId: "dongeng_anak" },
    );
    assert(
      !fairyQuery.includes("warna") &&
        !fairyQuery.includes("cerah") &&
        (fairyQuery.includes("deer") ||
          fairyQuery.includes("forest") ||
          fairyQuery.includes("rainbow") ||
          fairyQuery.includes("magical")),
      `Query dongeng harus berbahasa Inggris & relevan (got "${fairyQuery}")`,
    );

    // Regression: Palet gradien dari content-presets.ts harus cocok persis (tidak jatuh ke fallback acak)
    assertEqual(getSceneGradientPreset(0, "sunset-ember").id, "sunset-ember", "Palet sunset-ember harus terdaftar");
    assertEqual(getSceneGradientPreset(0, "cyber-ocean").id, "cyber-ocean", "Palet cyber-ocean harus terdaftar");
    assertEqual(getSceneGradientPreset(0, "midnight-indigo").id, "midnight-indigo", "Palet midnight-indigo harus terdaftar");
  },
);

console.log(
  `\nRingkasan verifikasi Content Presets Rp 0 & Simulasi Kantor: ${passed} lulus, ${failed} gagal.`,
);

if (failed > 0) {
  throw new Error(`${failed} pengujian gagal.`);
}
