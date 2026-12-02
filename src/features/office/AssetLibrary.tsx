import { useState, useSyncExternalStore } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FileJson,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Video,
} from "lucide-react";
import {
  TaskOrchestrator,
  taskOrchestrator,
} from "../../agents/task-orchestrator.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import {
  FORMAT_LABELS_MAP,
  TONE_LABELS_MAP,
  buildExportSlug,
  deriveProjectRecords,
  downloadTextFile,
  formatDurationDetailed,
  formatStoryboardAsJson,
  formatStoryboardAsMarkdown,
  formatStoryboardAsPlainText,
  formatTimestampShort,
  type DerivedProjectRecord,
} from "./office-utils.ts";
import {
  formatFileSize,
  sessionVideoStore,
  triggerUrlDownload,
} from "./session-video-store.ts";

export interface AssetLibraryProps {
  initialProjectId?: string | null;
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  onOpenEditor: (projectId: string) => void;
  onOpenThumbnailLab?: (projectId: string) => void;
  onOpenAutoPublish?: (projectId: string) => void;
  onCreateNewProduction: () => void;
}

type AssetModeFilter = "all" | "AI" | "DEMO";
type PreviewFormat = "md" | "txt" | "json";

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Lanjut ke fallback textarea.
    }
  }
  if (typeof document !== "undefined") {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  }
  return false;
}

export function AssetLibrary({
  initialProjectId = null,
  store = taskStore,
  orchestrator = taskOrchestrator,
  onOpenEditor,
  onOpenThumbnailLab,
  onOpenAutoPublish,
  onCreateNewProduction,
}: AssetLibraryProps) {
  const [modeFilter, setModeFilter] = useState<AssetModeFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(
    initialProjectId,
  );
  const [previewFormat, setPreviewFormat] = useState<PreviewFormat>("md");
  const [copiedProjectId, setCopiedProjectId] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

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

  const sessionVideos = useSyncExternalStore(
    (listener) => sessionVideoStore.subscribe(listener),
    () => sessionVideoStore.getSnapshot(),
    () => sessionVideoStore.getSnapshot(),
  );

  const allRecords = deriveProjectRecords(snapshot.tasks, projectsSnapshot);
  const exportableRecords = allRecords.filter((record) =>
    Boolean(record.context?.artifacts.script),
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredRecords = exportableRecords.filter((record) => {
    if (modeFilter !== "all" && record.mode !== modeFilter) {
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

  const handleDownload = (
    record: DerivedProjectRecord,
    format: PreviewFormat,
  ) => {
    const script = record.context?.artifacts.script;
    if (!script) {
      return;
    }
    const baseName = buildExportSlug(script.topic, record.projectId);
    if (format === "json") {
      downloadTextFile(
        `${baseName}.json`,
        formatStoryboardAsJson(record, script),
        "application/json;charset=utf-8",
      );
      setFeedbackMessage(`Mengunduh ${baseName}.json`);
    } else if (format === "md") {
      downloadTextFile(
        `${baseName}.md`,
        formatStoryboardAsMarkdown(record, script),
        "text/markdown;charset=utf-8",
      );
      setFeedbackMessage(`Mengunduh ${baseName}.md`);
    } else {
      downloadTextFile(
        `${baseName}.txt`,
        formatStoryboardAsPlainText(record, script),
        "text/plain;charset=utf-8",
      );
      setFeedbackMessage(`Mengunduh ${baseName}.txt`);
    }
  };

  const handleCopyScript = async (record: DerivedProjectRecord) => {
    const script = record.context?.artifacts.script;
    if (!script) {
      return;
    }
    const content = formatStoryboardAsPlainText(record, script);
    const copied = await copyTextToClipboard(content);
    if (copied) {
      setCopiedProjectId(record.projectId);
      setFeedbackMessage(`Naskah "${script.topic}" berhasil disalin ke clipboard.`);
      setTimeout(() => {
        setCopiedProjectId((current) =>
          current === record.projectId ? null : current,
        );
      }, 2500);
    } else {
      setFeedbackMessage("Clipboard tidak tersedia pada browser ini.");
    }
  };

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1.5 text-[10px] font-semibold tracking-[0.2em] text-violet-300">
            PUSTAKA EKSPOR
          </p>
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
            Aset Saya
          </h1>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            Unduh video hasil render browser (.webm) sesi saat ini, serta naskah &amp; storyboard lengkap dalam format .json, .md, atau .txt.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sessionVideos.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-100">
              <Video size={13} aria-hidden="true" />
              {sessionVideos.length} video .webm sesi ini
            </span>
          )}
          <span className="rounded-full border border-white/[0.08] bg-[#0c1220] px-3 py-1.5 text-xs text-slate-300">
            {exportableRecords.length} paket naskah tersedia
          </span>
        </div>
      </section>

      {sessionVideos.length > 0 && (
        <section
          aria-label="Video preview hasil render sesi saat ini"
          className="rounded-xl border border-cyan-400/25 bg-[#0c1220] p-4 sm:p-5"
        >
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Video size={15} className="text-cyan-300" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">
                  Video Preview Sesi Saat Ini (.webm)
                </h2>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Hasil render HTML5 Canvas langsung di browser. Tersimpan sementara selama sesi tab aktif.
              </p>
            </div>
            <span className="rounded border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
              {sessionVideos.length} berkas siap putar
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {sessionVideos.map((videoAsset) => (
              <article
                key={videoAsset.id}
                className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#080d18]"
              >
                <div className="flex items-center justify-center bg-[#050810] p-3">
                  <video
                    src={videoAsset.objectUrl}
                    controls
                    playsInline
                    className={`rounded-lg border border-white/10 bg-black ${
                      videoAsset.aspectRatio === "9:16"
                        ? "max-h-[300px] aspect-[9/16]"
                        : "max-h-[240px] w-full aspect-[16/9]"
                    }`}
                  />
                </div>
                <div className="space-y-2.5 p-3.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="rounded border border-violet-400/35 bg-violet-500/15 px-1.5 py-0.5 font-mono font-semibold text-violet-100">
                      {videoAsset.aspectRatio}
                    </span>
                    <span className="rounded border border-cyan-400/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-cyan-200">
                      {formatDurationDetailed(videoAsset.durationSeconds)} ·{" "}
                      {videoAsset.sceneCount} scene
                    </span>
                    {videoAsset.hasAudioTrack && (
                      <span className="rounded border border-emerald-400/35 bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-200">
                        + Audio Neural
                      </span>
                    )}
                    <span className="text-slate-400">
                      {formatFileSize(videoAsset.sizeBytes)}
                    </span>
                    <span className="ml-auto text-slate-500">
                      {formatTimestampShort(videoAsset.createdAt)}
                    </span>
                  </div>
                  <div>
                    <h3 className="truncate text-xs font-semibold text-white">
                      {videoAsset.topic}
                    </h3>
                    <p className="truncate font-mono text-[10px] text-slate-500">
                      {videoAsset.fileName}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        triggerUrlDownload(
                          videoAsset.objectUrl,
                          videoAsset.fileName,
                        );
                        setFeedbackMessage(`Mengunduh ${videoAsset.fileName}`);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400"
                    >
                      <Download size={12} aria-hidden="true" />
                      Unduh .webm
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenEditor(videoAsset.projectId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08]"
                    >
                      <Film size={12} aria-hidden="true" />
                      Buka di Editor
                    </button>
                    {onOpenThumbnailLab && (
                      <button
                        type="button"
                        onClick={() => onOpenThumbnailLab(videoAsset.projectId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-400/30 bg-fuchsia-500/10 px-2.5 py-1.5 text-xs font-medium text-fuchsia-100 transition-colors hover:bg-fuchsia-500/20"
                      >
                        <ImageIcon size={12} aria-hidden="true" />
                        Thumbnail
                      </button>
                    )}
                    {onOpenAutoPublish && (
                      <button
                        type="button"
                        onClick={() => onOpenAutoPublish(videoAsset.projectId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-100 transition-colors hover:bg-emerald-500/20"
                      >
                        <Send size={12} aria-hidden="true" />
                        Publish
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        sessionVideoStore.removeVideo(videoAsset.id);
                        setFeedbackMessage(
                          `Video sesi "${videoAsset.fileName}" dihapus dari memori sesi.`,
                        );
                      }}
                      aria-label={`Hapus video ${videoAsset.fileName}`}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-400/25 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/20"
                    >
                      <Trash2 size={12} aria-hidden="true" />
                      Hapus
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label="Filter mode aset"
            className="flex flex-wrap gap-1.5"
          >
            {(["all", "AI", "DEMO"] as const).map((filterValue) => {
              const selected = modeFilter === filterValue;
              const label =
                filterValue === "all"
                  ? "Semua Mode"
                  : filterValue === "AI"
                    ? "Mode AI"
                    : "Mode DEMO";
              return (
                <button
                  key={filterValue}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setModeFilter(filterValue)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? "border-violet-400/50 bg-violet-500/20 text-violet-100"
                      : "border-white/[0.08] bg-[#080d18] text-slate-400 hover:border-white/15 hover:text-slate-200"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Cari naskah atau ID proyek..."
              aria-label="Cari aset produksi"
              className="w-full rounded-lg border border-white/[0.09] bg-[#080d18] py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
            />
          </div>
        </div>

        {feedbackMessage && (
          <p
            role="status"
            className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
          >
            <CheckCircle2 size={14} aria-hidden="true" />
            {feedbackMessage}
          </p>
        )}
      </section>

      {filteredRecords.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.1] bg-[#0c1220] px-6 py-14 text-center">
          <div className="mb-3 flex size-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] text-slate-400">
            <FolderOpen size={18} aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-white">
            {exportableRecords.length === 0
              ? "Belum ada aset siap ekspor"
              : "Tidak ada aset yang cocok"}
          </h2>
          <p className="mt-1 max-w-md text-xs leading-5 text-slate-400">
            {exportableRecords.length === 0
              ? "Jalankan produksi di Beranda / Studio hingga Scriptwriter menghasilkan naskah & storyboard."
              : "Coba ubah filter mode atau kata kunci pencarian."}
          </p>
          {exportableRecords.length === 0 && (
            <button
              type="button"
              onClick={onCreateNewProduction}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-violet-500 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400"
            >
              <Sparkles size={14} aria-hidden="true" />
              Mulai Produksi Pertama
            </button>
          )}
        </section>
      ) : (
        <div className="space-y-4">
          {filteredRecords.map((record) => {
            const script = record.context!.artifacts.script!;
            const qcReport = record.context?.artifacts.qcReport;
            const isExpanded = expandedProjectId === record.projectId;
            const isCopied = copiedProjectId === record.projectId;
            const outputRefs = record.tasks.flatMap((task) => task.outputRefs);
            const latestProjectVideo = sessionVideos.find(
              (item) => item.projectId === record.projectId,
            );

            const previewText = isExpanded
              ? previewFormat === "md"
                ? formatStoryboardAsMarkdown(record, script)
                : previewFormat === "txt"
                  ? formatStoryboardAsPlainText(record, script)
                  : formatStoryboardAsJson(record, script)
              : "";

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
                      {qcReport && (
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                            qcReport.passed
                              ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                              : "border-rose-400/30 bg-rose-400/10 text-rose-200"
                          }`}
                        >
                          <ShieldCheck size={11} aria-hidden="true" />
                          {qcReport.passed ? "QC Lulus" : "QC Gagal"}
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1.5 text-sm font-semibold text-white sm:text-base">
                      {script.topic}
                    </h2>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {script.scenes.length} scene ·{" "}
                      {formatDurationDetailed(script.totalDurationSeconds)} · Gaya{" "}
                      {TONE_LABELS_MAP[script.tone]} ·{" "}
                      {FORMAT_LABELS_MAP[script.format]}
                      {record.createdAt
                        ? ` · ${formatTimestampShort(record.createdAt)}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {latestProjectVideo && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerUrlDownload(
                            latestProjectVideo.objectUrl,
                            latestProjectVideo.fileName,
                          );
                          setFeedbackMessage(
                            `Mengunduh ${latestProjectVideo.fileName}`,
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400"
                      >
                        <Video size={13} aria-hidden="true" />
                        Unduh .webm
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyScript(record)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-400"
                    >
                      {isCopied ? (
                        <Check size={13} aria-hidden="true" />
                      ) : (
                        <Copy size={13} aria-hidden="true" />
                      )}
                      {isCopied ? "Tersalin!" : "Salin Naskah"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownload(record, "md")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-violet-400/40 hover:text-white"
                    >
                      <Download size={12} aria-hidden="true" />
                      .md
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownload(record, "txt")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-violet-400/40 hover:text-white"
                    >
                      <FileText size={12} aria-hidden="true" />
                      .txt
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownload(record, "json")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-violet-400/40 hover:text-white"
                    >
                      <FileJson size={12} aria-hidden="true" />
                      .json
                    </button>
                  </div>
                </div>

                {/* Output Refs & Toggle Preview */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-medium text-slate-500">
                      Referensi Artefak ({outputRefs.length}):
                    </span>
                    {outputRefs.slice(0, 3).map((ref) => (
                      <span
                        key={ref}
                        title={ref}
                        className="max-w-[220px] truncate rounded border border-white/[0.06] bg-[#080d18] px-2 py-0.5 font-mono text-[10px] text-cyan-200"
                      >
                        {ref}
                      </span>
                    ))}
                    {outputRefs.length > 3 && (
                      <span className="text-[10px] text-slate-500">
                        +{outputRefs.length - 3} lainnya
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenEditor(record.projectId)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-100 transition-colors hover:bg-cyan-500/20"
                    >
                      <Film size={12} aria-hidden="true" />
                      Sunting di Editor
                    </button>
                    {onOpenThumbnailLab && (
                      <button
                        type="button"
                        onClick={() => onOpenThumbnailLab(record.projectId)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-fuchsia-400/30 bg-fuchsia-500/10 px-2.5 py-1 text-[11px] font-medium text-fuchsia-100 transition-colors hover:bg-fuchsia-500/20"
                      >
                        <ImageIcon size={12} aria-hidden="true" />
                        Thumbnail
                      </button>
                    )}
                    {onOpenAutoPublish && (
                      <button
                        type="button"
                        onClick={() => onOpenAutoPublish(record.projectId)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-100 transition-colors hover:bg-emerald-500/20"
                      >
                        <Send size={12} aria-hidden="true" />
                        Auto-Publish
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedProjectId(isExpanded ? null : record.projectId)
                      }
                      aria-expanded={isExpanded}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/[0.08]"
                    >
                      <FileCode2 size={12} aria-hidden="true" />
                      {isExpanded ? "Tutup Pratinjau" : "Pratinjau Ekspor"}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-3 overflow-hidden rounded-lg border border-white/[0.08] bg-[#080d18]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2">
                      <div
                        role="group"
                        aria-label="Pilih format pratinjau ekspor"
                        className="flex items-center gap-1"
                      >
                        {(
                          [
                            { id: "md", label: "Markdown (.md)" },
                            { id: "txt", label: "Teks Polos (.txt)" },
                            { id: "json", label: "JSON (.json)" },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setPreviewFormat(tab.id)}
                            aria-pressed={previewFormat === tab.id}
                            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              previewFormat === tab.id
                                ? "bg-violet-500/25 text-violet-100"
                                : "text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownload(record, previewFormat)}
                        className="inline-flex items-center gap-1 rounded-md border border-violet-400/35 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-100 hover:bg-violet-500/25"
                      >
                        <Download size={11} aria-hidden="true" />
                        Unduh .{previewFormat}
                      </button>
                    </div>
                    <pre className="office-scrollbar max-h-[340px] overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-slate-200">
                      {previewText}
                    </pre>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default AssetLibrary;
