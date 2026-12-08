import {
  buildMoodMotionGraphicsSpec,
  classifySceneMood,
  resolveMoodDirectedMotion,
} from "./mood-director.ts";
import {
  buildDeterministicAnimationPlans,
  resolveSceneAnimation,
} from "./workers/animator.worker.ts";
import type { ScriptScene } from "./workers/scriptwriter.worker.ts";
import { computeCameraMotionTransform } from "../features/office/video-canvas-renderer.ts";

let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function runCase(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(" ", error instanceof Error ? error.message : error);
  }
}

runCase("Klasifikasi otomatis 4 kategori scene_mood dan energy_level secara kontekstual", () => {
  const hook = classifySceneMood(
    {
      sceneNumber: 1,
      label: "Hook Pembuka",
      narration: "Awas! Jebakan gaji bocor ini diam-diam bikin 80% pekerja bangkrut di akhir bulan!",
      onScreenText: "Bahaya Gaji Bocor!",
    },
    0,
    4,
  );
  assert(
    hook.scene_mood === "hook_shock" && hook.energy_level === "high",
    `Scene 1 harus hook_shock + high, aktual: ${hook.scene_mood}/${hook.energy_level}`,
  );

  const insight = classifySceneMood(
    {
      sceneNumber: 2,
      label: "Data & Perbandingan",
      narration: "Berdasarkan data riset, 72% pengeluaran kecil di bawah 30 ribu menumpuk lewat 3 langkah sederhana.",
      onScreenText: "72% Pengeluaran Kecil",
    },
    1,
    4,
  );
  assert(
    insight.scene_mood === "insight_data" && insight.energy_level === "medium",
    `Scene data harus insight_data + medium, aktual: ${insight.scene_mood}/${insight.energy_level}`,
  );

  const story = classifySceneMood(
    {
      sceneNumber: 3,
      label: "Refleksi & Analogi",
      narration: "Bayangkan malam yang sunyi saat kamu merenung sendiri tentang perjalanan hidup dan perasaan lelah ini.",
      onScreenText: "Momen Refleksi Tenang",
    },
    2,
    4,
    { tone: "storytelling" },
  );
  assert(
    story.scene_mood === "story_emotional" && story.energy_level === "low",
    `Scene refleksi harus story_emotional + low, aktual: ${story.scene_mood}/${story.energy_level}`,
  );

  const solution = classifySceneMood(
    {
      sceneNumber: 4,
      label: "Solusi & CTA Penutup",
      narration: "Solusi dan trik jitu ini terbukti berhasil! Mulai sekarang, simpan dan terapkan rencana aksi hari ini.",
      onScreenText: "Mulai Terapkan Sekarang",
    },
    3,
    4,
  );
  assert(
    solution.scene_mood === "solution_action" &&
      (solution.energy_level === "medium" || solution.energy_level === "high"),
    `Scene solusi/CTA harus solution_action + medium/high, aktual: ${solution.scene_mood}/${solution.energy_level}`,
  );
});

runCase("Pemetaan animasi, transisi, durasi, warna aksen, dan motion graphics sesuai spesifikasi 4 mood", () => {
  const hookPlan = resolveMoodDirectedMotion({
    scene: {
      sceneNumber: 1,
      label: "Hook",
      narration: "Stop lakukan kesalahan fatal ini sekarang juga!",
      onScreenText: "Kesalahan Fatal!",
      scene_mood: "hook_shock",
    },
    sceneIndex: 0,
    totalScenes: 4,
  });
  assert(
    (hookPlan.transitionOut === "zoom_punch" || hookPlan.transitionOut === "micro_glitch") &&
      hookPlan.transitionDurationSec === 0.2 &&
      hookPlan.moodGraphics.accentIcon === "warning_exclamation" &&
      hookPlan.moodGraphics.cameraShake === true,
    `Hook shock mapping tidak sesuai: ${JSON.stringify(hookPlan)}`,
  );

  const insightPlan = resolveMoodDirectedMotion({
    scene: {
      sceneNumber: 2,
      label: "Analisis Data",
      narration: "Angka 85% ini membuktikan perbandingan metode baru jauh lebih efektif.",
      onScreenText: "85% Lebih Efektif",
      scene_mood: "insight_data",
    },
    sceneIndex: 1,
    totalScenes: 4,
  });
  assert(
    (insightPlan.transitionOut === "whip_pan" ||
      insightPlan.transitionOut === "diagonal_wipe" ||
      insightPlan.transitionOut === "whip_pan_right") &&
      insightPlan.transitionDurationSec === 0.35 &&
      insightPlan.moodGraphics.calloutStyle === "keyword_callout_card" &&
      insightPlan.moodGraphics.animatedUnderline === true &&
      insightPlan.moodGraphics.calloutText.includes("85%"),
    `Insight data mapping tidak sesuai: ${JSON.stringify(insightPlan)}`,
  );

  const storyPlan = resolveMoodDirectedMotion({
    scene: {
      sceneNumber: 3,
      label: "Cerita",
      narration: "Bayangkan suasana tenang di balik perjalanan panjang itu.",
      onScreenText: "Refleksi Mendalam",
      scene_mood: "story_emotional",
    },
    sceneIndex: 2,
    totalScenes: 4,
  });
  assert(
    (storyPlan.transitionOut === "light_flash" || storyPlan.transitionOut === "crossfade") &&
      storyPlan.transitionDurationSec === 0.6 &&
      storyPlan.cameraMotion === "slow-ken-burns" &&
      storyPlan.moodGraphics.calloutStyle === "ambient_motion_layer" &&
      storyPlan.moodGraphics.avoidSuddenPopup === true &&
      storyPlan.moodGraphics.ambientParticles === true,
    `Story emotional mapping tidak sesuai: ${JSON.stringify(storyPlan)}`,
  );

  const solutionPlan = resolveMoodDirectedMotion({
    scene: {
      sceneNumber: 4,
      label: "Solusi",
      narration: "Terapkan trik jitu ini dan lihat pencapaian nyata minggu ini.",
      onScreenText: "Trik Jitu Terbukti",
      scene_mood: "solution_action",
    },
    sceneIndex: 2,
    totalScenes: 5,
  });
  assert(
    (solutionPlan.transitionOut === "diagonal_wipe" || solutionPlan.transitionOut === "slide_up") &&
      solutionPlan.moodGraphics.accentIcon === "check_arrow_up" &&
      solutionPlan.moodGraphics.highlighterMark === true,
    `Solution action mapping tidak sesuai: ${JSON.stringify(solutionPlan)}`,
  );
});

runCase("Aturan Pacing Engine anti-repetisi & kurva dinamika video (Scene 1 high, penutup elegan)", () => {
  const repeatedMoodScenes: ScriptScene[] = [
    {
      sceneNumber: 1,
      label: "Hook",
      durationSeconds: 4,
      narration: "Awas bahaya besar ini!",
      onScreenText: "Bahaya Besar",
      visualCue: "shocked person desk",
      scene_mood: "hook_shock",
    },
    {
      sceneNumber: 2,
      label: "Data 1",
      durationSeconds: 5,
      narration: "Data pertama menunjukkan 40% peningkatan.",
      onScreenText: "40% Naik",
      visualCue: "person reviewing notes",
      scene_mood: "insight_data",
    },
    {
      sceneNumber: 3,
      label: "Data 2",
      durationSeconds: 5,
      narration: "Data kedua menunjukkan perbandingan 3 langkah.",
      onScreenText: "3 Langkah Inti",
      visualCue: "notebook desk lamp",
      scene_mood: "insight_data",
    },
    {
      sceneNumber: 4,
      label: "Data 3",
      durationSeconds: 5,
      narration: "Data ketiga mengulas metrik 90% sukses.",
      onScreenText: "90% Sukses",
      visualCue: "laptop workspace",
      scene_mood: "insight_data",
    },
    {
      sceneNumber: 5,
      label: "Penutup",
      durationSeconds: 5,
      narration: "Mulai terapkan hari ini dan simpan panduan ini.",
      onScreenText: "Mulai Hari Ini",
      visualCue: "smiling person window",
      scene_mood: "solution_action",
    },
  ];

  const plans = buildDeterministicAnimationPlans(repeatedMoodScenes, {
    tone: "edukatif",
    format: "voice",
  });

  assert(
    plans[0].energy_level === "high",
    `Scene 1 harus selalu berenergi tinggi, aktual: ${plans[0].energy_level}`,
  );
  for (let i = 1; i < plans.length; i += 1) {
    assert(
      plans[i].transitionOut !== plans[i - 1].transitionOut,
      `Anti-repetisi gagal di Scene ${i + 1}: transisi sama (${plans[i].transitionOut}) dengan Scene ${i}`,
    );
  }
  const last = plans[plans.length - 1];
  assert(
    (last.transitionOut === "crossfade" || last.transitionOut === "light_flash") &&
      (last.cameraMotion === "ken-burns-out" || last.cameraMotion === "slow-ken-burns"),
    `Scene penutup harus elegan & tuntas, aktual: ${last.transitionOut} / ${last.cameraMotion}`,
  );
});

runCase("Override manual scene_mood di UI langsung menyelaraskan transisi, durasi, dan motion graphics", () => {
  const baseScene: ScriptScene = {
    sceneNumber: 2,
    label: "Bagian 2",
    durationSeconds: 6,
    narration: "Data ini menunjukkan 50% penghematan waktu.",
    onScreenText: "50% Hemat Waktu",
    visualCue: "person working desk",
    scene_mood: "story_emotional",
  };
  const resolved = resolveSceneAnimation(baseScene, 1, 4, {
    tone: "edukatif",
  });
  assert(
    resolved.scene_mood === "story_emotional" &&
      resolved.transitionDurationSec === 0.6 &&
      resolved.moodGraphics.calloutStyle === "ambient_motion_layer",
    `Override manual ke story_emotional harus langsung mengubah profil animasi, aktual: ${resolved.scene_mood}/${resolved.transitionDurationSec}`,
  );

  // Pastikan gerak kamera baru berjalan mulus tanpa NaN
  const fastCam = computeCameraMotionTransform("fast-zoom-shake", 0.25, 0.3);
  const slowCam = computeCameraMotionTransform("slow-ken-burns", 0.5, 2.5);
  assert(
    Number.isFinite(fastCam.scale) &&
      fastCam.scale > 1.04 &&
      Number.isFinite(slowCam.scale) &&
      slowCam.scale > 1.02 &&
      slowCam.scale < 1.08,
    "computeCameraMotionTransform harus valid untuk fast-zoom-shake & slow-ken-burns",
  );

  const emptyStorySpec = buildMoodMotionGraphicsSpec(baseScene, "story_emotional", "low");
  assert(
    emptyStorySpec.calloutText === "" && emptyStorySpec.avoidSuddenPopup === true,
    "story_emotional dilarang memunculkan pop-up card mendadak",
  );
});

console.log(
  `\nRingkasan verifikasi Context-Aware Mood Director: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} pengujian mood-director gagal.`);
}
