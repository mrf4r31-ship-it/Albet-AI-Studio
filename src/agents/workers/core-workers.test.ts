import { clearDiscoveredGeminiModelsCache } from "../gemini-client.ts";
import { TaskEventLog } from "../task-event-log.ts";
import {
  BRIEF_DURATIONS,
  CORE_PIPELINE_ROLES,
  TaskOrchestrator,
  deterministicCoreWorkerAdapter,
  type OrchestratorWorkerAdapter,
} from "../task-orchestrator.ts";
import { TaskStore } from "../task-store.ts";
import {
  isValidCameraMotion,
  isValidMotionOverlay,
  isValidTextAnimation,
  isValidTransitionOut,
  resolveSceneAnimation,
  runAnimatorWorker,
} from "./animator.worker.ts";
import { runQualityControlWorker } from "./quality-control.worker.ts";
import {
  runScriptwriterWorker,
  type WorkerBriefInput,
} from "./scriptwriter.worker.ts";
import { runVideoEditorWorker } from "./video-editor.worker.ts";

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

test("Pipeline 5 tahap TaskOrchestrator: manager -> scriptwriter (3 hook + approval) -> animator -> video_editor (timeline + preview) -> QC lulus", async () => {
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const orchestrator = new TaskOrchestrator(store, deterministicCoreWorkerAdapter);

  const plan = orchestrator.createProductionPlan({
    topic: "Strategi Konten AI Harian",
    durationSeconds: 30,
    tone: "edukatif",
    format: "voice",
  });

  assert(
    plan.tasks.length === 5,
    `Pipeline inti wajib memiliki 5 tahap, aktual: ${plan.tasks.length}`,
  );
  assert(
    plan.tasks.map((task) => task.role).join(",") ===
      CORE_PIPELINE_ROLES.join(","),
    "Urutan 5 tahap wajib: manager -> scriptwriter -> animator -> video_editor -> quality_control",
  );

  const [managerTask, scriptTask, animatorTask, videoEditorTask, qcTask] =
    plan.tasks;
  assert(
    animatorTask.dependsOn.includes(scriptTask.id),
    "Animator AI harus bergantung pada selesainya Penulis Naskah",
  );
  assert(
    videoEditorTask.dependsOn.includes(animatorTask.id),
    "Editor Video harus bergantung pada selesainya Animator AI",
  );
  assert(
    qcTask.dependsOn.includes(videoEditorTask.id) &&
      scriptTask.dependsOn.includes(managerTask.id),
    "Rantai dependensi Manager -> Scriptwriter dan Video Editor -> QC harus valid",
  );

  const beforeApproval = await orchestrator.runUntilPauseOrDone(plan.projectId);
  assert(
    beforeApproval.kind === "waiting_user" &&
      beforeApproval.task.role === "scriptwriter",
    "Pipeline harus berhenti di scriptwriter waiting_user sebelum persetujuan CEO",
  );

  const draftArtifacts = orchestrator.getProjectArtifacts(plan.projectId);
  assert(draftArtifacts?.plan?.mode === "DEMO", "Artefak rencana manager harus tersedia");
  assert(
    draftArtifacts?.script?.hooks.length === 3,
    "Scriptwriter wajib menghasilkan tepat 3 alternatif hook",
  );
  assert(
    draftArtifacts?.script?.totalDurationSeconds === 30,
    "Total durasi draf scene harus sesuai brief (30d)",
  );
  assert(
    draftArtifacts?.script?.approved === false,
    "Naskah belum boleh berstatus approved sebelum persetujuan CEO",
  );
  assert(
    draftArtifacts?.animationPlan === undefined,
    "Animator AI belum boleh berjalan sebelum naskah disetujui CEO",
  );

  orchestrator.approveTask(beforeApproval.task.id, "Hook 1 disetujui", {
    stepDelayMs: 600,
  });
  orchestrator.stopAutoRunner(plan.projectId);
  await orchestrator.runUntilPauseOrDone(plan.projectId);

  const projectTasks = store.getTasksByProject(plan.projectId);
  assert(
    projectTasks.length === 5 &&
      projectTasks.every((task) => task.status === "completed"),
    "Seluruh 5 task pipeline inti harus selesai (completed) setelah persetujuan",
  );

  const finalArtifacts = orchestrator.getProjectArtifacts(plan.projectId);
  assert(finalArtifacts?.script?.approved === true, "Naskah final harus berstatus approved");
  assert(
    Boolean(finalArtifacts?.animationPlan) &&
      finalArtifacts!.animationPlan!.scenes.length ===
        finalArtifacts!.script!.scenes.length,
    "Animator AI wajib menghasilkan SceneAnimationPlan untuk setiap scene naskah",
  );
  for (const sceneAnim of finalArtifacts!.animationPlan!.scenes) {
    assert(
      isValidCameraMotion(sceneAnim.cameraMotion) &&
        isValidTextAnimation(sceneAnim.textAnimation) &&
        isValidTransitionOut(sceneAnim.transitionOut) &&
        isValidMotionOverlay(sceneAnim.motionOverlay),
      `Preset animasi Scene ${sceneAnim.sceneNumber} harus seluruhnya valid`,
    );
  }
  const completedAnimatorTask = projectTasks.find((task) => task.role === "animator");
  assert(
    Boolean(
      completedAnimatorTask &&
        finalArtifacts?.animationPlan &&
        completedAnimatorTask.outputRefs.includes(
          finalArtifacts.animationPlan.outputRef,
        ),
    ),
    "outputRefs animator harus memuat referensi motion plan",
  );
  assert(
    finalArtifacts?.timeline?.clips.length === finalArtifacts?.script?.scenes.length,
    "Jumlah clip timeline harus sama dengan jumlah scene naskah",
  );
  assert(
    Boolean(finalArtifacts?.timeline?.previewRef.startsWith("demo://preview/")),
    "Video Editor wajib menghasilkan mock preview reference bertanda demo://preview/",
  );

  const editorTask = projectTasks.find((task) => task.role === "video_editor");
  assert(
    Boolean(
      editorTask &&
        finalArtifacts?.timeline &&
        editorTask.outputRefs.includes(finalArtifacts.timeline.timelineRef) &&
        editorTask.outputRefs.includes(finalArtifacts.timeline.previewRef),
    ),
    "outputRefs video_editor harus memuat referensi timeline dan mock preview",
  );

  assert(
    finalArtifacts?.qcReport?.passed === true &&
      finalArtifacts.qcReport.checks.every((check) => check.passed),
    "Laporan QC harus lulus semua pemeriksaan deterministik (5 tahap)",
  );
});

test("Scriptwriter, Video Editor, dan QC konsisten untuk semua durasi brief termasuk YouTube panjang (15, 30, 45, 60, 180, 300 detik)", async () => {
  assert(
    BRIEF_DURATIONS.includes(180) && BRIEF_DURATIONS.includes(300),
    "BRIEF_DURATIONS wajib mencakup preset YouTube panjang 180d (3m) dan 300d (5m)",
  );

  for (const durationSeconds of BRIEF_DURATIONS) {
    const log = new TaskEventLog();
    const store = new TaskStore(log);
    const orchestrator = new TaskOrchestrator(store, deterministicCoreWorkerAdapter);

    const plan = orchestrator.createProductionPlan({
      topic: `Demo Durasi ${durationSeconds} Detik`,
      durationSeconds,
      tone: "profesional",
      format: durationSeconds % 30 === 0 ? "voice" : "text",
    });

    const paused = await orchestrator.runUntilPauseOrDone(plan.projectId);
    assert(paused.kind === "waiting_user", `Durasi ${durationSeconds}d harus pause untuk approval`);

    orchestrator.approveTask(paused.task.id, undefined, { stepDelayMs: 600 });
    orchestrator.stopAutoRunner(plan.projectId);
    await orchestrator.runUntilPauseOrDone(plan.projectId);
    const artifacts = orchestrator.getProjectArtifacts(plan.projectId);

    assert(
      artifacts?.script?.hooks.length === 3,
      `Durasi ${durationSeconds}d harus memiliki 3 hook`,
    );
    if (durationSeconds === 180) {
      assert(
        artifacts?.script?.scenes.length === 9,
        `Durasi 3m (180d) harus memiliki 9 scene terstruktur, aktual: ${artifacts?.script?.scenes.length}`,
      );
    }
    if (durationSeconds === 300) {
      assert(
        artifacts?.script?.scenes.length === 12,
        `Durasi 5m (300d) harus memiliki 12 scene terstruktur, aktual: ${artifacts?.script?.scenes.length}`,
      );
    }
    assert(
      artifacts?.script?.totalDurationSeconds === durationSeconds,
      `Durasi naskah harus tepat ${durationSeconds}d`,
    );
    assert(
      artifacts?.timeline?.totalDurationSeconds === durationSeconds,
      `Durasi timeline harus tepat ${durationSeconds}d`,
    );
    assert(
      artifacts?.qcReport?.passed === true,
      `QC harus lulus untuk durasi ${durationSeconds}d`,
    );
  }
});

test("updateProjectScriptScenes menyunting storyboard, sinkron timeline, dan mencatat event di TaskStore/TaskEventLog", async () => {
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const orchestrator = new TaskOrchestrator(store, deterministicCoreWorkerAdapter);

  const plan = orchestrator.createProductionPlan({
    topic: "Panduan YouTube 3 Menit",
    durationSeconds: 180,
    tone: "edukatif",
    format: "voice",
  });

  const paused = await orchestrator.runUntilPauseOrDone(plan.projectId);
  assert(paused.kind === "waiting_user", "Harus berhenti di scriptwriter waiting_user");

  const draftScript = orchestrator.getProjectArtifacts(plan.projectId)?.script;
  assert(Boolean(draftScript) && draftScript!.scenes.length === 9, "Draf 3m harus memiliki 9 scene");

  const editedScenes = draftScript!.scenes.map((scene, index) =>
    index === 0
      ? {
          ...scene,
          narration: "Narasi hook baru hasil suntingan CEO di Editor.",
          onScreenText: "HOOK TERBARU 3 MENIT",
          visualCue: "Shot pembuka neon dengan judul baru",
        }
      : scene,
  );

  const updated = orchestrator.updateProjectScriptScenes(plan.projectId, editedScenes, {
    selectedHookId: draftScript!.hooks[1].id,
  });

  assert(
    updated.scenes[0].narration === "Narasi hook baru hasil suntingan CEO di Editor.",
    "Perubahan narasi scene pertama harus tersimpan di artefak script",
  );
  assert(
    updated.selectedHookId === draftScript!.hooks[1].id,
    "Hook aktif yang dipilih harus ikut tersimpan",
  );
  assert(
    log.getTaskEvents(paused.task.id).some((event) => event.metadata?.source === "storyboard_editor"),
    "TaskEventLog harus mencatat event revisi dari storyboard_editor",
  );

  // Setujui dan lanjutkan pipeline sampai selesai, lalu pastikan revisi terbawa ke timeline & QC lulus.
  orchestrator.approveTask(paused.task.id, "Disetujui setelah edit", { stepDelayMs: 600 });
  orchestrator.stopAutoRunner(plan.projectId);
  await orchestrator.runUntilPauseOrDone(plan.projectId);

  const finalArtifacts = orchestrator.getProjectArtifacts(plan.projectId);
  assert(
    finalArtifacts?.timeline?.clips[0]?.caption === "HOOK TERBARU 3 MENIT",
    "Timeline Video Editor harus memakai teks layar hasil suntingan storyboard",
  );
  assert(
    finalArtifacts?.qcReport?.passed === true,
    "QC harus tetap lulus jika total durasi suntingan sesuai brief 180d",
  );
});

test("Video Editor gagal jika naskah belum disetujui CEO", async () => {
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const brief: WorkerBriefInput = {
    topic: "Uji Penolakan Editor",
    durationSeconds: 15,
    tone: "santai",
    format: "text",
  };

  const scriptTask = store.createTask({
    projectId: "proj-unapproved",
    role: "scriptwriter",
    title: "Draft Naskah",
  });
  const draft = await runScriptwriterWorker({
    task: scriptTask,
    brief,
    isApproved: false,
    allowDemoFallback: true,
  });

  const editorTask = store.createTask({
    projectId: "proj-unapproved",
    role: "video_editor",
    title: "Rakit Timeline",
  });
  const editorResult = runVideoEditorWorker({
    task: editorTask,
    brief,
    script: draft.artifact,
  });

  assert(editorResult.nextStatus === "failed", "Video Editor harus gagal jika naskah belum disetujui");
  assert(
    editorResult.error?.code === "SCRIPT_NOT_APPROVED" &&
      editorResult.error.retryable === true,
    "Kode error harus SCRIPT_NOT_APPROVED dan retryable",
  );
});

test("Quality Control menandai failed jika durasi, kelengkapan scene, atau status output tidak valid", async () => {
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const brief: WorkerBriefInput = {
    topic: "Uji Validasi QC Gagal",
    durationSeconds: 30,
    tone: "energik",
    format: "voice",
  };

  const managerTask = store.createTask({
    projectId: "proj-qc-fail",
    role: "manager",
    title: "Rencana",
    status: "ready",
  });
  store.transitionTask(managerTask.id, "running");
  store.addTaskOutput(managerTask.id, "demo://plan/proj-qc-fail/plan.json");
  store.transitionTask(managerTask.id, "completed");

  const scriptTask = store.createTask({
    projectId: "proj-qc-fail",
    role: "scriptwriter",
    title: "Naskah",
    status: "ready",
  });
  store.transitionTask(scriptTask.id, "running");
  const approvedScript = await runScriptwriterWorker({
    task: scriptTask,
    brief,
    isApproved: true,
    allowDemoFallback: true,
  });
  assert(Boolean(approvedScript.outputRef), "outputRef naskah harus tersedia");
  store.addTaskOutput(scriptTask.id, approvedScript.outputRef!);
  store.transitionTask(scriptTask.id, "completed");

  const editorTask = store.createTask({
    projectId: "proj-qc-fail",
    role: "video_editor",
    title: "Timeline",
    status: "ready",
  });
  store.transitionTask(editorTask.id, "running");
  const timelineResult = runVideoEditorWorker({
    task: editorTask,
    brief,
    script: approvedScript.artifact,
  });
  assert(Boolean(timelineResult.artifact), "Timeline harus terbentuk untuk bahan uji QC");
  // Sengaja tidak menambahkan outputRefs preview & membiarkan editorTask belum completed
  const qcTask = store.createTask({
    projectId: "proj-qc-fail",
    role: "quality_control",
    title: "QC",
    status: "ready",
  });

  // 1. Durasi tidak cocok + scene kurang + output upstream belum lengkap
  const brokenTimeline = {
    ...timelineResult.artifact!,
    clips: timelineResult.artifact!.clips.slice(0, 2),
    totalDurationSeconds: 12,
  };

  const qcFailed = runQualityControlWorker({
    task: qcTask,
    brief,
    projectTasks: store.getTasksByProject("proj-qc-fail"),
    script: approvedScript.artifact,
    timeline: brokenTimeline,
  });

  assert(qcFailed.nextStatus === "failed", "QC wajib menandai failed saat artefak tidak valid");
  assert(qcFailed.artifact.passed === false, "qcReport.passed harus false");
  assert(
    qcFailed.error?.code === "QC_VALIDATION_FAILED",
    "Kode error QC harus QC_VALIDATION_FAILED",
  );
  assert(
    qcFailed.artifact.checks.every((check) => check.passed === false),
    "Ketiga pemeriksaan (durasi, kelengkapan scene, status output) harus terdeteksi gagal",
  );
});

test("TaskOrchestrator menghentikan pipeline dan mencatat status failed + error event saat QC gagal", async () => {
  const log = new TaskEventLog();
  const store = new TaskStore(log);

  const corruptingAdapter: OrchestratorWorkerAdapter = {
    async execute(task, context) {
      const baseOutcome = await deterministicCoreWorkerAdapter.execute(task, context);
      if (task.role === "video_editor" && baseOutcome.artifactsPatch?.timeline) {
        return {
          ...baseOutcome,
          artifactsPatch: {
            timeline: {
              ...baseOutcome.artifactsPatch.timeline,
              totalDurationSeconds: 99,
            },
          },
        };
      }
      return baseOutcome;
    },
  };

  const orchestrator = new TaskOrchestrator(store, corruptingAdapter);
  const plan = orchestrator.createProductionPlan({
    topic: "Uji Orchestrator QC Gagal",
    durationSeconds: 30,
    tone: "storytelling",
    format: "voice",
  });

  const paused = await orchestrator.runUntilPauseOrDone(plan.projectId);
  assert(paused.kind === "waiting_user", "Harus berhenti menunggu persetujuan CEO");

  orchestrator.approveTask(paused.task.id, undefined, { stepDelayMs: 600 });
  orchestrator.stopAutoRunner(plan.projectId);
  await orchestrator.runUntilPauseOrDone(plan.projectId);

  const qcTask = store
    .getTasksByProject(plan.projectId)
    .find((task) => task.role === "quality_control");
  assert(qcTask !== undefined, "Task quality_control harus ditemukan");
  assert(qcTask.status === "failed", "Task quality_control harus berstatus failed");
  assert(
    qcTask.error?.code === "QC_VALIDATION_FAILED",
    "Task quality_control harus menyimpan error QC_VALIDATION_FAILED",
  );

  const qcEvents = log.getTaskEvents(qcTask.id);
  assert(
    qcEvents.some((event) => event.type === "error"),
    "TaskEventLog harus mencatat event bertipe error untuk kegagalan QC",
  );
});

test("Animator AI: analisis deterministik DEMO, Mode AI via Gemini, fallback instan saat API gagal, dan override manual", async () => {
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const brief: WorkerBriefInput = {
    topic: "Otomasi Workflow AI Modern",
    durationSeconds: 30,
    tone: "energik",
    format: "voice",
  };

  const scriptTask = store.createTask({
    projectId: "proj-anim-test",
    role: "scriptwriter",
    title: "Naskah Uji Animator",
  });
  const unapprovedDraft = await runScriptwriterWorker({
    task: scriptTask,
    brief,
    isApproved: false,
    allowDemoFallback: true,
  });

  const animatorTask = store.createTask({
    projectId: "proj-anim-test",
    role: "animator",
    title: "Desain Motion & Animasi",
  });

  // 1. Wajib menolak jika naskah belum disetujui CEO
  const rejected = await runAnimatorWorker({
    task: animatorTask,
    brief,
    script: unapprovedDraft.artifact,
  });
  assert(
    rejected.nextStatus === "failed" &&
      rejected.error?.code === "SCRIPT_NOT_APPROVED",
    "Animator AI harus gagal jika naskah belum berstatus approved",
  );

  const approvedDraft = await runScriptwriterWorker({
    task: scriptTask,
    brief,
    isApproved: true,
    allowDemoFallback: true,
  });
  assert(Boolean(approvedDraft.artifact), "Artefak naskah disetujui harus ada");

  // 2. Mode DEMO deterministik (tanpa API key)
  const demoResult = await runAnimatorWorker({
    task: animatorTask,
    brief,
    script: approvedDraft.artifact,
    geminiOptions: { storage: null },
  });
  assert(
    demoResult.nextStatus === "completed" &&
      demoResult.artifact?.mode === "DEMO" &&
      demoResult.artifact.scenes.length === approvedDraft.artifact!.scenes.length,
    "Mode DEMO Animator AI wajib selesai dan mencakup seluruh scene",
  );
  assert(
    demoResult.outputRef?.startsWith("demo://animation/"),
    "OutputRef Mode DEMO harus berawalan demo://animation/",
  );

  // 3. Mode AI (Gemini API via mock fetchImpl)
  clearDiscoveredGeminiModelsCache();
  const aiFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (!url.includes(":generateContent")) {
      return new Response(
        JSON.stringify({
          models: [
            {
              name: "models/gemini-2.5-flash-lite",
              supportedGenerationMethods: ["generateContent"],
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    const aiPayload = {
      scenes: approvedDraft.artifact!.scenes.map((scene, idx) => ({
        sceneNumber: scene.sceneNumber,
        cameraMotion: idx === 0 ? "pulse" : "pan-right",
        textAnimation: idx === 0 ? "glitch-in" : "typewriter",
        transitionOut: idx === 0 ? "flash-cut" : "slide-left",
        motionOverlay: idx === 0 ? "spotlight-glow" : "tech-grid",
        rationale: `Arahan AI untuk Scene ${scene.sceneNumber}`,
      })),
    };
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify(aiPayload) }],
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const aiResult = await runAnimatorWorker({
    task: animatorTask,
    brief,
    script: approvedDraft.artifact,
    geminiOptions: {
      apiKey: "AIzaSyFakeAnimatorTestKey123456",
      fetchImpl: aiFetch,
    },
  });
  assert(
    aiResult.nextStatus === "completed" &&
      aiResult.artifact?.mode === "AI" &&
      aiResult.artifact.modelUsed === "gemini-2.5-flash-lite",
    "Mode AI Animator harus selesai dengan modelUsed dari Gemini API",
  );
  assert(
    aiResult.artifact.scenes[0].cameraMotion === "pulse" &&
      aiResult.artifact.scenes[0].textAnimation === "glitch-in" &&
      aiResult.artifact.scenes[1].motionOverlay === "tech-grid",
    "Preset hasil Gemini AI harus dipetakan ke SceneAnimationPlan",
  );

  // 4. Fallback deterministik instan saat Gemini API gagal (pipeline tidak boleh macet, API key tidak bocor)
  clearDiscoveredGeminiModelsCache();
  const failingKey = "AIzaSySecretKeyShouldNeverLeak9999";
  const failingFetch: typeof fetch = async () => {
    return new Response(
      JSON.stringify({ error: { message: `Server gagal untuk ${failingKey}` } }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  };

  const fallbackResult = await runAnimatorWorker({
    task: animatorTask,
    brief,
    script: approvedDraft.artifact,
    geminiOptions: {
      apiKey: failingKey,
      fetchImpl: failingFetch,
    },
  });
  assert(
    fallbackResult.nextStatus === "completed" &&
      fallbackResult.artifact?.mode === "DEMO" &&
      Boolean(fallbackResult.artifact.fallbackReason),
    "Animator AI wajib fallback instan ke Mode DEMO (completed) bila Gemini gagal",
  );
  assert(
    !JSON.stringify(fallbackResult).includes(failingKey),
    "API key Gemini tidak boleh bocor ke hasil atau fallbackReason Animator AI",
  );

  // 5. resolveSceneAnimation memprioritaskan override manual CEO di StoryboardEditor
  const baseScene = approvedDraft.artifact!.scenes[0];
  const overriddenScene = {
    ...baseScene,
    animation: {
      cameraMotion: "pan-left" as const,
      motionOverlay: "audio-wave" as const,
    },
  };
  const resolved = resolveSceneAnimation(
    overriddenScene,
    0,
    approvedDraft.artifact!.scenes.length,
    { animationPlan: aiResult.artifact, tone: brief.tone },
  );
  assert(
    resolved.cameraMotion === "pan-left" &&
      resolved.motionOverlay === "audio-wave" &&
      resolved.textAnimation === "glitch-in",
    "resolveSceneAnimation harus menggabungkan override manual dengan rencana Animator AI",
  );
});

test("Scriptwriter menghasilkan visualCue 2-3 kata benda/aksi visual konkret Bahasa Inggris tanpa kata abstrak", async () => {
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const brief: WorkerBriefInput = {
    topic: "Cara Menabung Uang Koin Untuk Anak Kos",
    durationSeconds: 45,
    tone: "santai",
    format: "voice",
  };
  const task = store.createTask({
    projectId: "proj-visual-cue",
    role: "scriptwriter",
    title: "Draft Visual Cue Konkret",
  });
  const res = await runScriptwriterWorker({
    task,
    brief,
    isApproved: false,
    allowDemoFallback: true,
  });
  const scenes = res.artifact?.scenes ?? [];
  assert(scenes.length === 5, "Harus menghasilkan 5 scene");
  const abstractWords = ["foundation", "success", "strategy", "pillar", "concept", "workflow"];
  for (const scene of scenes) {
    const words = scene.visualCue.trim().split(/\s+/);
    assert(
      words.length >= 2 && words.length <= 3,
      `visualCue harus terdiri dari 2-3 kata Inggris konkret, aktual: "${scene.visualCue}"`,
    );
    assert(
      /^[a-z\s]+$/.test(scene.visualCue),
      `visualCue harus huruf kecil Bahasa Inggris konkret, aktual: "${scene.visualCue}"`,
    );
    for (const banned of abstractWords) {
      assert(
        !words.includes(banned),
        `visualCue tidak boleh mengandung kata abstrak "${banned}", aktual: "${scene.visualCue}"`,
      );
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

  console.log(`\nRingkasan verifikasi core workers: ${passed} lulus, ${failed} gagal.`);
  if (failed > 0) {
    throw new Error(`${failed} pengujian gagal.`);
  }
}

await runAll();
