import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Link2,
  Loader2,
  Rocket,
  Sparkles,
  X,
} from "lucide-react";
import {
  detectVideoPlatformFromUrl,
  extractReferenceScriptFromLink,
  getVideoPlatformLabel,
  isValidPublicVideoUrl,
  resolveClonedProjectTopic,
  type ExtractedVideoLinkScript,
  type ReferenceScriptCloneContext,
  type ScriptCloneMode,
} from "../../agents/script-cloner-client.ts";
import type { BriefDurationSeconds } from "../../agents/task-orchestrator.ts";
import { autopilot24hStore } from "../../agents/autopilot-24h-engine.ts";

export interface ScriptClonerLaunchPayload {
  topic: string;
  aspectRatio: "16:9" | "9:16";
  durationSeconds: BriefDurationSeconds;
  referenceScriptContext: ReferenceScriptCloneContext;
}

export interface ScriptClonerModalProps {
  open: boolean;
  defaultAspectRatio: "16:9" | "9:16";
  defaultDurationSeconds: BriefDurationSeconds;
  onClose: () => void;
  onStartProduction: (payload: ScriptClonerLaunchPayload) => void;
}

const SIMPLE_DURATIONS: readonly { value: BriefDurationSeconds; label: string }[] = [
  { value: 30, label: "30d" },
  { value: 60, label: "60d" },
  { value: 180, label: "3 Menit" },
];

export function ScriptClonerModal({
  open,
  defaultAspectRatio,
  defaultDurationSeconds,
  onClose,
  onStartProduction,
}: ScriptClonerModalProps) {
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<ScriptCloneMode>("rewrite_same");
  const [newTopic, setNewTopic] = useState("");
  const [aspectRatio, setAspectRatio] = useState<"16:9" | "9:16">(
    defaultAspectRatio,
  );
  const [durationSeconds, setDurationSeconds] = useState<BriefDurationSeconds>(
    defaultDurationSeconds === 30 ||
      defaultDurationSeconds === 60 ||
      defaultDurationSeconds === 180
      ? defaultDurationSeconds
      : defaultAspectRatio === "16:9"
        ? 180
        : 60,
  );
  const [extracting, setExtracting] = useState(false);
  const [extracted, setExtracted] = useState<ExtractedVideoLinkScript | null>(
    null,
  );
  const [transcriptDraft, setTranscriptDraft] = useState("");
  const [showTranscriptBox, setShowTranscriptBox] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const detectedPlatform = url.trim()
    ? detectVideoPlatformFromUrl(url)
    : null;

  const handleExtract = async () => {
    const trimmed = url.trim();
    if (!isValidPublicVideoUrl(trimmed)) {
      setErrorMsg("Tempel link video publik yang valid (YouTube, TikTok, IG, dll.).");
      return;
    }
    setExtracting(true);
    setErrorMsg(null);
    setQueuedNotice(null);
    try {
      const result = await extractReferenceScriptFromLink(trimmed);
      setExtracted(result);
      if (result.transcript) {
        setTranscriptDraft(result.transcript);
      }
      if (result.needsManualTranscript || !result.transcript) {
        setShowTranscriptBox(true);
      }
      if (!result.ok && result.error) {
        setErrorMsg(result.error);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menarik script dari link.",
      );
      setShowTranscriptBox(true);
    } finally {
      setExtracting(false);
    }
  };

  const buildPayload = (): ScriptClonerLaunchPayload | null => {
    const trimmedUrl = url.trim();
    const cleanTranscript = transcriptDraft.trim();
    const cleanNewTopic = newTopic.trim();

    if (!trimmedUrl && !cleanTranscript) {
      setErrorMsg("Tempel link video referensi terlebih dahulu.");
      return null;
    }
    if (trimmedUrl && !isValidPublicVideoUrl(trimmedUrl)) {
      setErrorMsg("Format link tidak valid. Pastikan diawali https://.");
      return null;
    }
    if (mode === "clone_new_topic" && cleanNewTopic.length < 3) {
      setErrorMsg("Tulis topik baru minimal 3 karakter untuk meniru pola video referensi.");
      return null;
    }
    if (!cleanTranscript && !extracted?.title) {
      setErrorMsg(
        "Klik 'Tarik Script' dulu atau tempel ringkasan/transkrip singkat di bawah.",
      );
      setShowTranscriptBox(true);
      return null;
    }

    const platform = extracted?.platform ?? detectVideoPlatformFromUrl(trimmedUrl);
    const refTitle = extracted?.title ?? "";
    const resolvedTopic = resolveClonedProjectTopic({
      mode,
      newTopic: cleanNewTopic,
      referenceTitle: refTitle,
      referenceTranscript: cleanTranscript,
    });

    return {
      topic: resolvedTopic,
      aspectRatio,
      durationSeconds,
      referenceScriptContext: {
        sourceUrl: trimmedUrl || "manual-transcript",
        platform,
        referenceTitle: refTitle,
        referenceTranscript: cleanTranscript || refTitle,
        mode,
        ...(mode === "clone_new_topic" ? { targetTopic: cleanNewTopic } : {}),
      },
    };
  };

  const handleLaunchStudio = () => {
    setErrorMsg(null);
    const payload = buildPayload();
    if (!payload) return;
    onStartProduction(payload);
    onClose();
  };

  const handleQueue24h = () => {
    setErrorMsg(null);
    const payload = buildPayload();
    if (!payload) return;
    const currentQueue = autopilot24hStore.getSnapshot().config.customTopicQueue;
    autopilot24hStore.updateConfig({
      customTopicQueue: [payload.topic, ...currentQueue],
    });
    setQueuedNotice(`Masuk antrean Auto-Pilot 24 Jam: "${payload.topic}"`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="script-cloner-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#2A3366] bg-[#101526] text-slate-100 shadow-2xl">
        {/* Header bersih */}
        <div className="flex items-center justify-between border-b border-[#252D54] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-cyan-500 text-white">
              <Link2 size={15} />
            </div>
            <div>
              <h3
                id="script-cloner-modal-title"
                className="text-sm font-bold text-white"
              >
                Clone Script dari Link Video
              </h3>
              <p className="text-[11px] text-slate-400">
                YouTube, Shorts, TikTok, IG Reels, atau link video lainnya
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body 1 kolom simpel */}
        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
          {/* 1. Link Video */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="clone-video-url"
                className="text-xs font-semibold text-white"
              >
                1. Tempel Link Video Referensi
              </label>
              {detectedPlatform && (
                <span className="rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                  {getVideoPlatformLabel(detectedPlatform)}
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                id="clone-video-url"
                type="url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setErrorMsg(null);
                  setQueuedNotice(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleExtract();
                  }
                }}
                placeholder="https://youtube.com/watch?v=... / tiktok.com/... / instagram.com/reel/..."
                className="min-w-0 flex-1 rounded-xl border border-[#2A3366] bg-[#090D19] px-3 py-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                disabled={extracting || !url.trim()}
                onClick={() => void handleExtract()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/20 px-3.5 py-2.5 text-xs font-bold text-cyan-100 transition hover:bg-cyan-500/30 disabled:opacity-50"
              >
                {extracting ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Sparkles size={14} />
                )}
                <span>{extracting ? "Menarik..." : "Tarik Script"}</span>
              </button>
            </div>

            {extracted?.ok && (
              <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-[11px]">
                <p className="flex items-center gap-1.5 font-semibold text-emerald-200">
                  <CheckCircle2 size={13} className="shrink-0" />
                  <span className="truncate">{extracted.title}</span>
                </p>
                {extracted.transcript ? (
                  <p className="mt-0.5 text-[10.5px] text-emerald-100/80">
                    Transkrip siap ({extracted.transcript.length.toLocaleString("id-ID")} karakter).
                  </p>
                ) : null}
                {extracted.warning && (
                  <p className="mt-1 text-[10.5px] text-amber-200/90">
                    {extracted.warning}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* 2. Mode Clone */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-white">2. Pilih Mode Buat Ulang</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode("rewrite_same");
                  setErrorMsg(null);
                }}
                className={`rounded-xl border px-3 py-2.5 text-left transition ${
                  mode === "rewrite_same"
                    ? "border-violet-400/70 bg-violet-500/20 text-white"
                    : "border-[#252D54] bg-[#090D19] text-slate-400 hover:text-slate-200"
                }`}
              >
                <p className="text-xs font-bold">Topik Sama</p>
                <p className="mt-0.5 text-[10px] opacity-80">
                  Buat ulang 100% original anti-plagiat
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("clone_new_topic");
                  setErrorMsg(null);
                }}
                className={`rounded-xl border px-3 py-2.5 text-left transition ${
                  mode === "clone_new_topic"
                    ? "border-violet-400/70 bg-violet-500/20 text-white"
                    : "border-[#252D54] bg-[#090D19] text-slate-400 hover:text-slate-200"
                }`}
              >
                <p className="text-xs font-bold">Topik Baru</p>
                <p className="mt-0.5 text-[10px] opacity-80">
                  Tiru pola hook &amp; ritme untuk topik lain
                </p>
              </button>
            </div>

            {mode === "clone_new_topic" && (
              <input
                type="text"
                maxLength={140}
                value={newTopic}
                onChange={(e) => {
                  setNewTopic(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="Tulis topik baru Anda, mis: Cara mengatur gaji 5 juta anti bocor..."
                className="mt-2 w-full rounded-xl border border-violet-400/45 bg-[#090D19] px-3 py-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-violet-400"
              />
            )}
          </div>

          {/* 3. Format & Durasi Ringkas */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#252D54] bg-[#090D19] px-3 py-2">
            <div className="flex items-center gap-1">
              {(["16:9", "9:16"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAspectRatio(r)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    aspectRatio === r
                      ? "bg-violet-500/30 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {r === "16:9" ? "16:9 YT" : "9:16 Short"}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              {SIMPLE_DURATIONS.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => setDurationSeconds(d.value)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    durationSeconds === d.value
                      ? "bg-cyan-500/25 text-cyan-100"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* Transkrip opsional (terbuka jika butuh edit / tempel manual) */}
          <div>
            <button
              type="button"
              onClick={() => setShowTranscriptBox((v) => !v)}
              className="flex w-full items-center justify-between text-[11px] font-medium text-slate-400 hover:text-slate-200"
            >
              <span>
                {transcriptDraft
                  ? "Lihat / Edit Transkrip Referensi"
                  : "Tempel Transkrip Manual (Opsional jika link private)"}
              </span>
              {showTranscriptBox ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            {showTranscriptBox && (
              <textarea
                rows={4}
                value={transcriptDraft}
                onChange={(e) => {
                  setTranscriptDraft(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="Transkrip otomatis muncul di sini setelah klik Tarik Script, atau tempel manual..."
                className="mt-1.5 w-full rounded-xl border border-[#252D54] bg-[#090D19] p-2.5 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-cyan-400"
              />
            )}
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {queuedNotice && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
              <CheckCircle2 size={14} className="shrink-0" />
              <span>{queuedNotice}</span>
            </div>
          )}
        </div>

        {/* Footer aksi utama */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#252D54] px-5 py-3.5">
          <button
            type="button"
            onClick={handleQueue24h}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <Rocket size={13} />
            <span>+ Antrean 24 Jam</span>
          </button>
          <button
            type="button"
            onClick={handleLaunchStudio}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2 text-xs font-bold text-white shadow-lg transition hover:brightness-110"
          >
            <Sparkles size={14} />
            <span>Buat Ulang Script &amp; Buka Studio</span>
          </button>
        </div>
      </div>
    </div>
  );
}
