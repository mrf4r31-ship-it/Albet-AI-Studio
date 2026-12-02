import type { WorkTask } from "../../agents/agent-types.ts";
import type { PersistedProjectContext } from "../../agents/task-orchestrator.ts";
import type { SessionVideoAsset } from "./session-video-store.ts";

export type StudioStepId =
  | "brief"
  | "storyboard"
  | "render_thumbnail"
  | "autopublish";

export type StudioStepState =
  | "pending"
  | "active"
  | "waiting_user"
  | "done";

export interface StudioWorkflowStep {
  id: StudioStepId;
  stepNumber: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  state: StudioStepState;
  badgeText: string;
  actionLabel: string;
}

export interface StudioWorkflowInput {
  activeProject?: PersistedProjectContext;
  projectTasks: readonly WorkTask[];
  sessionVideos: readonly SessionVideoAsset[];
  hasAiConfigured: boolean;
}

/**
 * Menghitung status nyata 4 langkah alur produksi dari satu sumber kebenaran
 * (TaskStore + PersistedProjectContext + SessionVideoStore).
 * Tanpa angka progres fiktif.
 */
export function deriveStudioWorkflowSteps(
  input: StudioWorkflowInput,
): readonly StudioWorkflowStep[] {
  const { activeProject, projectTasks, sessionVideos } = input;
  const hasProject = Boolean(activeProject);
  const script = activeProject?.artifacts.script;
  const hasScript = Boolean(script && script.scenes.length > 0);
  const waitingTask = projectTasks.find((t) => t.status === "waiting_user");
  const runningTask = projectTasks.find((t) => t.status === "running");
  const allTasksCompleted =
    projectTasks.length > 0 &&
    projectTasks.every((t) => t.status === "completed");

  const projectVideos = activeProject
    ? sessionVideos.filter((v) => v.projectId === activeProject.projectId)
    : [];
  const hasRenderedVideo = projectVideos.length > 0;

  // Langkah 1: Tulis Brief & Gaya
  const step1State: StudioStepState = hasProject ? "done" : "active";
  const step1Subtitle = hasProject
    ? activeProject!.brief.topic
    : "Tulis topik, pilih gaya video & klik Mulai / Auto-Pilot";
  const step1Badge = hasProject ? "Siap" : "Mulai di sini";

  // Langkah 2: Review ACC & Storyboard
  let step2State: StudioStepState = "pending";
  let step2Badge = "Menunggu brief";
  let step2Subtitle = "Susun naskah, B-Roll/Ilustrasi AI, dan suara per scene";

  if (waitingTask) {
    step2State = "waiting_user";
    step2Badge = "Perlu ACC CEO";
    step2Subtitle = "Draf 3 hook & naskah siap ditinjau dan disetujui";
  } else if (runningTask) {
    step2State = "active";
    step2Badge = "Diproses Tim AI";
    step2Subtitle = runningTask.currentStep ?? runningTask.title;
  } else if (allTasksCompleted && hasScript) {
    step2State = "done";
    step2Badge = `${script!.scenes.length} scene siap`;
    step2Subtitle = "Naskah disetujui & siap disunting visual/suaranya di Editor";
  } else if (hasScript) {
    step2State = "active";
    step2Badge = `${script!.scenes.length} scene`;
    step2Subtitle = "Buka Editor untuk atur B-Roll, ilustrasi, dan suara";
  }

  // Langkah 3: Render Video & Thumbnail
  let step3State: StudioStepState = "pending";
  let step3Badge = "Belum render";
  let step3Subtitle = "Render video .webm di browser & buat 3 variasi thumbnail";

  if (hasRenderedVideo) {
    step3State = "done";
    step3Badge = `${projectVideos.length} video .webm`;
    step3Subtitle = "Video siap diunduh — lanjut buat Thumbnail High-CTR";
  } else if (hasScript && !waitingTask) {
    step3State = "active";
    step3Badge = "Siap render";
    step3Subtitle = "1-klik Auto-Render .webm di Editor atau buat Thumbnail";
  }

  // Langkah 4: Auto-Publish Sosmed WIB
  let step4State: StudioStepState = "pending";
  let step4Badge = "Siap dijadwalkan";
  let step4Subtitle = "Racik caption AI anti-klise & jadwalkan slot prime-time WIB";

  if (hasRenderedVideo) {
    step4State = "active";
    step4Badge = "Lanjut Publish";
    step4Subtitle = "Generate judul SEO, caption & jadwal YouTube/TikTok/Reels";
  } else if (hasScript && allTasksCompleted) {
    step4State = "active";
    step4Badge = "Bisa siapkan caption";
    step4Subtitle = "Siapkan caption AI, hashtag & jadwal tayang WIB sekarang";
  }

  return [
    {
      id: "brief",
      stepNumber: 1,
      title: "1. Brief & Gaya",
      subtitle: step1Subtitle,
      state: step1State,
      badgeText: step1Badge,
      actionLabel: hasProject ? "Buat Baru" : "Isi Topik",
    },
    {
      id: "storyboard",
      stepNumber: 2,
      title: "2. Storyboard & Suara",
      subtitle: step2Subtitle,
      state: step2State,
      badgeText: step2Badge,
      actionLabel: waitingTask ? "Tinjau ACC" : "Buka Editor",
    },
    {
      id: "render_thumbnail",
      stepNumber: 3,
      title: "3. Video & Thumbnail",
      subtitle: step3Subtitle,
      state: step3State,
      badgeText: step3Badge,
      actionLabel: hasRenderedVideo ? "Thumbnail Lab" : "Render / Cover",
    },
    {
      id: "autopublish",
      stepNumber: 4,
      title: "4. Auto-Publish WIB",
      subtitle: step4Subtitle,
      state: step4State,
      badgeText: step4Badge,
      actionLabel: "Atur Publish",
    },
  ];
}
