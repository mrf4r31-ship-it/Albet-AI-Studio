import { useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  FileText,
  Film,
  Loader2,
  Mic,
  Play,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { EmployeeRole, TaskStatus, WorkTask } from "../../agents/agent-types.ts";
import {
  CONTENT_PRESETS,
  CONTENT_PRESET_CATEGORIES,
  getContentPresetById,
  type ContentPresetCategoryId,
  type ContentPresetId,
} from "../../agents/content-presets.ts";
import {
  BRIEF_DURATIONS,
  BRIEF_FORMATS,
  BRIEF_TONES,
  TaskOrchestrator,
  formatDurationShort,
  taskOrchestrator,
  validateProductionBrief,
  type BriefDurationSeconds,
  type BriefFormat,
  type BriefTone,
} from "../../agents/task-orchestrator.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import { getExpectedSceneCount } from "../../agents/workers/scriptwriter.worker.ts";

export interface CeoCommandCenterProps {
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  stepDelayMs?: number;
  activeProjectId?: string | null;
  onProjectStarted?: (projectId: string) => void;
  onOpenEditor?: (projectId: string) => void;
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
};

const TONE_OPTIONS: readonly { value: BriefTone; label: string }[] = [
  { value: "edukatif", label: "Edukatif" },
  { value: "santai", label: "Santai" },
  { value: "profesional", label: "Profesional" },
  { value: "energik", label: "Energik" },
  { value: "storytelling", label: "Storytelling" },
];

const FORMAT_OPTIONS: readonly {
  value: BriefFormat;
  label: string;
  description: string;
}[] = [
  { value: "voice", label: "Voice", description: "Narasi suara + visual" },
  { value: "text", label: "Text", description: "Teks layar + visual" },
];

const STATUS_BADGE_MAP: Record<
  TaskStatus,
  { label: string; className: string; dotClassName: string }
> = {
  queued: {
    label: "Antrean",
    className: "border-slate-500/25 bg-slate-500/10 text-slate-300",
    dotClassName: "bg-slate-400",
  },
  ready: {
    label: "Siap",
    className: "border-violet-400/25 bg-violet-400/10 text-violet-200",
    dotClassName: "bg-violet-300",
  },
  running: {
    label: "Berjalan",
    className: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
    dotClassName: "bg-emerald-300",
  },
  waiting_user: {
    label: "Perlu Persetujuan",
    className: "border-amber-400/30 bg-amber-400/10 text-amber-200",
    dotClassName: "bg-amber-300",
  },
  blocked: {
    label: "Terhambat",
    className: "border-rose-400/30 bg-rose-400/10 text-rose-200",
    dotClassName: "bg-rose-400",
  },
  failed: {
    label: "Gagal",
    className: "border-rose-400/30 bg-rose-400/10 text-rose-200",
    dotClassName: "bg-rose-400",
  },
  cancelled: {
    label: "Dibatalkan",
    className: "border-slate-500/25 bg-slate-500/10 text-slate-400",
    dotClassName: "bg-slate-500",
  },
  completed: {
    label: "Selesai",
    className: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
    dotClassName: "bg-emerald-300",
  },
};

function renderStatusIcon(status: TaskStatus) {
  switch (status) {
    case "running":
      return <Loader2 size={13} className="animate-spin text-emerald-300" />;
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
      return <span className={`size-1.5 rounded-full ${STATUS_BADGE_MAP[status].dotClassName}`} />;
  }
}

export function CeoCommandCenter({
  store = taskStore,
  orchestrator = taskOrchestrator,
  stepDelayMs = 600,
  activeProjectId: controlledProjectId,
  onProjectStarted,
  onOpenEditor,
}: CeoCommandCenterProps) {
  const [topic, setTopic] = useState("");
  const [selectedCategory, setSelectedCategory] =
    useState<ContentPresetCategoryId | "all">("all");
  const [contentPresetId, setContentPresetId] = useState<ContentPresetId | "">(
    "listicle",
  );
  const [durationSeconds, setDurationSeconds] =
    useState<BriefDurationSeconds>(30);
  const [tone, setTone] = useState<BriefTone>(BRIEF_TONES[0]);
  const [format, setFormat] = useState<BriefFormat>(BRIEF_FORMATS[0]);
  const [formError, setFormError] = useState<string | null>(null);
  const [localProjectId, setLocalProjectId] = useState<string | null>(null);

  const activePreset = getContentPresetById(contentPresetId || undefined);
  const visiblePresets =
    selectedCategory === "all"
      ? CONTENT_PRESETS
      : CONTENT_PRESETS.filter((item) => item.category === selectedCategory);

  const handleSelectPreset = (nextId: ContentPresetId | "") => {
    setContentPresetId(nextId);
    const chosen = getContentPresetById(nextId || undefined);
    if (chosen) {
      setDurationSeconds(chosen.recommendedDurationSeconds);
      setTone(chosen.recommendedTone);
    }
  };

  const snapshot = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.getSnapshot(),
    () => store.getSnapshot(),
  );

  const resolvedProjectId =
    controlledProjectId !== undefined
      ? controlledProjectId
      : (localProjectId ??
        snapshot.tasks[snapshot.tasks.length - 1]?.projectId ??
        null);

  const activeTasks: readonly WorkTask[] = resolvedProjectId
    ? snapshot.tasks.filter((task) => task.projectId === resolvedProjectId)
    : [];

  const waitingApprovalTask = activeTasks.find(
    (task) => task.status === "waiting_user",
  );

  const hasActivePipeline = activeTasks.some(
    (task) =>
      task.status === "queued" ||
      task.status === "ready" ||
      task.status === "running" ||
      task.status === "waiting_user",
  );

  const isCompleted =
    activeTasks.length > 0 &&
    activeTasks.every((task) => task.status === "completed");

  const expectedScenes = getExpectedSceneCount(durationSeconds);
  const isLongFormSelected = durationSeconds >= 180;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const validation = validateProductionBrief({
      topic,
      durationSeconds,
      tone,
      format,
      ...(contentPresetId ? { contentPresetId } : {}),
    });

    if (!validation.valid) {
      setFormError(validation.errors[0] ?? "Periksa kembali input brief Anda.");
      return;
    }

    setFormError(null);
    const plan = orchestrator.startProduction(validation.normalized, {
      stepDelayMs,
    });
    setLocalProjectId(plan.projectId);
    onProjectStarted?.(plan.projectId);
  };

  const handleApprove = () => {
    if (!waitingApprovalTask) {
      return;
    }
    orchestrator.approveTask(waitingApprovalTask.id, undefined, { stepDelayMs });
  };

  const handleCancelProject = () => {
    if (!resolvedProjectId) {
      return;
    }
    orchestrator.cancelProject(resolvedProjectId);
  };

  return (
    <section
      aria-labelledby="ceo-command-center-title"
      className="rounded-xl border border-white/[0.07] bg-[#0c1220] text-slate-100"
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-4 sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg bg-violet-400/10 p-2 text-violet-200">
            <Sparkles size={16} />
          </div>
          <div>
            <h2
              id="ceo-command-center-title"
              className="text-sm font-semibold text-white"
            >
              CEO Command Center
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Kirim brief untuk membuat alur produksi otomatis
            </p>
          </div>
        </div>
        <span className="rounded border border-violet-400/20 bg-violet-400/10 px-1.5 py-0.5 text-[9px] font-bold tracking-[0.14em] text-violet-200">
          DEMO
        </span>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4 p-4 sm:p-5">
        <div className="space-y-2 rounded-xl border border-cyan-400/20 bg-[#080d18] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-white">
                Preset Kategori Konten Profesional (13 Jenis · Rp 0)
              </p>
              <p className="text-[10px] text-slate-400">
                Memilih preset otomatis mengatur strategi 10 karyawan: gaya bahasa, emosi suara, tempo, motion, BGM &amp; SFX.
              </p>
            </div>
            <span className="rounded border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-emerald-200">
              PRINSIP Rp 0
            </span>
          </div>

          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                selectedCategory === "all"
                  ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100"
                  : "border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-slate-200"
              }`}
            >
              Semua (13)
            </button>
            {CONTENT_PRESET_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                  selectedCategory === cat.id
                    ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100"
                    : "border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-slate-200"
                }`}
              >
                {cat.shortLabel}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {visiblePresets.map((preset) => {
              const selected = contentPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    selected
                      ? "border-violet-400/60 bg-violet-500/20 text-white"
                      : "border-white/[0.07] bg-[#0c1220] text-slate-300 hover:border-white/20 hover:text-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[11px] font-semibold">
                      {preset.shortLabel}
                    </span>
                    <span className="shrink-0 font-mono text-[9px] text-cyan-200/80">
                      {preset.recommendedAspectRatio}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[9px] text-slate-400">
                    {preset.recommendedTtsRate.toFixed(2)}x · {preset.voiceEmotions[0]}
                  </p>
                </button>
              );
            })}
          </div>

          {activePreset && (
            <div className="rounded-lg border border-white/[0.07] bg-[#0c1220] p-2.5 text-[10px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-violet-200">
                  {activePreset.label}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTopic(activePreset.exampleTopic);
                    if (formError) {
                      setFormError(null);
                    }
                  }}
                  className="rounded border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-medium text-cyan-200 transition-colors hover:bg-cyan-500/20"
                >
                  Pakai Contoh Topik
                </button>
              </div>
              <p className="mt-1 text-slate-300">{activePreset.description}</p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[9px]">
                <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-slate-300">
                  Alur: {activePreset.storyStructure.join(" → ")}
                </span>
                <span className="rounded border border-amber-400/25 bg-amber-500/10 px-1.5 py-0.5 text-amber-200">
                  Suara: {activePreset.voiceEmotions.join(" + ")} ({activePreset.recommendedTtsRate.toFixed(2)}x)
                </span>
                <span className="rounded border border-cyan-400/25 bg-cyan-500/10 px-1.5 py-0.5 text-cyan-200">
                  BGM: {activePreset.bgmDescription}
                </span>
              </div>
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="ceo-brief-topic"
            className="mb-1.5 block text-xs font-medium text-slate-200"
          >
            Topik Video <span className="text-rose-400">*</span>
          </label>
          <input
            id="ceo-brief-topic"
            name="topic"
            type="text"
            required
            maxLength={180}
            value={topic}
            onChange={(event) => {
              setTopic(event.target.value);
              if (formError) {
                setFormError(null);
              }
            }}
            placeholder="Contoh: 3 kebiasaan pagi untuk meningkatkan fokus kerja"
            aria-invalid={formError !== null}
            aria-describedby={formError ? "ceo-brief-topic-error" : undefined}
            className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
          />
          {formError && (
            <p
              id="ceo-brief-topic-error"
              role="alert"
              className="mt-1.5 flex items-center gap-1.5 text-[11px] text-rose-300"
            >
              <AlertCircle size={13} />
              {formError}
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <legend className="text-xs font-medium text-slate-200">
                Durasi Video
              </legend>
              <span className="text-[10px] text-cyan-200/90">
                {expectedScenes} scene ·{" "}
                {isLongFormSelected ? "YouTube Panjang" : "Short-form"}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {BRIEF_DURATIONS.map((seconds) => {
                const selected = durationSeconds === seconds;
                const isLongForm = seconds >= 180;
                const shortLabel = formatDurationShort(seconds);
                return (
                  <button
                    key={seconds}
                    type="button"
                    aria-pressed={selected}
                    title={
                      isLongForm
                        ? `${shortLabel} (${seconds} detik) — YouTube berdurasi panjang (${getExpectedSceneCount(seconds)} scene)`
                        : `${seconds} detik — Short-form (${getExpectedSceneCount(seconds)} scene)`
                    }
                    onClick={() => setDurationSeconds(seconds)}
                    className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                      selected
                        ? isLongForm
                          ? "border-cyan-400/55 bg-cyan-500/20 text-cyan-100"
                          : "border-violet-400/50 bg-violet-500/20 text-violet-100"
                        : "border-white/[0.08] bg-[#080d18] text-slate-400 hover:border-white/15 hover:text-slate-200"
                    }`}
                  >
                    {shortLabel}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[10px] text-slate-500">
              Short-form: 15d–60d · YouTube panjang terstruktur: 3m (180d) &amp; 5m (300d)
            </p>
          </fieldset>

          <div>
            <label
              htmlFor="ceo-brief-tone"
              className="mb-1.5 block text-xs font-medium text-slate-200"
            >
              Gaya Bahasa
            </label>
            <select
              id="ceo-brief-tone"
              name="tone"
              value={tone}
              onChange={(event) => setTone(event.target.value as BriefTone)}
              className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2 text-xs text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
            >
              {TONE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-slate-200">
            Format Produksi
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {FORMAT_OPTIONS.map((option) => {
              const selected = format === option.value;
              const Icon = option.value === "voice" ? Mic : FileText;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFormat(option.value)}
                  className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    selected
                      ? "border-violet-400/50 bg-violet-500/15 text-violet-100"
                      : "border-white/[0.08] bg-[#080d18] text-slate-400 hover:border-white/15 hover:text-slate-200"
                  }`}
                >
                  <Icon size={15} className="shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-4">
                      {option.label}
                    </span>
                    <span className="block truncate text-[10px] text-slate-400">
                      {option.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-[11px] text-slate-400">
            Alur inti: Manager → Scriptwriter → Animator AI → Video Editor → QC
          </p>
          <button
            type="submit"
            disabled={hasActivePipeline}
            className="inline-flex items-center gap-2 rounded-lg bg-violet-500 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play size={14} />
            Mulai Produksi
          </button>
        </div>
      </form>

      {activeTasks.length > 0 && (
        <div className="border-t border-white/[0.06] px-4 py-4 sm:px-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-white">
                Status Alur Produksi{" "}
                <span className="font-normal text-slate-400">
                  ({resolvedProjectId})
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {isCompleted
                  ? "Seluruh tahap produksi selesai."
                  : waitingApprovalTask
                    ? "Pipeline berhenti sementara menunggu persetujuan CEO."
                    : "Runner deterministik sedang memproses tahapan."}
              </p>
            </div>
            {hasActivePipeline && (
              <button
                type="button"
                onClick={handleCancelProject}
                className="rounded-md border border-rose-400/30 bg-rose-400/10 px-2.5 py-1 text-[11px] font-medium text-rose-200 transition-colors hover:bg-rose-400/20"
              >
                Batalkan Produksi
              </button>
            )}
          </div>

          <ol className="space-y-2">
            {activeTasks.map((task) => {
              const badge = STATUS_BADGE_MAP[task.status];
              return (
                <li
                  key={task.id}
                  className="rounded-lg border border-white/[0.06] bg-[#080d18] px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white">
                        {ROLE_LABELS[task.role]}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">
                        {task.currentStep ?? task.title}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                    >
                      {renderStatusIcon(task.status)}
                      {badge.label}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>

          {waitingApprovalTask && (
            <div className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/[0.08] p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-amber-200">
                    Persetujuan Hook &amp; Naskah Diperlukan
                  </p>
                  <p className="mt-1 text-[11px] text-amber-100/80">
                    {waitingApprovalTask.title} telah menghasilkan draf (
                    {waitingApprovalTask.outputRefs[0] ?? "draf naskah"}). Setujui
                    untuk melanjutkan ke tahap Animator AI, Video Editor, dan QC.
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleApprove}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
                >
                  <CheckCircle2 size={14} />
                  Setujui Hook &amp; Naskah
                </button>
                {onOpenEditor && resolvedProjectId && (
                  <button
                    type="button"
                    onClick={() => onOpenEditor(resolvedProjectId)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25"
                  >
                    <Film size={14} />
                    Tinjau &amp; Edit Storyboard
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCancelProject}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08]"
                >
                  <XCircle size={14} />
                  Batalkan
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default CeoCommandCenter;
