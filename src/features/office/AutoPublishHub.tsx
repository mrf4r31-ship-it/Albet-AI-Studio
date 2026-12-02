import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clapperboard,
  Clock3,
  Copy,
  Cpu,
  Download,
  FileCode2,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  MessageSquareText,
  Mic,
  RefreshCw,
  Rocket,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  Video,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import {
  getAutoPilotDefaultsSnapshot,
  getRawAssetSourceLabel,
  mapStudioStyleToBlueprintStyle,
  saveAutoPilotDefaults,
  subscribeAutoPilotDefaults,
} from "../../agents/autopilot-defaults.ts";
import {
  getLastUsedVoicePreferencesSnapshot,
  subscribeLastUsedVoicePreferences,
} from "../../agents/voice-engine-store.ts";
import {
  getMultiLlmStatusSnapshot,
  subscribeMultiLlmConfig,
} from "../../agents/multi-llm-client.ts";
import {
  generateSocialCopyWithAi,
  type GeneratedSocialCopyPack,
  type PlatformSocialCopy,
} from "../../agents/social-caption-client.ts";
import { taskOrchestrator } from "../../agents/task-orchestrator.ts";
import {
  VIDEO_STYLE_OPTIONS,
  approveStudioScript,
  approveStudioVideoAndPublish,
  buildBackendMediaUrl,
  buildPrimeTimeWibIso,
  fetchStudioBackendStatus,
  resolveDefaultRenderEngine,
  reviseStudioProject,
  runDueStudioPublishJobs,
  startStudioProject,
  updateStudioPublishSettings,
  uploadPersonalVideo,
  uploadReferenceVideo,
  type BackendEmployeeSkill,
  type BlueprintFormat,
  type BlueprintVideoStyle,
  type DeliveryChannel,
  type ProductionMode,
  type RenderEngineId,
  type RevisionTarget,
  type SocialPlatformKey,
  type StudioBackendStatus,
} from "../../agents/studio-api-client.ts";
import {
  formatFileSize,
  sessionVideoStore,
  triggerUrlDownload,
} from "./session-video-store.ts";

const THEME_PRESETS = [
  "Kenapa 1 Notifikasi HP Merampas 23 Menit Fokusmu",
  "3 Kebiasaan Kecil yang Menggandakan Produktivitas Kerja",
  "Cara Mengatur Waktu Belajar 45 Menit Anti Burnout",
];

const PLATFORM_META: Record<
  SocialPlatformKey,
  { label: string; badgeClass: string; hint: string }
> = {
  youtube: {
    label: "YouTube (Shorts / Reguler)",
    badgeClass: "border-rose-400/30 bg-rose-500/10 text-rose-200",
    hint: "YouTube Data API v3 · OAuth2",
  },
  tiktok: {
    label: "TikTok",
    badgeClass: "border-cyan-400/30 bg-cyan-500/10 text-cyan-200",
    hint: "TikTok Content Posting API",
  },
  instagram_reels: {
    label: "Instagram Reels",
    badgeClass: "border-fuchsia-400/30 bg-fuchsia-500/10 text-fuchsia-200",
    hint: "Instagram Graph API (Business/Creator)",
  },
};

const REVISION_TARGETS: readonly { id: RevisionTarget; label: string; desc: string }[] = [
  { id: "script", label: "Naskah & Hook", desc: "Hanya Research + Scriptwriter + QC" },
  { id: "visual_motion", label: "Visual & Motion", desc: "Hanya Visual Director + Assembler + QC" },
  { id: "audio_sfx", label: "Audio, VO & SFX", desc: "Hanya Audio Engineer + Assembler + QC" },
  { id: "personal_cut", label: "Auto-Cut Pribadi", desc: "Hanya Assembler + QC" },
];

function formatLiveWibClock(now: Date): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(now);
}

export interface AutoPublishHubProps {
  initialProjectId?: string | null;
  onOpenEditor?: (projectId: string) => void;
  onOpenThumbnailLab?: (projectId: string) => void;
  onOpenSettings?: () => void;
  onOpenAutoPilotSettings?: () => void;
  onLaunchAutoProduceInStudio?: (params: {
    topic: string;
    aspectRatio: "9:16" | "16:9";
  }) => void;
}

export default function AutoPublishHub({
  initialProjectId = null,
  onOpenEditor,
  onOpenThumbnailLab,
  onOpenSettings,
  onOpenAutoPilotSettings,
  onLaunchAutoProduceInStudio,
}: AutoPublishHubProps = {}) {
  const savedDefaults = useSyncExternalStore(
    (cb) => subscribeAutoPilotDefaults(cb),
    () => getAutoPilotDefaultsSnapshot(),
    () => getAutoPilotDefaultsSnapshot(),
  );
  const voicePrefs = useSyncExternalStore(
    (cb) => subscribeLastUsedVoicePreferences(cb),
    () => getLastUsedVoicePreferencesSnapshot(),
    () => getLastUsedVoicePreferencesSnapshot(),
  );
  const [status, setStatus] = useState<StudioBackendStatus | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [wibClock, setWibClock] = useState<string>(() => formatLiveWibClock(new Date()));

  // Project config form state (otomatis membaca Setelan Default Auto-Pilot & Suara terakhir)
  const [theme, setTheme] = useState(THEME_PRESETS[0]);
  const [format, setFormat] = useState<BlueprintFormat>(() =>
    savedDefaults.aspectRatio === "16:9" ? "youtube" : "reels",
  );
  const [videoStyle, setVideoStyle] = useState<BlueprintVideoStyle>(() =>
    mapStudioStyleToBlueprintStyle(savedDefaults.videoStyleCategory),
  );
  const [renderEngine, setRenderEngine] = useState<RenderEngineId>(() =>
    resolveDefaultRenderEngine(
      mapStudioStyleToBlueprintStyle(savedDefaults.videoStyleCategory),
    ),
  );
  const [productionMode, setProductionMode] = useState<ProductionMode>(() =>
    savedDefaults.rawAssetSource === "personal" ? "hybrid_personal" : "full_ai",
  );
  const [voiceId, setVoiceId] = useState<string>(() => voicePrefs.edgeVoice);
  const [autoPilot, setAutoPilot] = useState<boolean>(
    () => savedDefaults.autoPilotEnabled,
  );
  const [holdForReview, setHoldForReview] = useState<boolean>(
    () => savedDefaults.holdForReviewBeforePublish,
  );

  const sessionVideos = useSyncExternalStore(
    (cb) => sessionVideoStore.subscribe(cb),
    () => sessionVideoStore.getSnapshot(),
    () => sessionVideoStore.getSnapshot(),
  );

  // Upload indicators
  const [refUploadName, setRefUploadName] = useState<string | null>(null);
  const [personalUploadName, setPersonalUploadName] = useState<string | null>(null);

  // Revision form
  const [revisionTarget, setRevisionTarget] = useState<RevisionTarget>("audio_sfx");
  const [revisionNote, setRevisionNote] = useState("");

  // Skill inspector modal
  const [inspectedEmployee, setInspectedEmployee] = useState<BackendEmployeeSkill | null>(null);
  const [showBlueprintJson, setShowBlueprintJson] = useState(false);

  // Social Publisher AI (Auto-Caption + Sinkron Proyek Studio/Editor)
  const llmStatus = useSyncExternalStore(
    subscribeMultiLlmConfig,
    () => getMultiLlmStatusSnapshot(),
    () => getMultiLlmStatusSnapshot(),
  );
  const projectsSnapshot = useSyncExternalStore(
    (cb) => taskOrchestrator.subscribe(cb),
    () => taskOrchestrator.getProjectsSnapshot(),
    () => taskOrchestrator.getProjectsSnapshot(),
  );
  const studioProjects = useMemo(
    () => projectsSnapshot.slice().reverse(),
    [projectsSnapshot],
  );
  const [selectedStudioProjectId, setSelectedStudioProjectId] = useState<string>(
    initialProjectId ?? "",
  );
  const [socialCopyPack, setSocialCopyPack] = useState<GeneratedSocialCopyPack | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const effectiveStudioProjectId =
    selectedStudioProjectId &&
    studioProjects.some((p) => p.projectId === selectedStudioProjectId)
      ? selectedStudioProjectId
      : (studioProjects[0]?.projectId ?? "");
  const activeStudioProject =
    studioProjects.find((p) => p.projectId === effectiveStudioProjectId) ?? null;

  useEffect(() => {
    void refreshStatus();
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        setWibClock(formatLiveWibClock(new Date()));
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!inspectedEmployee) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setInspectedEmployee(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inspectedEmployee]);

  async function refreshStatus() {
    setBusyAction("Memeriksa status backend...");
    try {
      const next = await fetchStudioBackendStatus();
      setStatus(next);
    } finally {
      setBusyAction(null);
    }
  }

  function handleSelectStyle(nextStyle: BlueprintVideoStyle) {
    setVideoStyle(nextStyle);
    setRenderEngine(resolveDefaultRenderEngine(nextStyle));
  }

  async function handleUploadFile(kind: "reference" | "personal", event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusyAction(kind === "reference" ? "Mengunggah video referensi..." : "Mengunggah video pribadi...");
    setFeedback(null);
    try {
      const res =
        kind === "reference" ? await uploadReferenceVideo(file) : await uploadPersonalVideo(file);
      if (kind === "reference") {
        setRefUploadName(file.name);
      } else {
        setPersonalUploadName(file.name);
        setProductionMode("hybrid_personal");
      }
      setFeedback({
        kind: "ok",
        text: `File tersimpan ke ${res.path} (${res.mode === "backend" ? "Backend Aktif" : "DEMO Lokal"}).`,
      });
      await refreshStatus();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Gagal mengunggah file.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleStartProject(event: FormEvent) {
    event.preventDefault();
    if (theme.trim().length < 3) {
      setFeedback({ kind: "err", text: "Isi tema konten minimal 3 karakter." });
      return;
    }
    setBusyAction(
      autoPilot
        ? holdForReview
          ? "Menjalankan Auto-Produksi (B-Roll + Ardi Edge-TTS) -> Simpan & Tunggu Cek Anda..."
          : "Menjalankan Auto-Pilot penuh sampai Antrean Publish..."
        : "Memulai riset & penulisan naskah...",
    );
    setFeedback(null);
    try {
      const next = await startStudioProject({
        theme: theme.trim(),
        format,
        video_style: videoStyle,
        render_engine: renderEngine,
        production_mode: productionMode,
        voice_id: voiceId,
        auto_pilot: autoPilot,
        hold_for_review: holdForReview,
        raw_asset_source: savedDefaults.rawAssetSource,
      });
      setStatus(next);
      setFeedback({
        kind: "ok",
        text: autoPilot
          ? holdForReview
            ? "Konten otomatis selesai & tersimpan! Silakan cek hasil audio/video di Pos Review Final lalu klik ACC & Up Otomatis."
            : "Pipeline Auto-Pilot selesai hingga antrean Auto-Publish!"
          : "Gate 1 siap: tinjau draf naskah lalu klik ACC Naskah.",
      });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Gagal memulai proyek.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleApproveGate1() {
    setBusyAction("Menjalankan Audio (-14 LUFS), Visual, Thumbnail & Audit QC...");
    setFeedback(null);
    try {
      const next = await approveStudioScript();
      setStatus(next);
      setFeedback({
        kind: "ok",
        text: "Gate 1 disetujui. Audit QC selesai — silakan cek Gate 2 & jadwal Auto-Publish.",
      });
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Gagal ACC Gate 1." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTargetedRevision(event: FormEvent) {
    event.preventDefault();
    setBusyAction(`Menjalankan revisi spesifik (${revisionTarget})...`);
    setFeedback(null);
    try {
      const next = await reviseStudioProject(revisionTarget, revisionNote.trim());
      setStatus(next);
      setRevisionNote("");
      setFeedback({
        kind: "ok",
        text: `Revisi spesifik selesai — versi naik ke ${next.blueprint?.version ?? "baru"} tanpa mengulang divisi lain.`,
      });
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Gagal menjalankan revisi." });
    } finally {
      setBusyAction(null);
    }
  }

  function updatePlatformDraftLocally(
    platKey: SocialPlatformKey,
    patch: Partial<StudioBackendStatus["blueprint"] extends infer B
      ? B extends { publish_schedule: { platforms: Record<SocialPlatformKey, infer P> } }
        ? P
        : never
      : never>,
  ) {
    setStatus((prev) => {
      if (!prev?.blueprint) return prev;
      return {
        ...prev,
        blueprint: {
          ...prev.blueprint,
          publish_schedule: {
            ...prev.blueprint.publish_schedule,
            platforms: {
              ...prev.blueprint.publish_schedule.platforms,
              [platKey]: {
                ...prev.blueprint.publish_schedule.platforms[platKey],
                ...patch,
              },
            },
          },
        },
      };
    });
  }

  async function handleUpdatePublishField(patch: Record<string, unknown>, silent = false) {
    if (!status?.blueprint) return;
    if (!silent) {
      setBusyAction("Menyimpan pengaturan Auto-Publish...");
    }
    try {
      const next = await updateStudioPublishSettings(patch);
      setStatus(next);
    } finally {
      if (!silent) {
        setBusyAction(null);
      }
    }
  }

  async function handleApproveGate2AndPublish() {
    setBusyAction("Mengunci ACC Final & mengirim ke Social Publisher...");
    setFeedback(null);
    try {
      const next = await approveStudioVideoAndPublish();
      setStatus(next);
      setFeedback({
        kind: "ok",
        text: "ACC Final berhasil! Konten masuk ke antrean Auto-Publish Sosmed.",
      });
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Gagal Auto-Publish." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunDueJobs() {
    setBusyAction("Mengeksekusi antrean jatuh tempo WIB...");
    try {
      const next = await runDueStudioPublishJobs();
      setStatus(next);
      setFeedback({ kind: "ok", text: "Pemeriksaan antrean tayang WIB selesai." });
    } finally {
      setBusyAction(null);
    }
  }

  function updateSocialCopyLocally(
    platKey: SocialPlatformKey,
    patch: Partial<PlatformSocialCopy>,
  ) {
    setSocialCopyPack((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        [platKey]: {
          ...prev[platKey],
          ...patch,
        },
      };
    });
  }

  async function handleCopyText(key: string, text: string) {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        window.setTimeout(() => {
          setCopiedKey((curr) => (curr === key ? null : curr));
        }, 1800);
      }
    } catch {
      setFeedback({
        kind: "err",
        text: "Clipboard browser tidak diizinkan—salin teks secara manual dari kolom.",
      });
    }
  }

  async function handleGenerateAiCaptions(fromStudioProject = false) {
    const projectCtx = fromStudioProject ? activeStudioProject : null;
    const activeBp = status?.blueprint ?? null;
    const topicText =
      projectCtx?.brief.topic?.trim() ||
      activeBp?.config.theme?.trim() ||
      theme.trim() ||
      THEME_PRESETS[0];

    const resolvedFormat: BlueprintFormat =
      projectCtx?.brief.aspectRatio === "16:9"
        ? "youtube"
        : projectCtx?.brief.aspectRatio === "9:16"
          ? "reels"
          : (activeBp?.config.format ?? format);

    const script = projectCtx?.artifacts.script;
    const selectedHook =
      script && script.hooks.length > 0
        ? (script.hooks.find((h) => h.id === script.selectedHookId)?.text ??
            script.hooks[0]?.text)
        : undefined;
    const sceneNarrations = script
      ? script.scenes.map((s) => s.narration).filter(Boolean)
      : activeBp
        ? activeBp.scenes.map((s) => s.narration).filter(Boolean)
        : undefined;

    if (projectCtx) {
      setTheme(topicText);
      setFormat(resolvedFormat);
    }

    setBusyAction(
      `Social Publisher (${llmStatus.resolvedLabel}) sedang meracik judul, caption & hashtag...`,
    );
    setFeedback(null);
    try {
      const pack = await generateSocialCopyWithAi(
        {
          topic: topicText,
          format: resolvedFormat,
          videoStyle:
            projectCtx?.brief.videoStyleCategory ??
            activeBp?.config.video_style ??
            videoStyle,
          tone: projectCtx?.brief.tone,
          hookText: selectedHook,
          sceneNarrations,
          contrastMetrics: activeBp?.research_notes?.contrast_metrics,
          durationSeconds: projectCtx?.brief.durationSeconds,
        },
        { allowFallback: true },
      );
      setSocialCopyPack(pack);

      // Sinkronkan langsung ke blueprint.publish_schedule jika blueprint sedang aktif
      if (activeBp) {
        const nextStatus = await updateStudioPublishSettings({
          platforms: {
            youtube: {
              ...activeBp.publish_schedule.platforms.youtube,
              title: pack.youtube.title,
              caption: pack.youtube.caption,
              hashtags: pack.youtube.hashtags,
            },
            tiktok: {
              ...activeBp.publish_schedule.platforms.tiktok,
              title: pack.tiktok.title,
              caption: pack.tiktok.caption,
              hashtags: pack.tiktok.hashtags,
            },
            instagram_reels: {
              ...activeBp.publish_schedule.platforms.instagram_reels,
              title: pack.instagram_reels.title,
              caption: pack.instagram_reels.caption,
              hashtags: pack.instagram_reels.hashtags,
            },
          },
        });
        setStatus(nextStatus);
      }

      setFeedback({
        kind: "ok",
        text:
          pack.mode === "AI"
            ? `Social Publisher (${pack.modelUsed}) berhasil mengisi judul SEO, caption anti-AI, hashtag & pinned comment untuk 3 platform!`
            : `Caption anti-AI dibuat via ${pack.modelUsed}.${pack.fallbackReason ? ` (${pack.fallbackReason})` : ""}`,
      });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Gagal membuat caption otomatis.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  const bp = status?.blueprint ?? null;
  const isBackendOnline = status?.mode === "backend";
  const caps = status?.capabilities;
  const backendVideoUrl = isBackendOnline
    ? buildBackendMediaUrl(bp?.master_video_path)
    : null;
  const backendVoiceUrl = isBackendOnline
    ? buildBackendMediaUrl(bp?.audio?.vo_path)
    : null;
  const matchedSessionVideo =
    (activeStudioProject
      ? sessionVideos.find((v) => v.projectId === activeStudioProject.projectId)
      : undefined) ?? sessionVideos[0];
  const reviewVideoUrl = matchedSessionVideo?.objectUrl ?? backendVideoUrl;
  const reviewVideoName =
    matchedSessionVideo?.fileName ??
    bp?.master_video_path?.split("/").pop() ??
    "hasil-konten.webm";
  const showReviewHoldCard = Boolean(
    reviewVideoUrl ||
      backendVoiceUrl ||
      bp?.status === "waiting_video_approval" ||
      bp?.status === "scheduled_publish",
  );

  return (
    <div className="space-y-6">
      {/* Header Strip: Live WIB + Backend Status + Capabilities */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#13182B]/80 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-semibold text-white">
                Pipeline Otomatis & Auto-Publish Sosmed v1.1
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  isBackendOnline
                    ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                    : "border-amber-400/30 bg-amber-500/10 text-amber-200"
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${
                    isBackendOnline ? "bg-emerald-300" : "bg-amber-300"
                  }`}
                />
                {isBackendOnline ? "Backend API Online (localhost:8000)" : "Fallback Lokal · DEMO"}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Kontrak tunggal <code className="text-cyan-300">workspace/blueprint.json</code> · 2-Gate CEO Approval ·
              Targeted Revision (<code className="text-violet-300">v1.0 → v1.1</code>) · Dual Engine (HyperFrames / Remotion).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#0B0E1A] px-3 py-1.5 text-xs text-slate-200">
              <Clock3 size={14} className="text-cyan-300" />
              <span className="font-mono font-semibold">{wibClock} WIB</span>
            </div>
            <button
              type="button"
              onClick={() => void refreshStatus()}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] disabled:opacity-50"
            >
              <RefreshCw size={13} className={busyAction ? "animate-spin" : ""} />
              Sinkronkan
            </button>
          </div>
        </div>

        {/* Honest Capability Pills */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-white/[0.06] pt-3.5 text-[11px]">
          <CapabilityBadge label="FFmpeg (-14 LUFS & MP4)" ok={Boolean(caps?.ffmpeg)} />
          <CapabilityBadge label="Edge-TTS Neural" ok={Boolean(caps?.edge_tts)} />
          <CapabilityBadge label="YouTube Data API v3" ok={Boolean(caps?.youtube_configured)} />
          <CapabilityBadge label="Instagram Graph API" ok={Boolean(caps?.instagram_configured)} />
          <CapabilityBadge label="TikTok Posting API" ok={Boolean(caps?.tiktok_configured)} />
          <CapabilityBadge label="Webhook / n8n / Agregator" ok={Boolean(caps?.webhook_configured)} />
        </div>

        {!isBackendOnline && (
          <div className="mt-3 rounded-xl border border-amber-400/20 bg-amber-500/[0.06] px-3.5 py-2.5 text-xs text-amber-200/90">
            Menjalankan simulasi lokal (<span className="font-semibold">DEMO</span>). Untuk menjalankan pipeline Python & Auto-Publish nyata, buka terminal dan jalankan:{" "}
            <code className="rounded bg-black/40 px-1.5 py-0.5 text-cyan-200">python -m backend.server</code>
          </div>
        )}

        {busyAction && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-violet-400/25 bg-violet-500/10 px-3.5 py-2 text-xs text-violet-200">
            <Loader2 size={14} className="animate-spin" />
            <span>{busyAction}</span>
          </div>
        )}

        {feedback && (
          <div
            className={`mt-3 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs ${
              feedback.kind === "ok"
                ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                : "border-rose-400/30 bg-rose-500/10 text-rose-200"
            }`}
          >
            {feedback.kind === "ok" ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
            <span>{feedback.text}</span>
          </div>
        )}
      </section>

      {/* POS REVIEW FINAL CEO: Hasil Konten Tersimpan Menunggu Cek Anda Sebelum Up Otomatis */}
      {showReviewHoldCard && (
        <section
          aria-label="Pos Review Final CEO sebelum Up Otomatis"
          className="rounded-2xl border border-emerald-400/45 bg-gradient-to-br from-emerald-500/[0.10] via-[#13182B] to-cyan-500/[0.08] p-5 shadow-xl"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-500/20 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-200">
                  <ShieldCheck size={12} aria-hidden="true" />
                  {bp?.status === "scheduled_publish" || bp?.status === "published"
                    ? "Sudah Masuk Jadwal / Up Otomatis"
                    : "Tersimpan · Menunggu Cek Anda (Gate 2)"}
                </span>
                <span className="rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
                  Aset Default: B-Roll HD
                </span>
                <span className="rounded-full border border-violet-400/35 bg-violet-500/10 px-2 py-0.5 font-mono text-[10px] text-violet-200">
                  VO: {bp?.audio?.voice_id ?? "id-ID-ArdiNeural"} (Edge-TTS)
                </span>
              </div>
              <h3 className="mt-2 text-base font-bold text-white">
                {matchedSessionVideo?.topic ?? bp?.config.theme ?? "Hasil Konten Siap Dicek"}
              </h3>
              <p className="mt-0.5 text-xs text-slate-300">
                Periksa dulu video &amp; suara Ardi Edge-TTS di bawah ini. Konten <strong>tidak akan di-upload otomatis</strong> sebelum Anda menekan tombol <strong>ACC Final &amp; Up Otomatis</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {reviewVideoUrl && (
                <button
                  type="button"
                  onClick={() => triggerUrlDownload(reviewVideoUrl, reviewVideoName)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0B0E1A] px-3 py-2 text-xs font-semibold text-slate-100 hover:border-cyan-400/50 hover:text-white"
                >
                  <Download size={13} aria-hidden="true" />
                  Unduh Video
                </button>
              )}
              {bp && (
                <button
                  type="button"
                  onClick={() => void handleApproveGate2AndPublish()}
                  disabled={Boolean(busyAction)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-50"
                >
                  <Send size={14} aria-hidden="true" />
                  ACC Final &amp; Up Otomatis ({bp.publish_schedule.mode === "immediate" ? "Sekarang" : "Jadwal WIB"})
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-12">
            {reviewVideoUrl && (
              <div className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-[#070B14] p-3 lg:col-span-5">
                <video
                  key={reviewVideoUrl}
                  src={reviewVideoUrl}
                  controls
                  playsInline
                  className="max-h-[320px] w-full rounded-lg bg-black object-contain"
                />
                <div className="mt-2 flex w-full items-center justify-between text-[10.5px] text-slate-400">
                  <span className="truncate font-mono text-cyan-200">{reviewVideoName}</span>
                  {matchedSessionVideo && (
                    <span className="shrink-0 font-mono">
                      {formatFileSize(matchedSessionVideo.sizeBytes)} · {matchedSessionVideo.aspectRatio}
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className={`space-y-3 ${reviewVideoUrl ? "lg:col-span-7" : "lg:col-span-12"}`}>
              {backendVoiceUrl && (
                <div className="rounded-xl border border-violet-400/25 bg-[#0B0E1A] p-3">
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 font-semibold text-violet-200">
                      <Mic size={13} className="text-emerald-300" aria-hidden="true" />
                      Preview Suara Ardi (Edge-TTS Neural · Tersimpan di Disk)
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">{bp?.audio?.vo_path}</span>
                  </div>
                  <audio key={backendVoiceUrl} src={backendVoiceUrl} controls className="h-9 w-full" />
                </div>
              )}

              <div className="grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3">
                  <p className="text-[10px] text-slate-400">Lokasi Simpan</p>
                  <p className="mt-1 truncate font-mono text-xs font-semibold text-emerald-300">
                    {bp?.master_video_path ?? `Sesi: ${reviewVideoName}`}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3">
                  <p className="text-[10px] text-slate-400">Skor QC Anti-Klise</p>
                  <p className="mt-1 text-xs font-bold text-white">
                    {bp ? `${bp.qc_report.score}/10 · ${bp.qc_report.passed ? "Lulus" : "Perlu cek"}` : "Siap Dicek"}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3">
                  <p className="text-[10px] text-slate-400">Target Up Otomatis</p>
                  <p className="mt-1 truncate font-mono text-xs font-semibold text-cyan-200">
                    {bp?.publish_schedule.mode === "immediate"
                      ? "Langsung setelah ACC"
                      : (bp?.publish_schedule.scheduled_at_wib ?? "Prime-Time WIB")}
                  </p>
                </div>
              </div>

              {!reviewVideoUrl && onLaunchAutoProduceInStudio && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3.5 py-2.5 text-xs text-cyan-100">
                  <span>
                    Ingin hasil video visual <strong>B-Roll HD + Subtitle + Ardi Edge-TTS</strong> berformat <code className="font-mono">.webm</code> siap putar &amp; simpan permanen?
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onLaunchAutoProduceInStudio({
                        topic: bp?.config.theme ?? theme.trim(),
                        aspectRatio: format === "youtube" ? "16:9" : "9:16",
                      })
                    }
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-300"
                  >
                    <Zap size={13} aria-hidden="true" />
                    Render Video B-Roll + Ardi (.webm)
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* LEFT COLUMN (7 cols): Brief, 6 Styles, Dual Engine, Upload, 2-Gate Approval */}
        <div className="space-y-6 xl:col-span-7">
          <form
            onSubmit={handleStartProject}
            className="rounded-2xl border border-white/[0.08] bg-[#13182B]/70 p-5 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className="text-violet-300" />
                  <h3 className="text-sm font-semibold text-white">
                    1. Perintah CEO, Gaya Video & Input Studio
                  </h3>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-cyan-200/85">
                  <span>
                    Default aktif:{" "}
                    <strong>{getRawAssetSourceLabel(savedDefaults.rawAssetSource)}</strong> ·{" "}
                    <strong>
                      {voiceId === "id-ID-GadisNeural" ? "Gadis" : "Ardi"} (Edge-TTS)
                    </strong>{" "}
                    ·{" "}
                    <strong>
                      {holdForReview ? "Simpan & Tunggu Cek Anda" : "Langsung Antrean Publish"}
                    </strong>
                  </span>
                  {onOpenAutoPilotSettings && (
                    <button
                      type="button"
                      onClick={onOpenAutoPilotSettings}
                      className="inline-flex items-center gap-1 rounded border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/20"
                    >
                      <Settings size={10} aria-hidden="true" />
                      Ubah Default
                    </button>
                  )}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-emerald-200">
                  <input
                    type="checkbox"
                    checked={autoPilot}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAutoPilot(next);
                      saveAutoPilotDefaults({ autoPilotEnabled: next });
                    }}
                    className="accent-emerald-500"
                  />
                  <span>Auto-Produksi Otomatis (Riset → Naskah → Edge TTS → Simpan)</span>
                </label>
                {autoPilot && (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={holdForReview}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setHoldForReview(next);
                        saveAutoPilotDefaults({ holdForReviewBeforePublish: next });
                      }}
                      className="accent-cyan-400"
                    />
                    <span>Tahan &amp; tunggu cek saya (Gate 2) sebelum Up Otomatis</span>
                  </label>
                )}
              </div>
            </div>

            {/* Format & Mode Toggles */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-white/[0.07] bg-[#0B0E1A] p-3">
                <p className="text-[11px] font-medium text-slate-400">Format & Rasio</p>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {(["reels", "youtube"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFormat(f)}
                      className={`rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                        format === f
                          ? "bg-violet-500/25 text-violet-100 border border-violet-400/40"
                          : "bg-white/[0.03] text-slate-400 border border-transparent hover:text-slate-200"
                      }`}
                    >
                      {f === "reels" ? "Reels 9:16" : "YouTube 16:9"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-[#0B0E1A] p-3">
                <p className="text-[11px] font-medium text-slate-400">Mode Produksi</p>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: "full_ai", label: "Full AI" },
                      { id: "hybrid_personal", label: "Hybrid" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setProductionMode(m.id)}
                      className={`rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                        productionMode === m.id
                          ? "bg-cyan-500/20 text-cyan-100 border border-cyan-400/40"
                          : "bg-white/[0.03] text-slate-400 border border-transparent hover:text-slate-200"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-[#0B0E1A] p-3">
                <p className="text-[11px] font-medium text-slate-400">Dual Render Engine</p>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {(["hyperframes", "remotion"] as const).map((eng) => (
                    <button
                      key={eng}
                      type="button"
                      onClick={() => setRenderEngine(eng)}
                      className={`rounded-lg px-2 py-1.5 text-xs font-medium capitalize transition ${
                        renderEngine === eng
                          ? "bg-emerald-500/20 text-emerald-100 border border-emerald-400/40"
                          : "bg-white/[0.03] text-slate-400 border border-transparent hover:text-slate-200"
                      }`}
                    >
                      {eng}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 6 Video Style Cards */}
            <div>
              <p className="mb-2 text-xs font-medium text-slate-300">
                Pilih 1 dari 6 Kategori Style Video
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {VIDEO_STYLE_OPTIONS.map((opt) => {
                  const active = videoStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectStyle(opt.id)}
                      className={`rounded-xl border p-3 text-left transition ${
                        active
                          ? "border-violet-400/50 bg-violet-500/15"
                          : "border-white/[0.07] bg-[#0B0E1A]/80 hover:border-white/15"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{opt.label}</span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-cyan-200">
                          {opt.defaultEngine}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-4 text-slate-400">{opt.shortDesc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Upload Reference & Personal Footage */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-white/15 bg-[#0B0E1A]/70 p-3 hover:border-violet-400/40">
                <Upload size={16} className="shrink-0 text-violet-300" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-200">
                    Slot 1: Upload Video Referensi
                  </p>
                  <p className="truncate text-[11px] text-slate-400">
                    {refUploadName ?? "Opsional · bedah ritme cut -> style_dna.json"}
                  </p>
                </div>
                <input
                  type="file"
                  accept="video/mp4,video/*"
                  className="hidden"
                  onChange={(e) => void handleUploadFile("reference", e)}
                />
              </label>

              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-white/15 bg-[#0B0E1A]/70 p-3 hover:border-cyan-400/40">
                <Video size={16} className="shrink-0 text-cyan-300" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-200">
                    Slot 2: Upload Video Pribadi
                  </p>
                  <p className="truncate text-[11px] text-slate-400">
                    {personalUploadName ?? "Opsional · auto-cut hening >0.35d + zoom 108%"}
                  </p>
                </div>
                <input
                  type="file"
                  accept="video/mp4,video/*"
                  className="hidden"
                  onChange={(e) => void handleUploadFile("personal", e)}
                />
              </label>
            </div>

            {/* Theme + Voice + Submit */}
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTheme(preset)}
                    className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-300 hover:border-violet-400/40 hover:text-white"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  type="text"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                  placeholder="Tulis tema konten yang ingin diproduksi..."
                  className="flex-1 rounded-xl border border-white/10 bg-[#0B0E1A] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                />
                <select
                  aria-label="Pilih Suara Edge-TTS"
                  value={voiceId}
                  onChange={(e) => setVoiceId(e.target.value)}
                  className="rounded-xl border border-white/10 bg-[#0B0E1A] px-3 py-2.5 text-xs text-slate-200 focus:border-violet-400 focus:outline-none"
                >
                  <option value="id-ID-ArdiNeural">Ardi (Pria · Edge-TTS)</option>
                  <option value="id-ID-GadisNeural">Gadis (Wanita · Edge-TTS)</option>
                </select>
                <button
                  type="submit"
                  disabled={Boolean(busyAction)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-900/30 hover:brightness-110 disabled:opacity-50"
                >
                  <Rocket size={14} />
                  {autoPilot
                    ? holdForReview
                      ? "Hasilkan & Simpan (Tunggu Cek)"
                      : "Jalankan Auto-Pilot"
                    : "Mulai Produksi"}
                </button>
              </div>

              {onLaunchAutoProduceInStudio && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/[0.07] px-3 py-2 text-[11px] text-emerald-100">
                  <span>
                    Mau langsung jadi video lengkap <strong>B-Roll HD + Ardi Edge-TTS (.webm)</strong>, tersimpan otomatis di <code className="font-mono">output/</code> &amp; siap dicek?
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onLaunchAutoProduceInStudio({
                        topic: theme.trim() || THEME_PRESETS[0],
                        aspectRatio: format === "youtube" ? "16:9" : "9:16",
                      })
                    }
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-300"
                  >
                    <Zap size={13} aria-hidden="true" />
                    1-Klik Video B-Roll + Ardi TTS
                  </button>
                </div>
              )}
            </div>
          </form>

          {/* 2-Gate CEO Approval & Targeted Revision Card */}
          {bp && (
            <section className="rounded-2xl border border-white/[0.08] bg-[#13182B]/70 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={16} className="text-emerald-300" />
                  <h3 className="text-sm font-semibold text-white">
                    2. Pos Konfirmasi CEO & Revisi Spesifik
                  </h3>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2.5 py-0.5 font-mono text-violet-200">
                    {bp.version}
                  </span>
                  <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-0.5 font-medium text-cyan-200">
                    {bp.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowBlueprintJson((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-slate-300 hover:text-white"
                  >
                    <FileCode2 size={12} />
                    JSON
                  </button>
                </div>
              </div>

              {/* Contrast Metrics from Viral Researcher */}
              {bp.research_notes?.contrast_metrics && bp.research_notes.contrast_metrics.length > 0 && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {bp.research_notes.contrast_metrics.map((m, idx) => (
                    <div
                      key={`${m.label}-${idx}`}
                      className="rounded-xl border border-white/[0.07] bg-[#0B0E1A] p-3"
                    >
                      <p className="text-[11px] text-slate-400">{m.label}</p>
                      <p className="mt-1 text-lg font-bold text-cyan-300">
                        {m.value}
                        <span className="ml-1 text-xs font-medium text-slate-400">{m.unit}</span>
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {/* Scenes Preview */}
              <div className="space-y-2">
                {bp.scenes.map((scene) => (
                  <div
                    key={scene.scene_id}
                    className="rounded-xl border border-white/[0.06] bg-[#0B0E1A]/80 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold uppercase tracking-wide text-violet-300">
                        {scene.scene_id} · {scene.phase}
                      </span>
                      <span className="font-mono text-slate-400">
                        {scene.start_sec.toFixed(1)}s – {scene.end_sec.toFixed(1)}s · {scene.visual_component}
                      </span>
                    </div>
                    {scene.on_screen_text && (
                      <p className="mt-1 text-xs font-bold text-cyan-200">{scene.on_screen_text}</p>
                    )}
                    <p className="mt-1 text-xs leading-5 text-slate-200">{scene.narration}</p>
                  </div>
                ))}
              </div>

              {/* Gate 1 & Gate 2 Actions */}
              <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.06] pt-3">
                {bp.status === "waiting_script_approval" && (
                  <button
                    type="button"
                    onClick={() => void handleApproveGate1()}
                    disabled={Boolean(busyAction)}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <CheckCircle2 size={14} />
                    Gate 1: ACC Naskah & Produksi Video
                  </button>
                )}

                {(bp.status === "waiting_video_approval" || bp.status === "scheduled_publish") && (
                  <>
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-200">
                      <ShieldCheck size={14} />
                      <span>
                        QC Skor: <strong>{bp.qc_report.score}/10</strong> · Anti-Klise:{" "}
                        {bp.qc_report.anti_cliche_passed ? "Lulus" : "Perlu cek"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleApproveGate2AndPublish()}
                      disabled={Boolean(busyAction)}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50"
                    >
                      <Send size={14} />
                      Gate 2: ACC Final & Jalankan Auto-Publish
                    </button>
                  </>
                )}
              </div>

              {bp.qc_report.issues.length > 0 && (
                <ul className="space-y-1 rounded-xl border border-amber-400/20 bg-amber-500/[0.06] p-3 text-[11px] text-amber-200">
                  {bp.qc_report.issues.map((issue, idx) => (
                    <li key={idx}>• {issue}</li>
                  ))}
                </ul>
              )}

              {/* Targeted Revision Form */}
              <form
                onSubmit={handleTargetedRevision}
                className="rounded-xl border border-white/[0.07] bg-[#0B0E1A]/90 p-3.5 space-y-2.5"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Wand2 size={14} className="text-violet-300" />
                  <span>Minta Revisi Spesifik (Hanya Divisi Terdampak)</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {REVISION_TARGETS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setRevisionTarget(item.id)}
                      className={`rounded-lg border px-2 py-1.5 text-left text-[11px] transition ${
                        revisionTarget === item.id
                          ? "border-violet-400/50 bg-violet-500/20 text-white"
                          : "border-white/[0.07] bg-white/[0.02] text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <div className="font-semibold">{item.label}</div>
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={revisionNote}
                    onChange={(e) => setRevisionNote(e.target.value)}
                    placeholder="Contoh: Pertajam hook 3 detik pertama agar lebih punchy..."
                    className="flex-1 rounded-lg border border-white/10 bg-[#13182B] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(busyAction)}
                    className="rounded-lg border border-violet-400/40 bg-violet-500/20 px-3.5 py-2 text-xs font-semibold text-violet-100 hover:bg-violet-500/30 disabled:opacity-50"
                  >
                    Revisi ({bp.version} → +0.1)
                  </button>
                </div>
              </form>

              {bp.revision_history.length > 0 && (
                <div className="rounded-xl border border-white/[0.06] bg-[#0B0E1A]/80 p-3 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-300">
                    Riwayat Revisi Spesifik ({bp.revision_history.length})
                  </p>
                  {bp.revision_history.map((rev, idx) => (
                    <div
                      key={`${rev.version}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400"
                    >
                      <span>
                        <strong className="text-violet-300">{rev.version}</strong> ({rev.target}):{" "}
                        {rev.note}
                      </span>
                      <span className="font-mono text-[10px] text-cyan-300">
                        {rev.affected_roles.join(", ")}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {showBlueprintJson && (
                <pre className="max-h-72 overflow-auto rounded-xl border border-white/10 bg-black/50 p-3 text-[11px] text-cyan-200">
                  {JSON.stringify(bp, null, 2)}
                </pre>
              )}
            </section>
          )}
        </div>

        {/* RIGHT COLUMN (5 cols): Auto-Publish Scheduler & 10 AI Employees Inspector */}
        <div className="space-y-6 xl:col-span-5">
          {/* Social Publisher & WIB Schedule */}
          <section className="rounded-2xl border border-white/[0.08] bg-[#13182B]/70 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock size={16} className="text-cyan-300" />
                <h3 className="text-sm font-semibold text-white">
                  3. Social Publisher AI & Jadwal Sosmed (WIB)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => void handleRunDueJobs()}
                disabled={Boolean(busyAction)}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/[0.08]"
              >
                Cek Jadwal Jatuh Tempo
              </button>
            </div>

            {/* Social Publisher AI: Sinkron Proyek Studio + Auto-Caption Multi-LLM */}
            <div className="rounded-xl border border-cyan-400/25 bg-cyan-500/[0.06] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <MessageSquareText size={14} className="text-cyan-300" />
                  <span className="text-xs font-semibold text-cyan-100">
                    Karyawan AI: Social Publisher (Sora Reach)
                  </span>
                </div>
                <span className="rounded-full border border-cyan-400/30 bg-[#0B0E1A] px-2 py-0.5 text-[10px] font-medium text-cyan-200">
                  {llmStatus.isAnyAiReady ? `AI · ${llmStatus.resolvedLabel}` : "Lokal Rp 0 · DEMO"}
                </span>
              </div>

              {studioProjects.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      aria-label="Pilih proyek dari Studio atau Editor"
                      value={effectiveStudioProjectId}
                      onChange={(e) => setSelectedStudioProjectId(e.target.value)}
                      className="flex-1 truncate rounded-lg border border-white/10 bg-[#0B0E1A] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                    >
                      {studioProjects.map((proj) => (
                        <option key={proj.projectId} value={proj.projectId}>
                          {proj.brief.topic.slice(0, 62)} ({proj.brief.aspectRatio ?? "9:16"})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleGenerateAiCaptions(true)}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-50"
                    >
                      <Sparkles size={13} />
                      Sinkron Studio &amp; Isi Caption
                    </button>
                  </div>
                  {activeStudioProject && (onOpenEditor || onOpenThumbnailLab || onOpenSettings) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {onOpenEditor && activeStudioProject.artifacts.script && (
                        <button
                          type="button"
                          onClick={() => onOpenEditor(activeStudioProject.projectId)}
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0B0E1A] px-2 py-1 text-[10.5px] font-medium text-slate-200 hover:border-violet-400/45 hover:text-white"
                        >
                          <Film size={11} className="text-violet-300" />
                          Buka di Editor
                        </button>
                      )}
                      {onOpenThumbnailLab && activeStudioProject.artifacts.script && (
                        <button
                          type="button"
                          onClick={() => onOpenThumbnailLab(activeStudioProject.projectId)}
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0B0E1A] px-2 py-1 text-[10.5px] font-medium text-slate-200 hover:border-fuchsia-400/45 hover:text-white"
                        >
                          <ImageIcon size={11} className="text-fuchsia-300" />
                          Buat Thumbnail
                        </button>
                      )}
                      {onOpenSettings && !llmStatus.isAnyAiReady && (
                        <button
                          type="button"
                          onClick={onOpenSettings}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-400/35 bg-amber-500/10 px-2 py-1 text-[10.5px] font-medium text-amber-200 hover:bg-amber-500/20"
                        >
                          <Settings size={11} />
                          Atur API Key AI
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-slate-300">
                  Isi otomatis judul SEO, caption organik anti-klise AI, hashtag niche &amp; pinned comment untuk YouTube, TikTok &amp; Reels.
                </p>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleGenerateAiCaptions(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50"
                >
                  <Wand2 size={13} />
                  Generate Caption &amp; Hashtag AI
                </button>
              </div>
            </div>

            {bp ? (
              <>
                {/* Delivery Channel & Mode */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-400">Jalur Pengiriman</label>
                    <select
                      aria-label="Jalur pengiriman sosmed"
                      value={bp.publish_schedule.delivery_channel ?? "local_queue"}
                      onChange={(e) =>
                        void handleUpdatePublishField({
                          delivery_channel: e.target.value as DeliveryChannel,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B0E1A] px-3 py-2 text-xs text-slate-100"
                    >
                      <option value="local_queue">Antrean Lokal (publish_queue.json)</option>
                      <option value="webhook_aggregator">Webhook / n8n / Blotato / Ayrshare</option>
                      <option value="official_api">API Resmi (YouTube / IG / TikTok)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-400">Waktu Tayang</label>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      {(["immediate", "scheduled"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => void handleUpdatePublishField({ mode: m })}
                          className={`rounded-xl border px-2.5 py-2 text-xs font-medium ${
                            bp.publish_schedule.mode === m
                              ? "border-cyan-400/40 bg-cyan-500/20 text-cyan-100"
                              : "border-white/10 bg-[#0B0E1A] text-slate-400"
                          }`}
                        >
                          {m === "immediate" ? "Langsung" : "Terjadwal"}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Prime-Time WIB Buttons */}
                {bp.publish_schedule.mode === "scheduled" && (
                  <div className="rounded-xl border border-white/[0.07] bg-[#0B0E1A] p-3 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Slot Prime-Time WIB:</span>
                      <span className="font-mono text-cyan-300">
                        {bp.publish_schedule.scheduled_at_wib ?? "-"}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: "Siang 12:00 WIB", h: 12, m: 0 },
                        { label: "Sore 18:30 WIB", h: 18, m: 30 },
                        { label: "Malam 20:00 WIB", h: 20, m: 0 },
                      ].map((slot) => (
                        <button
                          key={slot.label}
                          type="button"
                          onClick={() =>
                            void handleUpdatePublishField({
                              scheduled_at_wib: buildPrimeTimeWibIso(slot.h, slot.m),
                            })
                          }
                          className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-200 hover:border-cyan-400/40"
                        >
                          {slot.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Platform Cards */}
                <div className="space-y-2.5">
                  {(["youtube", "tiktok", "instagram_reels"] as const).map((platKey) => {
                    const plat = bp.publish_schedule.platforms[platKey];
                    const meta = PLATFORM_META[platKey];
                    const aiExtra = socialCopyPack?.[platKey];
                    const fullCopyPayload = `${plat.title}\n\n${plat.caption}\n\n${plat.hashtags.join(" ")}`;
                    return (
                      <div
                        key={platKey}
                        className="rounded-xl border border-white/[0.07] bg-[#0B0E1A]/90 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={plat.enabled}
                              onChange={(e) =>
                                void handleUpdatePublishField({
                                  platforms: { [platKey]: { ...plat, enabled: e.target.checked } },
                                })
                              }
                              className="accent-violet-500"
                            />
                            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}>
                              {meta.label}
                            </span>
                          </label>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopyText(`bp_${platKey}`, fullCopyPayload)}
                              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300 hover:border-cyan-400/40 hover:text-white"
                            >
                              {copiedKey === `bp_${platKey}` ? (
                                <Check size={11} className="text-emerald-300" />
                              ) : (
                                <Copy size={11} />
                              )}
                              {copiedKey === `bp_${platKey}` ? "Tersalin" : "Salin Semua"}
                            </button>
                            <span className="hidden text-[10px] text-slate-500 sm:inline">{meta.hint}</span>
                          </div>
                        </div>

                        {plat.enabled && (
                          <div className="space-y-1.5">
                            <input
                              type="text"
                              value={plat.title}
                              onChange={(e) =>
                                updatePlatformDraftLocally(platKey, { title: e.target.value })
                              }
                              onBlur={(e) =>
                                void handleUpdatePublishField(
                                  { platforms: { [platKey]: { ...plat, title: e.target.value } } },
                                  true,
                                )
                              }
                              className="w-full rounded-lg border border-white/10 bg-[#13182B] px-2.5 py-1.5 text-xs font-medium text-white"
                              placeholder="Judul SEO..."
                            />
                            <textarea
                              rows={3}
                              value={plat.caption}
                              onChange={(e) =>
                                updatePlatformDraftLocally(platKey, { caption: e.target.value })
                              }
                              onBlur={(e) =>
                                void handleUpdatePublishField(
                                  { platforms: { [platKey]: { ...plat, caption: e.target.value } } },
                                  true,
                                )
                              }
                              className="w-full rounded-lg border border-white/10 bg-[#13182B] px-2.5 py-1.5 text-[11px] text-slate-200"
                            />
                            <input
                              type="text"
                              value={plat.hashtags.join(" ")}
                              onChange={(e) => {
                                const tags = e.target.value
                                  .split(/[\s,]+/)
                                  .map((t) => t.trim())
                                  .filter(Boolean)
                                  .map((t) => (t.startsWith("#") ? t : `#${t}`));
                                updatePlatformDraftLocally(platKey, { hashtags: tags });
                              }}
                              onBlur={(e) => {
                                const tags = e.target.value
                                  .split(/[\s,]+/)
                                  .map((t) => t.trim())
                                  .filter(Boolean)
                                  .map((t) => (t.startsWith("#") ? t : `#${t}`));
                                void handleUpdatePublishField(
                                  { platforms: { [platKey]: { ...plat, hashtags: tags } } },
                                  true,
                                );
                              }}
                              className="w-full rounded-lg border border-white/10 bg-[#13182B] px-2.5 py-1 text-[11px] text-cyan-300"
                              placeholder="#Hashtag1 #Hashtag2"
                            />
                            {aiExtra?.pinnedComment && (
                              <div className="flex items-center justify-between gap-2 rounded-lg border border-violet-400/20 bg-violet-500/[0.06] px-2.5 py-1.5 text-[10px] text-violet-200">
                                <span className="truncate">
                                  <strong>Pin Komentar:</strong> {aiExtra.pinnedComment}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyText(`pin_${platKey}`, aiExtra.pinnedComment)
                                  }
                                  className="shrink-0 text-cyan-300 hover:text-cyan-200"
                                >
                                  {copiedKey === `pin_${platKey}` ? "Tersalin" : "Salin"}
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : socialCopyPack ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-slate-300">
                  <span>
                    Hasil Social Publisher:{" "}
                    <strong className="text-cyan-200">{socialCopyPack.modelUsed}</strong>
                  </span>
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-200">
                    {socialCopyPack.mode === "AI" ? "AI Aktif" : "DEMO Lokal Rp 0"}
                  </span>
                </div>
                {(["youtube", "tiktok", "instagram_reels"] as const).map((platKey) => {
                  const copy = socialCopyPack[platKey];
                  const meta = PLATFORM_META[platKey];
                  const fullPayload = `${copy.title}\n\n${copy.caption}\n\n${copy.hashtags.join(" ")}`;
                  return (
                    <div
                      key={platKey}
                      className="rounded-xl border border-white/[0.07] bg-[#0B0E1A]/90 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyText(`pack_${platKey}`, fullPayload)}
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300 hover:border-cyan-400/40 hover:text-white"
                        >
                          {copiedKey === `pack_${platKey}` ? (
                            <Check size={11} className="text-emerald-300" />
                          ) : (
                            <Copy size={11} />
                          )}
                          {copiedKey === `pack_${platKey}` ? "Tersalin" : "Salin Semua"}
                        </button>
                      </div>
                      <input
                        type="text"
                        value={copy.title}
                        onChange={(e) =>
                          updateSocialCopyLocally(platKey, { title: e.target.value })
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#13182B] px-2.5 py-1.5 text-xs font-medium text-white"
                      />
                      <textarea
                        rows={3}
                        value={copy.caption}
                        onChange={(e) =>
                          updateSocialCopyLocally(platKey, { caption: e.target.value })
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#13182B] px-2.5 py-1.5 text-[11px] text-slate-200"
                      />
                      <p className="text-[11px] text-cyan-300/90">{copy.hashtags.join(" ")}</p>
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-violet-400/20 bg-violet-500/[0.06] px-2.5 py-1.5 text-[10px] text-violet-200">
                        <span className="truncate">
                          <strong>Pin Komentar:</strong> {copy.pinnedComment}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(`pack_pin_${platKey}`, copy.pinnedComment)
                          }
                          className="shrink-0 text-cyan-300 hover:text-cyan-200"
                        >
                          {copiedKey === `pack_pin_${platKey}` ? "Tersalin" : "Salin"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-xl border border-white/[0.06] bg-[#0B0E1A] p-4 text-xs text-slate-400">
                Klik <strong>Generate Caption &amp; Hashtag AI</strong> di atas (atau mulai proyek di panel kiri) agar Social Publisher langsung mengisi judul, caption &amp; hashtag untuk YouTube, TikTok, dan Reels.
              </p>
            )}

            {/* Scheduled Queue Tracker */}
            <div className="border-t border-white/[0.06] pt-3">
              <p className="mb-2 text-xs font-semibold text-slate-300">
                Antrean Auto-Publish ({status?.publish_queue.length ?? 0})
              </p>
              {status && status.publish_queue.length > 0 ? (
                <div className="space-y-2">
                  {status.publish_queue.slice(0, 5).map((job) => (
                    <div
                      key={job.job_id}
                      className="rounded-xl border border-white/[0.07] bg-[#0B0E1A] p-2.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-white">
                          {job.theme} ({job.version})
                        </span>
                        <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-200">
                          {job.status}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[10px] text-slate-400">
                        {job.delivery_channel} · {job.scheduled_at_wib}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Belum ada job di <code className="text-slate-400">workspace/publish_queue.json</code>.
                </p>
              )}
            </div>
          </section>

          {/* 10 AI Employees & SKILL.md Inspector */}
          <section className="rounded-2xl border border-white/[0.08] bg-[#13182B]/70 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu size={16} className="text-violet-300" />
                <h3 className="text-sm font-semibold text-white">
                  Tim 9 Karyawan AI + Creative Director (Klik untuk Inspeksi SKILL.md)
                </h3>
              </div>
              <Layers size={14} className="text-slate-500" />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(status?.employees ?? []).map((emp) => (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => setInspectedEmployee(emp)}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#0B0E1A]/90 px-3 py-2 text-left hover:border-violet-400/40"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">{emp.name}</p>
                    <p className="truncate text-[10px] text-slate-400">{emp.workstation}</p>
                  </div>
                  <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] text-cyan-200">
                    {emp.status}
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Modal Inspeksi SKILL.md */}
      {inspectedEmployee && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspeksi ${inspectedEmployee.name}`}
          onClick={() => setInspectedEmployee(null)}
        >
          <div
            className="max-h-[82vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-[#13182B] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <div>
                <h4 className="text-sm font-semibold text-white">{inspectedEmployee.name}</h4>
                <p className="text-[11px] font-mono text-cyan-300">{inspectedEmployee.skill_path}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedEmployee(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            <pre className="max-h-[65vh] overflow-auto whitespace-pre-wrap p-5 font-mono text-xs leading-6 text-slate-200">
              {inspectedEmployee.skill_markdown || "File SKILL.md belum dimuat."}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

function CapabilityBadge({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
        ok
          ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
          : "border-white/10 bg-white/[0.03] text-slate-400"
      }`}
    >
      <Clapperboard size={11} className={ok ? "text-emerald-300" : "text-slate-500"} />
      <span>{label}</span>
    </span>
  );
}
