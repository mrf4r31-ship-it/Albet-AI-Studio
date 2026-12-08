import { useState } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Loader2,
  Pause,
  UsersRound,
} from "lucide-react";
import type {
  EmployeeRole,
  RoleAggregateStatus,
  RoleStatusSummary,
  WorkTask,
} from "../../agents/agent-types.ts";
import { EMPLOYEE_SKILL_PROFILES } from "../../agents/employee-skills.ts";
import { AGGREGATE_STATUS_META, ROLE_LABELS } from "./office-meta.ts";

type WorkforceFilter = "all" | "running" | "waiting_user" | "attention" | "completed" | "idle";

const FILTERS: readonly { value: WorkforceFilter; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "running", label: "Aktif" },
  { value: "waiting_user", label: "ACC CEO" },
  { value: "attention", label: "Perhatian" },
  { value: "completed", label: "Selesai" },
  { value: "idle", label: "Standby" },
];

function matchesFilter(status: RoleAggregateStatus, filter: WorkforceFilter): boolean {
  if (filter === "all") return true;
  if (filter === "attention") return status === "failed" || status === "blocked";
  return status === filter;
}

function StatusIcon({
  status,
  animationsActive,
}: {
  status: RoleAggregateStatus;
  animationsActive: boolean;
}) {
  switch (status) {
    case "running":
      return (
        <Loader2
          size={11}
          aria-hidden="true"
          className={animationsActive ? "animate-spin text-emerald-300" : "text-emerald-300"}
        />
      );
    case "waiting_user":
      return <Clock3 size={11} aria-hidden="true" className="text-amber-300" />;
    case "failed":
      return <AlertCircle size={11} aria-hidden="true" className="text-rose-300" />;
    case "blocked":
      return <AlertTriangle size={11} aria-hidden="true" className="text-rose-300" />;
    case "completed":
      return <CheckCircle2 size={11} aria-hidden="true" className="text-emerald-300" />;
    default:
      return <Pause size={10} aria-hidden="true" className="text-slate-400" />;
  }
}

export interface WorkforceMonitorPanelProps {
  roleSummaries: readonly RoleStatusSummary[];
  tasksById: Record<string, WorkTask>;
  selectedRole: EmployeeRole | null;
  animationsActive: boolean;
  onSelectRole: (role: EmployeeRole, taskId?: string) => void;
}

export function WorkforceMonitorPanel({
  roleSummaries,
  tasksById,
  selectedRole,
  animationsActive,
  onSelectRole,
}: WorkforceMonitorPanelProps) {
  const [filter, setFilter] = useState<WorkforceFilter>("all");

  const runningCount = roleSummaries.filter((s) => s.status === "running").length;
  const idleCount = roleSummaries.filter((s) => s.status === "idle").length;
  const waitingCount = roleSummaries.filter((s) => s.status === "waiting_user").length;
  const filtered = roleSummaries.filter((s) => matchesFilter(s.status, filter));

  return (
    <section
      aria-label="Monitor Karyawan AI"
      className="flex flex-col overflow-hidden rounded-2xl border border-[#252D54] bg-[#13182B]"
    >
      <div className="flex items-center justify-between border-b border-[#252D54] px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <Activity size={15} className="text-cyan-400" aria-hidden="true" />
          Tim AI ({roleSummaries.length})
        </h2>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
          <UsersRound size={12} aria-hidden="true" />
          {runningCount} aktif · {waitingCount > 0 ? `${waitingCount} ACC · ` : ""}
          {idleCount} standby
        </span>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[#1E2547] px-3 py-2">
        {FILTERS.map((item) => {
          const active = filter === item.value;
          return (
            <button
              key={item.value}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(item.value)}
              className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition ${
                active
                  ? "border-violet-400/50 bg-violet-500/20 text-violet-100"
                  : "border-[#252D54] bg-[#0B0E1A] text-slate-400 hover:text-slate-200"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="office-scrollbar max-h-[380px] space-y-1.5 overflow-y-auto p-3">
        {filtered.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#252D54] px-3 py-5 text-center text-xs text-slate-400">
            Tidak ada karyawan pada filter ini.
          </p>
        ) : (
          filtered.map((summary) => {
            const meta = AGGREGATE_STATUS_META[summary.status];
            const activeTask = summary.activeTaskId
              ? tasksById[summary.activeTaskId]
              : undefined;
            const skill = EMPLOYEE_SKILL_PROFILES[summary.role];
            const isSelected = selectedRole === summary.role;

            return (
              <button
                key={summary.role}
                type="button"
                onClick={() => onSelectRole(summary.role, summary.activeTaskId)}
                className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                  isSelected
                    ? "border-violet-400/70 bg-[#1A213E]"
                    : "border-[#22294D] bg-[#0B0E1A] hover:border-violet-400/40 hover:bg-[#161C36]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-bold text-white">
                    {ROLE_LABELS[summary.role]}
                  </span>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-medium ${meta.badgeClass}`}
                  >
                    <StatusIcon
                      status={summary.status}
                      animationsActive={animationsActive}
                    />
                    {meta.label}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[10px] text-cyan-300/80">
                  {skill.specialtyTitle}
                </p>
                <p className="mt-0.5 truncate text-[10.5px] text-slate-400">
                  {activeTask?.progress
                    ? `${activeTask.progress.completedSteps}/${activeTask.progress.totalSteps} · ${activeTask.progress.label}`
                    : (activeTask?.currentStep ??
                      activeTask?.title ??
                      "Siaga — siap menerima tugas")}
                </p>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}

export default WorkforceMonitorPanel;
