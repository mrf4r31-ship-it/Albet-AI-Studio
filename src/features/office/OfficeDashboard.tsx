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
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clapperboard,
  Clock3,
  Command,
  Cpu,
  FileCode2,
  Film,
  FolderOpen,
  HelpCircle,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Mic,
  Monitor,
  Pause,
  Play,
  Rocket,
  RotateCcw,
  Search,
  Send,
  Settings,
  Share2,
  Smartphone,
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
import { sceneAiImageCacheStore } from "../../agents/ai-image-client.ts";
import { aiImageCacheStore } from "../../agents/gemini-image-client.ts";
import {
  DEFAULT_CLAUDE_MODEL,
  DEFAULT_OPENAI_COMPAT_BASE_URL,
  DEFAULT_OPENAI_COMPAT_MODEL,
  LLM_PROVIDER_OPTIONS,
  getMultiLlmStatusSnapshot,
  setActiveLlmProvider,
  setClaudeApiKey,
  setClaudeModel,
  setOpenAiCompatApiKey,
  setOpenAiCompatBaseUrl,
  setOpenAiCompatModel,
  subscribeMultiLlmConfig,
  type LlmProviderId,
} from "../../agents/multi-llm-client.ts";
import {
  VIDEO_STYLE_CATEGORIES,
  getVideoStyleCategoryById,
  studioReferenceStore,
} from "../../agents/reference-style-dna.ts";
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
import {
  countAiImageKeyPool,
  getAiHordeApiKey,
  getAiImageStylePreset,
  getCloudflareApiToken,
  getCustomAiImageConfig,
  getHuggingFaceToken,
  getPollinationsApiKey,
  getPreferredAiImageStyle,
  hasCloudflareWorkersAiCredentials,
  hasCustomAiImageEndpoint,
  hasHuggingFaceToken,
  hasPollinationsApiKey,
  isAiHordeEnabled,
  savePreferredAiImageStyle,
  setAiHordeApiKey,
  setAiHordeEnabled,
  setCloudflareAccountId,
  setCloudflareApiToken,
  setCustomAiImageConfig,
  setHuggingFaceToken,
  setPollinationsApiKey,
  subscribeAiImageApiKeys,
  subscribePreferredAiImageStyle,
} from "../../agents/ai-image-client.ts";
import {
  getPreferredBgmPreset,
  getPreferredSlangStyle,
  getSlangStylePreset,
  savePreferredBgmPreset,
  savePreferredSlangStyle,
  subscribePreferredBgmPreset,
  subscribePreferredSlangStyle,
} from "../../agents/voice-style-presets.ts";
import { BGM_PRESET_OPTIONS } from "../../agents/cinematic-types.ts";
import { EMPLOYEE_SKILL_PROFILES } from "../../agents/employee-skills.ts";
import { TaskEventLog, taskEventLog } from "../../agents/task-event-log.ts";
import { resetStudioState } from "../../agents/studio-persistence.ts";
import {
  PRIME_TIME_SLOT_OPTIONS,
  RAW_ASSET_SOURCE_OPTIONS,
  getAutoPilotDefaultsSnapshot,
  getRawAssetSourceLabel,
  resetAutoPilotDefaults,
  saveAutoPilotDefaults,
  subscribeAutoPilotDefaults,
  type AutoPilotPrimeTimeSlot,
  type AutoPilotRawAssetSource,
} from "../../agents/autopilot-defaults.ts";
import {
  BRIEF_DURATIONS,
  BRIEF_TONES,
  TaskOrchestrator,
  formatDurationShort,
  taskOrchestrator,
  validateProductionBrief,
  type BriefDurationSeconds,
  type BriefTone,
} from "../../agents/task-orchestrator.ts";
import type { DeliveryChannel } from "../../agents/studio-api-client.ts";
import {
  autopilot24hStore,
  executeAutopilot24hCycle,
} from "../../agents/autopilot-24h-engine.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import ActivityFeed from "./ActivityFeed.tsx";
import AssetLibrary from "./AssetLibrary.tsx";
import Autopilot24hPanel from "./Autopilot24hPanel.tsx";
import AutoPublishHub from "./AutoPublishHub.tsx";
import CeoCommandCenter from "./CeoCommandCenter.tsx";
import EmployeeDetailDrawer from "./EmployeeDetailDrawer.tsx";
import PixelOfficeScene from "./PixelOfficeScene.tsx";
import ProductionHistory from "./ProductionHistory.tsx";
import { ScriptGenerationErrorBanner } from "./ScriptGenerationErrorBanner.tsx";
import ProductionOverview from "./ProductionOverview.tsx";
import { sessionVideoStore } from "./session-video-store.ts";
import StoryboardEditor from "./StoryboardEditor.tsx";
import {
  StudioCommandPaletteModal,
  StudioQuickGuideModal,
  StudioWorkflowBar,
  type CommandPaletteAction,
} from "./StudioQuickHub.tsx";
import {
  deriveStudioWorkflowSteps,
  type StudioStepId,
} from "./studio-workflow.ts";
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
  | "office"
  | "autopilot24h"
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

type SettingsTabId = "autopilot" | "ai" | "voice" | "broll" | "system";

const WORKSPACE_NAVIGATION: readonly {
  id: WorkspaceView;
  group: "PRODUKSI" | "DISTRIBUSI & ASET" | "SISTEM";
  label: string;
  breadcrumb: string;
  subtitle: string;
  icon: LucideIcon;
}[] = [
  {
    id: "studio",
    group: "PRODUKSI",
    label: "Buat Video",
    breadcrumb: "Buat Video YouTube & Shorts",
    subtitle: "Tulis topik, pilih format 16:9 / 9:16 & gaya visual AI tanpa batas",
    icon: LayoutDashboard,
  },
  {
    id: "office",
    group: "PRODUKSI",
    label: "Kantor & Tim AI",
    breadcrumb: "Dashboard Karyawan AI · Gedung 5 Lantai 3D",
    subtitle: "Pantau aktivitas karyawan per lantai, obrolan coaching CEO & Workforce Monitor",
    icon: UsersRound,
  },
  {
    id: "autopilot24h",
    group: "PRODUKSI",
    label: "Auto-Pilot 24 Jam",
    breadcrumb: "Pabrik Konten Auto-Pilot 24 Jam",
    subtitle: "Produksi konten, Thumbnail SEO & Auto-Publish otomatis 24/7 sesuai perintah",
    icon: Rocket,
  },
  {
    id: "editor",
    group: "PRODUKSI",
    label: "Editor Video",
    breadcrumb: "Editor Video",
    subtitle: "Preview, suara Ardi Edge TTS, panel gambar AI & render .webm anti-kedip",
    icon: Film,
  },
  {
    id: "thumbnail",
    group: "PRODUKSI",
    label: "Thumbnail SEO",
    breadcrumb: "Thumbnail Relevan & SEO",
    subtitle: "3 variasi A/B/C relevan topik, skor SEO 0–100 & nama file keyword",
    icon: ImageIcon,
  },
  {
    id: "autopublish",
    group: "DISTRIBUSI & ASET",
    label: "Auto-Publish Sosmed",
    breadcrumb: "Auto-Publish YouTube · TikTok · Reels",
    subtitle: "Jadwal WIB, ON/OFF platform, caption SEO & publish otomatis",
    icon: Send,
  },
  {
    id: "settings",
    group: "SISTEM",
    label: "Pengaturan",
    breadcrumb: "Pengaturan",
    subtitle: "Multi-Provider Gambar AI tanpa batas, Otak AI, Suara Ardi & Sistem",
    icon: Settings,
  },
];

const NAV_GROUPS: readonly ("PRODUKSI" | "DISTRIBUSI & ASET" | "SISTEM")[] = [
  "PRODUKSI",
  "DISTRIBUSI & ASET",
  "SISTEM",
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
  social_publisher: "Social Publisher",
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
  const [focusedAutoPublishProjectId, setFocusedAutoPublishProjectId] =
    useState<string | null>(null);
  const [latestProjectId, setLatestProjectId] = useState<string | null>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>("autopilot");
  const [autoPilotSettingsFeedback, setAutoPilotSettingsFeedback] = useState<
    string | null
  >(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [quickGuideOpen, setQuickGuideOpen] = useState<boolean>(false);
  const [showInspectorJson, setShowInspectorJson] = useState<boolean>(false);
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
  const [claudeKeyInput, setClaudeKeyInput] = useState<string>("");
  const [claudeKeyFeedback, setClaudeKeyFeedback] = useState<string | null>(
    null,
  );
  const [openAiKeyInput, setOpenAiKeyInput] = useState<string>("");
  const [openAiBaseUrlInput, setOpenAiBaseUrlInput] = useState<string>(() =>
    getMultiLlmStatusSnapshot().openAiCompatBaseUrl,
  );
  const [openAiModelInput, setOpenAiModelInput] = useState<string>(() =>
    getMultiLlmStatusSnapshot().openAiCompatModel,
  );
  const [openAiKeyFeedback, setOpenAiKeyFeedback] = useState<string | null>(
    null,
  );
  const [cloudflareAccountIdInput, setCloudflareAccountIdInput] =
    useState<string>("");
  const [cloudflareTokenInput, setCloudflareTokenInput] = useState<string>("");
  const [pollinationsKeyInput, setPollinationsKeyInput] = useState<string>("");
  const [huggingFaceTokenInput, setHuggingFaceTokenInput] = useState<string>("");
  const [aiHordeKeyInput, setAiHordeKeyInput] = useState<string>("");
  const [customImageUrlInput, setCustomImageUrlInput] = useState<string>(
    () => getCustomAiImageConfig()?.endpointUrl ?? "",
  );
  const [customImageModelInput, setCustomImageModelInput] = useState<string>(
    () => getCustomAiImageConfig()?.model ?? "black-forest-labs/FLUX.1-schnell-Free",
  );
  const [customImageKeyInput, setCustomImageKeyInput] = useState<string>("");
  const [aiImageKeyFeedback, setAiImageKeyFeedback] = useState<string | null>(
    null,
  );
  const isCloudflareAiActive = useSyncExternalStore(
    (listener) => subscribeAiImageApiKeys(listener),
    () => hasCloudflareWorkersAiCredentials(),
    () => false,
  );
  const cloudflarePoolCount = useSyncExternalStore(
    (listener) => subscribeAiImageApiKeys(listener),
    () => countAiImageKeyPool(getCloudflareApiToken()),
    () => 0,
  );
  const isPollinationsKeyActive = useSyncExternalStore(
    (listener) => subscribeAiImageApiKeys(listener),
    () => hasPollinationsApiKey(),
    () => false,
  );
  const pollinationsPoolCount = useSyncExternalStore(
    (listener) => subscribeAiImageApiKeys(listener),
    () => countAiImageKeyPool(getPollinationsApiKey()),
    () => 0,
  );
  const isHuggingFaceTokenActive = useSyncExternalStore(
    (listener) => subscribeAiImageApiKeys(listener),
    () => hasHuggingFaceToken(),
    () => false,
  );
  const huggingFacePoolCount = useSyncExternalStore(
    (listener) => subscribeAiImageApiKeys(listener),
    () => countAiImageKeyPool(getHuggingFaceToken()),
    () => 0,
  );
  const aiHordeActive = useSyncExternalStore(
    (listener) => subscribeAiImageApiKeys(listener),
    () => isAiHordeEnabled(),
    () => true,
  );
  const hasAiHordeCustomKey = useSyncExternalStore(
    (listener) => subscribeAiImageApiKeys(listener),
    () => Boolean(getAiHordeApiKey()),
    () => false,
  );
  const isCustomImageActive = useSyncExternalStore(
    (listener) => subscribeAiImageApiKeys(listener),
    () => hasCustomAiImageEndpoint(),
    () => false,
  );
  const [showTeamMonitor, setShowTeamMonitor] = useState<boolean>(true);
  const [inspectedRole, setInspectedRole] =
    useState<EmployeeRole>("scriptwriter");
  const autopilot24hSnap = useSyncExternalStore(
    (cb) => autopilot24hStore.subscribe(cb),
    () => autopilot24hStore.getSnapshot(),
    () => autopilot24hStore.getSnapshot(),
  );

  // Scheduler global Auto-Pilot 24 Jam (tetap berjalan di tab mana pun selama studio aktif)
  useEffect(() => {
    if (typeof window === "undefined" || !autopilot24hSnap.config.enabled) {
      return;
    }
    const timer = window.setInterval(() => {
      const latest = autopilot24hStore.getSnapshot();
      if (
        !latest.config.enabled ||
        latest.isRunningCycle ||
        !latest.nextRunAtMs
      ) {
        return;
      }
      const reachedDailyCap =
        latest.config.maxVideosPerDay > 0 &&
        latest.producedTodayCount >= latest.config.maxVideosPerDay;
      if (reachedDailyCap) {
        return;
      }
      if (Date.now() >= latest.nextRunAtMs) {
        void executeAutopilot24hCycle({
          storeInstance: autopilot24hStore,
          taskStoreInstance: store,
          orchestratorInstance: orchestrator,
          eventLogInstance: eventLog,
          onProjectCreated: (projectId) => setLatestProjectId(projectId),
        });
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [autopilot24hSnap.config.enabled, store, orchestrator, eventLog]);
  const [pendingAutoProduceProjectId, setPendingAutoProduceProjectId] =
    useState<string | null>(null);
  const [editorAutoRunFlag, setEditorAutoRunFlag] = useState<boolean>(false);
  const [clockText, setClockText] = useState<string>(() => {
    const now = new Date();
    const days = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
    const months = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "Mei",
      "Jun",
      "Jul",
      "Agu",
      "Sep",
      "Okt",
      "Nov",
      "Des",
    ];
    return `${days[now.getDay()]}, ${String(now.getDate()).padStart(2, "0")} ${months[now.getMonth()]} ${now.getFullYear()} · ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")} WIB`;
  });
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

  const isGeminiKeyActive = useSyncExternalStore(
    (listener) => subscribeGeminiApiKey(listener),
    () => hasGeminiApiKey(),
    () => false,
  );

  const llmStatus = useSyncExternalStore(
    (listener) => subscribeMultiLlmConfig(listener),
    () => getMultiLlmStatusSnapshot(),
    () => getMultiLlmStatusSnapshot(),
  );

  const refState = useSyncExternalStore(
    (listener) => studioReferenceStore.subscribe(listener),
    () => studioReferenceStore.getSnapshot(),
    () => studioReferenceStore.getSnapshot(),
  );

  const activeStyleMeta = getVideoStyleCategoryById(
    refState.selectedStyleCategoryId,
  );

  const isAiActive = isGeminiKeyActive || llmStatus.isAnyAiReady;

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const days = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
      const months = [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "Mei",
        "Jun",
        "Jul",
        "Agu",
        "Sep",
        "Okt",
        "Nov",
        "Des",
      ];
      setClockText(
        `${days[now.getDay()]}, ${String(now.getDate()).padStart(2, "0")} ${months[now.getMonth()]} ${now.getFullYear()} · ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")} WIB`,
      );
    };
    const id = setInterval(updateClock, 15_000);
    return () => clearInterval(id);
  }, []);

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

  const autoPilotDefaults = useSyncExternalStore(
    (listener) => subscribeAutoPilotDefaults(listener),
    () => getAutoPilotDefaultsSnapshot(),
    () => getAutoPilotDefaultsSnapshot(),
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

  const handleSaveClaudeApiKey = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = claudeKeyInput.trim();
    if (!trimmed) {
      setClaudeKeyFeedback("Masukkan Anthropic Claude API Key terlebih dahulu.");
      return;
    }
    if (setClaudeApiKey(trimmed)) {
      setActiveLlmProvider("claude");
      setClaudeKeyInput("");
      setClaudeKeyFeedback(
        "Claude API Key tersimpan lokal & diaktifkan sebagai model AI utama.",
      );
    } else {
      setClaudeKeyFeedback("Gagal mengakses localStorage browser.");
    }
  };

  const handleClearClaudeApiKey = () => {
    setClaudeApiKey("");
    setClaudeKeyInput("");
    setClaudeKeyFeedback("Claude API Key dihapus.");
  };

  const handleSaveOpenAiCompat = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setOpenAiCompatBaseUrl(openAiBaseUrlInput || DEFAULT_OPENAI_COMPAT_BASE_URL);
    setOpenAiCompatModel(openAiModelInput || DEFAULT_OPENAI_COMPAT_MODEL);
    if (openAiKeyInput.trim()) {
      setOpenAiCompatApiKey(openAiKeyInput.trim());
      setOpenAiKeyInput("");
    }
    setActiveLlmProvider("openai_compatible");
    setOpenAiKeyFeedback(
      "Konfigurasi OpenAI / OpenRouter / Custom Compatible tersimpan & diaktifkan.",
    );
  };

  const handleClearOpenAiCompatKey = () => {
    setOpenAiCompatApiKey("");
    setOpenAiKeyInput("");
    setOpenAiKeyFeedback("API Key OpenAI-Compatible dihapus.");
  };

  const preferredAiStyleId = useSyncExternalStore(
    (listener) => subscribePreferredAiImageStyle(listener),
    () => getPreferredAiImageStyle(),
    () => getPreferredAiImageStyle(),
  );
  const preferredAiStyleMeta = getAiImageStylePreset(preferredAiStyleId);
  const preferredSlangStyleId = useSyncExternalStore(
    (listener) => subscribePreferredSlangStyle(listener),
    () => getPreferredSlangStyle(),
    () => getPreferredSlangStyle(),
  );
  const preferredBgmPreset = useSyncExternalStore(
    (listener) => subscribePreferredBgmPreset(listener),
    () => getPreferredBgmPreset(),
    () => getPreferredBgmPreset(),
  );
  const preferredSlangMeta = getSlangStylePreset(preferredSlangStyleId);
  const preferredBgmMeta =
    BGM_PRESET_OPTIONS.find((item) => item.id === preferredBgmPreset) ??
    BGM_PRESET_OPTIONS[0];
  const [showVirtualOffice, setShowVirtualOffice] = useState(true);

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

  const sessionVideos = useSyncExternalStore(
    (listener) => sessionVideoStore.subscribe(listener),
    () => sessionVideoStore.getSnapshot(),
    () => sessionVideoStore.getSnapshot(),
  );

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const handleGlobalShortcuts = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleGlobalShortcuts);
    return () => {
      window.removeEventListener("keydown", handleGlobalShortcuts);
    };
  }, []);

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

  const waitingApprovalTaskGlobal = snapshot.tasks.find(
    (task) => task.status === "waiting_user",
  );
  const completedRolesCount = roleSummaries.filter(
    (summary) => summary.status === "completed",
  ).length;

  useEffect(() => {
    if (!pendingAutoProduceProjectId) {
      return;
    }
    const projectTasks = snapshot.tasks.filter(
      (task) => task.projectId === pendingAutoProduceProjectId,
    );
    if (projectTasks.length === 0) {
      return;
    }
    const allCompleted = projectTasks.every(
      (task) => task.status === "completed",
    );
    const anyFailedOrCancelled = projectTasks.some(
      (task) => task.status === "failed" || task.status === "cancelled",
    );
    if (!allCompleted && !anyFailedOrCancelled) {
      return;
    }
    const timer = setTimeout(() => {
      if (allCompleted) {
        setFocusedEditorProjectId(pendingAutoProduceProjectId);
        setEditorAutoRunFlag(true);
        setActiveView("editor");
      }
      setPendingAutoProduceProjectId(null);
    }, 0);
    return () => clearTimeout(timer);
  }, [pendingAutoProduceProjectId, snapshot.tasks]);

  const filteredRoleSummaries = roleSummaries.filter((summary) =>
    matchesWorkforceFilter(summary.status, workforceFilter),
  );

  const openRoleDrawer = (role: EmployeeRole, taskId?: string) => {
    setInspectedRole(role);
    setSelectedRole(role);
    setSelectedTaskId(taskId ?? null);
  };

  const openEditorForProject = (projectId: string, autoProduce = false) => {
    setFocusedEditorProjectId(projectId);
    setEditorAutoRunFlag(autoProduce);
    setActiveView("editor");
  };

  const openAssetsForProject = (projectId: string) => {
    setFocusedAssetProjectId(projectId);
    setActiveView("assets");
  };

  const openThumbnailForProject = (projectId: string) => {
    setFocusedEditorProjectId(projectId);
    setActiveView("thumbnail");
  };

  const openAutoPublishForProject = (projectId?: string) => {
    if (projectId) {
      setFocusedAutoPublishProjectId(projectId);
    }
    setActiveView("autopublish");
  };

  const openSettingsTab = (tab: SettingsTabId = "ai") => {
    setSettingsTab(tab);
    setActiveView("settings");
  };

  const handleLaunchAutoProduceFromHub = (params: {
    topic: string;
    aspectRatio: "9:16" | "16:9";
  }) => {
    const defaults = getAutoPilotDefaultsSnapshot();
    const chosenRatio = params.aspectRatio ?? defaults.aspectRatio;
    studioReferenceStore.setAspectRatio(chosenRatio);
    studioReferenceStore.setStyleCategory(defaults.videoStyleCategory);
    const liveRefState = studioReferenceStore.getSnapshot();
    const validation = validateProductionBrief({
      topic: params.topic,
      durationSeconds:
        chosenRatio === "16:9" && defaults.durationSeconds < 60
          ? 60
          : defaults.durationSeconds,
      tone: defaults.tone,
      format: "voice",
      videoStyleCategory: defaults.videoStyleCategory,
      aiImageStyle: getPreferredAiImageStyle(),
      productionMode:
        defaults.rawAssetSource === "personal" ? "hybrid" : "full_ai",
      aspectRatio: chosenRatio,
      referenceStyleDna: liveRefState.activeReferenceDna,
      slangStyleId: getPreferredSlangStyle(),
      bgmPreset: getPreferredBgmPreset(),
      autoPilot: true,
      llmProvider: llmStatus.activeProvider,
    });
    if (!validation.valid) {
      openNewProductionInStudio();
      return;
    }
    const plan = orchestrator.startProduction(validation.normalized, {
      stepDelayMs,
    });
    setLatestProjectId(plan.projectId);
    if (defaults.autoRenderWebm) {
      setPendingAutoProduceProjectId(plan.projectId);
    }
    setActiveView("studio");
  };

  const openNewProductionInStudio = () => {
    setActiveView("studio");
    setActiveMobileTab("production");
    if (typeof document !== "undefined") {
      window.setTimeout(() => {
        document.getElementById("ceo-brief-topic")?.focus();
      }, 60);
    }
  };

  const activeProjectTasks = activeProjectRecord
    ? (tasksByProject.get(activeProjectRecord.projectId) ?? [])
    : [];

  const workflowSteps = deriveStudioWorkflowSteps({
    activeProject: activeProjectRecord,
    projectTasks: activeProjectTasks,
    sessionVideos,
    hasAiConfigured: isAiActive,
  });

  const handleSelectWorkflowStep = (stepId: StudioStepId) => {
    if (stepId === "brief") {
      openNewProductionInStudio();
      return;
    }
    if (stepId === "storyboard") {
      if (waitingApprovalTaskGlobal) {
        openRoleDrawer(
          waitingApprovalTaskGlobal.role,
          waitingApprovalTaskGlobal.id,
        );
        return;
      }
      if (activeProjectRecord?.artifacts.script) {
        openEditorForProject(activeProjectRecord.projectId, false);
        return;
      }
      setActiveView("editor");
      return;
    }
    if (stepId === "render_thumbnail") {
      if (activeProjectRecord) {
        const hasRendered = sessionVideos.some(
          (v) => v.projectId === activeProjectRecord.projectId,
        );
        if (hasRendered) {
          openThumbnailForProject(activeProjectRecord.projectId);
        } else if (activeProjectRecord.artifacts.script) {
          openEditorForProject(activeProjectRecord.projectId, false);
        } else {
          setActiveView("thumbnail");
        }
        return;
      }
      setActiveView("thumbnail");
      return;
    }
    openAutoPublishForProject(activeProjectRecord?.projectId);
  };

  const commandPaletteActions: CommandPaletteAction[] = [
    ...WORKSPACE_NAVIGATION.map((nav) => ({
      id: `nav-${nav.id}`,
      group: "Navigasi" as const,
      label: nav.label,
      description: nav.subtitle,
      keywords: `${nav.label} ${nav.breadcrumb} ${nav.subtitle}`,
      badge: nav.group,
      icon: nav.id as CommandPaletteAction["icon"],
      onRun: () => setActiveView(nav.id),
    })),
    ...(activeProjectRecord
      ? [
          {
            id: "active-auto-render",
            group: "Proyek Aktif" as const,
            label: "Auto-Render .webm Proyek Aktif",
            description: activeProjectRecord.brief.topic,
            keywords: "render export video webm otomatis",
            badge: "1-Klik",
            icon: "render" as const,
            onRun: () =>
              openEditorForProject(activeProjectRecord.projectId, true),
          },
          {
            id: "active-thumbnail",
            group: "Proyek Aktif" as const,
            label: "Buat Thumbnail High-CTR Proyek Aktif",
            description: `Rakit 3 variasi cover A/B untuk ${activeProjectRecord.brief.topic}`,
            keywords: "thumbnail cover ctr a/b",
            icon: "thumbnail" as const,
            onRun: () => openThumbnailForProject(activeProjectRecord.projectId),
          },
          {
            id: "active-autopublish",
            group: "Proyek Aktif" as const,
            label: "Siapkan Caption AI & Jadwal Auto-Publish",
            description: `Sinkronkan ${activeProjectRecord.brief.topic} ke YouTube, TikTok & Reels`,
            keywords: "publish caption hashtag jadwal wib",
            badge: "WIB",
            icon: "autopublish" as const,
            onRun: () =>
              openAutoPublishForProject(activeProjectRecord.projectId),
          },
        ]
      : []),
    {
      id: "quick-new-brief",
      group: "Aksi Cepat",
      label: "Tulis Brief Produksi Baru",
      description: "Fokus langsung ke kolom topik CEO Command Center",
      keywords: "baru brief topik ide video",
      icon: "studio",
      onRun: openNewProductionInStudio,
    },
    {
      id: "quick-toggle-ratio",
      group: "Aksi Cepat",
      label: `Ubah Rasio ke ${refState.aspectRatio === "9:16" ? "YouTube 16:9" : "Reels / TikTok 9:16"}`,
      description: `Rasio aktif saat ini: ${refState.aspectRatio}`,
      keywords: "rasio aspect ratio 9:16 16:9 reels youtube shorts",
      badge: refState.aspectRatio,
      icon: "ratio",
      onRun: () =>
        studioReferenceStore.setAspectRatio(
          refState.aspectRatio === "9:16" ? "16:9" : "9:16",
        ),
    },
    {
      id: "quick-toggle-mode",
      group: "Aksi Cepat",
      label: `Ubah Mode ke ${refState.productionMode === "hybrid" ? "Full AI Motion" : "Hybrid Talking-Head + AI"}`,
      description: `Mode aktif: ${refState.productionMode === "hybrid" ? "Hybrid" : "Full AI"}`,
      keywords: "mode hybrid full ai talking head",
      icon: "mode",
      onRun: () =>
        studioReferenceStore.setProductionMode(
          refState.productionMode === "hybrid" ? "full_ai" : "hybrid",
        ),
    },
    {
      id: "quick-settings-autopilot",
      group: "Aksi Cepat",
      label: "Atur Setelan Default Produksi Auto-Pilot",
      description: `${getRawAssetSourceLabel(autoPilotDefaults.rawAssetSource)} · ${autoPilotDefaults.aspectRatio} · ${autoPilotDefaults.holdForReviewBeforePublish ? "Tunggu Cek CEO" : "Langsung Publish"}`,
      keywords: "default auto pilot autopilot broll ardi tts jadwal pengaturan",
      badge: "Default",
      icon: "render",
      onRun: () => openSettingsTab("autopilot"),
    },
    {
      id: "quick-settings-ai",
      group: "Aksi Cepat",
      label: "Atur API Key AI (Gemini / Claude / OpenRouter)",
      description: `Aktif: ${isAiActive ? llmStatus.resolvedLabel : "Mode DEMO"}`,
      keywords: "api key gemini claude openai openrouter llm",
      icon: "settings",
      onRun: () => openSettingsTab("ai"),
    },
    {
      id: "quick-guide",
      group: "Aksi Cepat",
      label: "Buka Panduan Singkat & Shortcut Keyboard",
      description: "Lihat alur 4 langkah dan status kesiapan studio",
      keywords: "bantuan panduan help tutorial shortcut",
      icon: "guide",
      onRun: () => setQuickGuideOpen(true),
    },
    ...roleSummaries.map((summary) => ({
      id: `team-${summary.role}`,
      group: "Tim AI" as const,
      label: `Inspeksi ${ROLE_LABELS[summary.role]}`,
      description: EMPLOYEE_SKILL_PROFILES[summary.role].specialtyTitle,
      keywords: `${ROLE_LABELS[summary.role]} ${summary.role} karyawan tim ai sop`,
      badge: AGGREGATE_STATUS_META[summary.status].label,
      icon: "team" as const,
      onRun: () => openRoleDrawer(summary.role, summary.activeTaskId),
    })),
  ];

  const handleConfirmResetStudio = () => {
    resetStudioState({ store, eventLog, orchestrator });
    sessionVideoStore.clearAll();
    geminiTtsAudioCacheStore.clearAll();
    neuralAudioCacheStore.clearAll();
    sceneAudioCacheStore.clearAll();
    humanVoiceAudioStore.clearAll();
    sceneAiImageCacheStore.clearAll();
    aiImageCacheStore.clearAll();
    studioReferenceStore.resetAll();
    setSelectedRole(null);
    setSelectedTaskId(null);
    setFocusedEditorProjectId(null);
    setFocusedAssetProjectId(null);
    setFocusedAutoPublishProjectId(null);
    setLatestProjectId(null);
    setPendingAutoProduceProjectId(null);
    setEditorAutoRunFlag(false);
    setWorkforceFilter("all");
    setConfirmReset(false);
  };

  const currentNavMeta =
    WORKSPACE_NAVIGATION.find((item) => item.id === activeView) ??
    WORKSPACE_NAVIGATION[0];
  const exportableAssetCount = projectsSnapshot.filter((item) =>
    Boolean(item.artifacts.script),
  ).length;
  const inspectedRoleSummary =
    roleSummaries.find((s) => s.role === inspectedRole) ?? roleSummaries[0];
  const inspectedActiveTask = inspectedRoleSummary?.activeTaskId
    ? snapshot.tasksById[inspectedRoleSummary.activeTaskId]
    : undefined;
  const inspectedSkillProfile = EMPLOYEE_SKILL_PROFILES[inspectedRole];

  return (
    <div className="min-h-screen bg-[#0B0E1A] text-slate-100 lg:flex">
      {/* ====================================================================
          ZONE 1: LEFT NAVIGATION SIDEBAR + DUAL VIDEO INPUT STUDIO (2-SLOT)
      ==================================================================== */}
      <aside className="hidden w-[258px] shrink-0 flex-col justify-between gap-4 border-r border-[#252D54] bg-[#13182B] p-4 lg:flex">
        <div className="space-y-4">
          {/* Brand Header */}
          <div className="flex items-center gap-2.5 px-1">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-violet-300/40 bg-gradient-to-br from-violet-600 via-indigo-600 to-cyan-500 shadow-[0_0_20px_rgba(139,92,246,0.55)]">
              <Play size={15} className="ml-0.5 fill-white text-white" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold leading-none tracking-tight text-white">
                Albet AI Studio
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="text-[11px] font-bold leading-none text-violet-200">
                  Content Factory
                </span>
                <span className="rounded-full border border-violet-400/50 bg-violet-500/25 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-violet-200">
                  v5.0
                </span>
              </div>
            </div>
          </div>

          {/* Quick Search Trigger (Ctrl+K) */}
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#252D54] bg-[#0B0E1A] px-3 py-2 text-left text-[11px] text-slate-400 transition hover:border-cyan-400/45 hover:text-slate-200"
          >
            <span className="flex items-center gap-2">
              <Search size={13} className="text-cyan-400" aria-hidden="true" />
              <span>Cari fitur cepat...</span>
            </span>
            <kbd className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
              Ctrl K
            </kbd>
          </button>

          <nav aria-label="Navigasi utama" className="space-y-3">
            {NAV_GROUPS.map((groupName) => {
              const items = WORKSPACE_NAVIGATION.filter(
                (item) => item.group === groupName,
              );
              return (
                <div key={groupName} className="space-y-1">
                  <p className="px-2.5 text-[9.5px] font-bold tracking-[0.14em] text-slate-500">
                    {groupName}
                  </p>
                  {items.map(({ id, label, icon: Icon }) => {
                    const isActive = activeView === id;
                    const navBadge =
                      id === "production"
                        ? waitingReviewCount > 0
                          ? `${waitingReviewCount} ACC`
                          : activeProjectCount > 0
                            ? String(activeProjectCount)
                            : undefined
                        : id === "assets"
                          ? sessionVideos.length > 0
                            ? `${sessionVideos.length} vid`
                            : exportableAssetCount > 0
                              ? String(exportableAssetCount)
                              : undefined
                          : id === "autopublish"
                            ? "WIB"
                            : undefined;

                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setActiveView(id)}
                        aria-current={isActive ? "page" : undefined}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                          isActive
                            ? "border border-violet-400/40 bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[0_0_18px_rgba(124,58,237,0.45)]"
                            : "border border-transparent text-slate-400 hover:bg-[#1A213B] hover:text-slate-100"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            size={15}
                            strokeWidth={1.9}
                            aria-hidden="true"
                            className={`shrink-0 ${isActive ? "text-white" : "text-slate-400"}`}
                          />
                          <span className="truncate">{label}</span>
                        </span>
                        {navBadge !== undefined && (
                          <span
                            className={`shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[9px] leading-none ${
                              isActive
                                ? "border-white/25 bg-white/15 text-white"
                                : id === "production" && waitingReviewCount > 0
                                  ? "border-amber-400/45 bg-amber-500/20 text-amber-200"
                                  : "border-cyan-400/40 bg-cyan-500/15 text-cyan-200"
                            }`}
                          >
                            {navBadge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Kartu Ringkas Format Target YouTube / Shorts & Gaya Aktif */}
        <div className="space-y-2.5 rounded-2xl border border-violet-500/35 bg-[#0B0E1A] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Sparkles size={13} className="text-violet-400" aria-hidden="true" />
              Target Konten
            </span>
            <span className="font-mono text-[9.5px] text-cyan-300">
              {refState.aspectRatio}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => studioReferenceStore.setAspectRatio("16:9")}
              className={`inline-flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[10.5px] font-bold transition ${
                refState.aspectRatio === "16:9"
                  ? "border-violet-400 bg-violet-500/25 text-white"
                  : "border-[#252D54] bg-[#13182B] text-slate-400 hover:text-white"
              }`}
            >
              <Monitor size={11} aria-hidden="true" />
              YouTube
            </button>
            <button
              type="button"
              onClick={() => studioReferenceStore.setAspectRatio("9:16")}
              className={`inline-flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[10.5px] font-bold transition ${
                refState.aspectRatio === "9:16"
                  ? "border-cyan-400 bg-cyan-500/20 text-cyan-100"
                  : "border-[#252D54] bg-[#13182B] text-slate-400 hover:text-white"
              }`}
            >
              <Smartphone size={11} aria-hidden="true" />
              Shorts
            </button>
          </div>

          <div className="space-y-1.5 rounded-xl border border-white/[0.06] bg-[#13182B] px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[9.5px] text-slate-400">Gaya Visual Aktif</p>
                <p className="truncate text-[11px] font-bold text-white">
                  {preferredAiStyleMeta.shortLabel}
                </p>
              </div>
              <div className="flex shrink-0 overflow-hidden rounded border border-white/20">
                {preferredAiStyleMeta.swatches.map((hex) => (
                  <span
                    key={hex}
                    className="h-3.5 w-2.5"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-1.5 text-[10px]">
              <span className="truncate text-amber-200">{preferredSlangMeta.shortLabel}</span>
              <span className="shrink-0 text-emerald-200">{preferredBgmMeta.shortLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveView("thumbnail")}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-2.5 py-1.5 text-[10.5px] font-semibold text-amber-100 transition hover:bg-amber-500/25"
          >
            <ImageIcon size={12} aria-hidden="true" />
            Buka Cloning Thumbnail
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* ====================================================================
            ZONE 2A: TOP HEADER BAR (MATCHING REFERENCE)
        ==================================================================== */}
        <header className="border-b border-[#252D54] bg-[#13182B]/90 backdrop-blur-md">
          <div className="flex min-h-[64px] items-center justify-between gap-3 px-4 py-2 lg:px-5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-violet-300/40 bg-gradient-to-br from-violet-600 to-cyan-500 text-white lg:hidden">
                <Play size={14} className="ml-0.5 fill-white" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-200 sm:text-sm">
                  Albet AI Studio{" "}
                  <span className="hidden font-normal text-slate-500 sm:inline">
                    / {currentNavMeta.breadcrumb}
                  </span>
                </p>
                <p className="truncate text-[11px] text-slate-400">
                  Your AI Team.{" "}
                  <span className="font-semibold text-violet-300">
                    Your Content Factory.
                  </span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {/* Quick Search & Guide */}
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                title="Cari fitur & aksi cepat (Ctrl+K)"
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#252D54] bg-[#0B0E1A] px-2.5 text-[11px] font-medium text-slate-300 transition hover:border-cyan-400/45 hover:text-white lg:hidden"
              >
                <Command size={12} className="text-cyan-300" aria-hidden="true" />
                <span className="hidden sm:inline">Cari</span>
              </button>

              <button
                type="button"
                onClick={() => setQuickGuideOpen(true)}
                title="Buka panduan singkat & shortcut keyboard"
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#252D54] bg-[#0B0E1A] px-2.5 text-[11px] font-medium text-slate-300 transition hover:border-cyan-400/45 hover:text-cyan-100"
              >
                <HelpCircle size={13} className="text-cyan-300" aria-hidden="true" />
                <span className="hidden xl:inline">Panduan</span>
              </button>

              {/* Format Quick Toggle: Reels 9:16 vs YouTube 16:9 */}
              <button
                type="button"
                onClick={() =>
                  studioReferenceStore.setAspectRatio(
                    refState.aspectRatio === "9:16" ? "16:9" : "9:16",
                  )
                }
                title="Ubah rasio aspek target produksi"
                className={`hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[11px] font-semibold transition md:inline-flex ${
                  refState.aspectRatio === "9:16"
                    ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-200"
                    : "border-rose-400/50 bg-rose-500/15 text-rose-200"
                }`}
              >
                {refState.aspectRatio === "9:16" ? (
                  <Smartphone size={13} className="shrink-0 text-cyan-400" />
                ) : (
                  <Monitor size={13} className="shrink-0 text-rose-400" />
                )}
                <span>
                  {refState.aspectRatio === "9:16" ? "Reels 9:16" : "YouTube 16:9"}
                </span>
              </button>

              {/* Prominent Auto-Pilot 24 Jam Live Indicator */}
              <button
                type="button"
                onClick={() => setActiveView("autopilot24h")}
                title="Buka Pabrik Konten Auto-Pilot 24 Jam"
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[11px] font-bold transition ${
                  autopilot24hSnap.config.enabled
                    ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-100"
                    : activeView === "autopilot24h"
                      ? "border-violet-300 bg-violet-500/25 text-white"
                      : "border-violet-400/45 bg-violet-500/15 text-violet-100 hover:bg-violet-500/25"
                }`}
              >
                <Rocket size={12} aria-hidden="true" className="shrink-0" />
                <span className="hidden lg:inline">
                  {autopilot24hSnap.isRunningCycle
                    ? "Auto-Pilot Jalan..."
                    : autopilot24hSnap.config.enabled
                      ? "24/7 AKTIF"
                      : "Auto-Pilot 24J"}
                </span>
              </button>

              {/* Prominent Auto-Publish Button */}
              <button
                type="button"
                onClick={() => setActiveView("autopublish")}
                title="Buka Auto-Publish Sosmed & Jadwal WIB"
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[11px] font-bold transition ${
                  activeView === "autopublish"
                    ? "border-cyan-300 bg-cyan-500/25 text-white"
                    : "border-cyan-400/55 bg-gradient-to-r from-cyan-600/25 to-violet-600/30 text-cyan-100 hover:from-cyan-500/35 hover:to-violet-500/40"
                }`}
              >
                <Share2 size={13} aria-hidden="true" className="shrink-0 text-cyan-300" />
                <span className="hidden lg:inline">Auto-Publish</span>
              </button>

              <div ref={apiKeyPopoverRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setApiKeyPopoverOpen((prev) => !prev);
                    setPexelsPopoverOpen(false);
                    setApiKeyFeedback(null);
                  }}
                  aria-expanded={apiKeyPopoverOpen}
                  aria-haspopup="dialog"
                  title="Atur Model AI & API Key (Gemini / Claude / OpenRouter)"
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                    isAiActive
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/20"
                      : "border-violet-400/35 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20"
                  }`}
                >
                  <Wifi size={12} aria-hidden="true" className="shrink-0" />
                  <span className="hidden sm:inline">
                    {isAiActive ? llmStatus.resolvedLabel : "Mode DEMO"}
                  </span>
                  <KeyRound size={11} aria-hidden="true" className="shrink-0 opacity-80" />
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
                          Otak AI &amp; API Key
                        </p>
                        <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium border-white/10 bg-white/[0.04]">
                          {isAiActive ? (
                            <>
                              <CheckCircle2
                                size={11}
                                aria-hidden="true"
                                className="text-emerald-300"
                              />
                              <span className="text-emerald-200">
                                Aktif: {llmStatus.resolvedLabel}
                              </span>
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
                          API Key Gemini (Auto-Discovery Flash)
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

                    <div className="mt-3 border-t border-white/[0.08] pt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setApiKeyPopoverOpen(false);
                          openSettingsTab("ai");
                        }}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
                      >
                        <Cpu size={12} aria-hidden="true" />
                        Atur Claude / OpenRouter / Semua Model AI
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div ref={pexelsPopoverRef} className="relative shrink-0">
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
                  className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                    isBrollApiActive
                      ? "border-cyan-400/35 bg-cyan-400/10 text-cyan-100 hover:bg-cyan-400/15"
                      : "border-white/[0.09] bg-white/[0.03] text-slate-200 hover:border-cyan-400/35 hover:bg-cyan-400/10 hover:text-cyan-100"
                  }`}
                >
                  <Film size={13} aria-hidden="true" className="shrink-0" />
                  <span className="hidden lg:inline">
                    {isPixabayActive
                      ? "Pixabay"
                      : isPexelsActive
                        ? "Pexels"
                        : "B-Roll Key"}
                  </span>
                  <span
                    className={`size-1.5 shrink-0 rounded-full ${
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
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#252D54] bg-[#0B0E1A] px-2.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-rose-400/35 hover:bg-rose-500/10 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70"
                >
                  <RotateCcw size={12} aria-hidden="true" className="shrink-0" />
                  <span className="hidden 2xl:inline">Reset</span>
                </button>
              )}

              {/* Live WIB Clock matching Reference */}
              <div className="hidden h-8 shrink-0 items-center whitespace-nowrap rounded-full border border-[#252D54] bg-[#0B0E1A] px-2.5 font-mono text-[10.5px] tabular-nums text-slate-300 2xl:flex">
                {clockText}
              </div>

              {/* Clickable CEO Notification Bell */}
              <button
                type="button"
                onClick={() => {
                  if (waitingApprovalTaskGlobal) {
                    openRoleDrawer(
                      waitingApprovalTaskGlobal.role,
                      waitingApprovalTaskGlobal.id,
                    );
                  } else {
                    setActiveView("production");
                  }
                }}
                title={
                  waitingReviewCount > 0
                    ? `${waitingReviewCount} tugas menunggu ACC CEO — klik untuk meninjau`
                    : "Tidak ada antrean ACC CEO"
                }
                className="relative flex size-8 shrink-0 items-center justify-center rounded-xl border border-[#252D54] bg-[#0B0E1A] text-slate-200 transition hover:bg-[#1B2240]"
              >
                <Bell size={14} />
                {waitingReviewCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-rose-500 text-[9.5px] font-bold text-white">
                    {waitingReviewCount}
                  </span>
                )}
              </button>

              {/* CEO Owner Pill matching Reference */}
              <div className="hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-violet-500/40 bg-[#0B0E1A] pl-1.5 pr-2.5 sm:flex">
                <div className="flex size-5 items-center justify-center rounded-full bg-gradient-to-tr from-amber-400 to-violet-600 text-[9px] font-extrabold text-slate-950">
                  CEO
                </div>
                <span className="text-[11px] font-semibold text-slate-200">
                  Owner
                </span>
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
          className="mx-auto w-full max-w-[1740px] space-y-4 px-3.5 py-4 pb-24 sm:px-4 lg:px-5 lg:pb-6"
        >
          {activeView === "office" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="text-base font-bold text-white sm:text-lg">
                    Dashboard Karyawan AI — Gedung Bertingkat 5 Lantai
                  </h1>
                  <p className="text-xs text-slate-400">
                    Pantau seluruh 11 divisi AI di 5 lantai gedung, klik ruangan untuk masuk, atau ajak karyawan ngobrol langsung untuk tingkatkan kinerja.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveView("autopilot24h")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/45 bg-violet-500/20 px-3 py-1.5 text-xs font-bold text-violet-100 hover:bg-violet-500/30"
                  >
                    <Rocket size={13} />
                    Auto-Pilot 24 Jam
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView("studio")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25"
                  >
                    <LayoutDashboard size={13} />
                    Buat Video
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
                <section
                  aria-labelledby="office-title"
                  className="overflow-hidden rounded-2xl border border-[#252D54] bg-[#0F1426] xl:col-span-8"
                >
                  <PixelOfficeScene
                    tasks={snapshot.tasks}
                    roleSummaries={roleSummaries}
                    selectedRole={selectedRole}
                    activePresetId={activePresetId}
                    reducedMotion={reducedMotion}
                    isPageVisible={isPageVisible}
                    onToggleReducedMotion={() =>
                      setUserReducedMotion(!reducedMotion)
                    }
                    onSelectRole={(role, taskId) => openRoleDrawer(role, taskId)}
                  />
                </section>

                <aside className="space-y-4 xl:col-span-4">
                  <section className="rounded-2xl border border-[#252D54] bg-[#13182B] p-4 shadow-xl">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                        <Activity size={15} className="text-cyan-400" />
                        AI Workforce Monitor ({roleSummaries.length})
                      </h2>
                      <span className="text-[11px] font-semibold text-emerald-400">
                        {runningRolesCount} bekerja · {idleRolesCount} standby
                      </span>
                    </div>
                    <div className="office-scrollbar max-h-[340px] space-y-1.5 overflow-y-auto pr-1">
                      {roleSummaries.map((summary) => {
                        const meta = AGGREGATE_STATUS_META[summary.status];
                        const activeTask = summary.activeTaskId
                          ? snapshot.tasksById[summary.activeTaskId]
                          : undefined;
                        const skillMeta = EMPLOYEE_SKILL_PROFILES[summary.role];
                        return (
                          <button
                            key={summary.role}
                            type="button"
                            onClick={() =>
                              openRoleDrawer(summary.role, summary.activeTaskId)
                            }
                            className="w-full rounded-xl border border-[#22294D] bg-[#0B0E1A] px-3 py-2 text-left transition hover:border-violet-400/50 hover:bg-[#161C36]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-bold text-white">
                                {ROLE_LABELS[summary.role]}
                              </span>
                              <span
                                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-medium ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-[10px] text-cyan-300/80">
                              {skillMeta.specialtyTitle}
                            </p>
                            <p className="mt-0.5 truncate text-[10.5px] text-slate-400">
                              {activeTask?.currentStep ??
                                activeTask?.title ??
                                "Siaga — siap menerima tugas"}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  <ActivityFeed
                    eventLog={eventLog}
                    store={store}
                    onSelectRole={(role, taskId) => openRoleDrawer(role, taskId)}
                  />
                </aside>
              </div>
            </div>
          )}

          {activeView === "autopilot24h" && (
            <Autopilot24hPanel
              store={store}
              orchestrator={orchestrator}
              eventLog={eventLog}
              onProjectCreated={(projectId) => setLatestProjectId(projectId)}
              onOpenEditor={(projectId) => openEditorForProject(projectId, false)}
              onOpenThumbnail={openThumbnailForProject}
              onOpenSettings={() => openSettingsTab("ai")}
            />
          )}

          {activeView === "production" && (
            <ProductionOverview
              store={store}
              orchestrator={orchestrator}
              stepDelayMs={stepDelayMs}
              onOpenRoleDrawer={(role, taskId) => openRoleDrawer(role, taskId)}
              onOpenEditor={(projectId) => openEditorForProject(projectId, false)}
              onOpenThumbnailLab={openThumbnailForProject}
              onOpenAutoPublish={(projectId) => openAutoPublishForProject(projectId)}
              onOpenAssets={openAssetsForProject}
              onCreateNewProduction={openNewProductionInStudio}
            />
          )}

          {activeView === "editor" && (
            <StoryboardEditor
              key={focusedEditorProjectId ?? "editor-default"}
              initialProjectId={focusedEditorProjectId}
              autoRunProduceOnMount={editorAutoRunFlag}
              onAutoRunConsumed={() => setEditorAutoRunFlag(false)}
              store={store}
              orchestrator={orchestrator}
              stepDelayMs={stepDelayMs}
              reducedMotion={reducedMotion}
              onOpenRoleDrawer={(role, taskId) => openRoleDrawer(role, taskId)}
              onOpenAssets={openAssetsForProject}
              onOpenThumbnailLab={openThumbnailForProject}
              onOpenAutoPublish={(projectId) => openAutoPublishForProject(projectId)}
              onCreateNewProduction={openNewProductionInStudio}
              onOpenSettings={() => openSettingsTab("ai")}
            />
          )}

          {activeView === "autopublish" && (
            <AutoPublishHub
              key={
                focusedAutoPublishProjectId ??
                activeProjectRecord?.projectId ??
                "autopublish-default"
              }
              initialProjectId={
                focusedAutoPublishProjectId ?? activeProjectRecord?.projectId ?? null
              }
              onOpenEditor={(projectId) => openEditorForProject(projectId, false)}
              onOpenThumbnailLab={openThumbnailForProject}
              onOpenSettings={() => openSettingsTab("ai")}
              onOpenAutoPilotSettings={() => openSettingsTab("autopilot")}
              onLaunchAutoProduceInStudio={handleLaunchAutoProduceFromHub}
            />
          )}

          {activeView === "thumbnail" && (
            <ThumbnailLab
              key={focusedEditorProjectId ?? "thumbnail-default"}
              initialProjectId={focusedEditorProjectId}
              store={store}
              orchestrator={orchestrator}
              onOpenEditor={(projectId) => openEditorForProject(projectId, false)}
              onOpenAutoPublish={(projectId) => openAutoPublishForProject(projectId)}
            />
          )}

          {activeView === "assets" && (
            <AssetLibrary
              key={focusedAssetProjectId ?? "assets-default"}
              initialProjectId={focusedAssetProjectId}
              store={store}
              orchestrator={orchestrator}
              onOpenEditor={openEditorForProject}
              onOpenThumbnailLab={openThumbnailForProject}
              onOpenAutoPublish={(projectId) => openAutoPublishForProject(projectId)}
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
                  Semua pengaturan dikelompokkan ke 4 tab ringkas agar mudah ditemukan. Klik kartu status di bawah untuk langsung membuka pengaturannya.
                </p>
              </section>

              {/* Ringkasan Kesiapan Sistem (5 Kartu Interaktif) */}
              <section
                aria-label="Ringkasan kesiapan studio"
                className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-5"
              >
                {(
                  [
                    {
                      id: "autopilot" as const,
                      title: "Default Auto-Pilot",
                      value: `${getRawAssetSourceLabel(autoPilotDefaults.rawAssetSource)} · ${autoPilotDefaults.aspectRatio}`,
                      ready: true,
                      hint: autoPilotDefaults.holdForReviewBeforePublish
                        ? "Simpan & Tunggu Cek CEO"
                        : "Auto-Pilot Langsung Publish",
                    },
                    {
                      id: "ai" as const,
                      title: "Otak AI & Naskah",
                      value: isAiActive ? llmStatus.resolvedLabel : "Mode DEMO",
                      ready: isAiActive,
                      hint: "Gemini · Claude · OpenRouter",
                    },
                    {
                      id: "voice" as const,
                      title: "Suara & Voiceover",
                      value:
                        VOICE_ENGINE_OPTIONS.find((v) => v.id === defaultVoiceEngine)
                          ?.label.split("(")[0]
                          .trim() ?? defaultVoiceEngine,
                      ready: true,
                      hint: `${defaultNeuralVoiceId === "id-ID-ArdiNeural" ? "Ardi" : "Gadis"} · ${defaultTtsRate.toFixed(1)}x`,
                    },
                    {
                      id: "broll" as const,
                      title: "Media B-Roll HD",
                      value: isPixabayActive
                        ? "Pixabay Aktif"
                        : isPexelsActive
                          ? "Pexels Aktif"
                          : "Gradien / Upload",
                      ready: isBrollApiActive,
                      hint: "Pixabay (utama) · Pexels (opsional)",
                    },
                    {
                      id: "system" as const,
                      title: "Tampilan & Data",
                      value: `${projectsSnapshot.length} proyek lokal`,
                      ready: true,
                      hint: reducedMotion ? "Animasi dikurangi" : "Animasi aktif",
                    },
                  ] as const
                ).map((card) => {
                  const selected = settingsTab === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setSettingsTab(card.id)}
                      className={`rounded-xl border p-3.5 text-left transition ${
                        selected
                          ? "border-violet-400/70 bg-violet-500/15 shadow-[0_0_20px_rgba(139,92,246,0.2)]"
                          : "border-[#252D54] bg-[#13182B] hover:border-slate-500"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-200">
                          {card.title}
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                            card.ready
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-amber-500/20 text-amber-200"
                          }`}
                        >
                          {card.ready ? "SIAP" : "OPSIONAL"}
                        </span>
                      </div>
                      <p className="mt-1.5 truncate text-xs font-bold text-white">
                        {card.value}
                      </p>
                      <p className="mt-0.5 truncate text-[10.5px] text-slate-400">
                        {card.hint}
                      </p>
                    </button>
                  );
                })}
              </section>

              {/* Tab Switcher Pengaturan */}
              <div
                role="tablist"
                aria-label="Kategori pengaturan studio"
                className="flex flex-wrap gap-1.5 rounded-xl border border-[#252D54] bg-[#13182B] p-1.5"
              >
                {(
                  [
                    { id: "autopilot", label: "Default Auto-Pilot" },
                    { id: "ai", label: "Otak AI & LLM" },
                    { id: "voice", label: "Suara & Voiceover" },
                    { id: "broll", label: "Media B-Roll HD" },
                    { id: "system", label: "Tampilan & Data Lokal" },
                  ] as const
                ).map((tab) => {
                  const active = settingsTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSettingsTab(tab.id)}
                      className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                        active
                          ? "bg-violet-600 text-white shadow"
                          : "text-slate-400 hover:bg-white/[0.05] hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-5 lg:grid-cols-2">
                {settingsTab === "autopilot" && (
                  <section className="space-y-5 rounded-2xl border border-emerald-400/35 bg-[#13182B] p-5 lg:col-span-2">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <Zap size={16} className="text-emerald-300" aria-hidden="true" />
                          <h2 className="text-sm font-bold text-white">
                            Setelan Default Produksi Konten Auto-Pilot
                          </h2>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">
                          Semua pengaturan di sini otomatis tersimpan lokal dan langsung dipakai saat Anda membuat proyek baru di <strong>CEO Command Center</strong>, <strong>Editor</strong>, maupun <strong>Auto-Publish Sosmed</strong>.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          resetAutoPilotDefaults();
                          savePreferredAiImageStyle("anime_ghibli");
                          savePreferredSlangStyle("tongkrongan_cerdas");
                          savePreferredBgmPreset("lofi_vinyl");
                          saveLastUsedVoicePreferences({
                            voiceEngine: "edge_neural",
                            edgeVoice: "id-ID-ArdiNeural",
                          });
                          studioReferenceStore.setAspectRatio("16:9");
                          studioReferenceStore.setStyleCategory("cartoon_2d");
                          setAutoPilotSettingsFeedback(
                            "Setelan dikembalikan ke default rekomendasi: Gambar AI Anime 2D (16:9 · 1 Panel/Scene) + Gaya Tongkrongan Cerdas + Lo-Fi Vinyl + Suara Ardi.",
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
                      >
                        <RotateCcw size={12} aria-hidden="true" />
                        Reset Default Rekomendasi
                      </button>
                    </div>

                    {autoPilotSettingsFeedback && (
                      <p
                        role="status"
                        className="flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200"
                      >
                        <CheckCircle2 size={14} aria-hidden="true" />
                        {autoPilotSettingsFeedback}
                      </p>
                    )}

                    {/* 1. Sumber Aset Mentahan Default */}
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-white">
                        1. Sumber Aset Mentahan Video Default
                      </p>
                      <div className="grid gap-2.5 md:grid-cols-3">
                        {RAW_ASSET_SOURCE_OPTIONS.map((opt) => {
                          const selected =
                            autoPilotDefaults.rawAssetSource === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => {
                                saveAutoPilotDefaults({
                                  rawAssetSource: opt.id as AutoPilotRawAssetSource,
                                });
                                if (opt.id === "personal") {
                                  studioReferenceStore.setProductionMode("hybrid");
                                } else {
                                  studioReferenceStore.setProductionMode("full_ai");
                                }
                                setAutoPilotSettingsFeedback(
                                  `Aset mentahan default diubah ke: ${opt.label}.`,
                                );
                              }}
                              className={`rounded-xl border p-3.5 text-left transition ${
                                selected
                                  ? "border-emerald-400/70 bg-emerald-500/15 text-white shadow-[0_0_16px_rgba(16,185,129,0.2)]"
                                  : "border-[#252D54] bg-[#0B0E1A] text-slate-300 hover:border-slate-500"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold">{opt.shortLabel}</span>
                                {selected && (
                                  <span className="rounded-full bg-emerald-500/25 px-2 py-0.5 font-mono text-[9px] font-bold text-emerald-200">
                                    DEFAULT
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-[11px] leading-4 text-slate-400">
                                {opt.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 2. Voiceover Default & Format/Durasi/Gaya Bahasa */}
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-3 rounded-xl border border-[#252D54] bg-[#0B0E1A] p-4">
                        <p className="flex items-center gap-1.5 text-xs font-bold text-white">
                          <Mic size={14} className="text-emerald-300" aria-hidden="true" />
                          2. Voiceover Default Auto-Pilot
                        </p>
                        <div>
                          <label
                            htmlFor="autopilot-voice-engine"
                            className="mb-1 block text-[11px] font-medium text-slate-300"
                          >
                            Mesin Suara Utama
                          </label>
                          <select
                            id="autopilot-voice-engine"
                            value={defaultVoiceEngine}
                            onChange={(e) => {
                              saveLastUsedVoicePreferences({
                                voiceEngine: e.target.value as VoiceEngineId,
                              });
                              setAutoPilotSettingsFeedback(
                                "Mesin suara default Auto-Pilot diperbarui.",
                              );
                            }}
                            className="w-full rounded-lg border border-white/12 bg-[#13182B] px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                          >
                            {VOICE_ENGINE_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="autopilot-edge-voice"
                            className="mb-1 block text-[11px] font-medium text-slate-300"
                          >
                            Karakter Suara Edge Neural TTS
                          </label>
                          <select
                            id="autopilot-edge-voice"
                            value={defaultNeuralVoiceId}
                            onChange={(e) => {
                              saveLastUsedVoicePreferences({
                                edgeVoice: e.target.value as NeuralVoiceId,
                              });
                              setAutoPilotSettingsFeedback(
                                "Karakter suara Edge Neural TTS default diperbarui.",
                              );
                            }}
                            className="w-full rounded-lg border border-white/12 bg-[#13182B] px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                          >
                            {NEURAL_VOICE_PRESETS.map((preset) => (
                              <option key={preset.voiceId} value={preset.voiceId}>
                                {preset.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="space-y-3 rounded-xl border border-[#252D54] bg-[#0B0E1A] p-4">
                        <p className="text-xs font-bold text-white">
                          3. Format, Durasi &amp; Gaya Bahasa Default
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <span className="mb-1 block text-[11px] font-medium text-slate-300">
                              Rasio Aspek
                            </span>
                            <div className="grid grid-cols-2 gap-1.5">
                              {(["9:16", "16:9"] as const).map((ratio) => {
                                const active = autoPilotDefaults.aspectRatio === ratio;
                                return (
                                  <button
                                    key={ratio}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => {
                                      saveAutoPilotDefaults({ aspectRatio: ratio });
                                      studioReferenceStore.setAspectRatio(ratio);
                                      setAutoPilotSettingsFeedback(
                                        `Rasio default diubah ke ${ratio}.`,
                                      );
                                    }}
                                    className={`rounded-lg border py-1.5 text-xs font-semibold transition ${
                                      active
                                        ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-100"
                                        : "border-white/10 bg-[#13182B] text-slate-400 hover:text-white"
                                    }`}
                                  >
                                    {ratio}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="autopilot-default-tone"
                              className="mb-1 block text-[11px] font-medium text-slate-300"
                            >
                              Gaya Bahasa
                            </label>
                            <select
                              id="autopilot-default-tone"
                              value={autoPilotDefaults.tone}
                              onChange={(e) => {
                                saveAutoPilotDefaults({
                                  tone: e.target.value as BriefTone,
                                });
                                setAutoPilotSettingsFeedback(
                                  `Gaya bahasa default diubah ke ${e.target.value}.`,
                                );
                              }}
                              className="w-full rounded-lg border border-white/12 bg-[#13182B] px-2.5 py-1.5 text-xs capitalize text-white focus:border-violet-400 focus:outline-none"
                            >
                              {BRIEF_TONES.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <span className="mb-1 block text-[11px] font-medium text-slate-300">
                            Durasi Video Default
                          </span>
                          <div className="grid grid-cols-6 gap-1">
                            {BRIEF_DURATIONS.map((sec) => {
                              const active = autoPilotDefaults.durationSeconds === sec;
                              return (
                                <button
                                  key={sec}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => {
                                    saveAutoPilotDefaults({
                                      durationSeconds: sec as BriefDurationSeconds,
                                    });
                                    setAutoPilotSettingsFeedback(
                                      `Durasi default Auto-Pilot diubah ke ${formatDurationShort(sec)}.`,
                                    );
                                  }}
                                  className={`rounded-md border py-1.5 font-mono text-[11px] font-semibold transition ${
                                    active
                                      ? "border-violet-400/60 bg-violet-500/25 text-violet-100"
                                      : "border-white/10 bg-[#13182B] text-slate-400 hover:text-white"
                                  }`}
                                >
                                  {formatDurationShort(sec)}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="autopilot-default-style"
                            className="mb-1 block text-[11px] font-medium text-slate-300"
                          >
                            Gaya Video Default (6 Kategori)
                          </label>
                          <select
                            id="autopilot-default-style"
                            value={autoPilotDefaults.videoStyleCategory}
                            onChange={(e) => {
                              const nextStyle = e.target
                                .value as typeof autoPilotDefaults.videoStyleCategory;
                              saveAutoPilotDefaults({
                                videoStyleCategory: nextStyle,
                              });
                              studioReferenceStore.setStyleCategory(nextStyle);
                              setAutoPilotSettingsFeedback(
                                "Gaya video default Auto-Pilot diperbarui.",
                              );
                            }}
                            className="w-full rounded-lg border border-white/12 bg-[#13182B] px-3 py-2 text-xs text-white focus:border-violet-400 focus:outline-none"
                          >
                            {VIDEO_STYLE_CATEGORIES.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* 4. Alur Otomatis, Pos Cek CEO & Jadwal Auto-Publish */}
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2.5 rounded-xl border border-[#252D54] bg-[#0B0E1A] p-4">
                        <p className="text-xs font-bold text-white">
                          4. Kontrol Otomatisasi &amp; Pos Cek CEO
                        </p>
                        {(
                          [
                            {
                              key: "autoPilotEnabled" as const,
                              title: "Aktifkan Auto-Pilot Secara Default",
                              desc: "Otomatis menyalakan sakelar Auto-Pilot saat membuka Studio atau Auto-Publish.",
                            },
                            {
                              key: "autoRenderWebm" as const,
                              title: "Auto-Render Video .webm & Simpan ke output/",
                              desc: "Setelah naskah siap, langsung cari aset mentahan, buat suara, dan render video .webm.",
                            },
                            {
                              key: "holdForReviewBeforePublish" as const,
                              title: "Simpan & Tunggu Cek Saya (Gate 2) sebelum Up Otomatis",
                              desc: "Hasil video disimpan dulu agar Anda bisa menonton & ACC sebelum diunggah otomatis.",
                            },
                          ] as const
                        ).map((toggle) => {
                          const checked = autoPilotDefaults[toggle.key];
                          return (
                            <div
                              key={toggle.key}
                              className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 ${
                                toggle.key === "holdForReviewBeforePublish" && checked
                                  ? "border-emerald-400/40 bg-emerald-500/10"
                                  : "border-white/[0.07] bg-[#13182B]"
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white">
                                  {toggle.title}
                                </p>
                                <p className="mt-0.5 text-[10.5px] leading-4 text-slate-400">
                                  {toggle.desc}
                                </p>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={checked}
                                onClick={() => {
                                  saveAutoPilotDefaults({
                                    [toggle.key]: !checked,
                                  });
                                  setAutoPilotSettingsFeedback(
                                    `Pengaturan "${toggle.title}" ${!checked ? "diaktifkan" : "dinonaktifkan"}.`,
                                  );
                                }}
                                className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                                  checked
                                    ? "justify-end bg-emerald-500"
                                    : "justify-start bg-slate-700"
                                }`}
                              >
                                <span className="block size-5 rounded-full bg-white shadow" />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      <div className="space-y-3 rounded-xl border border-[#252D54] bg-[#0B0E1A] p-4">
                        <p className="text-xs font-bold text-white">
                          5. Jadwal &amp; Jalur Auto-Publish Default (WIB)
                        </p>
                        <div>
                          <span className="mb-1 block text-[11px] font-medium text-slate-300">
                            Waktu Tayang Setelah ACC CEO
                          </span>
                          <div className="grid grid-cols-2 gap-2">
                            {(
                              [
                                { id: "scheduled", label: "Terjadwal (WIB)" },
                                { id: "immediate", label: "Langsung Up" },
                              ] as const
                            ).map((m) => {
                              const active = autoPilotDefaults.publishMode === m.id;
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => {
                                    saveAutoPilotDefaults({ publishMode: m.id });
                                    setAutoPilotSettingsFeedback(
                                      `Mode tayang default diubah ke ${m.label}.`,
                                    );
                                  }}
                                  className={`rounded-lg border py-2 text-xs font-semibold transition ${
                                    active
                                      ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-100"
                                      : "border-white/10 bg-[#13182B] text-slate-400 hover:text-white"
                                  }`}
                                >
                                  {m.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {autoPilotDefaults.publishMode === "scheduled" && (
                          <div>
                            <span className="mb-1 block text-[11px] font-medium text-slate-300">
                              Slot Prime-Time WIB Default
                            </span>
                            <div className="grid grid-cols-3 gap-1.5">
                              {PRIME_TIME_SLOT_OPTIONS.map((slot) => {
                                const active =
                                  autoPilotDefaults.primeTimeSlot === slot.id;
                                return (
                                  <button
                                    key={slot.id}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => {
                                      saveAutoPilotDefaults({
                                        primeTimeSlot:
                                          slot.id as AutoPilotPrimeTimeSlot,
                                      });
                                      setAutoPilotSettingsFeedback(
                                        `Slot prime-time default diubah ke ${slot.label}.`,
                                      );
                                    }}
                                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                                      active
                                        ? "border-violet-400/60 bg-violet-500/25 text-violet-100"
                                        : "border-white/10 bg-[#13182B] text-slate-400 hover:text-white"
                                    }`}
                                  >
                                    {slot.id} WIB
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <div>
                          <label
                            htmlFor="autopilot-delivery-channel"
                            className="mb-1 block text-[11px] font-medium text-slate-300"
                          >
                            Jalur Pengiriman Auto-Publish
                          </label>
                          <select
                            id="autopilot-delivery-channel"
                            value={autoPilotDefaults.deliveryChannel}
                            onChange={(e) => {
                              saveAutoPilotDefaults({
                                deliveryChannel: e.target.value as DeliveryChannel,
                              });
                              setAutoPilotSettingsFeedback(
                                "Jalur pengiriman default Auto-Publish diperbarui.",
                              );
                            }}
                            className="w-full rounded-lg border border-white/12 bg-[#13182B] px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                          >
                            <option value="local_queue">
                              Antrean Lokal (workspace/publish_queue.json)
                            </option>
                            <option value="webhook_aggregator">
                              Webhook / n8n / Blotato / Ayrshare
                            </option>
                            <option value="official_api">
                              API Resmi (YouTube / IG / TikTok)
                            </option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </section>
                )}

                {settingsTab === "ai" && (
                  <>
                {/* Multi-AI Provider Switcher + Honest Antigravity Note */}
                <section className="space-y-4 rounded-2xl border border-violet-500/35 bg-[#13182B] p-5 lg:col-span-2">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Cpu size={16} className="text-cyan-400" aria-hidden="true" />
                        <h2 className="text-sm font-bold text-white">
                          Multi-Model AI Produksi Video (Gemini · Claude · OpenAI / OpenRouter)
                        </h2>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        Pilih mesin LLM utama untuk Scriptwriter &amp; Auto-Pilot. Seluruh API key disimpan terpisah di localStorage lokal (tidak pernah masuk snapshot atau log).
                      </p>
                    </div>
                    <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-200">
                      Aktif: {llmStatus.resolvedLabel}
                    </span>
                  </div>

                  <div className="grid gap-2.5 md:grid-cols-3">
                    {LLM_PROVIDER_OPTIONS.map((opt) => {
                      const selected = llmStatus.activeProvider === opt.id;
                      const keyReady =
                        opt.id === "claude"
                          ? llmStatus.hasClaudeKey
                          : opt.id === "openai_compatible"
                            ? llmStatus.hasOpenAiCompatKey
                            : llmStatus.hasGeminiKey;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setActiveLlmProvider(opt.id as LlmProviderId)}
                          className={`rounded-xl border p-3.5 text-left transition ${
                            selected
                              ? "border-cyan-400/60 bg-cyan-500/15 text-white shadow-[0_0_18px_rgba(34,211,238,0.18)]"
                              : "border-[#252D54] bg-[#0B0E1A] text-slate-300 hover:border-slate-500"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold">{opt.label}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold ${
                                keyReady
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : "bg-slate-700/60 text-slate-400"
                              }`}
                            >
                              {keyReady ? "KEY AKTIF" : "BELUM ADA KEY"}
                            </span>
                          </div>
                          <p className="mt-1.5 text-[11px] leading-4 text-slate-400">
                            {opt.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <p className="rounded-xl border border-cyan-500/25 bg-cyan-500/[0.06] px-3 py-2 text-[11px] leading-4 text-cyan-100/90">
                    <strong>Catatan tentang Antigravity:</strong> Antigravity adalah platform agen IDE Google (bukan REST API key publik terpisah yang bisa dipanggil langsung dari browser). Untuk menjalankan produksi video otomatis di web ini dengan kualitas model yang sama seperti di Antigravity, gunakan <strong>Google Gemini API</strong>, <strong>Anthropic Claude API</strong>, atau <strong>OpenRouter</strong> di bawah ini.
                  </p>
                </section>

                {/* Claude (Anthropic) API Key Card */}
                <section className="rounded-2xl border border-[#252D54] bg-[#13182B] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-white">
                        Anthropic Claude API Key (Sonnet 4.5 / 3.7 / Haiku)
                      </h2>
                      <p className="mt-1 text-xs text-slate-400">
                        Optimal untuk naskah storytelling tajam &amp; bebas klise AI. Berjalan melalui proxy dev lokal <code className="text-cyan-300">/api/llm-proxy</code> bebas CORS.
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                        llmStatus.hasClaudeKey
                          ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                          : "border-white/15 bg-white/[0.04] text-slate-300"
                      }`}
                    >
                      {llmStatus.hasClaudeKey ? "Claude Aktif" : "Opsional"}
                    </span>
                  </div>

                  <form onSubmit={handleSaveClaudeApiKey} className="mt-4 space-y-3">
                    <div>
                      <label
                        htmlFor="settings-claude-model"
                        className="mb-1 block text-xs font-medium text-slate-200"
                      >
                        Model Claude
                      </label>
                      <select
                        id="settings-claude-model"
                        value={llmStatus.claudeModel}
                        onChange={(event) => setClaudeModel(event.target.value)}
                        className="w-full rounded-lg border border-[#2A3366] bg-[#0B0E1A] px-3 py-2 text-xs text-white outline-none focus:border-violet-400"
                      >
                        {LLM_PROVIDER_OPTIONS[1].modelPresets.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="settings-claude-api-key"
                        className="mb-1 block text-xs font-medium text-slate-200"
                      >
                        API Key Anthropic (sk-ant-...)
                      </label>
                      <input
                        id="settings-claude-api-key"
                        type="password"
                        value={claudeKeyInput}
                        onChange={(event) => setClaudeKeyInput(event.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={
                          llmStatus.hasClaudeKey
                            ? "Key tersimpan (ketik key baru untuk mengganti)"
                            : `sk-ant-api03-... (${DEFAULT_CLAUDE_MODEL})`
                        }
                        className="w-full rounded-lg border border-[#2A3366] bg-[#0B0E1A] px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-violet-400"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-violet-500"
                      >
                        Simpan &amp; Aktifkan Claude
                      </button>
                      <button
                        type="button"
                        onClick={handleClearClaudeApiKey}
                        disabled={!llmStatus.hasClaudeKey}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-40"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Hapus Key
                      </button>
                    </div>
                  </form>
                  {claudeKeyFeedback && (
                    <p
                      role="status"
                      className="mt-3 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-slate-300"
                    >
                      {claudeKeyFeedback}
                    </p>
                  )}
                </section>

                {/* OpenAI / OpenRouter / DeepSeek / Ollama Card */}
                <section className="rounded-2xl border border-[#252D54] bg-[#13182B] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-white">
                        OpenAI / OpenRouter / DeepSeek / Ollama
                      </h2>
                      <p className="mt-1 text-xs text-slate-400">
                        Pakai 1 API OpenRouter untuk akses Claude, GPT-4o, Gemini, DeepSeek, atau hubungkan Ollama lokal (<code className="text-cyan-300">http://localhost:11434/v1</code>).
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                        llmStatus.hasOpenAiCompatKey
                          ? "border-cyan-400/35 bg-cyan-500/15 text-cyan-200"
                          : "border-white/15 bg-white/[0.04] text-slate-300"
                      }`}
                    >
                      {llmStatus.hasOpenAiCompatKey ? "Siap" : "Opsional"}
                    </span>
                  </div>

                  <form onSubmit={handleSaveOpenAiCompat} className="mt-4 space-y-2.5">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="settings-openai-baseurl"
                          className="mb-1 block text-xs font-medium text-slate-200"
                        >
                          Base URL Endpoint
                        </label>
                        <input
                          id="settings-openai-baseurl"
                          type="url"
                          value={openAiBaseUrlInput}
                          onChange={(event) => setOpenAiBaseUrlInput(event.target.value)}
                          placeholder={DEFAULT_OPENAI_COMPAT_BASE_URL}
                          className="w-full rounded-lg border border-[#2A3366] bg-[#0B0E1A] px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="settings-openai-model"
                          className="mb-1 block text-xs font-medium text-slate-200"
                        >
                          Model ID
                        </label>
                        <input
                          id="settings-openai-model"
                          type="text"
                          value={openAiModelInput}
                          onChange={(event) => setOpenAiModelInput(event.target.value)}
                          placeholder={DEFAULT_OPENAI_COMPAT_MODEL}
                          className="w-full rounded-lg border border-[#2A3366] bg-[#0B0E1A] px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="settings-openai-key"
                        className="mb-1 block text-xs font-medium text-slate-200"
                      >
                        API Key (kosongkan bila memakai Ollama lokal)
                      </label>
                      <input
                        id="settings-openai-key"
                        type="password"
                        value={openAiKeyInput}
                        onChange={(event) => setOpenAiKeyInput(event.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={
                          llmStatus.hasOpenAiCompatKey
                            ? "Key tersimpan (ketik key baru untuk mengganti)"
                            : "sk-or-v1-... / sk-..."
                        }
                        className="w-full rounded-lg border border-[#2A3366] bg-[#0B0E1A] px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-cyan-400"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-cyan-400"
                      >
                        Simpan &amp; Aktifkan Endpoint
                      </button>
                      <button
                        type="button"
                        onClick={handleClearOpenAiCompatKey}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Hapus Key
                      </button>
                    </div>
                  </form>
                  {openAiKeyFeedback && (
                    <p
                      role="status"
                      className="mt-3 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-slate-300"
                    >
                      {openAiKeyFeedback}
                    </p>
                  )}
                </section>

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
                  </>
                )}

                {settingsTab === "broll" && (
                  <>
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

                {/* Generator Gambar AI Hampir Tanpa Batas: 5-Layer Auto-Failover + Multi-Key Rotation */}
                <section className="rounded-xl border border-fuchsia-400/30 bg-[#0c1220] p-5 lg:col-span-2">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-white">
                        Generator Ilustrasi Gambar AI Hampir Tanpa Batas (5-Layer Auto-Failover)
                      </h2>
                      <p className="mt-1 text-xs text-slate-400">
                        Sistem otomatis merotasi banyak kunci (pisahkan dengan koma atau baris baru), memberi jeda cooldown saat kena 429, menyimpan cache gambar persisten di browser, dan otomatis failover ke <strong>Custom/Local GPU → Cloudflare (10rb neurons/hari/akun) → Pollinations → Hugging Face FLUX → AI Horde (Gratis Tanpa Batas Harian)</strong>.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                          isCustomImageActive
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "border-white/10 bg-white/[0.04] text-slate-400"
                        }`}
                      >
                        Custom/Local: {isCustomImageActive ? "AKTIF" : "OPSIONAL"}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                          isCloudflareAiActive
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "border-white/10 bg-white/[0.04] text-slate-400"
                        }`}
                      >
                        Cloudflare AI: {isCloudflareAiActive ? `AKTIF (${Math.max(1, cloudflarePoolCount)} pool)` : "BELUM DIISI"}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                          isPollinationsKeyActive
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "border-white/10 bg-white/[0.04] text-slate-400"
                        }`}
                      >
                        Pollinations: {isPollinationsKeyActive ? `AKTIF (${Math.max(1, pollinationsPoolCount)} key)` : "GRATIS PUBLIK"}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                          isHuggingFaceTokenActive
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "border-white/10 bg-white/[0.04] text-slate-400"
                        }`}
                      >
                        HF FLUX: {isHuggingFaceTokenActive ? `AKTIF (${Math.max(1, huggingFacePoolCount)} token)` : "BELUM DIISI"}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                          aiHordeActive
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "border-white/10 bg-white/[0.04] text-slate-400"
                        }`}
                      >
                        AI Horde: {aiHordeActive ? (hasAiHordeCustomKey ? "UNLIMITED · PRIORITAS" : "UNLIMITED · AUTO") : "NONAKTIF"}
                      </span>
                    </div>
                  </div>

                  {/* Cloudflare Workers AI (Gratis 10.000 Neurons/Hari/Akun · Multi-Akun Pool) */}
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      const trimmedAcc = cloudflareAccountIdInput.trim();
                      const trimmedTok = cloudflareTokenInput.trim();
                      const hasInlinePairs = trimmedTok.includes(":");
                      if (!trimmedTok || (!trimmedAcc && !hasInlinePairs)) {
                        setAiImageKeyFeedback(
                          "Masukkan Cloudflare Account ID + API Token, atau tempel daftar accountId:token (pisahkan koma) di kolom Token untuk rotasi multi-akun.",
                        );
                        return;
                      }
                      const okAcc = trimmedAcc ? setCloudflareAccountId(trimmedAcc) : true;
                      const okTok = setCloudflareApiToken(trimmedTok);
                      if (okAcc && okTok) {
                        const poolTotal = countAiImageKeyPool(trimmedTok);
                        setCloudflareAccountIdInput("");
                        setCloudflareTokenInput("");
                        setAiImageKeyFeedback(
                          `Cloudflare Workers AI tersimpan (${poolTotal} pool aktif · ~${poolTotal * 10}.000 neurons gratis/hari)!`,
                        );
                      }
                    }}
                    className="mt-4 space-y-2.5 rounded-xl border border-amber-400/35 bg-amber-500/[0.06] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-amber-100">
                          1. Cloudflare Workers AI (Terbaik · 10.000 Neurons Gratis/Hari/Akun · Dukung Multi-Akun)
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-300">
                          Reset kuota otomatis tiap 24 jam (~100–250 gambar FLUX tajam/hari per akun). Ingin kapasitas berlipat? Pisahkan banyak pasangan dengan koma (<code className="text-amber-200">accountId1:token1, accountId2:token2</code>) di kolom Token untuk rotasi otomatis!
                        </p>
                      </div>
                      <a
                        href="https://dash.cloudflare.com/profile/api-tokens"
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 text-[11px] font-semibold text-amber-300 underline hover:text-amber-200"
                      >
                        Buat Token Cloudflare ↗
                      </a>
                    </div>
                    <div className="grid gap-2.5 md:grid-cols-2">
                      <input
                        id="settings-cf-account-id"
                        type="text"
                        autoComplete="off"
                        value={cloudflareAccountIdInput}
                        onChange={(e) => setCloudflareAccountIdInput(e.target.value)}
                        placeholder={
                          isCloudflareAiActive
                            ? "Account ID tersimpan (opsional jika pakai format accountId:token)"
                            : "Tempel Cloudflare Account ID (bisa pisah koma utk multi-akun)"
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                      <input
                        id="settings-cf-api-token"
                        type="password"
                        autoComplete="off"
                        value={cloudflareTokenInput}
                        onChange={(e) => setCloudflareTokenInput(e.target.value)}
                        placeholder={
                          isCloudflareAiActive
                            ? "API Token tersimpan — isi ulang / pisah koma untuk tambah pool"
                            : "Tempel API Token atau daftar accountId:token (pisah koma)"
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        className="rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                      >
                        Simpan Cloudflare AI
                      </button>
                      <button
                        type="button"
                        disabled={!isCloudflareAiActive}
                        onClick={() => {
                          setCloudflareAccountId("");
                          setCloudflareApiToken("");
                          setCloudflareAccountIdInput("");
                          setCloudflareTokenInput("");
                          setAiImageKeyFeedback("Kredensial Cloudflare Workers AI dihapus.");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 size={12} aria-hidden="true" />
                        Hapus
                      </button>
                    </div>
                  </form>

                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    {/* Pollinations gen.pollinations.ai */}
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        const trimmed = pollinationsKeyInput.trim();
                        if (!trimmed) {
                          setAiImageKeyFeedback("Masukkan API Key Pollinations.ai (pk_... atau sk_...). Bisa banyak key dipisah koma.");
                          return;
                        }
                        if (setPollinationsApiKey(trimmed)) {
                          const totalKeys = countAiImageKeyPool(trimmed);
                          setPollinationsKeyInput("");
                          setAiImageKeyFeedback(
                            `Pollinations API Key tersimpan (${totalKeys} key di pool rotasi otomatis)!`,
                          );
                        }
                      }}
                      className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#080d18] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="settings-pollinations-key"
                          className="text-xs font-semibold text-white"
                        >
                          2. Pollinations.ai Pool (Multi-Key · Gratis)
                        </label>
                        <a
                          href="https://enter.pollinations.ai"
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-medium text-cyan-300 underline hover:text-cyan-200"
                        >
                          Ambil Key Gratis ↗
                        </a>
                      </div>
                      <input
                        id="settings-pollinations-key"
                        type="password"
                        autoComplete="off"
                        value={pollinationsKeyInput}
                        onChange={(e) => setPollinationsKeyInput(e.target.value)}
                        placeholder={
                          isPollinationsKeyActive
                            ? `${pollinationsPoolCount} key tersimpan — isi ulang / pisah koma`
                            : "Tempel pk_.../sk_... (bisa banyak key dipisah koma)"
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-fuchsia-400 focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          className="rounded-lg bg-fuchsia-500 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-fuchsia-400"
                        >
                          Simpan Pollinations Key
                        </button>
                        <button
                          type="button"
                          disabled={!isPollinationsKeyActive}
                          onClick={() => {
                            setPollinationsApiKey("");
                            setPollinationsKeyInput("");
                            setAiImageKeyFeedback("Pollinations API Key dihapus.");
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          Hapus
                        </button>
                      </div>
                    </form>

                    {/* Hugging Face FLUX.1-schnell */}
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        const trimmed = huggingFaceTokenInput.trim();
                        if (!trimmed) {
                          setAiImageKeyFeedback("Masukkan Hugging Face Access Token (hf_...). Bisa banyak token dipisah koma.");
                          return;
                        }
                        if (setHuggingFaceToken(trimmed)) {
                          const totalTok = countAiImageKeyPool(trimmed);
                          setHuggingFaceTokenInput("");
                          setAiImageKeyFeedback(
                            `Hugging Face Token tersimpan (${totalTok} token di pool rotasi otomatis FLUX.1-schnell)!`,
                          );
                        }
                      }}
                      className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#080d18] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="settings-hf-token"
                          className="text-xs font-semibold text-white"
                        >
                          3. Hugging Face Pool (Multi-Token FLUX · Gratis)
                        </label>
                        <a
                          href="https://huggingface.co/settings/tokens"
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-medium text-cyan-300 underline hover:text-cyan-200"
                        >
                          Buat Token Gratis ↗
                        </a>
                      </div>
                      <input
                        id="settings-hf-token"
                        type="password"
                        autoComplete="off"
                        value={huggingFaceTokenInput}
                        onChange={(e) => setHuggingFaceTokenInput(e.target.value)}
                        placeholder={
                          isHuggingFaceTokenActive
                            ? `${huggingFacePoolCount} token tersimpan — isi ulang / pisah koma`
                            : "Tempel hf_... (bisa banyak token dipisah koma)"
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          className="rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
                        >
                          Simpan HF Token
                        </button>
                        <button
                          type="button"
                          disabled={!isHuggingFaceTokenActive}
                          onClick={() => {
                            setHuggingFaceToken("");
                            setHuggingFaceTokenInput("");
                            setAiImageKeyFeedback("Hugging Face Token dihapus.");
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          Hapus
                        </button>
                      </div>
                    </form>

                    {/* 4. AI Horde Community GPU (Gratis Tanpa Batas Harian · Aktif Otomatis) */}
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        const trimmed = aiHordeKeyInput.trim();
                        if (setAiHordeApiKey(trimmed)) {
                          setAiHordeKeyInput("");
                          setAiImageKeyFeedback(
                            trimmed
                              ? "API Key AI Horde tersimpan! Antrean gambar AI gratis tanpa batas harian kini lebih cepat."
                              : "Kembali ke mode gratis anonim AI Horde (0000000000 · tanpa batas harian).",
                          );
                        }
                      }}
                      className="space-y-2.5 rounded-xl border border-emerald-400/25 bg-emerald-500/[0.04] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="settings-aihorde-key"
                          className="text-xs font-semibold text-emerald-100"
                        >
                          4. AI Horde (Gratis Tanpa Batas Harian · Auto-Fallback)
                        </label>
                        <a
                          href="https://aihorde.net/register"
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-medium text-emerald-300 underline hover:text-emerald-200"
                        >
                          Key Prioritas Gratis ↗
                        </a>
                      </div>
                      <p className="text-[11px] text-slate-300">
                        Sudah <strong>aktif otomatis tanpa API Key</strong> (jaringan GPU relawan open-source, 0 batas harian) sebagai jaring pengaman gambar AI nyata saat Cloudflare/Pollinations/HF kena limit. Isi key gratis di bawah hanya jika ingin antrean lebih cepat.
                      </p>
                      <input
                        id="settings-aihorde-key"
                        type="password"
                        autoComplete="off"
                        value={aiHordeKeyInput}
                        onChange={(e) => setAiHordeKeyInput(e.target.value)}
                        placeholder={
                          hasAiHordeCustomKey
                            ? "Key prioritas AI Horde tersimpan — isi ulang untuk ganti"
                            : "Opsional: tempel AI Horde API Key (kosong = mode gratis otomatis)"
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="submit"
                          className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                        >
                          Simpan Key AI Horde
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAiHordeEnabled(!aiHordeActive);
                            setAiImageKeyFeedback(
                              !aiHordeActive
                                ? "Auto-fallback AI Horde (Gratis Tanpa Batas Harian) diaktifkan."
                                : "Auto-fallback AI Horde dinonaktifkan.",
                            );
                          }}
                          className="rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
                        >
                          {aiHordeActive ? "Nonaktifkan Auto-Fallback" : "Aktifkan Auto-Fallback"}
                        </button>
                      </div>
                    </form>

                    {/* 5. Custom / Together AI FLUX Free / Local GPU (100% Unlimited) */}
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        const trimmedUrl = customImageUrlInput.trim();
                        if (!trimmedUrl) {
                          setAiImageKeyFeedback("Masukkan URL endpoint (mis. Together AI atau http://127.0.0.1:7860/sdapi/v1/txt2img).");
                          return;
                        }
                        const existingKey = getCustomAiImageConfig()?.apiKey ?? "";
                        if (
                          setCustomAiImageConfig({
                            endpointUrl: trimmedUrl,
                            apiKey: customImageKeyInput.trim() || existingKey,
                            model: customImageModelInput.trim(),
                          })
                        ) {
                          setCustomImageKeyInput("");
                          setAiImageKeyFeedback(
                            "Endpoint Custom / Local GPU tersimpan & menjadi prioritas #1 gambar AI!",
                          );
                        }
                      }}
                      className="space-y-2.5 rounded-xl border border-violet-400/25 bg-violet-500/[0.04] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-violet-100">
                          5. Custom / Together AI / Local GPU (100% Unlimited)
                        </span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCustomImageUrlInput("https://api.together.xyz/v1/images/generations");
                              setCustomImageModelInput("black-forest-labs/FLUX.1-schnell-Free");
                            }}
                            className="rounded border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-200 hover:bg-violet-500/25"
                          >
                            Preset Together Free
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomImageUrlInput("http://127.0.0.1:7860/sdapi/v1/txt2img");
                              setCustomImageModelInput("local-sd");
                            }}
                            className="rounded border border-cyan-400/35 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-medium text-cyan-200 hover:bg-cyan-500/25"
                          >
                            Preset Local GPU (A1111/Forge)
                          </button>
                        </div>
                      </div>
                      <input
                        id="settings-custom-img-url"
                        type="text"
                        autoComplete="off"
                        value={customImageUrlInput}
                        onChange={(e) => setCustomImageUrlInput(e.target.value)}
                        placeholder="https://api.together.xyz/v1/images/generations atau http://127.0.0.1:7860/sdapi/v1/txt2img"
                        className="w-full rounded-lg border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                      />
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input
                          id="settings-custom-img-model"
                          type="text"
                          autoComplete="off"
                          value={customImageModelInput}
                          onChange={(e) => setCustomImageModelInput(e.target.value)}
                          placeholder="Model (mis. black-forest-labs/FLUX.1-schnell-Free)"
                          className="w-full rounded-lg border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                        />
                        <input
                          id="settings-custom-img-key"
                          type="password"
                          autoComplete="off"
                          value={customImageKeyInput}
                          onChange={(e) => setCustomImageKeyInput(e.target.value)}
                          placeholder="API Key (kosongkan untuk Local GPU, pisah koma utk multi-key)"
                          className="w-full rounded-lg border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          className="rounded-lg bg-violet-500 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-400"
                        >
                          Simpan Custom / Local GPU
                        </button>
                        <button
                          type="button"
                          disabled={!isCustomImageActive}
                          onClick={() => {
                            setCustomAiImageConfig(null);
                            setCustomImageUrlInput("");
                            setCustomImageKeyInput("");
                            setAiImageKeyFeedback("Endpoint Custom / Local GPU dihapus.");
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          Hapus
                        </button>
                      </div>
                    </form>
                  </div>

                  {aiImageKeyFeedback && (
                    <p
                      role="status"
                      className="mt-3 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
                    >
                      {aiImageKeyFeedback}
                    </p>
                  )}
                </section>
                  </>
                )}

                {settingsTab === "voice" && (
                <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-5 lg:col-span-2">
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
                )}

                {settingsTab === "system" && (
                <section className="space-y-4 rounded-xl border border-white/[0.07] bg-[#0c1220] p-5 lg:col-span-2">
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
                )}
              </div>
            </div>
          )}

          {activeView === "studio" && (
            <>
              {/* Alur Produksi 4 Langkah Interaktif (Mudah Dipahami) */}
              <StudioWorkflowBar
                steps={workflowSteps}
                activeProjectTopic={activeProjectRecord?.brief.topic}
                onSelectStep={handleSelectWorkflowStep}
                onOpenGuide={() => setQuickGuideOpen(true)}
              />

              {/* Banner Aksi Cepat ACC CEO saat ada tugas menunggu persetujuan */}
              {waitingApprovalTaskGlobal && (
                <section
                  role="region"
                  aria-label="Tugas menunggu persetujuan CEO"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/50 bg-gradient-to-r from-amber-500/15 via-violet-500/10 to-[#13182B] px-4 py-3 shadow-lg"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/45 bg-amber-500/20 text-amber-200">
                      <AlertTriangle size={16} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-amber-100">
                        {waitingReviewCount} Tugas Menunggu Persetujuan CEO (Gate 1)
                      </p>
                      <p className="truncate text-[11px] text-slate-300">
                        {ROLE_LABELS[waitingApprovalTaskGlobal.role]}:{" "}
                        {waitingApprovalTaskGlobal.currentStep ??
                          waitingApprovalTaskGlobal.title}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        openRoleDrawer(
                          waitingApprovalTaskGlobal.role,
                          waitingApprovalTaskGlobal.id,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />
                      Tinjau &amp; Setujui Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openEditorForProject(
                          waitingApprovalTaskGlobal.projectId,
                          false,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0B0E1A] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/45 hover:text-white"
                    >
                      <Film size={13} aria-hidden="true" />
                      Sunting di Editor
                    </button>
                  </div>
                </section>
              )}

              {/* Mobile Tab Switcher (hanya tampil saat Monitor Tim dibuka agar layar mobile bersih) */}
              {showTeamMonitor && (
              <div
                role="tablist"
                aria-label="Navigasi panel dashboard"
                className="grid grid-cols-4 gap-1.5 rounded-xl border border-[#252D54] bg-[#13182B] p-1.5 xl:hidden"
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
                          ? "border border-violet-400/40 bg-violet-500/20 text-violet-100"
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
              )}

              {/* ================================================================
                  WORKSPACE PRODUKSI FOKUS (TANPA DISTRAKSI — MONITOR TIM OPSIONAL)
              ================================================================ */}
              <div
                className={`grid grid-cols-1 items-start gap-4 ${
                  showTeamMonitor ? "xl:grid-cols-12" : ""
                }`}
              >
                {/* ZONE 2B & ZONE 3: CENTER COLUMN */}
                <div
                  className={`flex flex-col gap-4 ${
                    showTeamMonitor ? "xl:col-span-8" : "w-full"
                  }`}
                >
                  <ScriptGenerationErrorBanner
                    tasks={snapshot.tasks}
                    orchestrator={orchestrator}
                    stepDelayMs={stepDelayMs}
                    onOpenSettings={() => setActiveView("settings")}
                    onRegenerated={(projectId) => setLatestProjectId(projectId)}
                  />

                  {/* STUDIO UTAMA: BUAT VIDEO YOUTUBE & SHORTS (PALING ATAS) */}
                  <div id="panel-production">
                    <CeoCommandCenter
                      store={store}
                      orchestrator={orchestrator}
                      stepDelayMs={stepDelayMs}
                      activeProjectId={latestProjectId}
                      onProjectStarted={(projectId, meta) => {
                        setLatestProjectId(projectId);
                        if (meta?.autoPilotRender) {
                          setPendingAutoProduceProjectId(projectId);
                        }
                      }}
                      onOpenEditor={openEditorForProject}
                      onOpenSettings={() => openSettingsTab("ai")}
                      onOpenAutoPilotSettings={() => setActiveView("autopilot24h")}
                    />
                  </div>

                  {/* SHORTCUT CEPAT KE 3 FITUR INTI + TOGGLE MONITOR TIM OPSIONAL */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#252D54] bg-[#13182B] px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveView("autopilot24h")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/45 bg-violet-500/20 px-3 py-1.5 text-xs font-bold text-violet-100 hover:bg-violet-500/30"
                      >
                        <Rocket size={13} />
                        Auto-Pilot 24 Jam
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveView("thumbnail")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/25"
                      >
                        <ImageIcon size={13} />
                        Thumbnail SEO
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveView("autopublish")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/25"
                      >
                        <Send size={13} />
                        Auto-Publish
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveView("production")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0B0E1A] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-white/25 hover:text-white"
                      >
                        <Clapperboard size={13} />
                        Semua Proyek ({tasksByProject.size})
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowTeamMonitor((prev) => !prev);
                        if (!showTeamMonitor) {
                          setShowVirtualOffice(true);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0E1A] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200"
                    >
                      <UsersRound size={12} />
                      <span>
                        {showTeamMonitor
                          ? "Sembunyikan Monitor & Gedung 3D"
                          : "Buka Monitor Tim & Gedung 3D"}
                      </span>
                    </button>
                  </div>

                  {/* KPI & KANTOR VIRTUAL 3D HANYA TAMPIL SAAT USER MEMBUKA MONITOR TIM */}
                  {showTeamMonitor && (
                  <>
                  {/* 5-CARD KPI STRIP (REAL TASKSTORE METRICS) */}
                  <section
                    aria-label="Ringkasan KPI operasional"
                    className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
                  >
                    <article className="flex items-center gap-2.5 rounded-2xl border border-[#252D54] bg-[#13182B] p-3 shadow-lg">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-violet-500/40 bg-violet-600/25 text-violet-300">
                        <Play size={15} className="fill-violet-300" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[11px] text-slate-400">
                          Total Project
                        </p>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-lg font-extrabold tabular-nums text-white">
                            {tasksByProject.size}
                          </span>
                          <span className="font-mono text-[10px] text-emerald-400">
                            Live
                          </span>
                        </div>
                      </div>
                    </article>

                    <article className="flex items-center gap-2.5 rounded-2xl border border-[#252D54] bg-[#13182B] p-3 shadow-lg">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/20 text-emerald-300">
                        <CheckCircle2 size={16} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[11px] text-slate-400">
                          Video Selesai
                        </p>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-lg font-extrabold tabular-nums text-white">
                            {completedProjectCount}
                          </span>
                          <span className="font-mono text-[10px] text-emerald-400">
                            QC OK
                          </span>
                        </div>
                      </div>
                    </article>

                    <article className="flex items-center gap-2.5 rounded-2xl border border-[#252D54] bg-[#13182B] p-3 shadow-lg">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/20 text-sky-300">
                        <Clock3 size={16} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[11px] text-slate-400">
                          Dalam Proses
                        </p>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-lg font-extrabold tabular-nums text-white">
                            {activeProjectCount}
                          </span>
                          <span className="font-mono text-[10px] text-sky-400">
                            {runningRolesCount} aktif
                          </span>
                        </div>
                      </div>
                    </article>

                    <button
                      type="button"
                      onClick={() => {
                        if (waitingApprovalTaskGlobal) {
                          openRoleDrawer(
                            waitingApprovalTaskGlobal.role,
                            waitingApprovalTaskGlobal.id,
                          );
                        } else {
                          setActiveView("production");
                        }
                      }}
                      className="flex items-center gap-2.5 rounded-2xl border border-amber-500/45 bg-[#13182B] p-3 text-left shadow-lg transition hover:bg-[#192038]"
                    >
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/20 text-amber-300">
                        <AlertTriangle size={16} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[11px] text-amber-200">
                          Perlu Perhatian
                        </p>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-lg font-extrabold tabular-nums text-white">
                            {waitingReviewCount + attentionRolesCount}
                          </span>
                          {waitingReviewCount > 0 && (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
                              ACC CEO
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    <article className="col-span-2 flex flex-col justify-between rounded-2xl border border-[#252D54] bg-[#13182B] p-3 shadow-lg sm:col-span-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">Skor QC</span>
                        <span className="font-mono font-bold tabular-nums text-emerald-400">
                          {formatQcPercent(passedQcChecks, totalQcChecks)}
                        </span>
                      </div>
                      <div className="mt-2 flex h-6 items-end justify-between gap-1">
                        {[
                          { label: "P", pct: Math.min(100, Math.max(18, tasksByProject.size * 22)) },
                          { label: "S", pct: Math.min(100, Math.max(15, completedProjectCount * 28)) },
                          { label: "A", pct: Math.min(100, Math.max(20, runningRolesCount * 30)) },
                          { label: "Q", pct: totalQcChecks > 0 ? Math.round((passedQcChecks / totalQcChecks) * 100) : 25 },
                          { label: "E", pct: Math.min(100, Math.max(22, eventsSnapshot.length * 4)) },
                        ].map((bar) => (
                          <div
                            key={bar.label}
                            className="flex h-full flex-1 items-end overflow-hidden rounded-sm bg-[#0B0E1A]"
                          >
                            <div
                              className="w-full rounded-sm bg-gradient-to-t from-violet-600 to-cyan-400 transition-all duration-500"
                              style={{ height: `${bar.pct}%` }}
                            />
                          </div>
                        ))}
                      </div>
                    </article>
                  </section>

                  {/* KANTOR VIRTUAL TIM AI (DAPAT DIBUKA/TUTUP AGAR BERANDA RINGKAS) */}
                  <div className="rounded-2xl border border-[#252D54] bg-[#13182B]">
                    <button
                      type="button"
                      onClick={() => setShowVirtualOffice((prev) => !prev)}
                      className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition hover:bg-white/[0.02]"
                    >
                      <span className="flex items-center gap-2 text-xs font-bold text-white">
                        <UsersRound size={15} className="text-violet-400" aria-hidden="true" />
                        Kantor Virtual Tim AI ({runningRolesCount} aktif · {roleSummaries.length} divisi)
                      </span>
                      <span className="rounded-lg border border-white/10 bg-[#0B0E1A] px-2.5 py-1 text-[10.5px] font-semibold text-cyan-300">
                        {showVirtualOffice ? "Sembunyikan Kantor" : "Tampilkan Kantor"}
                      </span>
                    </button>

                    {(showVirtualOffice || activeMobileTab === "office") && (
                      <div className="space-y-3 border-t border-[#252D54] p-3">
                        {/* ISOMETRIC 2.5D/3D VIRTUAL OFFICE CANVAS */}
                        <section
                          id="panel-office"
                          aria-labelledby="office-title"
                          className="overflow-hidden rounded-xl border border-[#252D54] bg-[#0F1426]"
                        >
                          <PixelOfficeScene
                            tasks={snapshot.tasks}
                            roleSummaries={roleSummaries}
                            selectedRole={selectedRole}
                            activePresetId={activePresetId}
                            reducedMotion={reducedMotion}
                            isPageVisible={isPageVisible}
                            onToggleReducedMotion={() =>
                              setUserReducedMotion(!reducedMotion)
                            }
                            onSelectRole={(role, taskId) => openRoleDrawer(role, taskId)}
                          />
                        </section>

                        {/* WORKSTATION INSPECTOR SUMMARY BAR */}
                        <section className="flex flex-col justify-between gap-3 rounded-xl border border-[#252D54] bg-[#0B0E1A] p-3 lg:flex-row lg:items-center">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-violet-400/40 bg-[#0B0E1A] text-cyan-300">
                        <UsersRound size={17} />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-white">
                            {ROLE_LABELS[inspectedRole]}
                          </span>
                          <span className="rounded border border-violet-400/40 bg-violet-500/20 px-2 py-0.5 font-mono text-[10px] text-violet-200">
                            {inspectedSkillProfile.specialtyTitle}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              openRoleDrawer(
                                inspectedRole,
                                inspectedRoleSummary?.activeTaskId,
                              )
                            }
                            className="text-[10.5px] font-semibold text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
                          >
                            Buka Detail &amp; SOP
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-300">
                          <span className="font-semibold text-violet-300">
                            SOP Aktif:
                          </span>{" "}
                          {inspectedSkillProfile.qualityBenchmarks[0] ??
                            inspectedSkillProfile.summary}
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {inspectedSkillProfile.coreSkills
                            .slice(0, 3)
                            .map((skill) => (
                              <span
                                key={skill.name}
                                className="rounded border border-[#283160] bg-[#0B0E1A] px-2 py-0.5 font-mono text-[10px] text-slate-300"
                              >
                                {skill.zeroCostTool}
                              </span>
                            ))}
                        </div>
                      </div>
                    </div>

                    <div className="w-full shrink-0 rounded-xl border border-[#252D54] bg-[#0B0E1A] p-2.5 lg:max-w-[290px]">
                      <div className="flex items-center justify-between gap-2 text-[10.5px]">
                        <span className="flex items-center gap-1.5 font-semibold text-cyan-300">
                          <FileCode2 size={12} aria-hidden="true" />
                          <span>Status Workstation</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowInspectorJson((prev) => !prev)}
                          className="rounded border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[9.5px] text-slate-300 transition hover:border-cyan-400/40 hover:text-white"
                        >
                          {showInspectorJson ? "Ringkas" : "Lihat JSON"}
                        </button>
                      </div>
                      {showInspectorJson ? (
                        <pre className="mt-1.5 overflow-x-auto font-mono text-[10px] leading-tight text-emerald-300">
                          {JSON.stringify(
                            {
                              role: inspectedRole,
                              status: inspectedRoleSummary?.status ?? "idle",
                              task:
                                inspectedActiveTask?.currentStep ??
                                inspectedActiveTask?.title ??
                                "Siaga",
                              llm_engine: llmStatus.resolvedLabel,
                              ref_cut_sec:
                                refState.activeReferenceDna.avgCutDurationSec,
                            },
                            null,
                            2,
                          )}
                        </pre>
                      ) : (
                        <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1.5 text-[10.5px]">
                          <div>
                            <dt className="text-slate-500">Status</dt>
                            <dd className="font-semibold text-emerald-300">
                              {
                                AGGREGATE_STATUS_META[
                                  inspectedRoleSummary?.status ?? "idle"
                                ].label
                              }
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Gaya Aktif</dt>
                            <dd className="truncate font-semibold text-violet-200">
                              {activeStyleMeta.shortLabel}
                            </dd>
                          </div>
                          <div className="col-span-2">
                            <dt className="text-slate-500">Aktivitas Terkini</dt>
                            <dd className="truncate text-slate-200">
                              {inspectedActiveTask?.currentStep ??
                                inspectedActiveTask?.title ??
                                "Siaga — siap menerima brief"}
                            </dd>
                          </div>
                        </dl>
                      )}
                    </div>
                        </section>
                      </div>
                    )}
                  </div>
                  </>
                  )}
                </div>

                {/* ================================================================
                    ZONE 4: RIGHT SIDEBAR (WORKFORCE MONITOR + ACTIVITY — OPSIONAL)
                ================================================================ */}
                {showTeamMonitor && (
                <aside className="flex flex-col gap-4 xl:col-span-4">
                  {/* 4A. AI WORKFORCE MONITOR */}
                  <section
                    id="panel-workforce"
                    aria-labelledby="workforce-title"
                    className={`flex-col rounded-2xl border border-[#252D54] bg-[#13182B] shadow-xl ${
                      activeMobileTab === "workforce"
                        ? "flex"
                        : "hidden xl:flex"
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-[#252D54] px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Activity size={16} className="text-cyan-400" />
                        <h2
                          id="workforce-title"
                          className="text-sm font-bold text-white"
                        >
                          AI Workforce Monitor ({roleSummaries.length})
                        </h2>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                        <span
                          className={`size-2 rounded-full bg-emerald-400 ${
                            animationsActive ? "animate-ping" : ""
                          }`}
                        />
                        Live
                      </span>
                    </div>

                    {/* 2x2 Status Grid matching Reference */}
                    <div className="grid grid-cols-2 gap-2 border-b border-[#1E2547] p-3">
                      <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-[#0B0E1A] p-2">
                        <div className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
                          <UsersRound size={13} />
                        </div>
                        <div>
                          <div className="text-sm font-extrabold leading-none tabular-nums text-white">
                            {runningRolesCount}
                          </div>
                          <div className="mt-0.5 text-[10px] text-emerald-300">
                            Bekerja
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 rounded-xl border border-sky-500/30 bg-[#0B0E1A] p-2">
                        <div className="flex size-7 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300">
                          <Pause size={13} />
                        </div>
                        <div>
                          <div className="text-sm font-extrabold leading-none tabular-nums text-white">
                            {idleRolesCount}
                          </div>
                          <div className="mt-0.5 text-[10px] text-sky-300">
                            Standby
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (waitingApprovalTaskGlobal) {
                            openRoleDrawer(
                              waitingApprovalTaskGlobal.role,
                              waitingApprovalTaskGlobal.id,
                            );
                          }
                        }}
                        className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-[#0B0E1A] p-2 text-left transition hover:bg-[#192038]"
                      >
                        <div className="flex size-7 items-center justify-center rounded-lg bg-rose-500/20 text-rose-300">
                          <AlertTriangle size={13} />
                        </div>
                        <div>
                          <div className="text-sm font-extrabold leading-none tabular-nums text-white">
                            {waitingReviewCount}
                          </div>
                          <div className="mt-0.5 text-[10px] text-rose-300">
                            Approval CEO
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 rounded-xl border border-violet-500/35 bg-[#0B0E1A] p-2">
                        <div className="flex size-7 items-center justify-center rounded-lg bg-violet-500/20 text-violet-300">
                          <CheckCircle2 size={13} />
                        </div>
                        <div>
                          <div className="text-sm font-extrabold leading-none tabular-nums text-white">
                            {completedRolesCount}
                          </div>
                          <div className="mt-0.5 text-[10px] text-violet-300">
                            Selesai
                          </div>
                        </div>
                      </div>
                    </div>

                    <div
                      role="group"
                      aria-label="Filter status karyawan AI"
                      className="flex flex-wrap gap-1 border-b border-[#1E2547] px-3 py-2"
                    >
                      {WORKFORCE_FILTERS.map((filter) => {
                        const selected = workforceFilter === filter.value;
                        return (
                          <button
                            key={filter.value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setWorkforceFilter(filter.value)}
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                              selected
                                ? "border-violet-400/50 bg-violet-500/20 text-violet-100"
                                : "border-[#252D54] bg-[#0B0E1A] text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            {filter.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="office-scrollbar max-h-[250px] space-y-1.5 overflow-y-auto p-3">
                      {filteredRoleSummaries.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[#252D54] px-3 py-5 text-center">
                          <p className="text-xs font-medium text-slate-300">
                            Tidak ada karyawan dengan status ini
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
                          const isSelected = inspectedRole === summary.role;
                          const skillMeta = EMPLOYEE_SKILL_PROFILES[summary.role];

                          return (
                            <button
                              key={summary.role}
                              type="button"
                              onClick={() => {
                                setInspectedRole(summary.role);
                                openRoleDrawer(
                                  summary.role,
                                  summary.activeTaskId,
                                );
                              }}
                              className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                                isSelected
                                  ? "border-violet-400/70 bg-[#1A213E]"
                                  : "border-[#22294D] bg-[#0B0E1A] hover:bg-[#161C36]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-xs font-bold text-white">
                                  {ROLE_LABELS[summary.role]}
                                </span>
                                <span
                                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-medium ${meta.badgeClass}`}
                                >
                                  {renderAggregateStatusIcon(
                                    summary.status,
                                    animationsActive,
                                  )}
                                  {meta.label}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-[10px] text-cyan-300/80">
                                {skillMeta.specialtyTitle}
                              </p>
                              <p className="mt-0.5 truncate text-[10.5px] text-slate-400">
                                {stepLabel}
                              </p>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </section>

                  {/* 4B. LIVE ACTIVITY FEED */}
                  <div
                    id="panel-activity"
                    className={
                      activeMobileTab === "activity"
                        ? "block"
                        : "hidden xl:block"
                    }
                  >
                    <ActivityFeed
                      eventLog={eventLog}
                      store={store}
                      onSelectRole={(role, taskId) =>
                        openRoleDrawer(role, taskId)
                      }
                    />
                  </div>

                  {/* 4C. LIVE OUTPUT & QUICK ACTIONS CARD (MATCHING REFERENCE) */}
                  <section className="space-y-3 rounded-2xl border border-violet-500/45 bg-[#13182B] p-4 shadow-[0_0_25px_rgba(124,58,237,0.2)]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`size-2 rounded-full bg-emerald-400 ${
                            animationsActive ? "animate-ping" : ""
                          }`}
                        />
                        <h3 className="text-xs font-bold text-white">
                          Live Output &amp; Aksi Cepat CEO
                        </h3>
                      </div>
                      <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 font-mono text-[9.5px] text-violet-200">
                        {refState.aspectRatio}
                      </span>
                    </div>

                    {activeProjectRecord ? (
                      <div className="space-y-2.5">
                        <div className="rounded-xl border border-[#252D54] bg-[#0B0E1A] p-3">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-mono text-[10px] text-slate-400">
                              {activeProjectRecord.projectId}
                            </span>
                            <span className="rounded border border-cyan-400/35 bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[9px] text-cyan-200">
                              {activeProjectRecord.artifacts.script?.modelUsed ??
                                activeProjectRecord.artifacts.script?.mode ??
                                "Proses"}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs font-bold text-white">
                            {activeProjectRecord.brief.topic}
                          </p>
                          <p className="mt-1 text-[10.5px] text-slate-400">
                            {activeProjectRecord.artifacts.script
                              ? `${activeProjectRecord.artifacts.script.scenes.length} scene · ${activeProjectRecord.artifacts.script.totalDurationSeconds}d · ${activeProjectRecord.artifacts.qcReport?.passed ? "QC Lolos" : activeProjectRecord.artifacts.script.approved ? "Disetujui CEO" : "Menunggu ACC"}`
                              : "Sedang menyusun draf naskah..."}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <button
                            type="button"
                            disabled={!activeProjectRecord.artifacts.script}
                            onClick={() =>
                              openEditorForProject(
                                activeProjectRecord.projectId,
                                true,
                              )
                            }
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-3 py-2 text-[11px] font-extrabold text-slate-950 shadow-lg transition hover:from-emerald-400 hover:to-cyan-400 disabled:opacity-40"
                          >
                            <Zap size={13} />
                            Auto-Render .webm
                          </button>

                          <button
                            type="button"
                            disabled={!activeProjectRecord.artifacts.script}
                            onClick={() =>
                              openEditorForProject(
                                activeProjectRecord.projectId,
                                false,
                              )
                            }
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-violet-400/45 bg-violet-500/15 px-3 py-2 text-[11px] font-bold text-violet-100 transition hover:bg-violet-500/25 disabled:opacity-40"
                          >
                            <Film size={13} />
                            Buka Editor &amp; Preview
                          </button>

                          <button
                            type="button"
                            disabled={!activeProjectRecord.artifacts.script}
                            onClick={() =>
                              openThumbnailForProject(
                                activeProjectRecord.projectId,
                              )
                            }
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/10 px-3 py-2 text-[11px] font-semibold text-fuchsia-100 transition hover:bg-fuchsia-500/20 disabled:opacity-40"
                          >
                            <ImageIcon size={13} />
                            Thumbnail Lab
                          </button>

                          <button
                            type="button"
                            disabled={!activeProjectRecord.artifacts.script}
                            onClick={() =>
                              openAssetsForProject(
                                activeProjectRecord.projectId,
                              )
                            }
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#0B0E1A] px-3 py-2 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
                          >
                            <FolderOpen size={13} />
                            Aset &amp; Ekspor
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            openAutoPublishForProject(
                              activeProjectRecord.projectId,
                            )
                          }
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-[#0B0E1A] px-3 py-2 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-500/15"
                        >
                          <Share2 size={13} />
                          Atur Auto-Publish &amp; Jadwal Sosmed (WIB)
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-[#252D54] bg-[#0B0E1A] p-4 text-center">
                        <p className="text-xs font-semibold text-slate-200">
                          Belum ada output proyek aktif
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Masukkan topik di CEO Command Center atau klik salah satu Quick Prompt untuk memulai Auto-Pilot.
                        </p>
                      </div>
                    )}
                  </section>
                </aside>
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {/* Navigasi Bawah Khusus Mobile (Nyaman Dipakai Satu Tangan) */}
      <nav
        aria-label="Navigasi cepat mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#252D54] bg-[#0B0E1A]/95 px-2 py-1.5 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
          {[
            { id: "studio" as const, label: "Buat", icon: Sparkles },
            {
              id: "production" as const,
              label: "Proyek",
              icon: Clapperboard,
              badge: waitingReviewCount > 0 ? waitingReviewCount : tasksByProject.size,
            },
            { id: "editor" as const, label: "Editor", icon: Film },
            { id: "assets" as const, label: "Aset", icon: FolderOpen },
            { id: "settings" as const, label: "Setelan", icon: Settings },
          ].map(({ id, label, icon: Icon, badge }) => {
            const isActive = activeView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                aria-current={isActive ? "page" : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
                  isActive
                    ? "bg-violet-500/20 text-violet-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{label}</span>
                {typeof badge === "number" && badge > 0 && (
                  <span className="absolute right-2 top-1 rounded-full bg-violet-500 px-1.5 py-0.2 font-mono text-[8.5px] font-bold text-white">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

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

      <StudioCommandPaletteModal
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        actions={commandPaletteActions}
      />

      <StudioQuickGuideModal
        open={quickGuideOpen}
        onClose={() => setQuickGuideOpen(false)}
        aiLabel={llmStatus.resolvedLabel}
        isAiActive={isAiActive}
        isBrollActive={isBrollApiActive}
        aspectRatio={refState.aspectRatio}
        productionMode={refState.productionMode}
        onOpenSettings={() => openSettingsTab("ai")}
        onInspectRole={(role) => openRoleDrawer(role)}
      />
    </div>
  );
}

export default OfficeDashboard;
