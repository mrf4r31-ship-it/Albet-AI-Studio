import type { TaskError, WorkTask } from "../agent-types.ts";
import type { AnimationPlanArtifact } from "./animator.worker.ts";
import type {
  ScriptDraftArtifact,
  WorkerBriefInput,
} from "./scriptwriter.worker.ts";

export interface TimelineSceneClip {
  clipId: string;
  sceneNumber: number;
  label: string;
  startSecond: number;
  endSecond: number;
  durationSeconds: number;
  trackType: WorkerBriefInput["format"];
  caption: string;
  visualCue: string;
  transition: "cut" | "fade";
}

export interface VideoTimelineArtifact {
  mode: "DEMO";
  projectId: string;
  sourceScriptRef: string;
  format: WorkerBriefInput["format"];
  targetDurationSeconds: number;
  totalDurationSeconds: number;
  clips: readonly TimelineSceneClip[];
  timelineRef: string;
  previewRef: string;
}

export interface VideoEditorWorkerInput {
  task: WorkTask;
  brief: WorkerBriefInput;
  script?: ScriptDraftArtifact;
  animationPlan?: AnimationPlanArtifact;
}

export interface VideoEditorWorkerResult {
  nextStatus: "completed" | "failed";
  stepLabel: string;
  outputRef?: string;
  outputMessage?: string;
  additionalOutputRefs?: readonly { ref: string; message: string }[];
  transitionMessage: string;
  error?: TaskError;
  artifact?: VideoTimelineArtifact;
}

// TODO: connect to Albet AI Studio v5.0 (audio/*, render/*, export/*)
export interface VideoEditorV5Adapter {
  assembleTimeline(input: VideoEditorWorkerInput): VideoTimelineArtifact;
}

const FORMAT_LABELS: Record<WorkerBriefInput["format"], string> = {
  voice: "Voice (Narasi Suara)",
  text: "Text (Teks Layar)",
};

function slugifyTopic(topic: string): string {
  const slug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return slug || "produksi";
}

export function runVideoEditorWorker(
  input: VideoEditorWorkerInput,
): VideoEditorWorkerResult {
  const { task, brief, script, animationPlan } = input;

  if (!script) {
    return {
      nextStatus: "failed",
      stepLabel: "DEMO: Gagal merakit timeline — naskah tidak ditemukan",
      transitionMessage:
        "DEMO: Video Editor gagal karena artefak naskah dari Scriptwriter belum tersedia.",
      error: {
        code: "MISSING_SCRIPT_ARTIFACT",
        message: "Artefak naskah belum tersedia untuk dirakit ke timeline.",
        retryable: true,
      },
    };
  }

  if (!script.approved) {
    return {
      nextStatus: "failed",
      stepLabel: "DEMO: Gagal merakit timeline — naskah belum disetujui CEO",
      transitionMessage:
        "DEMO: Video Editor menolak perakitan karena naskah belum berstatus disetujui CEO.",
      error: {
        code: "SCRIPT_NOT_APPROVED",
        message: "Naskah wajib disetujui CEO terlebih dahulu sebelum perakitan timeline.",
        retryable: true,
      },
    };
  }

  if (script.scenes.length === 0) {
    return {
      nextStatus: "failed",
      stepLabel: "DEMO: Gagal merakit timeline — daftar scene kosong",
      transitionMessage:
        "DEMO: Video Editor gagal karena naskah tidak memiliki scene untuk disusun.",
      error: {
        code: "EMPTY_SCRIPT_SCENES",
        message: "Naskah yang disetujui tidak memiliki scene.",
        retryable: true,
      },
    };
  }

  const slug = slugifyTopic(brief.topic);
  const timelineRef = `demo://timeline/${task.projectId}/${slug}-${brief.format}.json`;
  const previewRef = `demo://preview/${task.projectId}/${slug}-${brief.format}-preview.mp4`;

  let cursorSecond = 0;
  const clips: TimelineSceneClip[] = script.scenes.map((scene, index) => {
    const startSecond = cursorSecond;
    const endSecond = startSecond + scene.durationSeconds;
    cursorSecond = endSecond;
    const animScene = animationPlan?.scenes.find(
      (item) => item.sceneNumber === scene.sceneNumber,
    );
    const mappedTransition: "cut" | "fade" = animScene
      ? animScene.transitionOut === "flash-cut"
        ? "cut"
        : "fade"
      : index === 0
        ? "fade"
        : "cut";

    return {
      clipId: `clip_${String(scene.sceneNumber).padStart(2, "0")}`,
      sceneNumber: scene.sceneNumber,
      label: scene.label,
      startSecond,
      endSecond,
      durationSeconds: scene.durationSeconds,
      trackType: brief.format,
      caption: scene.onScreenText,
      visualCue: scene.visualCue,
      transition: mappedTransition,
    };
  });

  const artifact: VideoTimelineArtifact = {
    mode: "DEMO",
    projectId: task.projectId,
    sourceScriptRef: script.outputRef,
    format: brief.format,
    targetDurationSeconds: brief.durationSeconds,
    totalDurationSeconds: cursorSecond,
    clips,
    timelineRef,
    previewRef,
  };

  return {
    nextStatus: "completed",
    stepLabel: `DEMO: Timeline ${clips.length} scene (${cursorSecond}d) & mock preview siap`,
    outputRef: timelineRef,
    outputMessage: `DEMO: Timeline ${FORMAT_LABELS[brief.format]} berisi ${clips.length} scene (${cursorSecond}d) selesai dirakit.`,
    additionalOutputRefs: [
      {
        ref: previewRef,
        message: `DEMO: Mock preview referensi (${cursorSecond}d) tersedia di ${previewRef}.`,
      },
    ],
    transitionMessage:
      "DEMO: Video Editor menyelesaikan perakitan timeline scene dan menghasilkan mock preview reference.",
    artifact,
  };
}
