import { useState, useSyncExternalStore, type CSSProperties } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AlertCircle,
  Bell,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Clapperboard,
  Clock3,
  Film,
  FolderOpen,
  History,
  Image,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Settings,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Wifi,
  Zap,
} from "lucide-react";
import type {
  EmployeeRole,
  RoleAggregateStatus,
  WorkTask,
} from "../../agents/agent-types.ts";
import { TaskEventLog, taskEventLog } from "../../agents/task-event-log.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
} from "../../agents/task-orchestrator.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import ActivityFeed from "./ActivityFeed.tsx";
import CeoCommandCenter from "./CeoCommandCenter.tsx";
import EmployeeDetailDrawer from "./EmployeeDetailDrawer.tsx";

export interface OfficeDashboardProps {
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  eventLog?: TaskEventLog;
  stepDelayMs?: number;
}

type WorkforceFilter =
  | "all"
  | "running"
  | "waiting_user"
  | "attention"
  | "queued"
  | "completed"
  | "idle";

const navigation: { label: string; icon: LucideIcon; active?: boolean }[] = [
  { label: "Kantor", icon: LayoutDashboard, active: true },
  { label: "Produksi", icon: Clapperboard },
  { label: "Editor", icon: Film },
  { label: "Thumbnail Lab", icon: Image },
  { label: "Aset Saya", icon: FolderOpen },
  { label: "Riwayat", icon: History },
  { label: "Pengaturan", icon: Settings },
];

const ROLE_LABELS: Record<EmployeeRole, string> = {
  manager: "Manager Produksi",
  researcher: "Peneliti",
  scriptwriter: "Penulis Naskah",
  creative_director: "Creative Director",
  visual_designer: "Desainer Visual",
  voice_artist: "Pengisi Suara",
  video_editor: "Editor Video",
  thumbnail_designer: "Desainer Thumbnail",
  quality_control: "Quality Control",
};

const OFFICE_SEATS: readonly {
  role: EmployeeRole;
  shortLabel: string;
  position: CSSProperties;
}[] = [
  { role: "researcher", shortLabel: "Riset", position: { left: "17%", top: "18%" } },
  {
    role: "scriptwriter",
    shortLabel: "Naskah",
    position: { left: "45%", top: "15%" },
  },
  {
    role: "creative_director",
    shortLabel: "Creative",
    position: { left: "72%", top: "25%" },
  },
  {
    role: "manager",
    shortLabel: "Manager",
    position: { left: "47%", top: "38%" },
  },
  {
    role: "visual_designer",
    shortLabel: "Visual",
    position: { left: "13%", top: "49%" },
  },
  {
    role: "thumbnail_designer",
    shortLabel: "Thumbnail",
    position: { left: "28%", top: "70%" },
  },
  {
    role: "voice_artist",
    shortLabel: "Audio",
    position: { left: "49%", top: "78%" },
  },
  {
    role: "video_editor",
    shortLabel: "Video",
    position: { left: "67%", top: "51%" },
  },
  {
    role: "quality_control",
    shortLabel: "QC",
    position: { left: "82%", top: "64%" },
  },
];

const AGGREGATE_STATUS_META: Record<
  RoleAggregateStatus,
  {
    label: string;
    dotClass: string;
    badgeClass: string;
    seatBorderClass: string;
  }
> = {
  running: {
    label: "Aktif",
    dotClass: "bg-emerald-300",
    badgeClass: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
    seatBorderClass: "border-emerald-400/50",
  },
  waiting_user: {
    label: "Review",
    dotClass: "bg-amber-300",
    badgeClass: "border-amber-400/35 bg-amber-400/10 text-amber-200",
    seatBorderClass: "border-amber-400/60",
  },
  blocked: {
    label: "Terhambat",
    dotClass: "bg-rose-400",
    badgeClass: "border-rose-400/35 bg-rose-400/10 text-rose-200",
    seatBorderClass: "border-rose-400/60",
  },
  failed: {
    label: "Gagal",
    dotClass: "bg-rose-400",
    badgeClass: "border-rose-400/35 bg-rose-400/10 text-rose-200",
    seatBorderClass: "border-rose-400/60",
  },
  queued: {
    label: "Antrean",
    dotClass: "bg-violet-300",
    badgeClass: "border-violet-400/25 bg-violet-400/10 text-violet-200",
    seatBorderClass: "border-violet-400/40",
  },
  completed: {
    label: "Selesai",
    dotClass: "bg-emerald-300",
    badgeClass: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
    seatBorderClass: "border-emerald-400/35",
  },
  idle: {
    label: "Siaga",
    dotClass: "bg-slate-400",
    badgeClass: "border-slate-500/25 bg-slate-500/10 text-slate-300",
    seatBorderClass: "border-white/15",
  },
};

const WORKFORCE_FILTERS: readonly { value: WorkforceFilter; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "running", label: "Aktif" },
  { value: "waiting_user", label: "Review" },
  { value: "attention", label: "Gagal/Hambat" },
  { value: "queued", label: "Antrean" },
  { value: "completed", label: "Selesai" },
  { value: "idle", label: "Siaga" },
];

function renderAggregateStatusIcon(status: RoleAggregateStatus) {
  switch (status) {
    case "running":
      return (
        <Loader2
          size={11}
          className="shrink-0 text-emerald-300 motion-safe:animate-spin"
        />
      );
    case "waiting_user":
      return <Clock3 size={11} className="shrink-0 text-amber-300" />;
    case "blocked":
    case "failed":
      return <AlertCircle size={11} className="shrink-0 text-rose-300" />;
    case "completed":
      return <CheckCircle2 size={11} className="shrink-0 text-emerald-300" />;
    default:
      return (
        <span
          className={`size-1.5 shrink-0 rounded-full ${AGGREGATE_STATUS_META[status].dotClass}`}
        />
      );
  }
}

function DemoLabel() {
  return (
    <span className="rounded border border-violet-400/20 bg-violet-400/10 px-1.5 py-0.5 text-[9px] font-bold tracking-[0.14em] text-violet-200">
      DEMO
    </span>
  );
}

function formatQcPercent(passedChecks: number, totalChecks: number): string {
  if (totalChecks <= 0) {
    return "—";
  }
  const ratio = (passedChecks / totalChecks) * 100;
  return Number.isInteger(ratio) ? `${ratio}%` : `${ratio.toFixed(1)}%`;
}

function matchesWorkforceFilter(
  status: RoleAggregateStatus,
  filter: WorkforceFilter,
): boolean {
  if (filter === "all") {
    return true;
  }
  if (filter === "attention") {
    return status === "failed" || status === "blocked";
  }
  return status === filter;
}

function OfficeDashboard({
  store = taskStore,
  orchestrator = taskOrchestrator,
  eventLog = taskEventLog,
  stepDelayMs = 600,
}: OfficeDashboardProps) {
  const [workforceFilter, setWorkforceFilter] = useState<WorkforceFilter>("all");
  const [selectedRole, setSelectedRole] = useState<EmployeeRole | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const snapshot = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.getSnapshot(),
    () => store.getSnapshot(),
  );

  const roleSummaries = store.getRoleSummaries();
  const roleSummaryMap = new Map(
    roleSummaries.map((summary) => [summary.role, summary]),
  );

  const tasksByProject = new Map<string, WorkTask[]>();
  for (const task of snapshot.tasks) {
    const existing = tasksByProject.get(task.projectId);
    if (existing) {
      existing.push(task);
    } else {
      tasksByProject.set(task.projectId, [task]);
    }
  }

  let activeProjectCount = 0;
  let completedProjectCount = 0;
  let totalQcChecks = 0;
  let passedQcChecks = 0;
  let qcProjectCount = 0;

  for (const [projectId, projectTasks] of tasksByProject.entries()) {
    const hasNonTerminal = projectTasks.some(
      (task) => task.status !== "completed" && task.status !== "cancelled",
    );
    const allCompleted =
      projectTasks.length > 0 &&
      projectTasks.every((task) => task.status === "completed");

    if (hasNonTerminal) {
      activeProjectCount += 1;
    } else if (allCompleted) {
      completedProjectCount += 1;
    }

    const qcReport = orchestrator.getProjectArtifacts(projectId)?.qcReport;
    if (qcReport) {
      qcProjectCount += 1;
      totalQcChecks += qcReport.checks.length;
      passedQcChecks += qcReport.checks.filter((item) => item.passed).length;
    }
  }

  const runningRolesCount = roleSummaries.filter(
    (summary) => summary.status === "running",
  ).length;
  const waitingReviewCount = snapshot.tasks.filter(
    (task) => task.status === "waiting_user",
  ).length;
  const attentionRolesCount = roleSummaries.filter(
    (summary) => summary.status === "failed" || summary.status === "blocked",
  ).length;
  const idleRolesCount = roleSummaries.filter(
    (summary) => summary.status === "idle",
  ).length;

  const metrics: {
    label: string;
    value: string;
    note: string;
    icon: LucideIcon;
    accent: string;
  }[] = [
    {
      label: "Proyek aktif",
      value: String(activeProjectCount),
      note:
        tasksByProject.size === 0
          ? "Belum ada proyek berjalan"
          : `${tasksByProject.size} total · ${completedProjectCount} selesai`,
      icon: Clapperboard,
      accent: "text-cyan-300 bg-cyan-400/10",
    },
    {
      label: "Tim AI aktif",
      value: String(runningRolesCount),
      note: `dari ${roleSummaries.length} peran · ${idleRolesCount} siaga`,
      icon: UsersRound,
      accent: "text-violet-300 bg-violet-400/10",
    },
    {
      label: "Menunggu review",
      value: String(waitingReviewCount),
      note:
        waitingReviewCount > 0
          ? "Perlu persetujuan CEO"
          : "Tidak ada antrean review",
      icon: ListChecks,
      accent: "text-amber-300 bg-amber-400/10",
    },
    {
      label: "Skor QC",
      value: formatQcPercent(passedQcChecks, totalQcChecks),
      note:
        qcProjectCount > 0
          ? `${passedQcChecks}/${totalQcChecks} cek lulus (${qcProjectCount} proyek)`
          : "Belum ada validasi QC",
      icon: ShieldCheck,
      accent: "text-emerald-300 bg-emerald-400/10",
    },
  ];

  const filteredRoleSummaries = roleSummaries.filter((summary) =>
    matchesWorkforceFilter(summary.status, workforceFilter),
  );

  const openRoleDrawer = (role: EmployeeRole, taskId?: string) => {
    setSelectedRole(role);
    setSelectedTaskId(taskId ?? null);
  };

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 lg:flex">
      <aside className="hidden w-[228px] shrink-0 flex-col border-r border-white/[0.07] bg-[#0a0f1b] px-4 py-5 lg:flex">
        <div className="mb-9 flex items-center gap-3 px-2">
          <div className="flex size-10 items-center justify-center rounded-xl border border-violet-300/20 bg-violet-400/10 text-violet-200">
            <Sparkles size={20} />
          </div>
          <div>
            <p className="text-[13px] font-semibold leading-4 text-white">
              Albet AI Studio
            </p>
            <p className="mt-1 text-[10px] tracking-wide text-slate-500">
              CREATIVE WORKSPACE
            </p>
          </div>
        </div>

        <p className="mb-3 px-3 text-[10px] font-semibold tracking-[0.18em] text-slate-600">
          WORKSPACE
        </p>
        <nav aria-label="Navigasi utama" className="space-y-1">
          {navigation.map(({ label, icon: Icon, active }) => (
            <a
              key={label}
              href="#"
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition-colors ${
                active
                  ? "border border-violet-300/10 bg-violet-400/10 font-medium text-violet-100"
                  : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
              }`}
            >
              <Icon size={16} strokeWidth={1.8} />
              {label}
              {active && (
                <span className="ml-auto size-1.5 rounded-full bg-violet-300" />
              )}
            </a>
          ))}
        </nav>

        <div className="mt-auto rounded-xl border border-white/[0.07] bg-white/[0.025] p-3.5">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-medium text-slate-300">
            <Zap size={14} className="text-violet-300" />
            Studio workspace
          </div>
          <p className="text-[10px] leading-4 text-slate-500">
            Dashboard operasional Albet AI Studio terhubung langsung ke TaskStore.
          </p>
          <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
            <span className="text-[10px] text-slate-500">Worker deterministik</span>
            <DemoLabel />
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="border-b border-white/[0.07] bg-[#0a0f1b]/90">
          <div className="flex min-h-[72px] items-center justify-between gap-4 px-4 sm:px-6 xl:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-300/20 bg-violet-400/10 text-violet-200 lg:hidden">
                <Sparkles size={18} />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">
                  Albet AI Studio
                  <span className="hidden font-normal text-slate-500 sm:inline">
                    {" "}
                    / Kantor
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Workspace utama
                </p>
              </div>
              <ChevronDown size={14} className="hidden text-slate-500 sm:block" />
            </div>

            <div className="flex items-center gap-2 sm:gap-4">
              <div className="hidden items-center gap-2 rounded-full border border-emerald-400/15 bg-emerald-400/[0.06] px-3 py-1.5 sm:flex">
                <Wifi size={13} className="text-emerald-300" />
                <span className="text-[11px] font-medium text-emerald-200">
                  Online
                </span>
                <span className="text-slate-700">/</span>
                <span className="text-[11px] text-slate-400">
                  Runner Deterministik · DEMO
                </span>
              </div>
              <span className="rounded-full border border-emerald-400/15 px-2.5 py-1 text-[10px] text-emerald-200 sm:hidden">
                Online · DEMO
              </span>
              <div className="relative flex size-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.025] text-slate-400">
                <Bell size={16} />
                {waitingReviewCount > 0 && (
                  <span className="absolute right-2 top-2 size-1.5 rounded-full bg-amber-300" />
                )}
                <span className="sr-only">
                  {waitingReviewCount > 0
                    ? `${waitingReviewCount} tugas menunggu persetujuan`
                    : "Tidak ada notifikasi tertunda"}
                </span>
              </div>
              <div className="hidden size-9 items-center justify-center rounded-full bg-gradient-to-br from-violet-400 to-cyan-400 text-xs font-bold text-[#101321] sm:flex">
                A
              </div>
            </div>
          </div>

          <nav
            aria-label="Navigasi workspace"
            className="flex gap-1 overflow-x-auto border-t border-white/[0.05] px-4 py-2 lg:hidden"
          >
            {navigation.map(({ label, icon: Icon, active }) => (
              <a
                key={label}
                href="#"
                aria-current={active ? "page" : undefined}
                className={`flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-xs ${
                  active
                    ? "bg-violet-400/10 text-violet-100"
                    : "text-slate-500"
                }`}
              >
                <Icon size={14} />
                {label}
              </a>
            ))}
          </nav>
        </header>

        <main className="mx-auto max-w-[1740px] space-y-5 px-4 py-5 sm:px-6 xl:px-8 xl:py-7">
          <section className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="mb-1.5 flex items-center gap-2">
                <p className="text-[10px] font-semibold tracking-[0.2em] text-violet-300">
                  OVERVIEW
                </p>
                <DemoLabel />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
                Selamat datang di kantor
              </h1>
              <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                Pantau ruang kerja, status pipeline nyata, dan aktivitas tim AI Anda.
              </p>
            </div>
            <div className="hidden items-center gap-2 text-[11px] text-slate-400 sm:flex">
              <CircleDot size={13} className="text-emerald-300" />
              Sinkron langsung dengan TaskStore ({snapshot.tasks.length} task)
            </div>
          </section>

          <section
            aria-label="Ringkasan KPI operasional"
            className="grid grid-cols-2 gap-3 xl:grid-cols-4"
          >
            {metrics.map(({ label, value, note, icon: Icon, accent }) => (
              <article
                key={label}
                className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4 sm:p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className={`rounded-lg p-2 ${accent}`}>
                    <Icon size={17} />
                  </div>
                  <DemoLabel />
                </div>
                <p className="mt-4 text-2xl font-semibold tracking-tight text-white">
                  {value}
                </p>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
                  <span className="text-xs font-medium text-slate-300">
                    {label}
                  </span>
                  <span className="text-[10px] text-slate-500">{note}</span>
                </div>
              </article>
            ))}
          </section>

          <section className="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_360px]">
            <section
              aria-labelledby="office-title"
              className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#0c1220]"
            >
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3.5 sm:px-5">
                <div>
                  <h2
                    id="office-title"
                    className="text-sm font-semibold text-white"
                  >
                    Office floor
                  </h2>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Klik badge workstation untuk melihat detail tugas, artefak, dan aksi
                  </p>
                </div>
                <DemoLabel />
              </div>

              <div className="relative isolate aspect-[16/9] min-h-[240px] overflow-hidden bg-[#10182a] sm:min-h-[300px]">
                <img
                  src="/assets/office-bg.png"
                  alt="Ilustrasi kantor isometrik Albet AI Studio"
                  className="absolute inset-0 size-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#080d18]/55 via-transparent to-[#080d18]/15" />

                {OFFICE_SEATS.map(({ role, shortLabel, position }) => {
                  const summary = roleSummaryMap.get(role);
                  const status: RoleAggregateStatus = summary?.status ?? "idle";
                  const meta = AGGREGATE_STATUS_META[status];
                  const isSelected = selectedRole === role;

                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => openRoleDrawer(role, summary?.activeTaskId)}
                      style={position}
                      title={`${ROLE_LABELS[role]}: ${meta.label}`}
                      aria-label={`Buka detail ${ROLE_LABELS[role]}, status ${meta.label}`}
                      className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-md border bg-[#090e1b]/92 px-2 py-1 text-left shadow-lg shadow-black/40 backdrop-blur-sm transition-colors hover:bg-[#11192e] focus:outline-none focus:ring-2 focus:ring-violet-400/60 sm:gap-2 sm:px-2.5 sm:py-1.5 ${
                        isSelected
                          ? "border-violet-300 ring-2 ring-violet-400/40"
                          : meta.seatBorderClass
                      }`}
                    >
                      {renderAggregateStatusIcon(status)}
                      <span className="whitespace-nowrap text-[9px] font-semibold leading-none text-white sm:text-[10px]">
                        {shortLabel}
                      </span>
                      <span className="hidden whitespace-nowrap text-[9px] leading-none text-slate-300 sm:inline">
                        · {meta.label}
                      </span>
                    </button>
                  );
                })}

                <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-md border border-white/10 bg-[#080d18]/85 px-2.5 py-1 text-[9px] text-slate-300 backdrop-blur-sm sm:bottom-3 sm:left-3 sm:text-[10px]">
                  <span className="size-1.5 rounded-full bg-violet-300" />
                  {OFFICE_SEATS.length} workstation
                  <span className="text-slate-600">·</span>
                  {runningRolesCount} aktif
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/[0.06] px-4 py-3 text-[10px] text-slate-400 sm:px-5">
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-emerald-300" />
                  Aktif / Selesai
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-amber-300" />
                  Menunggu Review
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-rose-400" />
                  Gagal / Terhambat
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-slate-400" />
                  Siaga / Antrean
                </span>
                <span className="ml-auto text-slate-500">
                  Sumber: TaskStore nyata
                </span>
              </div>
            </section>

            <section
              aria-labelledby="workforce-title"
              className="flex flex-col rounded-xl border border-white/[0.07] bg-[#0c1220]"
            >
              <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-4">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-cyan-400/10 p-2 text-cyan-200">
                    <UsersRound size={16} />
                  </div>
                  <div>
                    <h2
                      id="workforce-title"
                      className="text-sm font-semibold text-white"
                    >
                      AI Workforce Monitor
                    </h2>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      {runningRolesCount} aktif · {waitingReviewCount} review ·{" "}
                      {attentionRolesCount} perlu perhatian
                    </p>
                  </div>
                </div>
                <DemoLabel />
              </div>

              <div
                role="group"
                aria-label="Filter status karyawan AI"
                className="flex flex-wrap gap-1.5 border-b border-white/[0.05] px-4 py-2.5"
              >
                {WORKFORCE_FILTERS.map((filter) => {
                  const selected = workforceFilter === filter.value;
                  return (
                    <button
                      key={filter.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setWorkforceFilter(filter.value)}
                      className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                        selected
                          ? "border-violet-400/40 bg-violet-500/20 text-violet-100"
                          : "border-white/[0.07] bg-white/[0.02] text-slate-400 hover:border-white/15 hover:text-slate-200"
                      }`}
                    >
                      {filter.label}
                    </button>
                  );
                })}
              </div>

              <div className="max-h-[420px] space-y-2 overflow-y-auto p-3.5">
                {filteredRoleSummaries.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/[0.09] px-3 py-6 text-center">
                    <p className="text-xs font-medium text-slate-300">
                      Tidak ada karyawan dengan status ini
                    </p>
                    <p className="mt-1 text-[10px] text-slate-500">
                      Pilih filter Semua untuk melihat seluruh peran tim AI.
                    </p>
                  </div>
                ) : (
                  filteredRoleSummaries.map((summary) => {
                    const meta = AGGREGATE_STATUS_META[summary.status];
                    const activeTask = summary.activeTaskId
                      ? snapshot.tasksById[summary.activeTaskId]
                      : undefined;
                    const stepLabel = activeTask?.progress
                      ? `${activeTask.progress.completedSteps}/${activeTask.progress.totalSteps} · ${activeTask.progress.label}`
                      : (activeTask?.currentStep ??
                        activeTask?.title ??
                        "Siaga — belum ada tugas");
                    const isSelected = selectedRole === summary.role;

                    return (
                      <button
                        key={summary.role}
                        type="button"
                        onClick={() =>
                          openRoleDrawer(summary.role, summary.activeTaskId)
                        }
                        className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-violet-400/50 ${
                          isSelected
                            ? "border-violet-400/50 bg-violet-500/10"
                            : "border-white/[0.06] bg-[#080d18] hover:border-white/15 hover:bg-white/[0.03]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-medium text-white">
                            {ROLE_LABELS[summary.role]}
                          </span>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                          >
                            {renderAggregateStatusIcon(summary.status)}
                            {meta.label}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[11px] text-slate-400">
                          {stepLabel}
                        </p>
                        {summary.totalTasks > 0 && (
                          <p className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-500">
                            <Activity size={10} />
                            {summary.totalTasks} tugas · {summary.counts.completed} selesai
                          </p>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </section>
          </section>

          <section className="grid items-start gap-5 xl:grid-cols-2">
            <CeoCommandCenter
              store={store}
              orchestrator={orchestrator}
              stepDelayMs={stepDelayMs}
            />
            <ActivityFeed
              eventLog={eventLog}
              store={store}
              onSelectRole={(role, taskId) => openRoleDrawer(role, taskId)}
            />
          </section>
        </main>
      </div>

      <EmployeeDetailDrawer
        role={selectedRole}
        initialTaskId={selectedTaskId}
        onClose={() => {
          setSelectedRole(null);
          setSelectedTaskId(null);
        }}
        store={store}
        orchestrator={orchestrator}
        eventLog={eventLog}
        stepDelayMs={stepDelayMs}
      />
    </div>
  );
}

export default OfficeDashboard;
