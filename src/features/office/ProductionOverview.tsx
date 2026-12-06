import { useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Clock3,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Music2,
  PanelRightOpen,
  Play,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { EmployeeRole, TaskStatus } from "../../agents/agent-types.ts";
import { getAiImageStylePreset } from "../../agents/ai-image-client.ts";
import { BGM_PRESET_OPTIONS } from "../../agents/cinematic-types.ts";
import { getSlangStylePreset } from "../../agents/voice-style-presets.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
} from "../../agents/task-orchestrator.ts";
import { canTransition } from "../../agents/task-state-machine.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import {
  OFFICE_ROLE_LABELS,
  deriveProjectRecords,
  formatDurationDetailed,
  formatElapsedDuration,
  formatTimestampShort,
  type DerivedProjectRecord,
  type ProjectAggregateStatus,
} from "./office-utils.ts";

export interface ProductionOverviewProps {
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  stepDelayMs?: number;
  onOpenRoleDrawer: (role: EmployeeRole, taskId?: string) => void;
  onOpenEditor: (projectId: string) => void;
  onOpenThumbnailLab?: (projectId: string) => void;
  onOpenAutoPublish?: (projectId: string) => void;
  onOpenAssets: (projectId: string) => void;
  onCreateNewProduction: () => void;
}

type ProjectFilterValue = "all" | ProjectAggregateStatus;

const PROJECT_FILTERS: readonly { value: ProjectFilterValue; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "running", label: "Berjalan" },
  { value: "waiting_user", label: "Menunggu Persetujuan" },
  { value: "completed", label: "Selesai" },
  { value: "failed", label: "Gagal" },
  { value: "cancelled", label: "Dibatalkan" },
];

const PROJECT_STATUS_META: Record<
  ProjectAggregateStatus,
  { label: string; badgeClass: string; barClass: string }
> = {
  running: {
    label: "Berjalan",
    badgeClass: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
    barClass: "bg-emerald-400",
  },
  waiting_user: {
    label: "Menunggu Persetujuan",
    badgeClass: "border-amber-400/35 bg-amber-400/10 text-amber-200",
    barClass: "bg-amber-400",
  },
  completed: {
    label: "Selesai",
    badgeClass: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
    barClass: "bg-emerald-400",
  },
  failed: {
    label: "Gagal",
    badgeClass: "border-rose-400/35 bg-rose-400/10 text-rose-200",
    barClass: "bg-rose-400",
  },
  cancelled: {
    label: "Dibatalkan",
    badgeClass: "border-slate-500/30 bg-slate-500/10 text-slate-300",
    barClass: "bg-slate-500",
  },
};

const TASK_STAGE_BADGE: Record<TaskStatus, { label: string; className: string }> = {
  queued: {
    label: "Antrean",
    className: "border-slate-600/30 bg-slate-600/10 text-slate-400",
  },
  ready: {
    label: "Siap",
    className: "border-violet-400/30 bg-violet-400/10 text-violet-200",
  },
  running: {
    label: "Berjalan",
    className: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  },
  waiting_user: {
    label: "Review CEO",
    className: "border-amber-400/35 bg-amber-400/10 text-amber-200",
  },
  blocked: {
    label: "Terhambat",
    className: "border-rose-400/35 bg-rose-400/10 text-rose-200",
  },
  failed: {
    label: "Gagal",
    className: "border-rose-400/35 bg-rose-400/10 text-rose-200",
  },
  cancelled: {
    label: "Batal",
    className: "border-slate-600/30 bg-slate-600/10 text-slate-500",
  },
  completed: {
    label: "Selesai",
    className: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  },
};

function renderProjectStatusIcon(status: ProjectAggregateStatus) {
  switch (status) {
    case "running":
      return <Loader2 size={12} className="motion-safe:animate-spin text-emerald-300" />;
    case "waiting_user":
      return <Clock3 size={12} className="text-amber-300" />;
    case "completed":
      return <CheckCircle2 size={12} className="text-emerald-300" />;
    case "failed":
      return <AlertCircle size={12} className="text-rose-300" />;
    case "cancelled":
      return <XCircle size={12} className="text-slate-400" />;
  }
}

export function ProductionOverview({
  store = taskStore,
  orchestrator = taskOrchestrator,
  stepDelayMs = 600,
  onOpenRoleDrawer,
  onOpenEditor,
  onOpenThumbnailLab,
  onOpenAutoPublish,
  onOpenAssets,
  onCreateNewProduction,
}: ProductionOverviewProps) {
  const [statusFilter, setStatusFilter] = useState<ProjectFilterValue>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedProjectIds, setExpandedProjectIds] = useState<Record<string, boolean>>({});

  const toggleProjectDetails = (projectId: string) => {
    setExpandedProjectIds((prev) => ({
      ...prev,
      [projectId]: !prev[projectId],
    }));
  };

  const snapshot = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.getSnapshot(),
    () => store.getSnapshot(),
  );

  const projectsSnapshot = useSyncExternalStore(
    (listener) => orchestrator.subscribe(listener),
    () => orchestrator.getProjectsSnapshot(),
    () => orchestrator.getProjectsSnapshot(),
  );

  const allRecords = deriveProjectRecords(snapshot.tasks, projectsSnapshot);

  const countsByStatus: Record<ProjectFilterValue, number> = {
    all: allRecords.length,
    running: 0,
    waiting_user: 0,
    completed: 0,
    failed: 0,
    cancelled: 0,
  };
  for (const record of allRecords) {
    countsByStatus[record.status] += 1;
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredRecords = allRecords.filter((record) => {
    if (statusFilter !== "all" && record.status !== statusFilter) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      record.topic.toLowerCase().includes(normalizedQuery) ||
      record.projectId.toLowerCase().includes(normalizedQuery)
    );
  });

  const handleApproveProject = (record: DerivedProjectRecord) => {
    if (!record.waitingTask) {
      return;
    }
    try {
      setActionError(null);
      orchestrator.approveTask(record.waitingTask.id, undefined, { stepDelayMs });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal menyetujui tugas.",
      );
    }
  };

  const handleRetryProject = (record: DerivedProjectRecord) => {
    if (!record.failedTask || !canTransition(record.failedTask, "ready")) {
      return;
    }
    try {
      setActionError(null);
      orchestrator.retryTask(record.failedTask.id, { stepDelayMs });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal mengulang tugas.",
      );
    }
  };

  const handleCancelProject = (record: DerivedProjectRecord) => {
    try {
      setActionError(null);
      orchestrator.cancelProject(record.projectId);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal membatalkan proyek.",
      );
    }
  };

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-1 text-[10px] font-semibold tracking-[0.2em] text-violet-300">
            PROYEK VIDEO SAYA
          </p>
          <h1 className="text-lg font-bold tracking-tight text-white sm:text-2xl">
            Daftar Proyek Video
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Klik proyek untuk langsung memutar preview, sunting naskah, atau unduh video.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNewProduction}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-[0_0_18px_rgba(124,58,237,0.35)] transition hover:from-violet-500 hover:to-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 sm:w-auto"
        >
          <Play size={14} aria-hidden="true" />
          Buat Video Baru
        </button>
      </section>

      <section className="rounded-xl border border-[#252D54] bg-[#13182B] p-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="group"
            aria-label="Filter status proyek produksi"
            className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
          >
            {PROJECT_FILTERS.map((filter) => {
              const selected = statusFilter === filter.value;
              const count = countsByStatus[filter.value];
              return (
                <button
                  key={filter.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setStatusFilter(filter.value)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                    selected
                      ? "border-violet-400/55 bg-violet-500/20 text-violet-100"
                      : "border-white/[0.08] bg-[#0B0E1A] text-slate-400 hover:border-white/15 hover:text-slate-200"
                  }`}
                >
                  <span>{filter.label}</span>
                  <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] leading-none text-slate-200">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Cari judul video..."
              aria-label="Cari proyek produksi"
              className="w-full rounded-xl border border-white/[0.09] bg-[#0B0E1A] py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
            />
          </div>
        </div>

        {actionError && (
          <p
            role="alert"
            className="mt-3 flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
          >
            <AlertCircle size={14} aria-hidden="true" />
            {actionError}
          </p>
        )}
      </section>

      {filteredRecords.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#252D54] bg-[#13182B] px-6 py-12 text-center">
          <div className="mb-3 flex size-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] text-slate-400">
            <Clapperboard size={18} aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-white">
            {allRecords.length === 0
              ? "Belum ada proyek video"
              : "Tidak ada proyek yang sesuai filter"}
          </h2>
          <p className="mt-1 max-w-md text-xs leading-5 text-slate-400">
            {allRecords.length === 0
              ? "Mulai buat video pertama Anda — cukup tulis topik, sistem langsung menyiapkan naskah, ilustrasi Anime 2D, dan suara Ardi."
              : "Coba ubah filter status atau kata kunci pencarian."}
          </p>
          {allRecords.length === 0 && (
            <button
              type="button"
              onClick={onCreateNewProduction}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-violet-500"
            >
              <Sparkles size={14} aria-hidden="true" />
              Buat Video Pertama
            </button>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {filteredRecords.map((record) => {
            const statusMeta = PROJECT_STATUS_META[record.status];
            const hasScript = Boolean(record.context?.artifacts.script);
            const sceneCount = record.context?.artifacts.script?.scenes.length;
            const aspectRatio =
              record.context?.artifacts.mediaConfig?.aspectRatio ??
              record.context?.brief.aspectRatio ??
              "16:9";
            const styleLabel = getAiImageStylePreset(
              record.context?.brief.aiImageStyle,
            ).shortLabel;
            const slangLabel = record.context?.brief.slangStyleId
              ? getSlangStylePreset(record.context.brief.slangStyleId).shortLabel
              : null;
            const bgmId =
              record.context?.artifacts.mediaConfig?.cinematic?.bgmPreset ??
              record.context?.brief.bgmPreset;
            const bgmLabel = bgmId
              ? BGM_PRESET_OPTIONS.find((b) => b.id === bgmId)?.shortLabel
              : null;
            const canRetryFailed =
              record.failedTask !== undefined &&
              canTransition(record.failedTask, "ready");
            const canCancelAny = record.tasks.some((task) =>
              canTransition(task, "cancelled"),
            );
            const isExpanded = Boolean(expandedProjectIds[record.projectId]);

            return (
              <article
                key={record.projectId}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-[#252D54] bg-[#13182B] p-4 shadow-lg transition hover:border-violet-400/40"
              >
                <div className="space-y-3">
                  {/* Baris Status & Info Singkat */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                    >
                      {renderProjectStatusIcon(record.status)}
                      {record.status === "completed" ? "Siap Ditonton" : statusMeta.label}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-slate-300">
                      <span className="rounded-md border border-white/10 bg-[#0B0E1A] px-2 py-0.5">
                        {aspectRatio}
                      </span>
                      {record.durationSeconds > 0 && (
                        <span className="rounded-md border border-white/10 bg-[#0B0E1A] px-2 py-0.5">
                          {formatDurationDetailed(record.durationSeconds)}
                        </span>
                      )}
                      {sceneCount !== undefined && (
                        <span className="rounded-md border border-white/10 bg-[#0B0E1A] px-2 py-0.5 text-slate-400">
                          {sceneCount} scene
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Judul Video */}
                  <div>
                    <h2 className="line-clamp-2 text-sm font-bold leading-snug text-white sm:text-base">
                      {record.topic}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-400">
                      <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 font-medium text-cyan-200">
                        {styleLabel}
                      </span>
                      {slangLabel && (
                        <span className="rounded bg-amber-500/10 px-1.5 py-0.5 font-medium text-amber-200">
                          {slangLabel}
                        </span>
                      )}
                      {bgmLabel && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 font-medium text-emerald-200">
                          <Music2 size={10} aria-hidden="true" />
                          {bgmLabel}
                        </span>
                      )}
                      {record.createdAt && (
                        <span>· {formatTimestampShort(record.createdAt)}</span>
                      )}
                    </div>
                  </div>

                  {/* Progres Ringkas Nyata */}
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">
                        {record.completedTaskCount}/{record.totalTaskCount} tahap selesai
                        {record.elapsedMs !== undefined
                          ? ` · ${formatElapsedDuration(record.elapsedMs)}`
                          : ""}
                      </span>
                      <span className="font-mono font-semibold text-slate-200">
                        {record.progressPercent}%
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`Progres tahapan proyek ${record.topic}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={record.progressPercent}
                      className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]"
                    >
                      <div
                        style={{ width: `${record.progressPercent}%` }}
                        className={`h-full rounded-full transition-[width] duration-300 ${statusMeta.barClass}`}
                      />
                    </div>
                  </div>
                </div>

                {/* Tombol Aksi Utama (1 Klik Mudah di Desktop & Mobile) */}
                <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {record.waitingTask ? (
                      <button
                        type="button"
                        onClick={() => handleApproveProject(record)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                      >
                        <CheckCircle2 size={14} aria-hidden="true" />
                        Setujui Naskah
                      </button>
                    ) : hasScript ? (
                      <button
                        type="button"
                        onClick={() => onOpenEditor(record.projectId)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow transition hover:from-violet-500 hover:to-indigo-500"
                      >
                        <Film size={14} aria-hidden="true" />
                        Buka Video &amp; Editor
                      </button>
                    ) : canRetryFailed ? (
                      <button
                        type="button"
                        onClick={() => handleRetryProject(record)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-violet-500 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-violet-400"
                      >
                        <RotateCcw size={14} aria-hidden="true" />
                        Coba Lagi
                      </button>
                    ) : record.focusTask ? (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenRoleDrawer(record.focusTask!.role, record.focusTask!.id)
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/15 px-3.5 py-2 text-xs font-semibold text-violet-100 transition hover:bg-violet-500/25"
                      >
                        <PanelRightOpen size={14} aria-hidden="true" />
                        Pantau Proses
                      </button>
                    ) : null}

                    {hasScript && onOpenThumbnailLab && (
                      <button
                        type="button"
                        onClick={() => onOpenThumbnailLab(record.projectId)}
                        title="Buat Thumbnail SEO"
                        className="inline-flex items-center gap-1 rounded-xl border border-fuchsia-400/30 bg-fuchsia-500/10 px-2.5 py-2 text-xs font-semibold text-fuchsia-100 transition hover:bg-fuchsia-500/20"
                      >
                        <ImageIcon size={13} aria-hidden="true" />
                        <span className="hidden sm:inline">Thumbnail</span>
                      </button>
                    )}

                    {hasScript && onOpenAutoPublish && (
                      <button
                        type="button"
                        onClick={() => onOpenAutoPublish(record.projectId)}
                        title="Jadwalkan Auto-Publish"
                        className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/20"
                      >
                        <Send size={13} aria-hidden="true" />
                        <span className="hidden sm:inline">Publish</span>
                      </button>
                    )}

                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleProjectDetails(record.projectId)}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0B0E1A] px-2.5 py-2 text-[11px] font-medium text-slate-300 transition hover:border-white/25 hover:text-white"
                    >
                      <span>Rincian</span>
                      {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>
                  </div>

                  {/* Rincian 5 Tahap Pipeline & Aksi Tambahan (Terlipat Rapi) */}
                  {isExpanded && (
                    <div className="space-y-2.5 rounded-xl border border-white/[0.06] bg-[#0B0E1A] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span className="font-mono">{record.projectId}</span>
                        <span>
                          Mode: {record.mode}
                          {record.modelUsed ? ` · ${record.modelUsed}` : ""}
                        </span>
                      </div>

                      <ol className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {record.tasks.map((task) => {
                          const stageBadge = TASK_STAGE_BADGE[task.status];
                          return (
                            <li key={task.id}>
                              <button
                                type="button"
                                onClick={() => onOpenRoleDrawer(task.role, task.id)}
                                className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#13182B] px-2.5 py-2 text-left transition hover:border-violet-400/40"
                              >
                                <span className="truncate text-[11px] font-semibold text-white">
                                  {OFFICE_ROLE_LABELS[task.role]}
                                </span>
                                <span
                                  className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-medium ${stageBadge.className}`}
                                >
                                  {stageBadge.label}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ol>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {record.focusTask && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenRoleDrawer(
                                  record.focusTask!.role,
                                  record.focusTask!.id,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#13182B] px-2.5 py-1 text-[11px] text-slate-200 hover:border-violet-400/40"
                            >
                              <PanelRightOpen size={12} aria-hidden="true" />
                              Detail Tugas
                            </button>
                          )}
                          {hasScript && (
                            <button
                              type="button"
                              onClick={() => onOpenAssets(record.projectId)}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#13182B] px-2.5 py-1 text-[11px] text-slate-200 hover:border-white/25"
                            >
                              <FolderOpen size={12} aria-hidden="true" />
                              Ekspor Aset
                            </button>
                          )}
                        </div>
                        {canCancelAny && (
                          <button
                            type="button"
                            onClick={() => handleCancelProject(record)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20"
                          >
                            <XCircle size={12} aria-hidden="true" />
                            Batalkan
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default ProductionOverview;
