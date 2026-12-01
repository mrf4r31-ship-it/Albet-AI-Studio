import { useState, useSyncExternalStore } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  FileOutput,
  History,
  Info,
} from "lucide-react";
import type {
  EmployeeRole,
  TaskEvent,
  TaskEventType,
} from "../../agents/agent-types.ts";
import { TaskEventLog, taskEventLog } from "../../agents/task-event-log.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";

export interface ActivityFeedProps {
  eventLog?: TaskEventLog;
  store?: TaskStore;
  maxItems?: number;
  onSelectRole?: (role: EmployeeRole, taskId?: string) => void;
}

type EventFilterValue = "all" | TaskEventType;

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

const EVENT_FILTERS: readonly { value: EventFilterValue; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "status", label: "Status" },
  { value: "approval", label: "Persetujuan" },
  { value: "output", label: "Output" },
  { value: "warning", label: "Peringatan" },
  { value: "error", label: "Error" },
];

const EVENT_STYLE_MAP: Record<
  TaskEventType,
  { label: string; badgeClass: string; iconClass: string }
> = {
  status: {
    label: "Status",
    badgeClass: "border-violet-400/25 bg-violet-400/10 text-violet-200",
    iconClass: "text-violet-300",
  },
  progress: {
    label: "Tahap",
    badgeClass: "border-cyan-400/25 bg-cyan-400/10 text-cyan-200",
    iconClass: "text-cyan-300",
  },
  output: {
    label: "Output",
    badgeClass: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
    iconClass: "text-emerald-300",
  },
  approval: {
    label: "Persetujuan",
    badgeClass: "border-amber-400/30 bg-amber-400/10 text-amber-200",
    iconClass: "text-amber-300",
  },
  warning: {
    label: "Peringatan",
    badgeClass: "border-amber-400/30 bg-amber-400/10 text-amber-200",
    iconClass: "text-amber-300",
  },
  error: {
    label: "Error",
    badgeClass: "border-rose-400/30 bg-rose-400/10 text-rose-200",
    iconClass: "text-rose-300",
  },
};

function renderEventIcon(type: TaskEventType) {
  const iconClass = EVENT_STYLE_MAP[type].iconClass;
  switch (type) {
    case "output":
      return <FileOutput size={13} className={iconClass} />;
    case "approval":
      return <CheckCircle2 size={13} className={iconClass} />;
    case "warning":
      return <AlertTriangle size={13} className={iconClass} />;
    case "error":
      return <AlertCircle size={13} className={iconClass} />;
    case "progress":
      return <Clock3 size={13} className={iconClass} />;
    default:
      return <Info size={13} className={iconClass} />;
  }
}

function formatEventTime(isoString: string): string {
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

export function ActivityFeed({
  eventLog = taskEventLog,
  store = taskStore,
  maxItems = 50,
  onSelectRole,
}: ActivityFeedProps) {
  const [activeFilter, setActiveFilter] = useState<EventFilterValue>("all");

  const events = useSyncExternalStore(
    (listener) => eventLog.subscribe(listener),
    () => eventLog.getSnapshot(),
    () => eventLog.getSnapshot(),
  );

  const taskSnapshot = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.getSnapshot(),
    () => store.getSnapshot(),
  );

  const filteredEvents: readonly TaskEvent[] = (
    activeFilter === "all"
      ? events
      : events.filter((event) => event.type === activeFilter)
  )
    .slice(-maxItems)
    .reverse();

  return (
    <section
      aria-labelledby="activity-feed-title"
      className="flex min-h-[260px] flex-col rounded-xl border border-white/[0.07] bg-[#0c1220] text-slate-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-4 sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg bg-cyan-400/10 p-2 text-cyan-200">
            <Activity size={16} />
          </div>
          <div>
            <h2
              id="activity-feed-title"
              className="text-sm font-semibold text-white"
            >
              Activity Feed
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Log kronologis event nyata dari taskEventLog
            </p>
          </div>
        </div>
        <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[10px] font-medium text-slate-300">
          {events.length} event
        </span>
      </div>

      <div
        role="group"
        aria-label="Filter jenis aktivitas"
        className="flex flex-wrap gap-1.5 border-b border-white/[0.05] px-4 py-2.5 sm:px-5"
      >
        {EVENT_FILTERS.map((filter) => {
          const selected = activeFilter === filter.value;
          return (
            <button
              key={filter.value}
              type="button"
              aria-pressed={selected}
              onClick={() => setActiveFilter(filter.value)}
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

      {filteredEvents.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-5 py-8 text-center">
          <div className="mb-2.5 flex size-9 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.025] text-slate-500">
            <History size={15} />
          </div>
          <p className="text-xs font-medium text-slate-300">
            {events.length === 0
              ? "Belum ada aktivitas untuk ditampilkan"
              : "Tidak ada event untuk filter yang dipilih"}
          </p>
          <p className="mt-1 max-w-sm text-[11px] leading-4 text-slate-500">
            {events.length === 0
              ? "Kirim brief dari CEO Command Center untuk memulai produksi dan mencatat event nyata."
              : "Pilih filter Semua untuk melihat seluruh riwayat event."}
          </p>
        </div>
      ) : (
        <ol className="max-h-[420px] flex-1 divide-y divide-white/[0.05] overflow-y-auto px-4 py-2 sm:px-5">
          {filteredEvents.map((event) => {
            const relatedTask = taskSnapshot.tasksById[event.taskId];
            const style = EVENT_STYLE_MAP[event.type];
            const role = relatedTask?.role;
            const roleLabel = role ? ROLE_LABELS[role] : "Sistem";

            return (
              <li key={event.id} className="py-2.5">
                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border border-white/[0.07] bg-[#080d18]"
                    aria-hidden="true"
                  >
                    {renderEventIcon(event.type)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${style.badgeClass}`}
                        >
                          {style.label}
                        </span>
                        {role && onSelectRole ? (
                          <button
                            type="button"
                            onClick={() => onSelectRole(role, relatedTask.id)}
                            className="text-[11px] font-medium text-violet-200 underline-offset-2 hover:underline"
                          >
                            {roleLabel}
                          </button>
                        ) : (
                          <span className="text-[11px] font-medium text-slate-300">
                            {roleLabel}
                          </span>
                        )}
                      </div>
                      <time
                        dateTime={event.timestamp}
                        className="font-mono text-[10px] text-slate-500"
                      >
                        {formatEventTime(event.timestamp)}
                      </time>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-200">
                      {event.message}
                    </p>
                    {relatedTask && (
                      <p className="mt-1 truncate text-[10px] text-slate-500">
                        {relatedTask.title} · {relatedTask.projectId}
                      </p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default ActivityFeed;
