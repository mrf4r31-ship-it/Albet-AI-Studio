import {
  GOOGLE_FLOW_STICKMAN_STYLES,
  GOOGLE_FLOW_STUDIO_URL,
  buildGoogleFlowCharacterAnchor,
  buildGoogleFlowPromptPackMarkdown,
  buildGoogleFlowSceneMedia,
  buildGoogleFlowScenePrompt,
  extractSceneNumberFromFilename,
  mapGoogleFlowFilesToScenes,
} from "./google-flow-bridge.ts";
import { TaskEventLog } from "./task-event-log.ts";
import { TaskOrchestrator } from "./task-orchestrator.ts";
import { TaskStore } from "./task-store.ts";

let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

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
  "Google Flow Bridge: 4 gaya Stickman, Character Anchor, Scene Prompt, & Markdown Prompt Pack",
  () => {
    assert(
      GOOGLE_FLOW_STICKMAN_STYLES.length === 4,
      "Harus tersedia 4 gaya visual Stickman untuk Google Flow",
    );
    assert(
      GOOGLE_FLOW_STUDIO_URL === "https://labs.google/fx/tools/flow",
      "URL resmi Google Flow harus mengarah ke labs.google/fx/tools/flow",
    );

    const anchor = buildGoogleFlowCharacterAnchor(
      "flow_3d_clay_stickman",
      "Kenapa Otak Suka Menunda",
    );
    assert(
      anchor.includes("GOOGLE FLOW CHARACTER INGREDIENT") &&
        anchor.includes("NO text") &&
        anchor.includes("Kenapa Otak Suka Menunda"),
      "Character Anchor harus berisi identitas karakter konsisten & larangan teks",
    );

    const scenes = [
      {
        sceneNumber: 1,
        label: "Hook Situasi Stickman",
        durationSeconds: 5,
        narration: "Otak bilang tidur, tangan tetap scroll.",
        onScreenText: "Kenapa Susah Tidur?",
        visualCue: "Stickman ngantuk pegang ponsel jam 2 pagi",
        voiceEmotion: "curious" as const,
      },
      {
        sceneNumber: 2,
        label: "Solusi",
        durationSeconds: 10,
        narration: "Taruh ponsel jauh dari kasur.",
        onScreenText: "Trik 10 Detik",
        visualCue: "Stickman tersenyum meletakkan ponsel di meja",
        voiceEmotion: "enthusiastic" as const,
      },
    ];

    const scenePrompt = buildGoogleFlowScenePrompt({
      scene: scenes[0],
      topic: "Susah Tidur",
      styleId: "flow_whiteboard_ink",
      aspectRatio: "9:16",
    });
    assert(
      scenePrompt.includes("9:16 vertical") &&
        scenePrompt.includes("bottom 25% clean for subtitles") &&
        scenePrompt.includes("No text"),
      `Prompt scene Google Flow tidak lengkap: ${scenePrompt}`,
    );

    const pack = buildGoogleFlowPromptPackMarkdown({
      topic: "Susah Tidur",
      scenes,
      styleId: "flow_dark_neon_chalk",
      aspectRatio: "9:16",
    });
    assert(
      pack.includes("## 1. Master Character Anchor") &&
        pack.includes("### Scene 1") &&
        pack.includes("### Scene 2") &&
        pack.includes(GOOGLE_FLOW_STUDIO_URL),
      "Prompt Pack Markdown Google Flow harus memuat Anchor, semua scene, & tautan Flow",
    );
  },
);

await runCase(
  "Auto-mapping multi-file hasil Google Flow (gambar & video) ke slot Scene 1..N secara deterministik",
  () => {
    assert(
      extractSceneNumberFromFilename("scene-03-stickman.png", 5) === 3 &&
        extractSceneNumberFromFilename("01_hook.mp4", 5) === 1 &&
        extractSceneNumberFromFilename("flow_random.jpg", 5) === null,
      "extractSceneNumberFromFilename harus mengenali pola nomor scene dengan tepat",
    );

    const mapped = mapGoogleFlowFilesToScenes(
      [
        { name: "scene-03-punchline.mp4", type: "video/mp4" },
        { name: "flow_b.png", type: "image/png" },
        { name: "flow_a.png", type: "image/png" },
        { name: "notes.txt", type: "text/plain" },
      ],
      4,
    );

    assert(mapped.length === 3, `Harus memetakan 3 file valid (mengabaikan .txt), aktual: ${mapped.length}`);
    assert(
      mapped[0].sceneNumber === 1 &&
        mapped[0].file.name === "flow_a.png" &&
        mapped[0].kind === "image",
      "Slot 1 harus terisi flow_a.png (urut natural)",
    );
    assert(
      mapped[1].sceneNumber === 2 && mapped[1].file.name === "flow_b.png",
      "Slot 2 harus terisi flow_b.png",
    );
    assert(
      mapped[2].sceneNumber === 3 &&
        mapped[2].file.name === "scene-03-punchline.mp4" &&
        mapped[2].kind === "video",
      "Slot 3 harus terkunci ke scene-03-punchline.mp4 bertipe video",
    );
  },
);

await runCase(
  "TaskOrchestrator menyimpan media source: google_flow secara utuh",
  async () => {
    const log = new TaskEventLog();
    const store = new TaskStore(log);
    const orchestrator = new TaskOrchestrator(store);
    const plan = orchestrator.createProductionPlan({
      topic: "Kebiasaan Scroll Tengah Malam",
      durationSeconds: 30,
      tone: "santai",
      format: "voice",
      contentPresetId: "stickman_ai",
    });

    await orchestrator.runUntilPauseOrDone(plan.projectId);
    const script = orchestrator.getProjectArtifacts(plan.projectId)!.script!;
    const flowVisual = buildGoogleFlowSceneMedia({
      objectUrl: "blob:flow-stickman-1",
      kind: "image",
      fileName: "scene-01.png",
      aspectRatio: "9:16",
      styleId: "flow_whiteboard_ink",
    });

    const updated = orchestrator.updateProjectScriptScenes(
      plan.projectId,
      script.scenes.map((s, idx) => (idx === 0 ? { ...s, media: flowVisual } : s)),
    );

    assert(
      updated.scenes[0].media?.source === "google_flow" &&
        updated.scenes[0].media?.fileName === "scene-01.png" &&
        updated.scenes[0].media?.aiStyle === "flow_whiteboard_ink",
      "Media source: google_flow harus tersimpan lengkap di TaskOrchestrator",
    );
  },
);

console.log(
  `\nRingkasan verifikasi Google Flow Bridge: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} kasus uji google-flow-bridge gagal.`);
}
