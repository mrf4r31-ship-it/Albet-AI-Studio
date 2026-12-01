import {
  isValidEditingStylePreset,
  isValidFoleySfxType,
  isValidSubtitleStylePreset,
  isValidVisualStyleMode,
} from "./cinematic-types.ts";
import { getContentPresetById } from "./content-presets.ts";
import { buildScriptPrompt } from "./gemini-client.ts";
import { REFERENCE_STYLE_PRESETS } from "./reference-style-dna.ts";
import { TaskOrchestrator } from "./task-orchestrator.ts";
import { TaskStore } from "./task-store.ts";
import { parseVoiceDirectionCues } from "./voice-emotion.ts";
import {
  resolveLowPolyStageKind,
  resolvePaperCutoutSceneKind,
} from "../features/office/procedural-explainer-renderer.ts";

let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message} (actual=${String(actual)}, expected=${String(expected)})`,
    );
  }
}

async function runCase(
  name: string,
  fn: () => void | Promise<void>,
): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(error instanceof Error ? error.stack : String(error));
  }
}

await runCase(
  "Tipe visual, editing, subtitle 1-kata pop, dan SFX paper_tear valid di cinematic-types",
  () => {
    assertEqual(isValidVisualStyleMode("paper_cutout"), true, "paper_cutout harus valid");
    assertEqual(
      isValidVisualStyleMode("stickman_3d_lowpoly"),
      true,
      "stickman_3d_lowpoly harus valid",
    );
    assertEqual(
      isValidEditingStylePreset("paper_cutout_gegara"),
      true,
      "paper_cutout_gegara harus valid",
    );
    assertEqual(
      isValidEditingStylePreset("stickman_pop_3d"),
      true,
      "stickman_pop_3d harus valid",
    );
    assertEqual(
      isValidSubtitleStylePreset("word_pop_outline"),
      true,
      "word_pop_outline harus valid",
    );
    assertEqual(isValidFoleySfxType("paper_tear"), true, "paper_tear harus valid");

    assert(
      Boolean(REFERENCE_STYLE_PRESETS.find((r) => r.id === "paper_cutout_gegara")),
      "Preset DNA paper_cutout_gegara harus tersedia",
    );
    assert(
      Boolean(REFERENCE_STYLE_PRESETS.find((r) => r.id === "stickman_lowpoly_sejarah")),
      "Preset DNA stickman_lowpoly_sejarah harus tersedia",
    );
  },
);

await runCase(
  "TaskOrchestrator + Scriptwriter menghasilkan konfigurasi, naskah & intonasi Gaya Paper-Cutout (Gegara)",
  async () => {
    const preset = getContentPresetById("paper_cutout_explainer");
    assert(Boolean(preset), "Preset paper_cutout_explainer harus ada");

    const store = new TaskStore();
    const orchestrator = new TaskOrchestrator(store);
    const plan = orchestrator.startProduction(
      {
        topic: "Kenapa begitu masuk kamar kita langsung lupa mau ngapain",
        durationSeconds: 60,
        tone: "santai",
        format: "voice",
        contentPresetId: "paper_cutout_explainer",
      },
      { stepDelayMs: 999999 },
    );
    orchestrator.stopAutoRunner(plan.projectId);

    const initArtifacts = orchestrator.getProjectArtifacts(plan.projectId);
    assertEqual(
      initArtifacts?.mediaConfig?.cinematic?.visualStyle,
      "paper_cutout",
      "Visual style harus paper_cutout",
    );
    assertEqual(
      initArtifacts?.mediaConfig?.cinematic?.editingStyle,
      "paper_cutout_gegara",
      "Editing style harus paper_cutout_gegara",
    );
    assertEqual(initArtifacts?.mediaConfig?.ttsRate, 0.96, "TTS rate harus 0.96x");

    await orchestrator.runUntilPauseOrDone(plan.projectId);
    const afterScript = orchestrator.getProjectArtifacts(plan.projectId);
    const scenes = afterScript?.script?.scenes ?? [];
    assert(scenes.length >= 4, "Harus menghasilkan beberapa scene");
    assert(
      scenes[0].narration.toLowerCase().includes("kenapa begitu"),
      "Hook Gegara harus dibuka pertanyaan keseharian",
    );
    assert(
      scenes[scenes.length - 1].narration.toLowerCase().includes("tulis di komentar"),
      "Scene penutup harus berisi CTA poling komentar",
    );
    assertEqual(
      scenes[1].sfxTrigger,
      "paper_tear",
      "Scene tengah harus memakai SFX paper_tear",
    );

    const cues = parseVoiceDirectionCues(scenes[1].voiceDirection);
    assertEqual(cues.slowOrCalm, true, "Intonasi Gegara harus terdeteksi tenang/santai");
    assertEqual(cues.extraPause, true, "Intonasi Gegara harus menyertakan jeda halus");

    // Pastikan prompt AI menyertakan arahan bahasa Gegara
    const prompt = buildScriptPrompt({
      topic: "Kenapa masuk kamar jadi lupa",
      durationSeconds: 60,
      tone: "santai",
      format: "voice",
      contentPresetId: "paper_cutout_explainer",
    });
    assert(
      prompt.includes("PAPER-CUTOUT EXPLAINER ALA GEGARA"),
      "Prompt AI harus menyuntikkan gaya bahasa Gegara",
    );
  },
);

await runCase(
  "TaskOrchestrator + Scriptwriter menghasilkan konfigurasi, naskah & intonasi Gaya Stickman 3D Low-Poly",
  async () => {
    const store = new TaskStore();
    const orchestrator = new TaskOrchestrator(store);
    const plan = orchestrator.startProduction(
      {
        topic: "Asal usul sambal Nusantara ternyata cabai bukan asli Indonesia",
        durationSeconds: 60,
        tone: "storytelling",
        format: "voice",
        contentPresetId: "stickman_lowpoly_story",
      },
      { stepDelayMs: 999999 },
    );
    orchestrator.stopAutoRunner(plan.projectId);

    const initArtifacts = orchestrator.getProjectArtifacts(plan.projectId);
    assertEqual(
      initArtifacts?.mediaConfig?.cinematic?.visualStyle,
      "stickman_3d_lowpoly",
      "Visual style harus stickman_3d_lowpoly",
    );
    assertEqual(
      initArtifacts?.mediaConfig?.cinematic?.subtitleStyle,
      "word_pop_outline",
      "Subtitle harus 1-kata pop outline",
    );
    assertEqual(initArtifacts?.mediaConfig?.ttsRate, 1.03, "TTS rate harus 1.03x");

    await orchestrator.runUntilPauseOrDone(plan.projectId);
    const afterScript = orchestrator.getProjectArtifacts(plan.projectId);
    const scenes = afterScript?.script?.scenes ?? [];
    assert(scenes.length >= 4, "Harus menghasilkan beberapa scene");
    assert(
      scenes[scenes.length - 1].narration.toLowerCase().includes("bukan cerita biasa"),
      "Penutup Stickman 3D harus memakai punchline khas",
    );

    const prompt = buildScriptPrompt({
      topic: "Asal usul sambal Nusantara",
      durationSeconds: 60,
      tone: "storytelling",
      format: "voice",
      contentPresetId: "stickman_lowpoly_story",
    });
    assert(
      prompt.includes("STICKMAN 2D + 3D LOW-POLY SEJARAH"),
      "Prompt AI harus menyuntikkan gaya bahasa Stickman 3D",
    );
  },
);

await runCase(
  "Deteksi panggung Paper-Cutout & Low-Poly 3D memilih adegan kontekstual secara presisi",
  () => {
    const baseScene = {
      sceneNumber: 1,
      durationSeconds: 8,
      visualCue: "room door",
      onScreenText: "TEST",
      label: "Scene",
      narration: "",
    };

    assertEqual(
      resolvePaperCutoutSceneKind({ ...baseScene, narration: "Masuk kamar lupa" }, 0, 6),
      "room_walkthrough",
      "Scene 0 harus room_walkthrough",
    );
    assertEqual(
      resolvePaperCutoutSceneKind(
        { ...baseScene, narration: "Ini pernah diuji dalam studi penelitian psikologi" },
        3,
        6,
      ),
      "research_floorplan",
      "Narasi penelitian harus memilih research_floorplan",
    );
    assertEqual(
      resolvePaperCutoutSceneKind(
        { ...baseScene, narration: "Kamu tim A atau tim B? Tulis di komentar" },
        5,
        6,
      ),
      "poll_cta",
      "Scene terakhir harus poll_cta",
    );

    assertEqual(
      resolveLowPolyStageKind(
        { ...baseScene, narration: "Pedagang Portugis berlayar menyeberangi samudra" },
        2,
      ).stage,
      "ocean_voyage",
      "Narasi samudra/kapal harus memilih ocean_voyage",
    );
    assertEqual(
      resolveLowPolyStageKind(
        { ...baseScene, narration: "Rempah diulek di cobek jadi sambal generasi pertama" },
        4,
      ).stage,
      "cooking_bowl",
      "Narasi cobek/ulek harus memilih cooking_bowl",
    );
  },
);

console.log(
  `\nRingkasan verifikasi Paper-Cutout & Stickman 3D Low-Poly: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} pengujian gagal.`);
}
