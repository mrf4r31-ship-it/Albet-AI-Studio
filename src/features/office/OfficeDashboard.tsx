import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
} from "react";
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
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Mic,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UsersRound,
  Wifi,
  X,
  Zap,
} from "lucide-react";
import type {
  EmployeeRole,
  RoleAggregateStatus,
  WorkTask,
} from "../../agents/agent-types.ts";
import {
  ELEVENLABS_MODELS,
  ELEVENLABS_VOICE_PRESETS,
  clearElevenLabsApiKey,
  hasElevenLabsApiKey,
  sceneAudioCacheStore,
  setElevenLabsApiKey,
  subscribeElevenLabsApiKey,
  type ElevenLabsModelId,
} from "../../agents/elevenlabs-client.ts";
import {
  GEMINI_TTS_VOICE_PRESETS,
  geminiTtsAudioCacheStore,
  type GeminiTtsVoiceName,
} from "../../agents/gemini-tts-client.ts";
import {
  NEURAL_VOICE_PRESETS,
  neuralAudioCacheStore,
  type NeuralVoiceId,
} from "../../agents/neural-tts-client.ts";
import {
  VOICE_ENGINE_OPTIONS,
  getLastUsedVoicePreferencesSnapshot,
  humanVoiceAudioStore,
  saveLastUsedVoicePreferences,
  subscribeLastUsedVoicePreferences,
  type VoiceEngineId,
} from "../../agents/voice-engine-store.ts";
import {
  clearGeminiApiKey,
  hasGeminiApiKey,
  setGeminiApiKey,
  subscribeGeminiApiKey,
} from "../../agents/gemini-client.ts";
import {
  clearPexelsApiKey,
  hasPexelsApiKey,
  setPexelsApiKey,
  subscribePexelsApiKey,
} from "../../agents/pexels-client.ts";
import {
  clearPixabayApiKey,
  hasPixabayApiKey,
  setPixabayApiKey,
  subscribePixabayApiKey,
} from "../../agents/pixabay-client.ts";
import { EMPLOYEE_SKILL_PROFILES } from "../../agents/employee-skills.ts";
import { TaskEventLog, taskEventLog } from "../../agents/task-event-log.ts";
import { resetStudioState } from "../../agents/studio-persistence.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
} from "../../agents/task-orchestrator.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import ActivityFeed from "./ActivityFeed.tsx";
import AssetLibrary from "./AssetLibrary.tsx";
import AutoPublishHub from "./AutoPublishHub.tsx";
import CeoCommandCenter from "./CeoCommandCenter.tsx";
import EmployeeDetailDrawer from "./EmployeeDetailDrawer.tsx";
import PixelOfficeScene from "./PixelOfficeScene.tsx";
import ProductionHistory from "./ProductionHistory.tsx";
import { ScriptGenerationErrorBanner } from "./ScriptGenerationErrorBanner.tsx";
import ProductionOverview from "./ProductionOverview.tsx";
import { sessionVideoStore } from "./session-video-store.ts";
import StoryboardEditor from "./StoryboardEditor.tsx";
import ThumbnailLab from "./ThumbnailLab.tsx";
import {
  TTS_RATE_PRESETS,
  clampTtsRate,
  isTtsSupported,
  listTtsVoices,
  subscribeTtsVoices,
  type TtsVoiceOption,
} from "./tts-player.ts";

export interface OfficeDashboardProps {
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  eventLog?: TaskEventLog;
  stepDelayMs?: number;
}

type WorkspaceView =
  | "studio"
  | "production"
  | "editor"
  | "autopublish"
  | "thumbnail"
  | "assets"
  | "history"
  | "settings";

type WorkforceFilter =
  | "all"
  | "running"
  | "waiting_user"
  | "attention"
  | "queued"
  | "completed"
  | "idle";

type MobileSectionTab = "office" | "workforce" | "production" | "activity";

const MOBILE_SECTION_TABS: readonly {
  id: MobileSectionTab;
  label: string;
  icon: LucideIcon;
}[] = [
  { id: "office", label: "Kantor", icon: LayoutDashboard },
  { id: "workforce", label: "Tim", icon: UsersRound },
  { id: "production", label: "Produksi", icon: Clapperboard },
  { id: "activity", label: "Aktivitas", icon: Activity },
];

const WORKSPACE_NAVIGATION: readonly {
  id: WorkspaceView;
  label: string;
  breadcrumb: string;
  subtitle: string;
  icon: LucideIcon;
}[] = [
  {
    id: "studio",
    label: "Beranda / Studio",
    breadcrumb: "Beranda / Studio",
    subtitle: "Kantor virtual & CEO Command Center",
    icon: LayoutDashboard,
  },
  {
    id: "production",
    label: "Produksi",
    breadcrumb: "Produksi",
    subtitle: "Daftar & status seluruh proyek",
    icon: Clapperboard,
  },
  {
    id: "editor",
    label: "Editor",
    breadcrumb: "Editor",
    subtitle: "Video preview, B-Roll Pixabay/Pexels, TTS & ekspor .webm",
    icon: Film,
  },
  {
    id: "autopublish",
    label: "Auto-Publish Sosmed",
    breadcrumb: "Auto-Publish & Pipeline v1.1",
    subtitle: "6 Style Video, Dual Engine, 2-Gate Approval & Jadwal Sosmed WIB",
    icon: Send,
  },
  {
    id: "thumbnail",
    label: "Thumbnail Lab",
    breadcrumb: "Thumbnail Lab",
    subtitle: "Anti-AI Thumbnail High-CTR (4 Archetype, 3x A/B, Safe-Zone)",
    icon: ImageIcon,
  },
  {
    id: "assets",
    label: "Aset Saya",
    breadcrumb: "Aset Saya",
    subtitle: "Video .webm sesi & ekspor .json, .md, .txt",
    icon: FolderOpen,
  },
  {
    id: "history",
    label: "Riwayat",
    breadcrumb: "Riwayat",
    subtitle: "Log audit & statistik produksi",
    icon: History,
  },
  {
    id: "settings",
    label: "Pengaturan",
    breadcrumb: "Pengaturan",
    subtitle: "API Key, aksesibilitas & persistensi",
    icon: Settings,
  },
];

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

function getInitialPrefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function renderAggregateStatusIcon(
  status: RoleAggregateStatus,
  animate: boolean,
) {
  switch (status) {
    case "running":
      return (
        <Loader2
          size={11}
          aria-hidden="true"
          className={`shrink-0 text-emerald-300 ${animate ? "animate-spin" : ""}`}
        />
      );
    case "waiting_user":
      return (
        <Clock3
          size={11}
          aria-hidden="true"
          className="shrink-0 text-amber-300"
        />
      );
    case "blocked":
    case "failed":
      return (
        <AlertCircle
          size={11}
          aria-hidden="true"
          className="shrink-0 text-rose-300"
        />
      );
    case "completed":
      return (
        <CheckCircle2
          size={11}
          aria-hidden="true"
          className="shrink-0 text-emerald-300"
        />
      );
    default:
      return (
        <span
          aria-hidden="true"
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
  const [activeView, setActiveView] = useState<WorkspaceView>("studio");
  const [focusedEditorProjectId, setFocusedEditorProjectId] = useState<
    string | null
  >(null);
  const [focusedAssetProjectId, setFocusedAssetProjectId] = useState<
    string | null
  >(null);
  const [latestProjectId, setLatestProjectId] = useState<string | null>(null);
  const [workforceFilter, setWorkforceFilter] =
    useState<WorkforceFilter>("all");
  const [selectedRole, setSelectedRole] = useState<EmployeeRole | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [apiKeyPopoverOpen, setApiKeyPopoverOpen] = useState<boolean>(false);
  const [apiKeyInput, setApiKeyInput] = useState<string>("");
  const [apiKeyFeedback, setApiKeyFeedback] = useState<string | null>(null);
  const [pexelsPopoverOpen, setPexelsPopoverOpen] = useState<boolean>(false);
  const [pixabayKeyInput, setPixabayKeyInput] = useState<string>("");
  const [pixabayKeyFeedback, setPixabayKeyFeedback] = useState<string | null>(
    null,
  );
  const [pexelsKeyInput, setPexelsKeyInput] = useState<string>("");
  const [pexelsKeyFeedback, setPexelsKeyFeedback] = useState<string | null>(
    null,
  );
  const [elevenLabsKeyInput, setElevenLabsKeyInput] = useState<string>("");
  const [elevenLabsKeyFeedback, setElevenLabsKeyFeedback] = useState<
    string | null
  >(null);
  const [activeMobileTab, setActiveMobileTab] =
    useState<MobileSectionTab>("office");

  const [systemReducedMotion, setSystemReducedMotion] = useState<boolean>(() =>
    getInitialPrefersReducedMotion(),
  );
  const [userReducedMotion, setUserReducedMotion] = useState<boolean | null>(
    null,
  );
  const [isPageVisible, setIsPageVisible] = useState<boolean>(() =>
    typeof document === "undefined"
      ? true
      : document.visibilityState !== "hidden",
  );

  const apiKeyPopoverRef = useRef<HTMLDivElement | null>(null);
  const pexelsPopoverRef = useRef<HTMLDivElement | null>(null);
  const mobileTabRefs = useRef<
    Partial<Record<MobileSectionTab, HTMLButtonElement | null>>
  >({});

  const reducedMotion = userReducedMotion ?? systemReducedMotion;
  const animationsActive = !reducedMotion && isPageVisible;

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemReducedMotion(event.matches);
    };

    mediaQuery.addEventListener("change", handleChange);
    return () => {
      mediaQuery.removeEventListener("change", handleChange);
    };
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    const handleVisibilityChange = () => {
      setIsPageVisible(document.visibilityState !== "hidden");
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const handleMobileTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % MOBILE_SECTION_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (index - 1 + MOBILE_SECTION_TABS.length) % MOBILE_SECTION_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = MOBILE_SECTION_TABS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const nextTab = MOBILE_SECTION_TABS[nextIndex];
      setActiveMobileTab(nextTab.id);
      mobileTabRefs.current[nextTab.id]?.focus();
    }
  };

  const isAiActive = useSyncExternalStore(
    (listener) => subscribeGeminiApiKey(listener),
    () => hasGeminiApiKey(),
    () => false,
  );

  const isPixabayActive = useSyncExternalStore(
    (listener) => subscribePixabayApiKey(listener),
    () => hasPixabayApiKey(),
    () => false,
  );

  const isPexelsActive = useSyncExternalStore(
    (listener) => subscribePexelsApiKey(listener),
    () => hasPexelsApiKey(),
    () => false,
  );

  const isBrollApiActive = isPixabayActive || isPexelsActive;

  const lastVoicePrefs = useSyncExternalStore(
    (listener) => subscribeLastUsedVoicePreferences(listener),
    () => getLastUsedVoicePreferencesSnapshot(),
    () => getLastUsedVoicePreferencesSnapshot(),
  );

  const defaultVoiceEngine = lastVoicePrefs.voiceEngine;
  const defaultGeminiVoice = lastVoicePrefs.geminiVoice;
  const defaultNeuralVoiceId = lastVoicePrefs.edgeVoice;
  const defaultElevenLabsVoiceId = lastVoicePrefs.elevenLabsVoice;
  const defaultElevenLabsModelId = lastVoicePrefs.elevenLabsModel;
  const defaultWebSpeechVoiceURI = lastVoicePrefs.webSpeechVoiceURI ?? "";
  const defaultTtsRate = lastVoicePrefs.ttsRate;

  const [browserTtsVoices, setBrowserTtsVoices] = useState<TtsVoiceOption[]>(
    () => listTtsVoices(),
  );

  useEffect(() => {
    return subscribeTtsVoices(() => {
      setBrowserTtsVoices(listTtsVoices());
    });
  }, []);

  const isElevenLabsActive = useSyncExternalStore(
    (listener) => subscribeElevenLabsApiKey(listener),
    () => hasElevenLabsApiKey(),
    () => false,
  );

  useEffect(() => {
    if (
      (!apiKeyPopoverOpen && !pexelsPopoverOpen) ||
      typeof document === "undefined"
    ) {
      return;
    }

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        apiKeyPopoverOpen &&
        apiKeyPopoverRef.current &&
        target &&
        !apiKeyPopoverRef.current.contains(target)
      ) {
        setApiKeyPopoverOpen(false);
      }
      if (
        pexelsPopoverOpen &&
        pexelsPopoverRef.current &&
        target &&
        !pexelsPopoverRef.current.contains(target)
      ) {
        setPexelsPopoverOpen(false);
      }
    };

    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setApiKeyPopoverOpen(false);
        setPexelsPopoverOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [apiKeyPopoverOpen, pexelsPopoverOpen]);

  const handleSaveGeminiApiKey = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setApiKeyFeedback("Masukkan Gemini API Key terlebih dahulu.");
      return;
    }

    const saved = setGeminiApiKey(trimmed);
    if (saved) {
      setApiKeyInput("");
      setApiKeyFeedback(
        "API Key tersimpan lokal. Scriptwriter sekarang menggunakan Gemini AI.",
      );
    } else {
      setApiKeyFeedback("Gagal mengakses localStorage browser.");
    }
  };

  const handleClearGeminiApiKey = () => {
    clearGeminiApiKey();
    setApiKeyInput("");
    setApiKeyFeedback("API Key dihapus. Scriptwriter kembali ke Mode DEMO.");
  };

  const handleSavePixabayApiKey = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = pixabayKeyInput.trim();
    if (!trimmed) {
      setPixabayKeyFeedback("Masukkan Pixabay API Key terlebih dahulu.");
      return;
    }

    const saved = setPixabayApiKey(trimmed);
    if (saved) {
      setPixabayKeyInput("");
      setPixabayKeyFeedback(
        "Pixabay API Key tersimpan lokal. Pencarian B-Roll HD otomatis di Editor kini aktif menggunakan Pixabay.",
      );
    } else {
      setPixabayKeyFeedback("Gagal mengakses localStorage browser.");
    }
  };

  const handleClearPixabayApiKey = () => {
    clearPixabayApiKey();
    setPixabayKeyInput("");
    setPixabayKeyFeedback(
      isPexelsActive
        ? "Pixabay API Key dihapus. Pencarian B-Roll otomatis akan memakai Pexels."
        : "Pixabay API Key dihapus. Editor menggunakan fallback gradien animasi & upload lokal.",
    );
  };

  const handleSavePexelsApiKey = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = pexelsKeyInput.trim();
    if (!trimmed) {
      setPexelsKeyFeedback("Masukkan Pexels API Key terlebih dahulu.");
      return;
    }

    const saved = setPexelsApiKey(trimmed);
    if (saved) {
      setPexelsKeyInput("");
      setPexelsKeyFeedback(
        "Pexels API Key tersimpan lokal. Pencarian B-Roll HD otomatis di Editor kini aktif.",
      );
    } else {
      setPexelsKeyFeedback("Gagal mengakses localStorage browser.");
    }
  };

  const handleClearPexelsApiKey = () => {
    clearPexelsApiKey();
    setPexelsKeyInput("");
    setPexelsKeyFeedback(
      isPixabayActive
        ? "Pexels API Key dihapus. Pencarian B-Roll otomatis tetap aktif memakai Pixabay."
        : "Pexels API Key dihapus. Editor menggunakan fallback gradien animasi & upload lokal.",
    );
  };

  const handleSaveElevenLabsApiKey = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = elevenLabsKeyInput.trim();
    if (!trimmed) {
      setElevenLabsKeyFeedback("Masukkan ElevenLabs API Key terlebih dahulu.");
      return;
    }

    const saved = setElevenLabsApiKey(trimmed);
    if (saved) {
      setElevenLabsKeyInput("");
      setElevenLabsKeyFeedback(
        "ElevenLabs API Key tersimpan lokal. Mesin suara ElevenLabs kini siap digunakan di Editor.",
      );
    } else {
      setElevenLabsKeyFeedback("Gagal mengakses localStorage browser.");
    }
  };

  const handleClearElevenLabsApiKey = () => {
    clearElevenLabsApiKey();
    setElevenLabsKeyInput("");
    setElevenLabsKeyFeedback(
      "ElevenLabs API Key dihapus. Gunakan Gemini AI Voice atau Edge Neural TTS.",
    );
  };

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

  const eventsSnapshot = useSyncExternalStore(
    (listener) => eventLog.subscribe(listener),
    () => eventLog.getSnapshot(),
    () => eventLog.getSnapshot(),
  );

  const roleSummaries = store.getRoleSummaries();
  const activeProjectRecord =
    projectsSnapshot.find((p) => p.projectId === latestProjectId) ??
    projectsSnapshot[projectsSnapshot.length - 1];
  const activePresetId = activeProjectRecord?.brief.contentPresetId ?? null;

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

  const openEditorForProject = (projectId: string) => {
    setFocusedEditorProjectId(projectId);
    setActiveView("editor");
  };

  const openAssetsForProject = (projectId: string) => {
    setFocusedAssetProjectId(projectId);
    setActiveView("assets");
  };

  const openNewProductionInStudio = () => {
    setActiveView("studio");
    setActiveMobileTab("production");
  };

  const handleConfirmResetStudio = () => {
    resetStudioState({ store, eventLog, orchestrator });
    sessionVideoStore.clearAll();
    geminiTtsAudioCacheStore.clearAll();
    neuralAudioCacheStore.clearAll();
    sceneAudioCacheStore.clearAll();
    humanVoiceAudioStore.clearAll();
    setSelectedRole(null);
    setSelectedTaskId(null);
    setFocusedEditorProjectId(null);
    setFocusedAssetProjectId(null);
    setLatestProjectId(null);
    setWorkforceFilter("all");
    setConfirmReset(false);
  };

  const currentNavMeta =
    WORKSPACE_NAVIGATION.find((item) => item.id === activeView) ??
    WORKSPACE_NAVIGATION[0];
  const exportableAssetCount = projectsSnapshot.filter((item) =>
    Boolean(item.artifacts.script),
  ).length;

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
          {WORKSPACE_NAVIGATION.map(({ id, label, icon: Icon }) => {
            const isActive = activeView === id;
            const navBadge =
              id === "production"
                ? activeProjectCount > 0
                  ? activeProjectCount
                  : undefined
                : id === "assets"
                  ? exportableAssetCount > 0
                    ? exportableAssetCount
                    : undefined
                  : undefined;

            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                aria-current={isActive ? "page" : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                  isActive
                    ? "border border-violet-300/15 bg-violet-400/12 font-medium text-violet-100"
                    : "border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                }`}
              >
                <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                <span className="truncate">{label}</span>
                {navBadge !== undefined ? (
                  <span className="ml-auto rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-medium leading-none text-slate-200">
                    {navBadge}
                  </span>
                ) : (
                  isActive && (
                    <span className="ml-auto size-1.5 rounded-full bg-violet-300" />
                  )
                )}
              </button>
            );
          })}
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
                    / {currentNavMeta.breadcrumb}
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {currentNavMeta.subtitle}
                </p>
              </div>
              <ChevronDown size={14} className="hidden text-slate-500 sm:block" />
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <div
                className={`hidden items-center gap-2 rounded-full border px-3 py-1.5 sm:flex ${
                  isAiActive
                    ? "border-emerald-400/25 bg-emerald-400/[0.08]"
                    : "border-violet-400/20 bg-violet-400/[0.07]"
                }`}
              >
                <Wifi
                  size={13}
                  className={isAiActive ? "text-emerald-300" : "text-violet-300"}
                />
                <span
                  className={`text-[11px] font-medium ${
                    isAiActive ? "text-emerald-200" : "text-violet-200"
                  }`}
                >
                  {isAiActive ? "AI Aktif" : "Mode DEMO"}
                </span>
                <span className="text-slate-700">/</span>
                <span className="text-[11px] text-slate-400">
                  {isAiActive ? "Scriptwriter · Gemini" : "Runner Deterministik"}
                </span>
              </div>
              <span
                className={`rounded-full border px-2.5 py-1 text-[10px] font-medium sm:hidden ${
                  isAiActive
                    ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                    : "border-violet-400/25 bg-violet-400/10 text-violet-200"
                }`}
              >
                {isAiActive ? "AI Aktif" : "Mode DEMO"}
              </span>

              <button
                type="button"
                onClick={() => setActiveView("autopublish")}
                title="Buka Auto-Publish Sosmed & Pipeline v1.1"
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
                  activeView === "autopublish"
                    ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-100"
                    : "border-white/[0.09] bg-white/[0.03] text-slate-200 hover:border-cyan-400/35 hover:bg-cyan-500/10 hover:text-cyan-100"
                }`}
              >
                <Send size={13} aria-hidden="true" />
                <span className="hidden lg:inline">Auto-Publish Sosmed</span>
              </button>

              <div ref={apiKeyPopoverRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setApiKeyPopoverOpen((prev) => !prev);
                    setPexelsPopoverOpen(false);
                    setApiKeyFeedback(null);
                  }}
                  aria-expanded={apiKeyPopoverOpen}
                  aria-haspopup="dialog"
                  title="Atur Gemini API Key lokal untuk Scriptwriter"
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                    isAiActive
                      ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-100 hover:bg-emerald-400/15"
                      : "border-white/[0.09] bg-white/[0.03] text-slate-200 hover:border-violet-400/35 hover:bg-violet-400/10 hover:text-violet-100"
                  }`}
                >
                  <KeyRound size={13} aria-hidden="true" />
                  <span className="hidden md:inline">Gemini API Key</span>
                  <span
                    className={`size-1.5 rounded-full ${
                      isAiActive ? "bg-emerald-300" : "bg-violet-300"
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {apiKeyPopoverOpen && (
                  <div
                    role="dialog"
                    aria-label="Pengaturan Gemini API Key"
                    className="absolute right-0 top-full z-40 mt-2 w-[320px] max-w-[calc(100vw-2rem)] rounded-xl border border-white/12 bg-[#0d1322] p-4 shadow-2xl"
                  >
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-white">
                          Gemini API Key
                        </p>
                        <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium border-white/10 bg-white/[0.04]">
                          {isAiActive ? (
                            <>
                              <CheckCircle2
                                size={11}
                                aria-hidden="true"
                                className="text-emerald-300"
                              />
                              <span className="text-emerald-200">AI Aktif</span>
                            </>
                          ) : (
                            <>
                              <Sparkles
                                size={11}
                                aria-hidden="true"
                                className="text-violet-300"
                              />
                              <span className="text-violet-200">Mode DEMO</span>
                            </>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setApiKeyPopoverOpen(false)}
                        aria-label="Tutup pengaturan Gemini API Key"
                        className="rounded-md p-1 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70"
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>

                    <p className="mb-3 text-[11px] leading-4 text-slate-400">
                      Disimpan lokal di browser secara terpisah (tidak masuk snapshot
                      studio maupun Activity Feed). Kosongkan untuk fallback otomatis
                      ke Mode DEMO.
                    </p>

                    <form onSubmit={handleSaveGeminiApiKey} className="space-y-3">
                      <div>
                        <label
                          htmlFor="gemini-api-key-input"
                          className="mb-1 block text-[11px] font-medium text-slate-300"
                        >
                          API Key Gemini (gemini-3.8-flash)
                        </label>
                        <input
                          id="gemini-api-key-input"
                          type="password"
                          value={apiKeyInput}
                          onChange={(event) => setApiKeyInput(event.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={
                            isAiActive
                              ? "Key tersimpan (ketik key baru untuk mengganti)"
                              : "Masukkan Gemini API Key..."
                          }
                          className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/30"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          className="flex-1 rounded-lg bg-violet-500 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
                        >
                          Simpan Key
                        </button>
                        <button
                          type="button"
                          onClick={handleClearGeminiApiKey}
                          disabled={!isAiActive}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          Hapus Key
                        </button>
                      </div>
                    </form>

                    {apiKeyFeedback && (
                      <p
                        role="status"
                        className="mt-2.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] leading-4 text-slate-300"
                      >
                        {apiKeyFeedback}
                      </p>
                    )}
                  </div>
                )}
              </div>
              <div ref={pexelsPopoverRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setPexelsPopoverOpen((prev) => !prev);
                    setApiKeyPopoverOpen(false);
                    setPixabayKeyFeedback(null);
                    setPexelsKeyFeedback(null);
                  }}
                  aria-expanded={pexelsPopoverOpen}
                  aria-haspopup="dialog"
                  title="Atur Pixabay / Pexels API Key opsional untuk B-Roll HD di Editor"
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                    isBrollApiActive
                      ? "border-cyan-400/35 bg-cyan-400/10 text-cyan-100 hover:bg-cyan-400/15"
                      : "border-white/[0.09] bg-white/[0.03] text-slate-200 hover:border-cyan-400/35 hover:bg-cyan-400/10 hover:text-cyan-100"
                  }`}
                >
                  <Film size={13} aria-hidden="true" />
                  <span className="hidden xl:inline">
                    {isPixabayActive
                      ? "Pixabay B-Roll"
                      : isPexelsActive
                        ? "Pexels B-Roll"
                        : "B-Roll API Key"}
                  </span>
                  <span
                    className={`size-1.5 rounded-full ${
                      isBrollApiActive ? "bg-cyan-300" : "bg-slate-500"
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {pexelsPopoverOpen && (
                  <div
                    role="dialog"
                    aria-label="Pengaturan B-Roll API Key Pixabay dan Pexels"
                    className="absolute right-0 top-full z-40 mt-2 w-[340px] max-w-[calc(100vw-2rem)] rounded-xl border border-white/12 bg-[#0d1322] p-4 shadow-2xl"
                  >
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-white">
                          B-Roll HD API Key (Pixabay / Pexels)
                        </p>
                        <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium">
                          {isBrollApiActive ? (
                            <>
                              <CheckCircle2
                                size={11}
                                aria-hidden="true"
                                className="text-cyan-300"
                              />
                              <span className="text-cyan-200">
                                {isPixabayActive
                                  ? "Aktif: Pixabay (Utama)"
                                  : "Aktif: Pexels"}
                              </span>
                            </>
                          ) : (
                            <>
                              <Sparkles
                                size={11}
                                aria-hidden="true"
                                className="text-slate-400"
                              />
                              <span className="text-slate-300">
                                Fallback Gradien / Upload
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPexelsPopoverOpen(false)}
                        aria-label="Tutup pengaturan B-Roll API Key"
                        className="rounded-md p-1 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70"
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>

                    <p className="mb-3 text-[11px] leading-4 text-slate-400">
                      Direkomendasikan memakai Pixabay (penerbitan key baru
                      Pexels sedang dihentikan). Tersimpan lokal terpisah dari
                      snapshot studio.
                    </p>

                    <form
                      onSubmit={handleSavePixabayApiKey}
                      className="space-y-2.5"
                    >
                      <div>
                        <label
                          htmlFor="pixabay-api-key-input"
                          className="mb-1 block text-[11px] font-medium text-emerald-200"
                        >
                          Pixabay API Key (pixabay.com/api/docs)
                        </label>
                        <input
                          id="pixabay-api-key-input"
                          type="password"
                          value={pixabayKeyInput}
                          onChange={(event) =>
                            setPixabayKeyInput(event.target.value)
                          }
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={
                            isPixabayActive
                              ? "Key tersimpan (ketik key baru untuk mengganti)"
                              : "Masukkan Pixabay API Key..."
                          }
                          className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/60 focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          className="flex-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                        >
                          Simpan Pixabay
                        </button>
                        <button
                          type="button"
                          onClick={handleClearPixabayApiKey}
                          disabled={!isPixabayActive}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          Hapus
                        </button>
                      </div>
                    </form>

                    {pixabayKeyFeedback && (
                      <p
                        role="status"
                        className="mt-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] leading-4 text-slate-300"
                      >
                        {pixabayKeyFeedback}
                      </p>
                    )}

                    <div className="my-3 border-t border-white/[0.08]" />

                    <form
                      onSubmit={handleSavePexelsApiKey}
                      className="space-y-2.5"
                    >
                      <div>
                        <label
                          htmlFor="pexels-api-key-input"
                          className="mb-1 block text-[11px] font-medium text-slate-300"
                        >
                          Pexels API Key (Alternatif)
                        </label>
                        <input
                          id="pexels-api-key-input"
                          type="password"
                          value={pexelsKeyInput}
                          onChange={(event) =>
                            setPexelsKeyInput(event.target.value)
                          }
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={
                            isPexelsActive
                              ? "Key tersimpan (ketik key baru untuk mengganti)"
                              : "Masukkan Pexels API Key..."
                          }
                          className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          className="flex-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                        >
                          Simpan Pexels
                        </button>
                        <button
                          type="button"
                          onClick={handleClearPexelsApiKey}
                          disabled={!isPexelsActive}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          Hapus
                        </button>
                      </div>
                    </form>

                    {pexelsKeyFeedback && (
                      <p
                        role="status"
                        className="mt-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] leading-4 text-slate-300"
                      >
                        {pexelsKeyFeedback}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {confirmReset ? (
                <div
                  role="group"
                  aria-label="Konfirmasi reset studio"
                  className="flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-1"
                >
                  <span className="hidden text-[11px] font-medium text-rose-200 sm:inline">
                    Hapus semua riwayat lokal?
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmResetStudio}
                    className="rounded-md bg-rose-500/80 px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-rose-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                  >
                    Ya, Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-md border border-white/15 px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  title="Hapus data localStorage dan reset seluruh studio ke kondisi awal"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.03] px-2.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-rose-400/35 hover:bg-rose-500/10 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70"
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  <span className="hidden sm:inline">Reset Studio</span>
                </button>
              )}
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
            {WORKSPACE_NAVIGATION.map(({ id, label, icon: Icon }) => {
              const isActive = activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveView(id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                    isActive
                      ? "bg-violet-400/15 font-medium text-violet-100"
                      : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                  }`}
                >
                  <Icon size={14} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </nav>
        </header>

        <main
          id="workspace-main"
          className="mx-auto w-full max-w-[1740px] space-y-5 px-4 py-5 sm:px-6 xl:px-8 xl:py-7"
        >
          {activeView === "production" && (
            <ProductionOverview
              store={store}
              orchestrator={orchestrator}
              stepDelayMs={stepDelayMs}
              onOpenRoleDrawer={(role, taskId) => openRoleDrawer(role, taskId)}
              onOpenEditor={openEditorForProject}
              onOpenAssets={openAssetsForProject}
              onCreateNewProduction={openNewProductionInStudio}
            />
          )}

          {activeView === "editor" && (
            <StoryboardEditor
              key={focusedEditorProjectId ?? "editor-default"}
              initialProjectId={focusedEditorProjectId}
              store={store}
              orchestrator={orchestrator}
              stepDelayMs={stepDelayMs}
              reducedMotion={reducedMotion}
              onOpenRoleDrawer={(role, taskId) => openRoleDrawer(role, taskId)}
              onOpenAssets={openAssetsForProject}
              onOpenThumbnailLab={(projectId) => {
                setFocusedEditorProjectId(projectId);
                setActiveView("thumbnail");
              }}
              onCreateNewProduction={openNewProductionInStudio}
              onOpenSettings={() => setActiveView("settings")}
            />
          )}

          {activeView === "autopublish" && <AutoPublishHub />}

          {activeView === "thumbnail" && (
            <ThumbnailLab
              key={focusedEditorProjectId ?? "thumbnail-default"}
              initialProjectId={focusedEditorProjectId}
              store={store}
              orchestrator={orchestrator}
            />
          )}

          {activeView === "assets" && (
            <AssetLibrary
              key={focusedAssetProjectId ?? "assets-default"}
              initialProjectId={focusedAssetProjectId}
              store={store}
              orchestrator={orchestrator}
              onOpenEditor={openEditorForProject}
              onCreateNewProduction={openNewProductionInStudio}
            />
          )}

          {activeView === "history" && (
            <ProductionHistory
              store={store}
              orchestrator={orchestrator}
              eventLog={eventLog}
              onOpenRoleDrawer={(role, taskId) => openRoleDrawer(role, taskId)}
            />
          )}

          {activeView === "settings" && (
            <div className="space-y-5">
              <section>
                <p className="mb-1.5 text-[10px] font-semibold tracking-[0.2em] text-violet-300">
                  KONFIGURASI STUDIO
                </p>
                <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
                  Pengaturan Albet AI Studio
                </h1>
                <p className="mt-1 text-xs text-slate-400 sm:text-sm">
                  Kelola kunci Gemini, Pixabay, Pexels &amp; ElevenLabs lokal, pemilih mesin suara utama (Gemini AI Voice, Edge Neural TTS, ElevenLabs, Web Speech), animasi aksesibilitas, dan penyimpanan snapshot studio.
                </p>
              </section>

              <div className="grid gap-5 lg:grid-cols-2">
                <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-5 lg:col-span-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        Gemini API Key (Scriptwriter AI)
                      </h2>
                      <p className="mt-1 text-xs text-slate-400">
                        Disimpan terpisah di localStorage browser dan tidak pernah dimasukkan ke snapshot studio atau TaskEventLog.
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                        isAiActive
                          ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
                          : "border-violet-400/30 bg-violet-400/10 text-violet-200"
                      }`}
                    >
                      {isAiActive ? "AI Aktif" : "Mode DEMO"}
                    </span>
                  </div>

                  <form onSubmit={handleSaveGeminiApiKey} className="mt-4 space-y-3">
                    <div>
                      <label
                        htmlFor="settings-gemini-api-key"
                        className="mb-1.5 block text-xs font-medium text-slate-200"
                      >
                        API Key Gemini
                      </label>
                      <input
                        id="settings-gemini-api-key"
                        type="password"
                        value={apiKeyInput}
                        onChange={(event) => setApiKeyInput(event.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={
                          isAiActive
                            ? "Key tersimpan (ketik key baru untuk mengganti)"
                            : "Masukkan Gemini API Key..."
                        }
                        className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/30"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        className="rounded-lg bg-violet-500 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400"
                      >
                        Simpan Key
                      </button>
                      <button
                        type="button"
                        onClick={handleClearGeminiApiKey}
                        disabled={!isAiActive}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Hapus Key
                      </button>
                    </div>
                  </form>

                  {apiKeyFeedback && (
                    <p
                      role="status"
                      className="mt-3 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-slate-300"
                    >
                      {apiKeyFeedback}
                    </p>
                  )}
                </section>

                <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        Pixabay API Key (Visual B-Roll HD · Utama / Opsional)
                      </h2>
                      <p className="mt-1 text-xs text-slate-400">
                        Disimpan aman di localStorage terpisah untuk mencari video HD &amp; fallback foto HD gratis dari Pixabay secara otomatis di Editor (9:16 portrait &amp; 16:9 landscape).
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                        isPixabayActive
                          ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
                          : "border-white/15 bg-white/[0.04] text-slate-300"
                      }`}
                    >
                      {isPixabayActive ? "Pixabay Aktif" : "Opsional · Direkomendasikan"}
                    </span>
                  </div>

                  <form onSubmit={handleSavePixabayApiKey} className="mt-4 space-y-3">
                    <div>
                      <label
                        htmlFor="settings-pixabay-api-key"
                        className="mb-1.5 block text-xs font-medium text-slate-200"
                      >
                        API Key Pixabay (pixabay.com/api/docs)
                      </label>
                      <input
                        id="settings-pixabay-api-key"
                        type="password"
                        value={pixabayKeyInput}
                        onChange={(event) =>
                          setPixabayKeyInput(event.target.value)
                        }
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={
                          isPixabayActive
                            ? "Key tersimpan (ketik key baru untuk mengganti)"
                            : "Masukkan Pixabay API Key..."
                        }
                        className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/60 focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
                      >
                        Simpan Key
                      </button>
                      <button
                        type="button"
                        onClick={handleClearPixabayApiKey}
                        disabled={!isPixabayActive}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Hapus Key
                      </button>
                    </div>
                  </form>

                  {pixabayKeyFeedback && (
                    <p
                      role="status"
                      className="mt-3 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-slate-300"
                    >
                      {pixabayKeyFeedback}
                    </p>
                  )}
                </section>

                <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        Pexels API Key (Visual B-Roll HD · Alternatif / Opsional)
                      </h2>
                      <p className="mt-1 text-xs text-slate-400">
                        Alternatif B-Roll HD jika Anda sudah memiliki Pexels API Key lama. Jika Pixabay Key juga terisi, Editor otomatis memprioritaskan Pixabay.
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                        isPexelsActive
                          ? "border-cyan-400/30 bg-cyan-400/10 text-cyan-200"
                          : "border-white/15 bg-white/[0.04] text-slate-300"
                      }`}
                    >
                      {isPexelsActive ? "Pexels Aktif" : "Opsional · Alternatif"}
                    </span>
                  </div>

                  <form onSubmit={handleSavePexelsApiKey} className="mt-4 space-y-3">
                    <div>
                      <label
                        htmlFor="settings-pexels-api-key"
                        className="mb-1.5 block text-xs font-medium text-slate-200"
                      >
                        API Key Pexels
                      </label>
                      <input
                        id="settings-pexels-api-key"
                        type="password"
                        value={pexelsKeyInput}
                        onChange={(event) =>
                          setPexelsKeyInput(event.target.value)
                        }
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={
                          isPexelsActive
                            ? "Key tersimpan (ketik key baru untuk mengganti)"
                            : "Masukkan Pexels API Key..."
                        }
                        className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400"
                      >
                        Simpan Key
                      </button>
                      <button
                        type="button"
                        onClick={handleClearPexelsApiKey}
                        disabled={!isPexelsActive}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Hapus Key
                      </button>
                    </div>
                  </form>

                  {pexelsKeyFeedback && (
                    <p
                      role="status"
                      className="mt-3 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-slate-300"
                    >
                      {pexelsKeyFeedback}
                    </p>
                  )}
                </section>

                <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Mic
                          size={15}
                          className="text-emerald-300"
                          aria-hidden="true"
                        />
                        <h2 className="text-sm font-semibold text-white">
                          Pemilih Mesin Suara (Voice Engine)
                        </h2>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        Pilih mesin voiceover default untuk Editor &amp; Video Preview: Gemini AI Voice (pakai Gemini Key), Edge Neural TTS (gratis), ElevenLabs (opsional), atau Web Speech.
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-violet-400/30 bg-violet-400/10 px-2.5 py-0.5 text-[10px] font-semibold text-violet-200">
                      4 Mesin + Suara Sendiri
                    </span>
                  </div>

                  <div className="mt-4 space-y-4">
                    <div>
                      <label
                        htmlFor="settings-voice-engine"
                        className="mb-1.5 block text-xs font-medium text-slate-200"
                      >
                        Mesin Suara Utama Default
                      </label>
                      <select
                        id="settings-voice-engine"
                        value={defaultVoiceEngine}
                        onChange={(event) =>
                          saveLastUsedVoicePreferences({
                            voiceEngine: event.target.value as VoiceEngineId,
                          })
                        }
                        className="w-full rounded-lg border border-violet-400/35 bg-[#070b14] px-3 py-2 text-xs text-white focus:border-violet-400/70 focus:outline-none"
                      >
                        {VOICE_ENGINE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1.5 text-[10px] text-slate-400">
                        Pilihan suara terakhir di Editor, Preview, maupun Pengaturan otomatis dipakai sebagai default proyek baru (fallback aman ke Edge Neural TTS / Web Speech bila API key kosong).
                      </p>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-violet-400/20 bg-violet-500/[0.05] p-3">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <label
                            htmlFor="settings-gemini-voice"
                            className="text-[11px] font-semibold text-violet-200"
                          >
                            Gemini AI Voice (Bahasa Indonesia)
                          </label>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                              isAiActive
                                ? "bg-emerald-500/20 text-emerald-200"
                                : "bg-amber-500/20 text-amber-200"
                            }`}
                          >
                            {isAiActive ? "Key Aktif" : "Butuh Gemini Key"}
                          </span>
                        </div>
                        <select
                          id="settings-gemini-voice"
                          value={defaultGeminiVoice}
                          onChange={(event) =>
                            saveLastUsedVoicePreferences({
                              geminiVoice: event.target
                                .value as GeminiTtsVoiceName,
                            })
                          }
                          className="w-full rounded-md border border-white/12 bg-[#070b14] px-2.5 py-1.5 text-xs text-white focus:border-violet-400/60 focus:outline-none"
                        >
                          {GEMINI_TTS_VOICE_PRESETS.map((preset) => (
                            <option
                              key={preset.voiceName}
                              value={preset.voiceName}
                            >
                              {preset.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="rounded-lg border border-emerald-400/20 bg-emerald-500/[0.05] p-3">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <label
                            htmlFor="settings-neural-voice"
                            className="text-[11px] font-semibold text-emerald-200"
                          >
                            Edge Neural TTS (Gratis)
                          </label>
                          <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200">
                            /api/tts
                          </span>
                        </div>
                        <select
                          id="settings-neural-voice"
                          value={defaultNeuralVoiceId}
                          onChange={(event) =>
                            saveLastUsedVoicePreferences({
                              edgeVoice: event.target.value as NeuralVoiceId,
                            })
                          }
                          className="w-full rounded-md border border-white/12 bg-[#070b14] px-2.5 py-1.5 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
                        >
                          {NEURAL_VOICE_PRESETS.map((preset) => (
                            <option key={preset.voiceId} value={preset.voiceId}>
                              {preset.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Kecepatan Bicara & Suara Fallback Browser Default */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-white/[0.08] bg-[#080d18] p-3">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-200">
                            Kecepatan Bicara Default
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-cyan-200">
                            {defaultTtsRate.toFixed(1)}x
                          </span>
                        </div>
                        <div className="grid grid-cols-6 gap-1">
                          {TTS_RATE_PRESETS.map((rate) => {
                            const active = Math.abs(defaultTtsRate - rate) < 0.01;
                            return (
                              <button
                                key={rate}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  saveLastUsedVoicePreferences({
                                    ttsRate: clampTtsRate(rate),
                                  })
                                }
                                className={`rounded border py-1 font-mono text-[10px] font-medium transition-colors ${
                                  active
                                    ? "border-violet-400/50 bg-violet-500/25 text-violet-100"
                                    : "border-white/[0.08] bg-[#0c1220] text-slate-400 hover:text-slate-200"
                                }`}
                              >
                                {rate.toFixed(1)}x
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="rounded-lg border border-white/[0.08] bg-[#080d18] p-3">
                        <label
                          htmlFor="settings-webspeech-voice"
                          className="mb-1.5 block text-[11px] font-semibold text-slate-200"
                        >
                          Suara Browser Default (Web Speech)
                        </label>
                        <select
                          id="settings-webspeech-voice"
                          value={defaultWebSpeechVoiceURI}
                          disabled={!isTtsSupported()}
                          onChange={(event) =>
                            saveLastUsedVoicePreferences({
                              webSpeechVoiceURI:
                                event.target.value || undefined,
                            })
                          }
                          className="w-full rounded-md border border-white/12 bg-[#070b14] px-2.5 py-1.5 text-xs text-white focus:border-violet-400/60 focus:outline-none disabled:opacity-50"
                        >
                          <option value="">Otomatis (Prioritas id-ID)</option>
                          {browserTtsVoices.map((voice) => (
                            <option key={voice.voiceURI} value={voice.voiceURI}>
                              {voice.isIndonesian ? "★ " : ""}
                              {voice.name} ({voice.lang})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Pengaturan Opsional ElevenLabs */}
                    <div className="rounded-lg border border-cyan-400/20 bg-cyan-500/[0.04] p-3.5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-cyan-100">
                          ElevenLabs AI Voice (Opsional)
                        </p>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold ${
                            isElevenLabsActive
                              ? "border-cyan-400/35 bg-cyan-400/15 text-cyan-200"
                              : "border-white/15 bg-white/[0.04] text-slate-400"
                          }`}
                        >
                          {isElevenLabsActive ? "Key Aktif" : "Opsional"}
                        </span>
                      </div>

                      <form
                        onSubmit={handleSaveElevenLabsApiKey}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <label
                          htmlFor="settings-elevenlabs-api-key"
                          className="sr-only"
                        >
                          ElevenLabs API Key
                        </label>
                        <input
                          id="settings-elevenlabs-api-key"
                          type="password"
                          value={elevenLabsKeyInput}
                          onChange={(event) =>
                            setElevenLabsKeyInput(event.target.value)
                          }
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={
                            isElevenLabsActive
                              ? "Key tersimpan (ketik key baru untuk mengganti)"
                              : "Masukkan ElevenLabs API Key..."
                          }
                          className="min-w-[180px] flex-1 rounded-lg border border-white/12 bg-[#070b14] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400"
                        >
                          Simpan
                        </button>
                        <button
                          type="button"
                          onClick={handleClearElevenLabsApiKey}
                          disabled={!isElevenLabsActive}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          Hapus
                        </button>
                      </form>

                      {elevenLabsKeyFeedback && (
                        <p
                          role="status"
                          className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-slate-300"
                        >
                          {elevenLabsKeyFeedback}
                        </p>
                      )}

                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="settings-elevenlabs-voice"
                            className="mb-1 block text-[10px] text-slate-400"
                          >
                            Suara Default ElevenLabs
                          </label>
                          <select
                            id="settings-elevenlabs-voice"
                            value={defaultElevenLabsVoiceId}
                            onChange={(event) =>
                              saveLastUsedVoicePreferences({
                                elevenLabsVoice: event.target.value,
                              })
                            }
                            className="w-full rounded-md border border-white/12 bg-[#070b14] px-2 py-1.5 text-[11px] text-white focus:border-cyan-400/60 focus:outline-none"
                          >
                            {ELEVENLABS_VOICE_PRESETS.map((preset) => (
                              <option
                                key={preset.voiceId}
                                value={preset.voiceId}
                              >
                                {preset.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="settings-elevenlabs-model"
                            className="mb-1 block text-[10px] text-slate-400"
                          >
                            Model ElevenLabs
                          </label>
                          <select
                            id="settings-elevenlabs-model"
                            value={defaultElevenLabsModelId}
                            onChange={(event) =>
                              saveLastUsedVoicePreferences({
                                elevenLabsModel: event.target
                                  .value as ElevenLabsModelId,
                              })
                            }
                            className="w-full rounded-md border border-white/12 bg-[#070b14] px-2 py-1.5 text-[11px] text-white focus:border-cyan-400/60 focus:outline-none"
                          >
                            {ELEVENLABS_MODELS.map((model) => (
                              <option key={model.id} value={model.id}>
                                {model.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    <p className="rounded-lg border border-white/[0.06] bg-[#080d18] px-3 py-2 text-[11px] leading-4 text-slate-400">
                      Audio hasil Gemini AI Voice (.wav), Edge/ElevenLabs (.mp3), serta rekaman mic atau upload suara sendiri per scene disimpan di memori sesi dan otomatis digabung ke ekspor video{" "}
                      <span className="font-mono text-slate-200">.webm</span>.
                    </p>
                  </div>
                </section>

                <section className="space-y-4 rounded-xl border border-white/[0.07] bg-[#0c1220] p-5">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Aksesibilitas &amp; Penyimpanan Lokal
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">
                      Kontrol gerakan antarmuka serta status persistensi TaskStore di browser Anda.
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#080d18] p-3.5">
                    <div>
                      <p className="text-xs font-medium text-white">
                        Kurangi Animasi Kantor
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Menghormati prefers-reduced-motion sistem dan menonaktifkan efek ping/spin.
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-pressed={reducedMotion}
                      onClick={() => setUserReducedMotion(!reducedMotion)}
                      className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        reducedMotion
                          ? "border-violet-400/45 bg-violet-500/20 text-violet-100"
                          : "border-white/10 bg-white/[0.04] text-slate-300 hover:text-white"
                      }`}
                    >
                      {reducedMotion ? "Aktif" : "Nonaktif"}
                    </button>
                  </div>

                  <div className="rounded-lg border border-white/[0.07] bg-[#080d18] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-white">
                          Status Persistensi Lokal
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {projectsSnapshot.length} proyek · {snapshot.tasks.length} task ·{" "}
                          {eventsSnapshot.length} event tersimpan otomatis di localStorage.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/20"
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                        Reset Studio
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeView === "studio" && (
            <>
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

          <div
            role="tablist"
            aria-label="Navigasi panel dashboard"
            className="grid grid-cols-4 gap-1.5 rounded-xl border border-white/[0.07] bg-[#0c1220] p-1.5 xl:hidden"
          >
            {MOBILE_SECTION_TABS.map(({ id, label, icon: Icon }, index) => {
              const isActive = activeMobileTab === id;
              const badgeCount =
                id === "workforce"
                  ? runningRolesCount
                  : id === "office"
                    ? waitingReviewCount
                    : 0;

              return (
                <button
                  key={id}
                  ref={(node) => {
                    mobileTabRefs.current[id] = node;
                  }}
                  id={`tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`panel-${id}`}
                  onClick={() => setActiveMobileTab(id)}
                  onKeyDown={(event) => handleMobileTabKeyDown(event, index)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                    isActive
                      ? "border border-violet-400/30 bg-violet-500/20 text-violet-100"
                      : "border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                  }`}
                >
                  <Icon size={14} aria-hidden="true" className="shrink-0" />
                  <span className="truncate">{label}</span>
                  {badgeCount > 0 && (
                    <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] leading-none text-slate-200">
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <section className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
            <section
              id="panel-office"
              aria-labelledby="office-title"
              className={`overflow-hidden rounded-xl border border-white/[0.07] bg-[#0c1220] ${
                activeMobileTab === "office" ? "block" : "hidden xl:block"
              }`}
            >
              <PixelOfficeScene
                tasks={snapshot.tasks}
                roleSummaries={roleSummaries}
                selectedRole={selectedRole}
                activePresetId={activePresetId}
                reducedMotion={reducedMotion}
                isPageVisible={isPageVisible}
                onToggleReducedMotion={() => setUserReducedMotion(!reducedMotion)}
                onSelectRole={(role, taskId) => openRoleDrawer(role, taskId)}
              />
            </section>

            <section
              id="panel-workforce"
              aria-labelledby="workforce-title"
              className={`flex-col rounded-xl border border-white/[0.07] bg-[#0c1220] ${
                activeMobileTab === "workforce" ? "flex" : "hidden xl:flex"
              }`}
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
                      className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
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

              <div className="office-scrollbar max-h-[420px] space-y-2 overflow-y-auto p-3.5">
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
                    const isAnimatorCard = summary.role === "animator";
                    const skillMeta = EMPLOYEE_SKILL_PROFILES[summary.role];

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
                            : isAnimatorCard
                              ? "border-cyan-400/25 bg-[#080d18] hover:border-fuchsia-400/45 hover:bg-cyan-500/[0.04]"
                              : "border-white/[0.06] bg-[#080d18] hover:border-white/15 hover:bg-white/[0.03]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={`truncate text-xs font-medium ${
                                isAnimatorCard ? "text-cyan-100" : "text-white"
                              }`}
                            >
                              {ROLE_LABELS[summary.role]}
                            </span>
                            {isAnimatorCard ? (
                              <span className="shrink-0 rounded border border-fuchsia-400/35 bg-fuchsia-500/15 px-1 py-0.2 text-[8px] font-bold tracking-wider text-fuchsia-200">
                                MOTION
                              </span>
                            ) : (
                              <span className="shrink-0 rounded border border-emerald-400/25 bg-emerald-500/10 px-1 py-0.2 text-[8px] font-semibold text-emerald-200">
                                Rp 0
                              </span>
                            )}
                          </span>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                          >
                            {renderAggregateStatusIcon(
                              summary.status,
                              animationsActive,
                            )}
                            {meta.label}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-cyan-200/75">
                          {skillMeta.specialtyTitle}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-400">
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

          <ScriptGenerationErrorBanner
            tasks={snapshot.tasks}
            orchestrator={orchestrator}
            stepDelayMs={stepDelayMs}
            onOpenSettings={() => setActiveView("settings")}
            onRegenerated={(projectId) => setLatestProjectId(projectId)}
          />

          <section className="grid items-start gap-5 xl:grid-cols-2">
            <div
              id="panel-production"
              className={
                activeMobileTab === "production" ? "block" : "hidden xl:block"
              }
            >
              <CeoCommandCenter
                store={store}
                orchestrator={orchestrator}
                stepDelayMs={stepDelayMs}
                activeProjectId={latestProjectId}
                onProjectStarted={(projectId) => setLatestProjectId(projectId)}
                onOpenEditor={openEditorForProject}
              />
            </div>
            <div
              id="panel-activity"
              className={
                activeMobileTab === "activity" ? "block" : "hidden xl:block"
              }
            >
              <ActivityFeed
                eventLog={eventLog}
                store={store}
                onSelectRole={(role, taskId) => openRoleDrawer(role, taskId)}
              />
            </div>
          </section>
            </>
          )}
        </main>
      </div>

      <EmployeeDetailDrawer
        role={selectedRole}
        initialTaskId={selectedTaskId}
        activePresetId={activePresetId}
        onClose={() => {
          setSelectedRole(null);
          setSelectedTaskId(null);
        }}
        onSwitchRole={(nextRole) => openRoleDrawer(nextRole)}
        onOpenEditor={openEditorForProject}
        store={store}
        orchestrator={orchestrator}
        eventLog={eventLog}
        stepDelayMs={stepDelayMs}
      />
    </div>
  );
}

export default OfficeDashboard;
