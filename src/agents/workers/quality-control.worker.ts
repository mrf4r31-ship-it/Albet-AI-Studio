import type { TaskError, WorkTask } from "../agent-types.ts";
import type {
  ScriptDraftArtifact,
  WorkerBriefInput,
} from "./scriptwriter.worker.ts";
import type { VideoTimelineArtifact } from "./video-editor.worker.ts";

export type QcCheckId =
  | "duration_match"
  | "scene_completeness"
  | "output_status";

export interface QcCheckItem {
  id: QcCheckId;
  label: string;
  passed: boolean;
  detail: string;
}

export interface QualityControlReport {
  mode: "DEMO";
  projectId: string;
  passed: boolean;
  checkedAt: string;
  targetDurationSeconds: number;
  actualDurationSeconds: number;
  sceneCount: number;
  upstreamOutputCount: number;
  checks: readonly QcCheckItem[];
  failureReasons: readonly string[];
  reportRef: string;
}

export interface QualityControlWorkerInput {
  task: WorkTask;
  brief: WorkerBriefInput;
  projectTasks: readonly WorkTask[];
  script?: ScriptDraftArtifact;
  timeline?: VideoTimelineArtifact;
  now?: string;
}

export interface QualityControlWorkerResult {
  nextStatus: "completed" | "failed";
  stepLabel: string;
  outputRef: string;
  outputMessage: string;
  transitionMessage: string;
  error?: TaskError;
  artifact: QualityControlReport;
}

// TODO: connect to Albet AI Studio v5.0 (render/*, export/*)
export interface QualityControlV5Adapter {
  validateProduction(input: QualityControlWorkerInput): QualityControlReport;
}

function slugifyTopic(topic: string): string {
  const slug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return slug || "produksi";
}

function validateDuration(
  brief: WorkerBriefInput,
  script?: ScriptDraftArtifact,
  timeline?: VideoTimelineArtifact,
): { check: QcCheckItem; actualDurationSeconds: number } {
  if (!script || !timeline) {
    return {
      actualDurationSeconds: timeline?.totalDurationSeconds ?? 0,
      check: {
        id: "duration_match",
        label: "Validasi durasi brief vs naskah & timeline",
        passed: false,
        detail: "Artefak naskah atau timeline tidak tersedia untuk pengecekan durasi.",
      },
    };
  }

  const summedScriptDuration = script.scenes.reduce(
    (sum, scene) => sum + scene.durationSeconds,
    0,
  );
  const summedClipDuration = timeline.clips.reduce(
    (sum, clip) => sum + clip.durationSeconds,
    0,
  );

  let hasContiguousTimestamps = true;
  let expectedStart = 0;
  for (const clip of timeline.clips) {
    if (
      clip.durationSeconds <= 0 ||
      clip.startSecond !== expectedStart ||
      clip.endSecond !== clip.startSecond + clip.durationSeconds
    ) {
      hasContiguousTimestamps = false;
      break;
    }
    expectedStart = clip.endSecond;
  }

  const durationMatches =
    summedScriptDuration === brief.durationSeconds &&
    script.totalDurationSeconds === brief.durationSeconds &&
    summedClipDuration === brief.durationSeconds &&
    timeline.totalDurationSeconds === brief.durationSeconds &&
    hasContiguousTimestamps;

  if (!durationMatches) {
    return {
      actualDurationSeconds: summedClipDuration,
      check: {
        id: "duration_match",
        label: "Validasi durasi brief vs naskah & timeline",
        passed: false,
        detail: `Durasi tidak sesuai: target brief ${brief.durationSeconds}d, naskah ${summedScriptDuration}d, timeline ${summedClipDuration}d (timestamp berkesinambungan: ${hasContiguousTimestamps ? "ya" : "tidak"}).`,
      },
    };
  }

  return {
    actualDurationSeconds: summedClipDuration,
    check: {
      id: "duration_match",
      label: "Validasi durasi brief vs naskah & timeline",
      passed: true,
      detail: `Durasi naskah dan timeline tepat ${brief.durationSeconds}d dengan timestamp berkesinambungan.`,
    },
  };
}

function validateSceneCompleteness(
  script?: ScriptDraftArtifact,
  timeline?: VideoTimelineArtifact,
): QcCheckItem {
  if (!script || !timeline) {
    return {
      id: "scene_completeness",
      label: "Kelengkapan hook, naskah, dan scene timeline",
      passed: false,
      detail: "Artefak naskah atau timeline belum tersedia.",
    };
  }

  const problems: string[] = [];

  if (!script.approved) {
    problems.push("naskah belum berstatus disetujui CEO");
  }

  if (script.hooks.length !== 3) {
    problems.push(`jumlah alternatif hook harus 3 (aktual: ${script.hooks.length})`);
  } else if (script.hooks.some((hook) => hook.text.trim().length === 0)) {
    problems.push("ada alternatif hook yang kosong");
  }

  if (script.scenes.length === 0) {
    problems.push("daftar scene naskah kosong");
  }

  const invalidScene = script.scenes.find(
    (scene) =>
      scene.label.trim().length === 0 ||
      scene.narration.trim().length === 0 ||
      scene.onScreenText.trim().length === 0 ||
      scene.visualCue.trim().length === 0 ||
      scene.durationSeconds <= 0,
  );
  if (invalidScene) {
    problems.push(`scene #${invalidScene.sceneNumber} memiliki kolom wajib yang kosong/tidak valid`);
  }

  if (timeline.clips.length !== script.scenes.length) {
    problems.push(
      `jumlah clip timeline (${timeline.clips.length}) tidak sama dengan jumlah scene naskah (${script.scenes.length})`,
    );
  } else {
    const mismatchedClip = script.scenes.find(
      (scene, index) => timeline.clips[index]?.sceneNumber !== scene.sceneNumber,
    );
    if (mismatchedClip) {
      problems.push(`urutan scene #${mismatchedClip.sceneNumber} pada timeline tidak sinkron`);
    }
  }

  if (problems.length > 0) {
    return {
      id: "scene_completeness",
      label: "Kelengkapan hook, naskah, dan scene timeline",
      passed: false,
      detail: `Scene tidak lengkap: ${problems.join("; ")}.`,
    };
  }

  return {
    id: "scene_completeness",
    label: "Kelengkapan hook, naskah, dan scene timeline",
    passed: true,
    detail: `3 alternatif hook dan ${script.scenes.length} scene naskah/timeline terverifikasi lengkap.`,
  };
}

function validateOutputStatus(
  currentTask: WorkTask,
  projectTasks: readonly WorkTask[],
  timeline?: VideoTimelineArtifact,
): { check: QcCheckItem; upstreamOutputCount: number } {
  const upstreamTasks = projectTasks.filter((item) => item.id !== currentTask.id);
  const upstreamOutputCount = upstreamTasks.reduce(
    (count, item) => count + item.outputRefs.filter((ref) => ref.trim().length > 0).length,
    0,
  );

  const problems: string[] = [];

  if (upstreamTasks.length === 0) {
    problems.push("tidak ada task upstream untuk divalidasi");
  }

  for (const upstream of upstreamTasks) {
    if (upstream.status !== "completed") {
      problems.push(`task ${upstream.role} belum selesai (status: ${upstream.status})`);
    }
    const validOutputs = upstream.outputRefs.filter((ref) => ref.trim().length > 0);
    if (validOutputs.length === 0) {
      problems.push(`task ${upstream.role} belum memiliki outputRefs`);
    }
  }

  const videoEditorTask = upstreamTasks.find((item) => item.role === "video_editor");
  if (!timeline || !timeline.timelineRef.trim() || !timeline.previewRef.trim()) {
    problems.push("referensi timeline atau mock preview belum tersedia");
  } else if (
    videoEditorTask &&
    (!videoEditorTask.outputRefs.includes(timeline.timelineRef) ||
      !videoEditorTask.outputRefs.includes(timeline.previewRef))
  ) {
    problems.push("outputRefs video_editor belum memuat referensi timeline & mock preview");
  }

  if (problems.length > 0) {
    return {
      upstreamOutputCount,
      check: {
        id: "output_status",
        label: "Status penyelesaian & kelengkapan output upstream",
        passed: false,
        detail: `Status output tidak valid: ${problems.join("; ")}.`,
      },
    };
  }

  return {
    upstreamOutputCount,
    check: {
      id: "output_status",
      label: "Status penyelesaian & kelengkapan output upstream",
      passed: true,
      detail: `${upstreamTasks.length} task upstream berstatus completed dengan ${upstreamOutputCount} artefak output valid (termasuk mock preview).`,
    },
  };
}

export function runQualityControlWorker(
  input: QualityControlWorkerInput,
): QualityControlWorkerResult {
  const { task, brief, projectTasks, script, timeline, now } = input;
  const slug = slugifyTopic(brief.topic);
  const reportRef = `demo://qc/${task.projectId}/${slug}-qc-report.json`;

  const durationResult = validateDuration(brief, script, timeline);
  const sceneCheck = validateSceneCompleteness(script, timeline);
  const outputResult = validateOutputStatus(task, projectTasks, timeline);

  const checks: QcCheckItem[] = [
    durationResult.check,
    sceneCheck,
    outputResult.check,
  ];
  const failedChecks = checks.filter((check) => !check.passed);
  const failureReasons = failedChecks.map((check) => check.detail);
  const passed = failedChecks.length === 0;

  const report: QualityControlReport = {
    mode: "DEMO",
    projectId: task.projectId,
    passed,
    checkedAt: now ?? new Date().toISOString(),
    targetDurationSeconds: brief.durationSeconds,
    actualDurationSeconds: durationResult.actualDurationSeconds,
    sceneCount: script?.scenes.length ?? 0,
    upstreamOutputCount: outputResult.upstreamOutputCount,
    checks,
    failureReasons,
    reportRef,
  };

  if (!passed) {
    return {
      nextStatus: "failed",
      stepLabel: `DEMO: Validasi QC gagal (${failedChecks.length}/${checks.length} pemeriksaan tidak valid)`,
      outputRef: reportRef,
      outputMessage: `DEMO: Laporan QC mencatat ${failedChecks.length} kegagalan validasi.`,
      transitionMessage: `DEMO: Quality Control menandai produksi gagal: ${failureReasons.join(" | ")}`,
      error: {
        code: "QC_VALIDATION_FAILED",
        message: failureReasons.join(" | "),
        retryable: true,
      },
      artifact: report,
    };
  }

  return {
    nextStatus: "completed",
    stepLabel: `DEMO: Validasi QC lulus (${checks.length}/${checks.length} pemeriksaan valid)`,
    outputRef: reportRef,
    outputMessage: `DEMO: Laporan QC deterministik lulus untuk ${outputResult.upstreamOutputCount} artefak produksi.`,
    transitionMessage:
      "DEMO: Quality Control menyatakan durasi, kelengkapan scene, dan status output valid.",
    artifact: report,
  };
}
