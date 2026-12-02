import { useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Clock3,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  PanelRightOpen,
  Play,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { EmployeeRole, TaskStatus } from "../../agents/agent-types.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
} from "../../agents/task-orchestrator.ts";
import { canTransition } from "../../agents/task-state-machine.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import {
  FORMAT_LABELS_MAP,
  OFFICE_ROLE_LABELS,
  TONE_LABELS_MAP,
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
    <div className="space-y-5">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1.5 text-[10px] font-semibold tracking-[0.2em] text-violet-300">
            PIPELINE PRODUKSI
          </p>
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
            Daftar Proyek Produksi
          </h1>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            Pantau seluruh proyek berjalan, menunggu persetujuan CEO, selesai, maupun gagal langsung dari TaskStore.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNewProduction}
          className="inline-flex items-center gap-2 rounded-lg bg-violet-500 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
        >
          <Play size={14} aria-hidden="true" />
          Buat Produksi Baru
        </button>
      </section>

      <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="group"
            aria-label="Filter status proyek produksi"
            className="flex flex-wrap gap-1.5"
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
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                    selected
                      ? "border-violet-400/50 bg-violet-500/20 text-violet-100"
                      : "border-white/[0.08] bg-[#080d18] text-slate-400 hover:border-white/15 hover:text-slate-200"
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
              placeholder="Cari topik atau ID proyek..."
              aria-label="Cari proyek produksi"
              className="w-full rounded-lg border border-white/[0.09] bg-[#080d18] py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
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
        <section className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.1] bg-[#0c1220] px-6 py-14 text-center">
          <div className="mb-3 flex size-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] text-slate-400">
            <Clapperboard size={18} aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-white">
            {allRecords.length === 0
              ? "Belum ada proyek produksi"
              : "Tidak ada proyek yang sesuai filter"}
          </h2>
          <p className="mt-1 max-w-md text-xs leading-5 text-slate-400">
            {allRecords.length === 0
              ? "Kirim brief baru melalui CEO Command Center di Beranda / Studio untuk memulai alur produksi otomatis."
              : "Ubah filter status atau kata kunci pencarian untuk menampilkan proyek lainnya."}
          </p>
          {allRecords.length === 0 && (
            <button
              type="button"
              onClick={onCreateNewProduction}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-violet-500 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400"
            >
              <Sparkles size={14} aria-hidden="true" />
              Buka CEO Command Center
            </button>
          )}
        </section>
      ) : (
        <div className="space-y-4">
          {filteredRecords.map((record) => {
            const statusMeta = PROJECT_STATUS_META[record.status];
            const hasScript = Boolean(record.context?.artifacts.script);
            const sceneCount = record.context?.artifacts.script?.scenes.length;
            const canRetryFailed =
              record.failedTask !== undefined &&
              canTransition(record.failedTask, "ready");
            const canCancelAny = record.tasks.some((task) =>
              canTransition(task, "cancelled"),
            );

            return (
              <article
                key={record.projectId}
                className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-500">
                        {record.projectId}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] ${
                          record.mode === "AI"
                            ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                            : "border-violet-400/25 bg-violet-400/10 text-violet-200"
                        }`}
                      >
                        {record.mode}
                      </span>
                      {record.modelUsed && (
                        <span className="rounded border border-cyan-400/25 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[9px] text-cyan-200">
                          {record.modelUsed}
                        </span>
                      )}
                      {record.durationSeconds > 0 && (
                        <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-slate-300">
                          {formatDurationDetailed(record.durationSeconds)}
                        </span>
                      )}
                      {sceneCount !== undefined && (
                        <span className="text-[10px] text-slate-400">
                          {sceneCount} scene
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1.5 text-sm font-semibold text-white sm:text-base">
                      {record.topic}
                    </h2>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {record.tone ? `Gaya ${TONE_LABELS_MAP[record.tone]}` : "Produksi studio"}
                      {record.format ? ` · ${FORMAT_LABELS_MAP[record.format]}` : ""}
                      {record.createdAt ? ` · Dibuat ${formatTimestampShort(record.createdAt)}` : ""}
                      {record.elapsedMs !== undefined
                        ? ` · Selesai dalam ${formatElapsedDuration(record.elapsedMs)}`
                        : ""}
                    </p>
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${statusMeta.badgeClass}`}
                  >
                    {renderProjectStatusIcon(record.status)}
                    {statusMeta.label}
                  </span>
                </div>

                {/* Progress Bar Tahapan Nyata (berdasarkan task completed / total) */}
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">
                      Progres Tahapan ({record.completedTaskCount}/{record.totalTaskCount} tahap selesai)
                    </span>
                    <span className="font-mono font-medium text-slate-200">
                      {record.progressPercent}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`Progres tahapan proyek ${record.topic}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={record.progressPercent}
                    className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]"
                  >
                    <div
                      style={{ width: `${record.progressPercent}%` }}
                      className={`h-full rounded-full transition-[width] duration-300 ${statusMeta.barClass}`}
                    />
                  </div>
                </div>

                {/* Strip 5 Tahap Pipeline (backward-compatible untuk proyek lama 4 tahap) */}
                <ol
                  className={`mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 ${
                    record.tasks.length >= 5 ? "xl:grid-cols-5" : "xl:grid-cols-4"
                  }`}
                >
                  {record.tasks.map((task) => {
                    const stageBadge = TASK_STAGE_BADGE[task.status];
                    const isAnimatorStage = task.role === "animator";
                    return (
                      <li key={task.id}>
                        <button
                          type="button"
                          onClick={() => onOpenRoleDrawer(task.role, task.id)}
                          className={`flex h-full w-full flex-col justify-between rounded-lg border bg-[#080d18] p-2.5 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                            isAnimatorStage
                              ? "border-cyan-400/25 hover:border-fuchsia-400/45"
                              : "border-white/[0.06] hover:border-violet-400/35"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`truncate text-[11px] font-semibold ${
                                isAnimatorStage ? "text-cyan-100" : "text-white"
                              }`}
                            >
                              {OFFICE_ROLE_LABELS[task.role]}
                            </span>
                            <span
                              className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-medium ${stageBadge.className}`}
                            >
                              {stageBadge.label}
                            </span>
                          </div>
                          <p className="mt-1.5 line-clamp-2 text-[10px] leading-4 text-slate-400">
                            {task.error
                              ? `${task.error.code}: ${task.error.message}`
                              : (task.currentStep ?? task.title)}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ol>

                {/* Tombol Aksi */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {record.focusTask && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenRoleDrawer(record.focusTask!.role, record.focusTask!.id)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:border-violet-400/40 hover:bg-violet-500/15"
                      >
                        <PanelRightOpen size={13} aria-hidden="true" />
                        Buka Detail / Drawer
                      </button>
                    )}

                    {hasScript && (
                      <button
                        type="button"
                        onClick={() => onOpenEditor(record.projectId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/20"
                      >
                        <Film size={13} aria-hidden="true" />
                        Edit Storyboard
                      </button>
                    )}

                    {hasScript && onOpenThumbnailLab && (
                      <button
                        type="button"
                        onClick={() => onOpenThumbnailLab(record.projectId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-400/30 bg-fuchsia-500/10 px-3 py-1.5 text-xs font-medium text-fuchsia-100 transition-colors hover:bg-fuchsia-500/20"
                      >
                        <ImageIcon size={13} aria-hidden="true" />
                        Thumbnail
                      </button>
                    )}

                    {hasScript && onOpenAutoPublish && (
                      <button
                        type="button"
                        onClick={() => onOpenAutoPublish(record.projectId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-100 transition-colors hover:bg-emerald-500/20"
                      >
                        <Send size={13} aria-hidden="true" />
                        Auto-Publish
                      </button>
                    )}

                    {hasScript && (
                      <button
                        type="button"
                        onClick={() => onOpenAssets(record.projectId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/20 hover:bg-white/[0.07]"
                      >
                        <FolderOpen size={13} aria-hidden="true" />
                        Ekspor Aset
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {record.waitingTask && (
                      <button
                        type="button"
                        onClick={() => handleApproveProject(record)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
                      >
                        <CheckCircle2 size={13} aria-hidden="true" />
                        Setujui Hook &amp; Naskah
                      </button>
                    )}

                    {canRetryFailed && (
                      <button
                        type="button"
                        onClick={() => handleRetryProject(record)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-400"
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                        Coba Lagi
                      </button>
                    )}

                    {canCancelAny && (
                      <button
                        type="button"
                        onClick={() => handleCancelProject(record)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/20"
                      >
                        <XCircle size={13} aria-hidden="true" />
                        Batalkan
                      </button>
                    )}
                  </div>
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
