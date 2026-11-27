import { useSyncExternalStore } from "react";
import {
  Activity,
  CheckCircle2,
  Clock3,
  Cpu,
  History,
  PanelRightOpen,
  ShieldCheck,
} from "lucide-react";
import type { EmployeeRole } from "../../agents/agent-types.ts";
import { TaskEventLog, taskEventLog } from "../../agents/task-event-log.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
} from "../../agents/task-orchestrator.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import ActivityFeed from "./ActivityFeed.tsx";
import {
  computeProductionHistoryStats,
  deriveProjectRecords,
  formatDurationDetailed,
  formatElapsedDuration,
  formatTimestampShort,
  type ProjectAggregateStatus,
} from "./office-utils.ts";

export interface ProductionHistoryProps {
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  eventLog?: TaskEventLog;
  onOpenRoleDrawer: (role: EmployeeRole, taskId?: string) => void;
}

const STATUS_LABELS: Record<ProjectAggregateStatus, { label: string; className: string }> = {
  running: {
    label: "Berjalan",
    className: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  },
  waiting_user: {
    label: "Menunggu Review",
    className: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  },
  completed: {
    label: "Selesai",
    className: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  },
  failed: {
    label: "Gagal",
    className: "border-rose-400/30 bg-rose-400/10 text-rose-200",
  },
  cancelled: {
    label: "Dibatalkan",
    className: "border-slate-500/30 bg-slate-500/10 text-slate-300",
  },
};

export function ProductionHistory({
  store = taskStore,
  orchestrator = taskOrchestrator,
  eventLog = taskEventLog,
  onOpenRoleDrawer,
}: ProductionHistoryProps) {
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

  const events = useSyncExternalStore(
    (listener) => eventLog.subscribe(listener),
    () => eventLog.getSnapshot(),
    () => eventLog.getSnapshot(),
  );

  const records = deriveProjectRecords(snapshot.tasks, projectsSnapshot);
  const stats = computeProductionHistoryStats(records);

  const approvalEventCount = events.filter((e) => e.type === "approval").length;
  const errorEventCount = events.filter((e) => e.type === "error").length;

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1.5 text-[10px] font-semibold tracking-[0.2em] text-violet-300">
            AUDIT &amp; STATISTIK
          </p>
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
            Riwayat Produksi &amp; Log Audit
          </h1>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            Statistik nyata produksi video, rata-rata waktu penyelesaian, rasio Mode AI vs DEMO, serta catatan kronologis TaskEventLog.
          </p>
        </div>
        <span className="rounded-full border border-white/[0.08] bg-[#0c1220] px-3 py-1.5 text-xs text-slate-300">
          {stats.totalProjects} proyek · {events.length} event tercatat
        </span>
      </section>

      {/* 4 Kartu Statistik Produksi */}
      <section
        aria-label="Statistik riwayat produksi"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <article className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <div className="rounded-lg bg-emerald-400/10 p-2 text-emerald-300">
              <CheckCircle2 size={17} aria-hidden="true" />
            </div>
            <span className="text-[10px] font-medium text-slate-500">
              dari {stats.totalProjects} proyek
            </span>
          </div>
          <p className="mt-4 text-2xl font-semibold tracking-tight text-white">
            {stats.completedProjects}
          </p>
          <p className="mt-1 text-xs font-medium text-slate-300">
            Total Video Selesai
          </p>
          <p className="mt-0.5 text-[10px] text-slate-500">
            {stats.activeProjects} berjalan · {stats.waitingProjects} review ·{" "}
            {stats.failedProjects} gagal
          </p>
        </article>

        <article className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <div className="rounded-lg bg-cyan-400/10 p-2 text-cyan-300">
              <Clock3 size={17} aria-hidden="true" />
            </div>
            <span className="text-[10px] font-medium text-slate-500">
              Waktu nyata
            </span>
          </div>
          <p className="mt-4 text-2xl font-semibold tracking-tight text-white">
            {formatElapsedDuration(stats.averageCompletionMs)}
          </p>
          <p className="mt-1 text-xs font-medium text-slate-300">
            Rata-rata Waktu Selesai
          </p>
          <p className="mt-0.5 text-[10px] text-slate-500">
            {stats.completedProjects > 0
              ? `Dihitung dari ${stats.completedProjects} produksi selesai`
              : "Belum ada produksi selesai"}
          </p>
        </article>

        <article className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <div className="rounded-lg bg-violet-400/10 p-2 text-violet-300">
              <Cpu size={17} aria-hidden="true" />
            </div>
            <span className="text-[10px] font-medium text-slate-500">
              Rasio AI vs DEMO
            </span>
          </div>
          <p className="mt-4 text-2xl font-semibold tracking-tight text-white">
            {stats.totalProjects > 0
              ? `${stats.aiRatioPercent}% / ${stats.demoRatioPercent}%`
              : "—"}
          </p>
          <p className="mt-1 text-xs font-medium text-slate-300">
            AI ({stats.aiProjectCount}) vs DEMO ({stats.demoProjectCount})
          </p>
          <div
            aria-label={`Rasio AI ${stats.aiRatioPercent}% berbanding DEMO ${stats.demoRatioPercent}%`}
            className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]"
          >
            {stats.totalProjects > 0 && (
              <>
                <div
                  style={{ width: `${stats.aiRatioPercent}%` }}
                  className="h-full bg-emerald-400"
                />
                <div
                  style={{ width: `${stats.demoRatioPercent}%` }}
                  className="h-full bg-violet-400"
                />
              </>
            )}
          </div>
        </article>

        <article className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <div className="rounded-lg bg-amber-400/10 p-2 text-amber-300">
              <Activity size={17} aria-hidden="true" />
            </div>
            <span className="text-[10px] font-medium text-slate-500">
              TaskEventLog
            </span>
          </div>
          <p className="mt-4 text-2xl font-semibold tracking-tight text-white">
            {events.length}
          </p>
          <p className="mt-1 text-xs font-medium text-slate-300">
            Total Event Audit
          </p>
          <p className="mt-0.5 text-[10px] text-slate-500">
            {approvalEventCount} persetujuan · {errorEventCount} error tercatat
          </p>
        </article>
      </section>

      {/* Tabel Ringkasan Riwayat Proyek */}
      <section className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#0c1220]">
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-4 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-violet-400/10 p-2 text-violet-200">
              <History size={16} aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Riwayat Eksekusi Proyek
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Ringkasan waktu mulai, selesai, durasi produksi, mode, dan hasil QC tiap proyek
              </p>
            </div>
          </div>
        </div>

        {records.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-xs font-medium text-slate-300">
              Belum ada riwayat proyek produksi
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Proyek yang dijalankan dari CEO Command Center akan otomatis terekam di sini.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] bg-[#080d18] text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3 font-semibold">Proyek &amp; Topik</th>
                  <th className="px-4 py-3 font-semibold">Mode</th>
                  <th className="px-4 py-3 font-semibold">Durasi Video</th>
                  <th className="px-4 py-3 font-semibold">Status &amp; QC</th>
                  <th className="px-4 py-3 font-semibold">Waktu Selesai</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {records.map((record) => {
                  const statusMeta = STATUS_LABELS[record.status];
                  const qcReport = record.context?.artifacts.qcReport;
                  return (
                    <tr
                      key={record.projectId}
                      className="transition-colors hover:bg-white/[0.02]"
                    >
                      <td className="px-4 py-3">
                        <p className="font-medium text-white">{record.topic}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                          {record.projectId} · Dibuat{" "}
                          {formatTimestampShort(record.createdAt)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wider ${
                            record.mode === "AI"
                              ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                              : "border-violet-400/25 bg-violet-400/10 text-violet-200"
                          }`}
                        >
                          {record.mode}
                        </span>
                        {record.modelUsed && (
                          <p className="mt-1 font-mono text-[10px] text-cyan-200">
                            {record.modelUsed}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-200">
                        {record.durationSeconds > 0
                          ? formatDurationDetailed(record.durationSeconds)
                          : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusMeta.className}`}
                          >
                            {statusMeta.label}
                          </span>
                          {qcReport && (
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                                qcReport.passed
                                  ? "text-emerald-300"
                                  : "text-rose-300"
                              }`}
                            >
                              <ShieldCheck size={11} aria-hidden="true" />
                              {qcReport.passed ? "QC Lulus" : "QC Gagal"}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {record.elapsedMs !== undefined
                          ? formatElapsedDuration(record.elapsedMs)
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {record.focusTask && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenRoleDrawer(
                                record.focusTask!.role,
                                record.focusTask!.id,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-violet-400/40 hover:bg-violet-500/15"
                          >
                            <PanelRightOpen size={12} aria-hidden="true" />
                            Detail
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Log Audit Kronologis Lengkap */}
      <ActivityFeed
        eventLog={eventLog}
        store={store}
        maxItems={200}
        onSelectRole={(role, taskId) => onOpenRoleDrawer(role, taskId)}
      />
    </div>
  );
}

export default ProductionHistory;
