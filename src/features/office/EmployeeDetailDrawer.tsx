import { useEffect, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  BatteryCharging,
  Building2,
  CheckCircle2,
  Clock3,
  FileCode2,
  Film,
  History,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import type {
  EmployeeRole,
  TaskEvent,
  TaskStatus,
  WorkTask,
} from "../../agents/agent-types.ts";
import {
  getContentPresetById,
  type ContentPresetId,
} from "../../agents/content-presets.ts";
import {
  getEmployeePresetDirective,
  getEmployeeSkillProfile,
} from "../../agents/employee-skills.ts";
import { TaskEventLog, taskEventLog } from "../../agents/task-event-log.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
  type ProjectArtifacts,
} from "../../agents/task-orchestrator.ts";
import { canTransition } from "../../agents/task-state-machine.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import {
  getCameraMotionLabel,
  getMotionOverlayLabel,
  getTextAnimationLabel,
  getTransitionOutLabel,
} from "../../agents/workers/animator.worker.ts";
import { formatDurationDetailed } from "./office-utils.ts";
import {
  BUILDING_ROOMS,
  employeeCoachingStore,
  getBuildingRoomById,
  type BuildingRoomId,
} from "./office-building.ts";
import { resolveEmployeeBuildingRoom } from "./office-simulation.ts";

export interface EmployeeDetailDrawerProps {
  role: EmployeeRole | null;
  initialTaskId?: string | null;
  activePresetId?: ContentPresetId | null;
  onClose: () => void;
  onSwitchRole?: (role: EmployeeRole) => void;
  onOpenEditor?: (projectId: string) => void;
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  eventLog?: TaskEventLog;
  stepDelayMs?: number;
}

const ROLE_LABELS: Record<EmployeeRole, string> = {
  manager: "Manager Produksi",
  researcher: "Peneliti",
  scriptwriter: "Penulis Naskah",
  animator: "Animator AI",
  creative_director: "Creative Director",
  visual_designer: "Desainer Visual",
  voice_artist: "Pengisi Suara",
  video_editor: "Editor Video",
  thumbnail_designer: "Desainer Thumbnail",
  quality_control: "Quality Control",
  social_publisher: "Social Publisher",
};

const ROLE_DESCRIPTIONS: Record<EmployeeRole, string> = {
  manager: "Mengorkestrasi brief produksi dan pembagian tugas tim.",
  researcher: "Menyusun riset topik, referensi, dan sudut pandang konten.",
  scriptwriter: "Menulis 3 alternatif hook dan naskah scene berdurasi terukur.",
  animator: "Merancang motion graphics, transisi, dan animasi visual tiap scene.",
  creative_director: "Menjaga konsistensi arahan kreatif dan gaya penyampaian.",
  visual_designer: "Menyiapkan arahan visual dan komposisi grafis scene.",
  voice_artist: "Menyiapkan narasi suara sesuai ritme naskah.",
  video_editor: "Merakit timeline scene dan referensi preview produksi.",
  thumbnail_designer:
    "Mengkloning gaya thumbnail dari referensi gambar/video dan merancang 3 variasi CTR tinggi.",
  quality_control:
    "Memvalidasi durasi, kelengkapan scene, dan output secara deterministik.",
  social_publisher:
    "Menulis judul SEO, caption otomatis bebas klise AI, hashtag niche, dan penjadwalan YouTube/TikTok/Reels.",
};

const STATUS_BADGE_MAP: Record<
  TaskStatus,
  { label: string; className: string }
> = {
  queued: {
    label: "Antrean",
    className: "border-slate-500/25 bg-slate-500/10 text-slate-300",
  },
  ready: {
    label: "Siap",
    className: "border-violet-400/25 bg-violet-400/10 text-violet-200",
  },
  running: {
    label: "Aktif",
    className: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  },
  waiting_user: {
    label: "Menunggu Persetujuan",
    className: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  },
  blocked: {
    label: "Terhambat",
    className: "border-rose-400/30 bg-rose-400/10 text-rose-200",
  },
  failed: {
    label: "Gagal",
    className: "border-rose-400/30 bg-rose-400/10 text-rose-200",
  },
  cancelled: {
    label: "Dibatalkan",
    className: "border-slate-500/25 bg-slate-500/10 text-slate-400",
  },
  completed: {
    label: "Selesai",
    className: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  },
};

function renderStatusIcon(status: TaskStatus) {
  switch (status) {
    case "running":
      return <Loader2 size={13} className="motion-safe:animate-spin text-emerald-300" />;
    case "completed":
      return <CheckCircle2 size={13} className="text-emerald-300" />;
    case "waiting_user":
      return <Clock3 size={13} className="text-amber-300" />;
    case "blocked":
    case "failed":
      return <AlertCircle size={13} className="text-rose-300" />;
    case "cancelled":
      return <XCircle size={13} className="text-slate-400" />;
    default:
      return <span className="size-1.5 rounded-full bg-violet-300" />;
  }
}

function formatDateTime(isoString?: string): string {
  if (!isoString) {
    return "—";
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function renderRoleArtifactSection(
  task: WorkTask,
  artifacts?: Readonly<ProjectArtifacts>,
  onOpenEditor?: (projectId: string) => void,
) {
  if (!artifacts) {
    return null;
  }

  if (task.role === "manager" && artifacts.plan) {
    const { plan } = artifacts;
    return (
      <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#080d18] p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-white">Rencana Produksi</p>
          <span className="rounded border border-violet-400/20 bg-violet-400/10 px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] text-violet-200">
            {plan.mode}
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-[11px]">
          <div>
            <dt className="text-slate-500">Topik</dt>
            <dd className="text-slate-200">{plan.brief.topic}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Durasi &amp; Scene</dt>
            <dd className="text-slate-200">
              {formatDurationDetailed(plan.targetDurationSeconds)} · {plan.expectedSceneCount} scene
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Gaya Bahasa</dt>
            <dd className="capitalize text-slate-200">{plan.brief.tone}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Format</dt>
            <dd className="uppercase text-slate-200">{plan.brief.format}</dd>
          </div>
        </dl>
      </div>
    );
  }

  if (task.role === "scriptwriter" && artifacts.script) {
    const { script } = artifacts;
    const modelUsed = script.modelUsed ?? script.model;
    return (
      <div className="space-y-3 rounded-lg border border-white/[0.08] bg-[#080d18] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles size={13} className="text-violet-300" />
            <p className="text-xs font-semibold text-white">
              Hook &amp; Naskah ({script.scenes.length} scene · {formatDurationDetailed(script.totalDurationSeconds)})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onOpenEditor && (
              <button
                type="button"
                onClick={() => onOpenEditor(task.projectId)}
                className="rounded border border-cyan-400/30 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25"
              >
                Edit Storyboard
              </button>
            )}
            {modelUsed && (
              <span
                title="Model Gemini yang berhasil menghasilkan naskah"
                className="rounded border border-cyan-400/25 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[9px] font-medium text-cyan-200"
              >
                {modelUsed}
              </span>
            )}
            <span
              className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${
                script.approved
                  ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                  : "border-amber-400/30 bg-amber-400/10 text-amber-200"
              }`}
            >
              {script.approved ? "Disetujui CEO" : "Menunggu Persetujuan"}
            </span>
            <span className="rounded border border-violet-400/20 bg-violet-400/10 px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] text-violet-200">
              {script.mode}
            </span>
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            3 Alternatif Hook
          </p>
          <ul className="space-y-1.5">
            {script.hooks.map((hook, index) => (
              <li
                key={hook.id}
                className="rounded-md border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] text-violet-200">
                  <span className="font-medium">
                    #{index + 1} · {hook.angle}
                  </span>
                  <span className="text-slate-400">{hook.estimatedSeconds}d</span>
                </div>
                <p className="mt-1 text-slate-200">{hook.text}</p>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Daftar Scene Naskah
          </p>
          <ol className="space-y-1.5">
            {script.scenes.map((scene) => (
              <li
                key={scene.sceneNumber}
                className="rounded-md border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-white">
                    Scene {scene.sceneNumber}: {scene.label}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {scene.durationSeconds}d
                  </span>
                </div>
                <p className="mt-1 text-slate-300">{scene.narration}</p>
                <p className="mt-1 text-[10px] text-slate-400">
                  Teks layar: <span className="text-slate-200">{scene.onScreenText}</span>
                </p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    );
  }

  if (task.role === "animator" && artifacts.animationPlan) {
    const { animationPlan, script } = artifacts;
    return (
      <div className="space-y-3 rounded-lg border border-cyan-400/25 bg-[#080d18] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Wand2 size={13} className="text-fuchsia-300" />
            <p className="text-xs font-semibold text-white">
              Arahan Motion &amp; Animasi ({animationPlan.scenes.length} scene)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onOpenEditor && (
              <button
                type="button"
                onClick={() => onOpenEditor(task.projectId)}
                className="rounded border border-cyan-400/35 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25"
              >
                Ubah di Storyboard
              </button>
            )}
            {animationPlan.modelUsed && (
              <span className="rounded border border-cyan-400/25 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[9px] font-medium text-cyan-200">
                {animationPlan.modelUsed}
              </span>
            )}
            <span
              className={`rounded border px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] ${
                animationPlan.mode === "AI"
                  ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                  : "border-fuchsia-400/25 bg-fuchsia-400/10 text-fuchsia-200"
              }`}
            >
              {animationPlan.mode}
            </span>
          </div>
        </div>

        {animationPlan.fallbackReason && (
          <p className="rounded-md border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
            {animationPlan.fallbackReason}
          </p>
        )}

        <ol className="space-y-2">
          {animationPlan.scenes.map((anim) => {
            const matchedScene = script?.scenes.find(
              (item) => item.sceneNumber === anim.sceneNumber,
            );
            return (
              <li
                key={anim.sceneNumber}
                className="rounded-md border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-white">
                    Scene {anim.sceneNumber}
                    {matchedScene ? `: ${matchedScene.label}` : ""}
                  </span>
                  {matchedScene && (
                    <span className="font-mono text-[10px] text-slate-400">
                      {matchedScene.durationSeconds}d
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px]">
                  <span className="rounded border border-cyan-400/30 bg-cyan-500/10 px-1.5 py-0.5 text-cyan-200">
                    Kamera: {getCameraMotionLabel(anim.cameraMotion)}
                  </span>
                  <span className="rounded border border-fuchsia-400/30 bg-fuchsia-500/10 px-1.5 py-0.5 text-fuchsia-200">
                    Teks: {getTextAnimationLabel(anim.textAnimation)}
                  </span>
                  <span className="rounded border border-violet-400/30 bg-violet-500/10 px-1.5 py-0.5 text-violet-200">
                    Transisi: {getTransitionOutLabel(anim.transitionOut)}
                  </span>
                  <span className="rounded border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-200">
                    Overlay: {getMotionOverlayLabel(anim.motionOverlay)}
                  </span>
                </div>
                {anim.rationale && (
                  <p className="mt-1 text-[10px] leading-4 text-slate-400">
                    {anim.rationale}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  if (task.role === "video_editor" && artifacts.timeline) {
    const { timeline } = artifacts;
    return (
      <div className="space-y-2.5 rounded-lg border border-white/[0.08] bg-[#080d18] p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Film size={13} className="text-cyan-300" />
            <p className="text-xs font-semibold text-white">
              Timeline Video ({timeline.clips.length} clip · {timeline.totalDurationSeconds}d)
            </p>
          </div>
          <span className="rounded border border-violet-400/20 bg-violet-400/10 px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] text-violet-200">
            {timeline.mode}
          </span>
        </div>

        <ol className="space-y-1.5">
          {timeline.clips.map((clip) => (
            <li
              key={clip.clipId}
              className="rounded-md border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 text-[11px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-white">
                  {clip.label}
                </span>
                <span className="font-mono text-[10px] text-cyan-200">
                  {clip.startSecond}s – {clip.endSecond}s ({clip.transition})
                </span>
              </div>
              <p className="mt-0.5 text-[10px] text-slate-400">
                Caption: <span className="text-slate-200">{clip.caption}</span>
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Visual: {clip.visualCue}
              </p>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (task.role === "quality_control" && artifacts.qcReport) {
    const { qcReport } = artifacts;
    return (
      <div className="space-y-2.5 rounded-lg border border-white/[0.08] bg-[#080d18] p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <ShieldCheck
              size={14}
              className={qcReport.passed ? "text-emerald-300" : "text-rose-300"}
            />
            <p className="text-xs font-semibold text-white">
              Laporan Quality Control
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <span
              className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${
                qcReport.passed
                  ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                  : "border-rose-400/30 bg-rose-400/10 text-rose-200"
              }`}
            >
              {qcReport.passed ? "LULUS" : "GAGAL"}
            </span>
            <span className="rounded border border-violet-400/20 bg-violet-400/10 px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] text-violet-200">
              {qcReport.mode}
            </span>
          </div>
        </div>

        <ul className="space-y-1.5">
          {qcReport.checks.map((check) => (
            <li
              key={check.id}
              className="rounded-md border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 text-[11px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-white">{check.label}</span>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                    check.passed ? "text-emerald-300" : "text-rose-300"
                  }`}
                >
                  {check.passed ? (
                    <CheckCircle2 size={12} />
                  ) : (
                    <AlertCircle size={12} />
                  )}
                  {check.passed ? "Valid" : "Gagal"}
                </span>
              </div>
              <p className="mt-1 text-[10px] text-slate-400">{check.detail}</p>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return null;
}

export function EmployeeDetailDrawer(props: EmployeeDetailDrawerProps) {
  if (!props.role) {
    return null;
  }

  return (
    <EmployeeDetailDrawerContent
      key={`${props.role}:${props.initialTaskId ?? ""}`}
      {...props}
      role={props.role}
    />
  );
}

interface EmployeeDetailDrawerContentProps extends EmployeeDetailDrawerProps {
  role: EmployeeRole;
}

function EmployeeDetailDrawerContent({
  role,
  initialTaskId = null,
  activePresetId = null,
  onClose,
  onSwitchRole,
  onOpenEditor,
  store = taskStore,
  orchestrator = taskOrchestrator,
  eventLog = taskEventLog,
  stepDelayMs = 600,
}: EmployeeDetailDrawerContentProps) {
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(initialTaskId);
  const [actionError, setActionError] = useState<string | null>(null);
  const [drawerChatInput, setDrawerChatInput] = useState<string>("");

  const coachingSnapshot = useSyncExternalStore(
    (listener) => employeeCoachingStore.subscribe(listener),
    () => employeeCoachingStore.getSnapshot(),
    () => employeeCoachingStore.getSnapshot(),
  );

  const snapshot = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.getSnapshot(),
    () => store.getSnapshot(),
  );

  useSyncExternalStore(
    (listener) => orchestrator.subscribe(listener),
    () => orchestrator.getProjectsSnapshot(),
    () => orchestrator.getProjectsSnapshot(),
  );

  const allEvents = useSyncExternalStore(
    (listener) => eventLog.subscribe(listener),
    () => eventLog.getSnapshot(),
    () => eventLog.getSnapshot(),
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const roleTasks = snapshot.tasks.filter((task) => task.role === role);
  const roleSummary = store
    .getRoleSummaries()
    .find((summary) => summary.role === role);

  const resolvedTask: WorkTask | undefined =
    (selectedTaskId
      ? roleTasks.find((task) => task.id === selectedTaskId)
      : undefined) ??
    (roleSummary?.activeTaskId
      ? roleTasks.find((task) => task.id === roleSummary.activeTaskId)
      : undefined) ??
    roleTasks[roleTasks.length - 1];

  const artifacts = resolvedTask
    ? orchestrator.getProjectArtifacts(resolvedTask.projectId)
    : undefined;

  const taskEvents: readonly TaskEvent[] = resolvedTask
    ? allEvents.filter((event) => event.taskId === resolvedTask.id).reverse()
    : [];

  const canApprove = resolvedTask?.status === "waiting_user";
  const canRetry =
    resolvedTask !== undefined &&
    resolvedTask.status === "failed" &&
    canTransition(resolvedTask, "ready");
  const canCancel =
    resolvedTask !== undefined && canTransition(resolvedTask, "cancelled");

  const handleApprove = () => {
    if (!resolvedTask || !canApprove) {
      return;
    }
    try {
      setActionError(null);
      orchestrator.approveTask(resolvedTask.id, undefined, { stepDelayMs });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal menyetujui tugas.",
      );
    }
  };

  const handleRetry = () => {
    if (!resolvedTask || !canRetry) {
      return;
    }
    try {
      setActionError(null);
      orchestrator.retryTask(resolvedTask.id, { stepDelayMs });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal menjalankan ulang tugas.",
      );
    }
  };

  const handleCancel = () => {
    if (!resolvedTask || !canCancel) {
      return;
    }
    try {
      setActionError(null);
      orchestrator.cancelTask(resolvedTask.id);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal membatalkan tugas.",
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-xs"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="employee-drawer-title"
        className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-white/[0.09] bg-[#0a0f1b] text-slate-100 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] px-5 py-4">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300">
              Detail Karyawan AI
            </p>
            <h2
              id="employee-drawer-title"
              className="mt-1 truncate text-base font-semibold text-white"
            >
              {ROLE_LABELS[role]}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {ROLE_DESCRIPTIONS[role]}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel detail karyawan"
            className="rounded-lg border border-white/[0.08] bg-white/[0.03] p-1.5 text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {(() => {
            const perf = coachingSnapshot[role];
            const roleStatus = roleSummary?.status ?? "idle";
            const currentRoomId = resolveEmployeeBuildingRoom(
              role,
              roleStatus,
              perf.preferredRoom,
            );
            const currentRoom = getBuildingRoomById(currentRoomId);
            const handleDrawerChatSubmit = (
              event: React.FormEvent<HTMLFormElement>,
            ) => {
              event.preventDefault();
              if (!drawerChatInput.trim()) return;
              const res = employeeCoachingStore.sendMessageToEmployee(
                role,
                drawerChatInput,
                {
                  status: roleStatus,
                  activeTask: resolvedTask,
                  currentRoom: currentRoomId,
                  activePresetId,
                },
              );
              setDrawerChatInput("");
              eventLog.appendEvent({
                taskId: resolvedTask?.id ?? `coaching_${role}`,
                type: "approval",
                message: `Coaching CEO → ${ROLE_LABELS[role]}: ${res.effectTag}`,
              });
            };

            return (
              <section className="space-y-3 rounded-xl border border-violet-400/25 bg-[#0c1220] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Building2 size={14} className="text-violet-300" />
                    <h3 className="text-xs font-semibold text-white">
                      Lokasi Gedung &amp; Coaching Kinerja CEO
                    </h3>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${currentRoom.badgeClass}`}
                  >
                    {currentRoom.floorLabel} · {currentRoom.shortName}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 font-mono text-amber-200">
                    <BatteryCharging size={11} />
                    Energi {perf.energy}%
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-cyan-200">
                    <Sparkles size={11} />
                    Fokus {perf.morale}%
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono font-bold text-emerald-200">
                    <Zap size={11} />
                    Boost +{perf.performanceBoostPct}%
                  </span>
                </div>

                {perf.activeDirective && (
                  <p className="rounded-lg border border-violet-400/20 bg-violet-500/[0.08] px-2.5 py-1.5 text-[11px] text-violet-100">
                    <strong>Arahan CEO Aktif:</strong> {perf.activeDirective}
                  </p>
                )}

                <div className="flex flex-wrap gap-1">
                  {BUILDING_ROOMS.map((room) => (
                    <button
                      key={room.id}
                      type="button"
                      disabled={roleStatus === "running" && room.id !== "workspace"}
                      onClick={() =>
                        employeeCoachingStore.assignRoom(
                          role,
                          room.id as BuildingRoomId,
                        )
                      }
                      className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors disabled:opacity-40 ${
                        currentRoomId === room.id
                          ? "border-cyan-400/50 bg-cyan-500/20 text-cyan-100"
                          : "border-white/10 bg-[#080d18] text-slate-300 hover:text-white"
                      }`}
                    >
                      {room.floorLabel} {room.shortName}
                    </button>
                  ))}
                </div>

                <div className="max-h-[120px] space-y-1.5 overflow-y-auto rounded-lg border border-white/[0.06] bg-[#080d18] p-2.5">
                  {perf.messages.slice(-4).map((msg) => (
                    <div
                      key={msg.id}
                      className={`text-[11px] ${
                        msg.sender === "ceo"
                          ? "text-right text-violet-200"
                          : "text-left text-slate-200"
                      }`}
                    >
                      <span className="font-semibold">
                        {msg.sender === "ceo" ? "CEO: " : `${ROLE_LABELS[role]}: `}
                      </span>
                      <span>{msg.text}</span>
                      {msg.effectTag && (
                        <span className="ml-1.5 font-mono text-[9.5px] text-emerald-300">
                          ({msg.effectTag})
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                <form onSubmit={handleDrawerChatSubmit} className="flex gap-1.5">
                  <input
                    type="text"
                    value={drawerChatInput}
                    onChange={(e) => setDrawerChatInput(e.target.value)}
                    placeholder={`Beri arahan / ajak ngobrol ${ROLE_LABELS[role]}...`}
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#080d18] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!drawerChatInput.trim()}
                    className="inline-flex items-center gap-1 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-400 disabled:opacity-40"
                  >
                    <MessageSquare size={11} />
                    <Send size={11} />
                  </button>
                </form>
              </section>
            );
          })()}

          {(() => {
            const skillProfile = getEmployeeSkillProfile(role);
            const activePreset = getContentPresetById(activePresetId);
            const presetDirective = getEmployeePresetDirective(
              role,
              activePresetId,
            );
            return (
              <section className="space-y-3 rounded-xl border border-cyan-400/25 bg-[#0c1220] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-300">
                      {skillProfile.codename} · Skill Maksimal Rp 0
                    </p>
                    <h3 className="mt-0.5 text-xs font-semibold text-white">
                      {skillProfile.specialtyTitle}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded border border-violet-400/35 bg-violet-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-violet-200">
                      MASTERY {skillProfile.masteryRating}%
                    </span>
                    <span className="rounded border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-emerald-200">
                      Rp 0
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-violet-400 to-emerald-400"
                      style={{ width: `${skillProfile.masteryRating}%` }}
                    />
                  </div>
                  <ul className="space-y-0.5 pt-1 text-[10px] text-slate-300">
                    {skillProfile.qualityBenchmarks.map((bench) => (
                      <li key={bench} className="flex items-start gap-1.5">
                        <span className="mt-0.5 text-emerald-300">✓</span>
                        <span>{bench}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-violet-400/20 bg-violet-500/[0.06] px-3 py-2 text-[11px] leading-4 text-slate-200">
                  <p className="text-[9px] font-semibold uppercase tracking-wider text-violet-200">
                    Arahan Aktif
                    {activePreset ? ` (${activePreset.shortLabel})` : " (Studio)"}
                  </p>
                  <p className="mt-0.5">{presetDirective}</p>
                </div>

                <ul className="space-y-1.5">
                  {skillProfile.coreSkills.map((skill) => (
                    <li
                      key={skill.name}
                      className="rounded-lg border border-white/[0.06] bg-[#080d18] px-3 py-2 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          {skill.name}
                        </span>
                        <span className="rounded border border-cyan-400/25 bg-cyan-500/10 px-1.5 py-0.5 text-[9px] font-medium text-cyan-200">
                          {skill.level}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-emerald-200/90">
                        Tool Rp 0: {skill.zeroCostTool}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {skill.impact}
                      </p>
                    </li>
                  ))}
                </ul>

                <div className="border-t border-white/[0.06] pt-2.5">
                  <p className="mb-1.5 text-[10px] font-medium text-slate-400">
                    Rekan Kolaborasi &amp; Handoff Langsung
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {skillProfile.collaborationPeers.map((peer) => (
                      <button
                        key={peer}
                        type="button"
                        onClick={() => onSwitchRole?.(peer)}
                        disabled={!onSwitchRole}
                        className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] font-medium text-slate-200 transition-colors hover:border-cyan-400/40 hover:bg-cyan-500/10 hover:text-cyan-100 disabled:cursor-default"
                      >
                        {ROLE_LABELS[peer]}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            );
          })()}

          {roleTasks.length > 1 && (
            <div>
              <label
                htmlFor="drawer-task-selector"
                className="mb-1.5 block text-[11px] font-medium text-slate-400"
              >
                Pilih Tugas ({roleTasks.length})
              </label>
              <select
                id="drawer-task-selector"
                value={resolvedTask?.id ?? ""}
                onChange={(event) => setSelectedTaskId(event.target.value)}
                className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2 text-xs text-white focus:border-violet-400/60 focus:outline-none"
              >
                {roleTasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title} ({task.projectId}) — {STATUS_BADGE_MAP[task.status].label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!resolvedTask ? (
            <div className="rounded-xl border border-dashed border-white/[0.1] bg-white/[0.02] px-4 py-8 text-center">
              <p className="text-xs font-medium text-slate-300">
                Belum ada tugas untuk peran ini
              </p>
              <p className="mt-1 text-[11px] leading-4 text-slate-500">
                Peran sedang siaga. Kirim brief baru dari CEO Command Center untuk menugaskan alur produksi.
              </p>
            </div>
          ) : (
            <>
              <section className="space-y-3 rounded-xl border border-white/[0.07] bg-[#0c1220] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-mono text-slate-500">
                      {resolvedTask.projectId} · percobaan #{resolvedTask.attempt}
                    </p>
                    <h3 className="mt-0.5 text-sm font-semibold text-white">
                      {resolvedTask.title}
                    </h3>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${STATUS_BADGE_MAP[resolvedTask.status].className}`}
                  >
                    {renderStatusIcon(resolvedTask.status)}
                    {STATUS_BADGE_MAP[resolvedTask.status].label}
                  </span>
                </div>

                <div className="rounded-lg border border-white/[0.06] bg-[#080d18] px-3 py-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">
                    Tahap Saat Ini
                  </p>
                  <p className="mt-1 text-xs text-slate-200">
                    {resolvedTask.currentStep ?? "Menunggu penjadwalan"}
                  </p>
                  {resolvedTask.progress && (
                    <p className="mt-1 text-[10px] text-cyan-200">
                      Progres nyata: {resolvedTask.progress.completedSteps}/
                      {resolvedTask.progress.totalSteps} · {resolvedTask.progress.label}
                    </p>
                  )}
                </div>

                <dl className="grid grid-cols-3 gap-2 text-[10px]">
                  <div className="rounded-md border border-white/[0.05] bg-white/[0.02] px-2.5 py-1.5">
                    <dt className="text-slate-500">Dibuat</dt>
                    <dd className="mt-0.5 font-mono text-slate-200">
                      {formatDateTime(resolvedTask.createdAt)}
                    </dd>
                  </div>
                  <div className="rounded-md border border-white/[0.05] bg-white/[0.02] px-2.5 py-1.5">
                    <dt className="text-slate-500">Mulai</dt>
                    <dd className="mt-0.5 font-mono text-slate-200">
                      {formatDateTime(resolvedTask.startedAt)}
                    </dd>
                  </div>
                  <div className="rounded-md border border-white/[0.05] bg-white/[0.02] px-2.5 py-1.5">
                    <dt className="text-slate-500">Selesai</dt>
                    <dd className="mt-0.5 font-mono text-slate-200">
                      {formatDateTime(resolvedTask.finishedAt)}
                    </dd>
                  </div>
                </dl>

                {resolvedTask.error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold text-rose-200">
                      <span className="inline-flex items-center gap-1.5">
                        <AlertCircle size={13} />
                        {resolvedTask.error.code}
                      </span>
                      <span className="text-[10px] font-medium">
                        {resolvedTask.error.retryable
                          ? "Dapat diulang (Retryable)"
                          : "Tidak dapat diulang"}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-rose-100/85">
                      {resolvedTask.error.message}
                    </p>
                  </div>
                )}

                {actionError && (
                  <p role="alert" className="text-[11px] text-rose-300">
                    {actionError}
                  </p>
                )}

                {(canApprove || canRetry || canCancel) && (
                  <div className="flex flex-wrap gap-2 border-t border-white/[0.06] pt-3">
                    {canApprove && (
                      <button
                        type="button"
                        onClick={handleApprove}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
                      >
                        <CheckCircle2 size={14} />
                        Setujui Hook &amp; Naskah
                      </button>
                    )}
                    {canRetry && (
                      <button
                        type="button"
                        onClick={handleRetry}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-400"
                      >
                        <RotateCcw size={14} />
                        Coba Lagi (Retry)
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        onClick={handleCancel}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-400/20"
                      >
                        <XCircle size={14} />
                        Batalkan Tugas
                      </button>
                    )}
                  </div>
                )}
              </section>

              <section className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <FileCode2 size={14} className="text-violet-300" />
                  Artefak &amp; Output
                </h3>

                {renderRoleArtifactSection(
                  resolvedTask,
                  artifacts,
                  onOpenEditor
                    ? (projectId) => {
                        onOpenEditor(projectId);
                        onClose();
                      }
                    : undefined,
                )}

                {resolvedTask.outputRefs.length > 0 ? (
                  <ul className="space-y-1.5">
                    {resolvedTask.outputRefs.map((ref) => (
                      <li
                        key={ref}
                        className="truncate rounded-md border border-white/[0.06] bg-[#0c1220] px-3 py-2 font-mono text-[11px] text-cyan-200"
                        title={ref}
                      >
                        {ref}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-lg border border-dashed border-white/[0.08] px-3 py-3 text-[11px] text-slate-500">
                    Belum ada referensi output yang dihasilkan tugas ini.
                  </p>
                )}
              </section>

              <section className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <History size={14} className="text-cyan-300" />
                  Riwayat Event ({taskEvents.length})
                </h3>
                {taskEvents.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-white/[0.08] px-3 py-3 text-[11px] text-slate-500">
                    Belum ada event tercatat untuk tugas ini.
                  </p>
                ) : (
                  <ol className="space-y-2">
                    {taskEvents.map((event) => (
                      <li
                        key={event.id}
                        className="rounded-lg border border-white/[0.06] bg-[#0c1220] px-3 py-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="font-semibold uppercase tracking-wide text-violet-200">
                            {event.type}
                          </span>
                          <time
                            dateTime={event.timestamp}
                            className="font-mono text-slate-500"
                          >
                            {formatDateTime(event.timestamp)}
                          </time>
                        </div>
                        <p className="mt-1 text-xs text-slate-200">
                          {event.message}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

export default EmployeeDetailDrawer;
