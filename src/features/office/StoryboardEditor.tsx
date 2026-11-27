import { useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  Film,
  FolderOpen,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Type,
  Video,
} from "lucide-react";
import type { EmployeeRole } from "../../agents/agent-types.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
} from "../../agents/task-orchestrator.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import type {
  ScriptDraftArtifact,
  ScriptScene,
} from "../../agents/workers/scriptwriter.worker.ts";
import {
  FORMAT_LABELS_MAP,
  TONE_LABELS_MAP,
  computeSceneRanges,
  deriveProjectRecords,
  formatDurationDetailed,
  formatTimecode,
  rebalanceScenesToTargetDuration,
  type DerivedProjectRecord,
} from "./office-utils.ts";

export interface StoryboardEditorProps {
  initialProjectId?: string | null;
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  stepDelayMs?: number;
  onOpenRoleDrawer: (role: EmployeeRole, taskId?: string) => void;
  onOpenAssets: (projectId: string) => void;
  onCreateNewProduction: () => void;
}

function cloneScenes(scenes: readonly ScriptScene[]): ScriptScene[] {
  return scenes.map((scene) => ({ ...scene }));
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

export function StoryboardEditor({
  initialProjectId = null,
  store = taskStore,
  orchestrator = taskOrchestrator,
  stepDelayMs = 600,
  onOpenRoleDrawer,
  onOpenAssets,
  onCreateNewProduction,
}: StoryboardEditorProps) {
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
  const editableRecords = allRecords.filter((record) =>
    Boolean(record.context?.artifacts.script),
  );

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    initialProjectId,
  );

  const activeRecord: DerivedProjectRecord | undefined =
    editableRecords.find((item) => item.projectId === selectedProjectId) ??
    editableRecords[0];

  const activeScript: ScriptDraftArtifact | undefined =
    activeRecord?.context?.artifacts.script;

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1.5 text-[10px] font-semibold tracking-[0.2em] text-violet-300">
            STORYBOARD WORKSPACE
          </p>
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
            Editor Storyboard &amp; Naskah
          </h1>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            Sunting teks narasi, teks layar, arahan visual, dan durasi tiap scene dari artefak Scriptwriter lalu simpan langsung ke TaskStore.
          </p>
        </div>

        {editableRecords.length > 0 && activeRecord && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="editor-project-select" className="sr-only">
              Pilih proyek storyboard
            </label>
            <select
              id="editor-project-select"
              value={activeRecord.projectId}
              onChange={(event) => setSelectedProjectId(event.target.value)}
              className="max-w-[320px] rounded-lg border border-white/[0.1] bg-[#0c1220] px-3 py-2 text-xs text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
            >
              {editableRecords.map((record) => (
                <option key={record.projectId} value={record.projectId}>
                  {record.topic} ({record.mode} · {formatDurationDetailed(record.durationSeconds)})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onOpenAssets(activeRecord.projectId)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0c1220] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-violet-400/40 hover:text-white"
            >
              <FolderOpen size={14} aria-hidden="true" />
              Ekspor Aset
            </button>
          </div>
        )}
      </section>

      {!activeRecord || !activeScript ? (
        <section className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.1] bg-[#0c1220] px-6 py-14 text-center">
          <div className="mb-3 flex size-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] text-slate-400">
            <Film size={18} aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-white">
            Belum ada artefak Scriptwriter untuk disunting
          </h2>
          <p className="mt-1 max-w-md text-xs leading-5 text-slate-400">
            Mulai produksi baru di Beranda / Studio dan tunggu Scriptwriter menghasilkan draf naskah agar storyboard per-scene muncul di sini.
          </p>
          <button
            type="button"
            onClick={onCreateNewProduction}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-violet-500 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400"
          >
            <Sparkles size={14} aria-hidden="true" />
            Buka CEO Command Center
          </button>
        </section>
      ) : (
        <StoryboardEditorWorkspace
          key={`${activeRecord.projectId}:${activeScript.outputRef}:${activeScript.totalDurationSeconds}:${activeScript.scenes.length}`}
          record={activeRecord}
          script={activeScript}
          orchestrator={orchestrator}
          stepDelayMs={stepDelayMs}
          onOpenRoleDrawer={onOpenRoleDrawer}
        />
      )}
    </div>
  );
}

interface StoryboardEditorWorkspaceProps {
  record: DerivedProjectRecord;
  script: ScriptDraftArtifact;
  orchestrator: TaskOrchestrator;
  stepDelayMs: number;
  onOpenRoleDrawer: (role: EmployeeRole, taskId?: string) => void;
}

function StoryboardEditorWorkspace({
  record,
  script,
  orchestrator,
  stepDelayMs,
  onOpenRoleDrawer,
}: StoryboardEditorWorkspaceProps) {
  const [draftScenes, setDraftScenes] = useState<ScriptScene[]>(() =>
    cloneScenes(script.scenes),
  );
  const [selectedHookId, setSelectedHookId] = useState<string>(
    script.selectedHookId,
  );
  const [activeSceneIndex, setActiveSceneIndex] = useState<number>(0);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const safeIndex = Math.min(activeSceneIndex, Math.max(0, draftScenes.length - 1));
  const currentScene = draftScenes[safeIndex];
  const sceneRanges = computeSceneRanges(draftScenes);
  const currentRange = sceneRanges[safeIndex];

  const totalDraftDuration = draftScenes.reduce(
    (sum, scene) => sum + (Number.isFinite(scene.durationSeconds) ? Math.max(0, scene.durationSeconds) : 0),
    0,
  );
  const durationDiff = totalDraftDuration - script.durationSeconds;
  const isLongForm = script.durationSeconds >= 180;

  const scriptwriterTask = record.tasks.find((task) => task.role === "scriptwriter");
  const isWaitingApproval = scriptwriterTask?.status === "waiting_user";

  const updateCurrentScene = (patch: Partial<ScriptScene>) => {
    setDraftScenes((prev) =>
      prev.map((scene, idx) =>
        idx === safeIndex ? { ...scene, ...patch } : scene,
      ),
    );
    setIsDirty(true);
    setSaveMessage(null);
    setSaveError(null);
  };

  const handleSelectHook = (hookId: string, applyToSceneOne = false) => {
    setSelectedHookId(hookId);
    if (applyToSceneOne) {
      const hook = script.hooks.find((item) => item.id === hookId);
      if (hook && draftScenes.length > 0) {
        setDraftScenes((prev) =>
          prev.map((scene, idx) =>
            idx === 0 ? { ...scene, narration: hook.text } : scene,
          ),
        );
      }
    }
    setIsDirty(true);
    setSaveMessage(null);
    setSaveError(null);
  };

  const handleRebalanceDuration = () => {
    const rebalanced = rebalanceScenesToTargetDuration(
      draftScenes,
      script.durationSeconds,
    );
    setDraftScenes(rebalanced);
    setIsDirty(true);
    setSaveMessage(null);
    setSaveError(null);
  };

  const handleResetChanges = () => {
    setDraftScenes(cloneScenes(script.scenes));
    setSelectedHookId(script.selectedHookId);
    setIsDirty(false);
    setSaveError(null);
    setSaveMessage("Perubahan lokal dibatalkan dan dikembalikan ke versi TaskStore.");
  };

  const handleSave = (): boolean => {
    try {
      setSaveError(null);
      const updated = orchestrator.updateProjectScriptScenes(
        record.projectId,
        draftScenes,
        { selectedHookId },
      );
      setDraftScenes(cloneScenes(updated.scenes));
      setSelectedHookId(updated.selectedHookId);
      setIsDirty(false);
      setSaveMessage(
        `Perubahan tersimpan ke TaskStore (${updated.scenes.length} scene · ${formatDurationDetailed(updated.totalDurationSeconds)}).`,
      );
      return true;
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Gagal menyimpan perubahan storyboard.",
      );
      return false;
    }
  };

  const handleSaveAndApprove = () => {
    if (!scriptwriterTask || !isWaitingApproval) {
      return;
    }
    const ok = isDirty ? handleSave() : true;
    if (!ok) {
      return;
    }
    try {
      orchestrator.approveTask(
        scriptwriterTask.id,
        "Disetujui melalui Editor Storyboard",
        { stepDelayMs },
      );
      setSaveMessage(
        "Storyboard tersimpan dan disetujui CEO. Pipeline berlanjut ke Video Editor & QC.",
      );
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Gagal menyetujui naskah.",
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Status Proyek & Save Bar */}
      <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] text-slate-500">
                {record.projectId}
              </span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] ${
                  script.mode === "AI"
                    ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                    : "border-violet-400/25 bg-violet-400/10 text-violet-200"
                }`}
              >
                {script.mode}
              </span>
              {(script.modelUsed ?? script.model) && (
                <span className="rounded border border-cyan-400/25 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[9px] text-cyan-200">
                  {script.modelUsed ?? script.model}
                </span>
              )}
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                  script.approved
                    ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                    : "border-amber-400/30 bg-amber-400/10 text-amber-200"
                }`}
              >
                {script.approved ? "Naskah Disetujui CEO" : "Draf · Menunggu Persetujuan"}
              </span>
              {isDirty && (
                <span className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  Perubahan belum disimpan
                </span>
              )}
            </div>
            <h2 className="mt-1.5 truncate text-sm font-semibold text-white sm:text-base">
              {script.topic}
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {draftScenes.length} scene · Gaya {TONE_LABELS_MAP[script.tone]} ·{" "}
              {FORMAT_LABELS_MAP[script.format]} · Target{" "}
              {formatDurationDetailed(script.durationSeconds)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {scriptwriterTask && (
              <button
                type="button"
                onClick={() =>
                  onOpenRoleDrawer("scriptwriter", scriptwriterTask.id)
                }
                className="rounded-lg border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.07]"
              >
                Lihat Detail Task
              </button>
            )}
            <button
              type="button"
              onClick={handleResetChanges}
              disabled={!isDirty}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw size={13} aria-hidden="true" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!isDirty}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-500 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Save size={13} aria-hidden="true" />
              Simpan ke TaskStore
            </button>
            {isWaitingApproval && (
              <button
                type="button"
                onClick={handleSaveAndApprove}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                <CheckCircle2 size={13} aria-hidden="true" />
                {isDirty ? "Simpan & Setujui Naskah" : "Setujui Naskah"}
              </button>
            )}
          </div>
        </div>

        {/* Durasi Aktual vs Target Brief */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#080d18] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <Clock3 size={13} className="text-cyan-300" aria-hidden="true" />
              Total Durasi Storyboard:{" "}
              <strong className="font-mono text-white">
                {formatDurationDetailed(totalDraftDuration)}
              </strong>
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-400">
              Target Brief:{" "}
              <strong className="font-mono text-slate-200">
                {formatDurationDetailed(script.durationSeconds)}
              </strong>
            </span>
            {durationDiff === 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                <CheckCircle2 size={11} aria-hidden="true" />
                Sesuai target QC
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                <AlertCircle size={11} aria-hidden="true" />
                Selisih {durationDiff > 0 ? `+${durationDiff}d` : `${durationDiff}d`} dari target brief
              </span>
            )}
          </div>

          {durationDiff !== 0 && (
            <button
              type="button"
              onClick={handleRebalanceDuration}
              className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-100 transition-colors hover:bg-cyan-500/20"
            >
              <SlidersHorizontal size={12} aria-hidden="true" />
              Sesuaikan Proporsional ke {formatDurationDetailed(script.durationSeconds)}
            </button>
          )}
        </div>

        {saveMessage && (
          <p
            role="status"
            className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
          >
            <CheckCircle2 size={14} aria-hidden="true" />
            {saveMessage}
          </p>
        )}

        {saveError && (
          <p
            role="alert"
            className="mt-3 flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
          >
            <AlertCircle size={14} aria-hidden="true" />
            {saveError}
          </p>
        )}
      </section>

      {/* Pilihan 3 Alternatif Hook */}
      <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles size={14} className="text-violet-300" aria-hidden="true" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              3 Alternatif Hook Pembuka
            </h3>
          </div>
          <p className="text-[11px] text-slate-500">
            Pilih hook aktif atau terapkan langsung ke narasi Scene 1.
          </p>
        </div>
        <div className="grid gap-2.5 md:grid-cols-3">
          {script.hooks.map((hook, index) => {
            const isSelected = hook.id === selectedHookId;
            return (
              <div
                key={hook.id}
                className={`flex flex-col justify-between rounded-lg border p-3 transition-colors ${
                  isSelected
                    ? "border-violet-400/50 bg-violet-500/10"
                    : "border-white/[0.07] bg-[#080d18]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-semibold text-violet-200">
                      #{index + 1} · {hook.angle}
                    </span>
                    <span className="font-mono text-slate-400">
                      {hook.estimatedSeconds}d
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                    {hook.text}
                  </p>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5 pt-2 border-t border-white/[0.05]">
                  <button
                    type="button"
                    onClick={() => handleSelectHook(hook.id, false)}
                    className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                      isSelected
                        ? "border-violet-400/40 bg-violet-500/25 text-violet-100"
                        : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
                    }`}
                  >
                    {isSelected ? "Hook Aktif" : "Pilih Hook"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectHook(hook.id, true);
                      setActiveSceneIndex(0);
                    }}
                    className="rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-medium text-cyan-200 transition-colors hover:bg-cyan-500/20"
                  >
                    Terapkan ke Scene 1
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Split Workspace: Daftar Scene Storyboard + Form Editor & Visual Preview */}
      <div className="grid items-start gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        {/* Kiri: Daftar Scene Storyboard */}
        <section
          aria-label="Daftar scene storyboard"
          className="rounded-xl border border-white/[0.07] bg-[#0c1220]"
        >
          <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Daftar Scene ({draftScenes.length})
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Klik scene untuk menyunting &amp; melihat preview frame
              </p>
            </div>
            <span className="font-mono text-[11px] text-cyan-200">
              {formatTimecode(totalDraftDuration)}
            </span>
          </div>

          {/* Mini Proporsi Timeline */}
          <div className="border-b border-white/[0.05] px-4 py-2.5">
            <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-[#080d18]">
              {draftScenes.map((scene, idx) => {
                const widthPct =
                  totalDraftDuration > 0
                    ? Math.max(4, (scene.durationSeconds / totalDraftDuration) * 100)
                    : 100 / draftScenes.length;
                const selected = idx === safeIndex;
                return (
                  <button
                    key={scene.sceneNumber}
                    type="button"
                    onClick={() => setActiveSceneIndex(idx)}
                    title={`Scene ${scene.sceneNumber}: ${scene.label} (${scene.durationSeconds}d)`}
                    aria-label={`Pilih Scene ${scene.sceneNumber}: ${scene.label}`}
                    style={{ width: `${widthPct}%` }}
                    className={`h-full transition-colors ${
                      selected
                        ? "bg-violet-400"
                        : idx % 2 === 0
                          ? "bg-cyan-500/45 hover:bg-cyan-400/70"
                          : "bg-slate-600/60 hover:bg-slate-500"
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <ol className="office-scrollbar max-h-[560px] space-y-2 overflow-y-auto p-3">
            {draftScenes.map((scene, idx) => {
              const selected = idx === safeIndex;
              const range = sceneRanges[idx];
              return (
                <li key={scene.sceneNumber}>
                  <button
                    type="button"
                    onClick={() => setActiveSceneIndex(idx)}
                    aria-current={selected ? "step" : undefined}
                    className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                      selected
                        ? "border-violet-400/55 bg-violet-500/15"
                        : "border-white/[0.06] bg-[#080d18] hover:border-white/15 hover:bg-white/[0.03]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-white">
                        {scene.sceneNumber}. {scene.label || "(Tanpa judul)"}
                      </span>
                      <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                        {scene.durationSeconds}d
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[10px] text-slate-500">
                      {range
                        ? `${formatTimecode(range.startSecond)} – ${formatTimecode(range.endSecond)}`
                        : "00:00"}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-slate-400">
                      {scene.narration || "Belum ada narasi"}
                    </p>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Kanan: Preview Storyboard Card + Form Penyuntingan Scene */}
        {currentScene && (
          <section className="space-y-4">
            {/* Preview Storyboard Frame */}
            <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#0c1220]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
                <div className="flex items-center gap-2">
                  <Eye size={14} className="text-cyan-300" aria-hidden="true" />
                  <h3 className="text-xs font-semibold text-white">
                    Preview Storyboard — Scene {currentScene.sceneNumber} dari{" "}
                    {draftScenes.length}
                  </h3>
                  <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-slate-300">
                    {isLongForm ? "16:9 YouTube" : "Short-form"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveSceneIndex(Math.max(0, safeIndex - 1))}
                    disabled={safeIndex === 0}
                    aria-label="Scene sebelumnya"
                    className="flex size-7 items-center justify-center rounded-md border border-white/10 bg-[#080d18] text-slate-300 hover:bg-white/[0.06] disabled:opacity-35"
                  >
                    <ChevronLeft size={14} aria-hidden="true" />
                  </button>
                  <span className="px-1.5 font-mono text-[11px] text-slate-300">
                    {safeIndex + 1}/{draftScenes.length}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSceneIndex(
                        Math.min(draftScenes.length - 1, safeIndex + 1),
                      )
                    }
                    disabled={safeIndex >= draftScenes.length - 1}
                    aria-label="Scene berikutnya"
                    className="flex size-7 items-center justify-center rounded-md border border-white/10 bg-[#080d18] text-slate-300 hover:bg-white/[0.06] disabled:opacity-35"
                  >
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-5">
                <div className="relative overflow-hidden rounded-xl border border-violet-400/20 bg-gradient-to-br from-[#0b1329] via-[#090e1c] to-[#130f26] p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                    <span className="rounded-full border border-violet-400/35 bg-violet-500/20 px-2.5 py-0.5 font-semibold text-violet-100">
                      Scene {currentScene.sceneNumber} · {currentScene.label}
                    </span>
                    <span className="rounded-full border border-cyan-400/30 bg-cyan-500/15 px-2.5 py-0.5 font-mono text-cyan-200">
                      {currentRange
                        ? `${formatTimecode(currentRange.startSecond)} – ${formatTimecode(currentRange.endSecond)}`
                        : "00:00"}{" "}
                      ({currentScene.durationSeconds}d)
                    </span>
                  </div>

                  {/* On-Screen Text Highlight */}
                  <div className="my-5 rounded-lg border border-white/10 bg-black/35 px-4 py-4 text-center backdrop-blur-xs">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-300/80">
                      Teks Layar (On-Screen)
                    </p>
                    <p className="mt-1.5 text-base font-bold tracking-tight text-white sm:text-lg">
                      {currentScene.onScreenText || "(Teks layar kosong)"}
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-white/[0.08] bg-black/30 p-3">
                      <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-violet-200">
                        <Type size={11} aria-hidden="true" />
                        Subtitle / Narasi
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                        {currentScene.narration || "(Narasi kosong)"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-white/[0.08] bg-black/30 p-3">
                      <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-200">
                        <Video size={11} aria-hidden="true" />
                        Arahan Visual
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                        {currentScene.visualCue || "(Arahan visual kosong)"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Form Penyuntingan Scene */}
            <div className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">
                  Sunting Detail Scene {currentScene.sceneNumber}
                </h3>
                <span className="text-[11px] text-slate-400">
                  {countWords(currentScene.narration)} kata narasi
                </span>
              </div>

              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
                  <div>
                    <label
                      htmlFor="scene-label-input"
                      className="mb-1.5 block text-xs font-medium text-slate-200"
                    >
                      Label / Bab Scene
                    </label>
                    <input
                      id="scene-label-input"
                      type="text"
                      value={currentScene.label}
                      onChange={(event) =>
                        updateCurrentScene({ label: event.target.value })
                      }
                      className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2 text-xs text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="scene-duration-input"
                      className="mb-1.5 block text-xs font-medium text-slate-200"
                    >
                      Durasi (detik)
                    </label>
                    <input
                      id="scene-duration-input"
                      type="number"
                      min={1}
                      max={600}
                      step={1}
                      value={currentScene.durationSeconds}
                      onChange={(event) => {
                        const parsed = Number.parseInt(event.target.value, 10);
                        updateCurrentScene({
                          durationSeconds: Number.isNaN(parsed) ? 1 : Math.max(1, parsed),
                        });
                      }}
                      className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2 font-mono text-xs text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="scene-narration-input"
                    className="mb-1.5 block text-xs font-medium text-slate-200"
                  >
                    Teks Narasi (Voiceover / Script)
                  </label>
                  <textarea
                    id="scene-narration-input"
                    rows={4}
                    value={currentScene.narration}
                    onChange={(event) =>
                      updateCurrentScene({ narration: event.target.value })
                    }
                    className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2.5 text-xs leading-relaxed text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="scene-onscreen-input"
                    className="mb-1.5 block text-xs font-medium text-slate-200"
                  >
                    Teks Layar (On-Screen Text)
                  </label>
                  <input
                    id="scene-onscreen-input"
                    type="text"
                    value={currentScene.onScreenText}
                    onChange={(event) =>
                      updateCurrentScene({ onScreenText: event.target.value })
                    }
                    className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2 text-xs text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="scene-visual-input"
                    className="mb-1.5 block text-xs font-medium text-slate-200"
                  >
                    Arahan Visual (Visual Cue)
                  </label>
                  <textarea
                    id="scene-visual-input"
                    rows={3}
                    value={currentScene.visualCue}
                    onChange={(event) =>
                      updateCurrentScene({ visualCue: event.target.value })
                    }
                    className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2.5 text-xs leading-relaxed text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                  />
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default StoryboardEditor;
