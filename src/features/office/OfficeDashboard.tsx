import {
  Suspense,
  lazy,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clapperboard,
  Clock3,
  Command,
  Film,
  FolderOpen,
  HelpCircle,
  Image as ImageIcon,
  LayoutDashboard,
  Loader2,
  Monitor,
  Play,
  Rocket,
  Search,
  Send,
  Settings,
  Share2,
  Smartphone,
  Sparkles,
  UsersRound,
  Wifi,
  Zap,
} from "lucide-react";
import type { EmployeeRole, WorkTask } from "../../agents/agent-types.ts";
import {
  getAiImageStylePreset,
  getPreferredAiImageStyle,
  sceneAiImageCacheStore,
  subscribePreferredAiImageStyle,
} from "../../agents/ai-image-client.ts";
import {
  autopilot24hStore,
  executeAutopilot24hCycle,
} from "../../agents/autopilot-24h-engine.ts";
import {
  getAutoPilotDefaultsSnapshot,
  getRawAssetSourceLabel,
  subscribeAutoPilotDefaults,
} from "../../agents/autopilot-defaults.ts";
import {
  sceneAudioCacheStore,
} from "../../agents/elevenlabs-client.ts";
import { EMPLOYEE_SKILL_PROFILES } from "../../agents/employee-skills.ts";
import {
  hasGeminiApiKey,
  subscribeGeminiApiKey,
} from "../../agents/gemini-client.ts";
import { aiImageCacheStore } from "../../agents/gemini-image-client.ts";
import { geminiTtsAudioCacheStore } from "../../agents/gemini-tts-client.ts";
import {
  getMultiLlmStatusSnapshot,
  subscribeMultiLlmConfig,
} from "../../agents/multi-llm-client.ts";
import { neuralAudioCacheStore } from "../../agents/neural-tts-client.ts";
import {
  hasPexelsApiKey,
  subscribePexelsApiKey,
} from "../../agents/pexels-client.ts";
import {
  hasPixabayApiKey,
  subscribePixabayApiKey,
} from "../../agents/pixabay-client.ts";
import { studioReferenceStore } from "../../agents/reference-style-dna.ts";
import { resetStudioState } from "../../agents/studio-persistence.ts";
import { TaskEventLog, taskEventLog } from "../../agents/task-event-log.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
  validateProductionBrief,
} from "../../agents/task-orchestrator.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import { humanVoiceAudioStore } from "../../agents/voice-engine-store.ts";
import {
  getPreferredBgmPreset,
  getPreferredSlangStyle,
  subscribePreferredBgmPreset,
  subscribePreferredSlangStyle,
} from "../../agents/voice-style-presets.ts";
import ActivityFeed from "./ActivityFeed.tsx";
import CeoCommandCenter from "./CeoCommandCenter.tsx";
import EmployeeDetailDrawer from "./EmployeeDetailDrawer.tsx";
import { ScriptGenerationErrorBanner } from "./ScriptGenerationErrorBanner.tsx";
import { sessionVideoStore } from "./session-video-store.ts";
import {
  StudioCommandPaletteModal,
  StudioQuickGuideModal,
  StudioWorkflowBar,
  type CommandPaletteAction,
} from "./StudioQuickHub.tsx";
import type { SettingsTabId } from "./StudioSettingsView.tsx";
import {
  deriveStudioWorkflowSteps,
  type StudioStepId,
} from "./studio-workflow.ts";
import { AGGREGATE_STATUS_META, ROLE_LABELS } from "./office-meta.ts";
import WorkforceMonitorPanel from "./WorkforceMonitorPanel.tsx";

// Lazy-load modul berat agar bundle awal ringan dan perpindahan halaman cepat
const AssetLibrary = lazy(() => import("./AssetLibrary.tsx"));
const Autopilot24hPanel = lazy(() => import("./Autopilot24hPanel.tsx"));
const AutoPublishHub = lazy(() => import("./AutoPublishHub.tsx"));
const PixelOfficeScene = lazy(() => import("./PixelOfficeScene.tsx"));
const ProductionOverview = lazy(() => import("./ProductionOverview.tsx"));
const StoryboardEditor = lazy(() => import("./StoryboardEditor.tsx"));
const StudioSettingsView = lazy(() => import("./StudioSettingsView.tsx"));
const ThumbnailLab = lazy(() => import("./ThumbnailLab.tsx"));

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
  | "thumbnail"
  | "autopilot24h"
  | "autopublish"
  | "office"
  | "assets"
  | "settings";

type NavGroup = "PRODUKSI" | "OTOMASI & TIM" | "SISTEM";

const WORKSPACE_NAVIGATION: readonly {
  id: Exclude<WorkspaceView, "assets">;
  group: NavGroup;
  label: string;
  breadcrumb: string;
  subtitle: string;
  icon: LucideIcon;
}[] = [
  {
    id: "studio",
    group: "PRODUKSI",
    label: "Buat Video",
    breadcrumb: "Buat Video",
    subtitle: "Tulis topik, pilih format 16:9 / 9:16 & gaya visual AI",
    icon: LayoutDashboard,
  },
  {
    id: "production",
    group: "PRODUKSI",
    label: "Proyek Saya",
    breadcrumb: "Daftar Proyek",
    subtitle: "Pantau antrean produksi, ACC naskah & buka aset ekspor",
    icon: Clapperboard,
  },
  {
    id: "editor",
    group: "PRODUKSI",
    label: "Editor Video",
    breadcrumb: "Editor Video",
    subtitle: "Preview, suara TTS, panel gambar AI & render .webm",
    icon: Film,
  },
  {
    id: "thumbnail",
    group: "PRODUKSI",
    label: "Thumbnail SEO",
    breadcrumb: "Thumbnail SEO",
    subtitle: "3 variasi A/B/C kontras tinggi & skor SEO 0–100",
    icon: ImageIcon,
  },
  {
    id: "autopilot24h",
    group: "OTOMASI & TIM",
    label: "Auto-Pilot 24J",
    breadcrumb: "Auto-Pilot 24 Jam",
    subtitle: "Produksi konten & antrean publish otomatis 24/7",
    icon: Rocket,
  },
  {
    id: "autopublish",
    group: "OTOMASI & TIM",
    label: "Auto-Publish",
    breadcrumb: "Auto-Publish Sosmed",
    subtitle: "Jadwal WIB, ON/OFF platform & caption SEO",
    icon: Send,
  },
  {
    id: "office",
    group: "OTOMASI & TIM",
    label: "Kantor & Tim AI",
    breadcrumb: "Kantor Virtual 3D",
    subtitle: "Pantau aktivitas 11 divisi AI & obrolan coaching CEO",
    icon: UsersRound,
  },
  {
    id: "settings",
    group: "SISTEM",
    label: "Pengaturan",
    breadcrumb: "Pengaturan",
    subtitle: "API Key AI, Gambar, Suara, Auto-Pilot & Data Lokal",
    icon: Settings,
  },
];

const NAV_GROUPS: readonly NavGroup[] = [
  "PRODUKSI",
  "OTOMASI & TIM",
  "SISTEM",
];

function getInitialPrefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function formatQcPercent(passedChecks: number, totalChecks: number): string {
  if (totalChecks <= 0) return "--";
  return `${Math.round((passedChecks / totalChecks) * 100)}%`;
}

function ViewFallback({ label }: { label: string }) {
  return (
    <div className="flex min-h-[260px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-[#252D54] bg-[#13182B] p-8 text-center">
      <Loader2 size={22} className="animate-spin text-violet-400" aria-hidden="true" />
      <p className="text-xs font-medium text-slate-300">Memuat {label}...</p>
    </div>
  );
}

function OfficeDashboard({
  store = taskStore,
  orchestrator = taskOrchestrator,
  eventLog = taskEventLog,
  stepDelayMs,
}: OfficeDashboardProps) {
  const [activeView, setActiveView] = useState<WorkspaceView>("studio");
  const [focusedEditorProjectId, setFocusedEditorProjectId] = useState<string | null>(
    null,
  );
  const [focusedAssetProjectId, setFocusedAssetProjectId] = useState<string | null>(
    null,
  );
  const [focusedAutoPublishProjectId, setFocusedAutoPublishProjectId] = useState<
    string | null
  >(null);
  const [latestProjectId, setLatestProjectId] = useState<string | null>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>("ai");
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [quickGuideOpen, setQuickGuideOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<EmployeeRole | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [pendingAutoProduceProjectId, setPendingAutoProduceProjectId] = useState<
    string | null
  >(null);
  const [editorAutoRunFlag, setEditorAutoRunFlag] = useState(false);

  const [systemReducedMotion, setSystemReducedMotion] = useState<boolean>(() =>
    getInitialPrefersReducedMotion(),
  );
  const [userReducedMotion, setUserReducedMotion] = useState<boolean | null>(null);
  const [isPageVisible, setIsPageVisible] = useState<boolean>(() =>
    typeof document === "undefined"
      ? true
      : document.visibilityState !== "hidden",
  );

  const reducedMotion = userReducedMotion ?? systemReducedMotion;
  const animationsActive = !reducedMotion && isPageVisible;

  // Store subscriptions
  const isGeminiKeyActive = useSyncExternalStore(
    (cb) => subscribeGeminiApiKey(cb),
    () => hasGeminiApiKey(),
    () => false,
  );
  const llmStatus = useSyncExternalStore(
    (cb) => subscribeMultiLlmConfig(cb),
    () => getMultiLlmStatusSnapshot(),
    () => getMultiLlmStatusSnapshot(),
  );
  const refState = useSyncExternalStore(
    (cb) => studioReferenceStore.subscribe(cb),
    () => studioReferenceStore.getSnapshot(),
    () => studioReferenceStore.getSnapshot(),
  );
  const isPixabayActive = useSyncExternalStore(
    (cb) => subscribePixabayApiKey(cb),
    () => hasPixabayApiKey(),
    () => false,
  );
  const isPexelsActive = useSyncExternalStore(
    (cb) => subscribePexelsApiKey(cb),
    () => hasPexelsApiKey(),
    () => false,
  );
  const autoPilotDefaults = useSyncExternalStore(
    (cb) => subscribeAutoPilotDefaults(cb),
    () => getAutoPilotDefaultsSnapshot(),
    () => getAutoPilotDefaultsSnapshot(),
  );
  const autopilot24hSnap = useSyncExternalStore(
    (cb) => autopilot24hStore.subscribe(cb),
    () => autopilot24hStore.getSnapshot(),
    () => autopilot24hStore.getSnapshot(),
  );
  const preferredAiStyleId = useSyncExternalStore(
    (cb) => subscribePreferredAiImageStyle(cb),
    () => getPreferredAiImageStyle(),
    () => getPreferredAiImageStyle(),
  );
  const preferredSlangStyleId = useSyncExternalStore(
    (cb) => subscribePreferredSlangStyle(cb),
    () => getPreferredSlangStyle(),
    () => getPreferredSlangStyle(),
  );
  const preferredBgmPreset = useSyncExternalStore(
    (cb) => subscribePreferredBgmPreset(cb),
    () => getPreferredBgmPreset(),
    () => getPreferredBgmPreset(),
  );
  const snapshot = useSyncExternalStore(
    (cb) => store.subscribe(cb),
    () => store.getSnapshot(),
    () => store.getSnapshot(),
  );
  const projectsSnapshot = useSyncExternalStore(
    (cb) => orchestrator.subscribe(cb),
    () => orchestrator.getProjectsSnapshot(),
    () => orchestrator.getProjectsSnapshot(),
  );
  const eventsSnapshot = useSyncExternalStore(
    (cb) => eventLog.subscribe(cb),
    () => eventLog.getSnapshot(),
    () => eventLog.getSnapshot(),
  );
  const sessionVideos = useSyncExternalStore(
    (cb) => sessionVideoStore.subscribe(cb),
    () => sessionVideoStore.getSnapshot(),
    () => sessionVideoStore.getSnapshot(),
  );

  const isAiActive = isGeminiKeyActive || llmStatus.isAnyAiReady;
  const isBrollApiActive = isPixabayActive || isPexelsActive;
  const preferredAiStyleMeta = getAiImageStylePreset(preferredAiStyleId);

  // Reduced-motion & page visibility listeners
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (event: MediaQueryListEvent) =>
      setSystemReducedMotion(event.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () =>
      setIsPageVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Global Ctrl+K shortcut
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Global Auto-Pilot 24 Jam background scheduler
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
      if (reachedDailyCap) return;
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

  // Auto-open Editor when Auto-Pilot render project finishes script/QC
  useEffect(() => {
    if (!pendingAutoProduceProjectId) return;
    const projectTasks = snapshot.tasks.filter(
      (task) => task.projectId === pendingAutoProduceProjectId,
    );
    if (projectTasks.length === 0) return;

    const allCompleted = projectTasks.every(
      (task) => task.status === "completed",
    );
    const anyStopped = projectTasks.some(
      (task) => task.status === "failed" || task.status === "cancelled",
    );
    if (!allCompleted && !anyStopped) return;

    const timer = window.setTimeout(() => {
      if (allCompleted) {
        setFocusedEditorProjectId(pendingAutoProduceProjectId);
        setEditorAutoRunFlag(true);
        setActiveView("editor");
      }
      setPendingAutoProduceProjectId(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pendingAutoProduceProjectId, snapshot.tasks]);

  // Derived real metrics from TaskStore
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
      totalQcChecks += qcReport.checks.length;
      passedQcChecks += qcReport.checks.filter((item) => item.passed).length;
    }
  }

  const runningRolesCount = roleSummaries.filter(
    (s) => s.status === "running",
  ).length;
  const waitingReviewCount = snapshot.tasks.filter(
    (task) => task.status === "waiting_user",
  ).length;
  const attentionRolesCount = roleSummaries.filter(
    (s) => s.status === "failed" || s.status === "blocked",
  ).length;
  const waitingApprovalTaskGlobal = snapshot.tasks.find(
    (task) => task.status === "waiting_user",
  );

  // Navigation helpers
  const openRoleDrawer = (role: EmployeeRole, taskId?: string) => {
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
    if (projectId) setFocusedAutoPublishProjectId(projectId);
    setActiveView("autopublish");
  };

  const openSettingsTab = (tab: SettingsTabId = "ai") => {
    setSettingsTab(tab);
    setActiveView("settings");
  };

  const openNewProductionInStudio = () => {
    setActiveView("studio");
    if (typeof document !== "undefined") {
      window.setTimeout(() => {
        document.getElementById("ceo-brief-topic")?.focus();
      }, 60);
    }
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
      aiImageStyle: preferredAiStyleId,
      productionMode:
        defaults.rawAssetSource === "personal" ? "hybrid" : "full_ai",
      aspectRatio: chosenRatio,
      referenceStyleDna: liveRefState.activeReferenceDna,
      slangStyleId: preferredSlangStyleId,
      bgmPreset: preferredBgmPreset,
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

  const handleResetStudio = () => {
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
      icon: nav.id,
      onRun: () => setActiveView(nav.id),
    })),
    {
      id: "nav-assets",
      group: "Navigasi",
      label: "Aset & Ekspor",
      description: "Unduh video .webm, naskah .md/.txt & paket produksi",
      keywords: "aset export download webm naskah",
      badge: "ASET",
      icon: "assets",
      onRun: () => setActiveView("assets"),
    },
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
            label: "Buat Thumbnail SEO Proyek Aktif",
            description: activeProjectRecord.brief.topic,
            keywords: "thumbnail cover ctr a/b",
            icon: "thumbnail" as const,
            onRun: () => openThumbnailForProject(activeProjectRecord.projectId),
          },
          {
            id: "active-autopublish",
            group: "Proyek Aktif" as const,
            label: "Jadwalkan Auto-Publish Proyek Aktif",
            description: activeProjectRecord.brief.topic,
            keywords: "publish caption hashtag jadwal wib",
            badge: "WIB",
            icon: "autopublish" as const,
            onRun: () =>
              openAutoPublishForProject(activeProjectRecord.projectId),
          },
        ]
      : []),
    {
      id: "quick-toggle-ratio",
      group: "Aksi Cepat",
      label: `Ubah Rasio ke ${refState.aspectRatio === "9:16" ? "YouTube 16:9" : "Shorts 9:16"}`,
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
      id: "quick-settings-ai",
      group: "Aksi Cepat",
      label: "Atur API Key AI & Generator Gambar",
      description: `Aktif: ${isAiActive ? llmStatus.resolvedLabel : "Mode DEMO"}`,
      keywords: "api key gemini claude openrouter cloudflare",
      icon: "settings",
      onRun: () => openSettingsTab("ai"),
    },
    {
      id: "quick-settings-autopilot",
      group: "Aksi Cepat",
      label: "Default Produksi Auto-Pilot",
      description: `${getRawAssetSourceLabel(autoPilotDefaults.rawAssetSource)} · ${autoPilotDefaults.aspectRatio}`,
      keywords: "default auto pilot broll tts",
      icon: "render",
      onRun: () => openSettingsTab("autopilot"),
    },
    {
      id: "quick-guide",
      group: "Aksi Cepat",
      label: "Panduan Singkat Studio",
      description: "Lihat alur 4 langkah & status kesiapan sistem",
      keywords: "bantuan panduan help tutorial",
      icon: "guide",
      onRun: () => setQuickGuideOpen(true),
    },
    ...roleSummaries.map((summary) => ({
      id: `team-${summary.role}`,
      group: "Tim AI" as const,
      label: `Inspeksi ${ROLE_LABELS[summary.role]}`,
      description: EMPLOYEE_SKILL_PROFILES[summary.role].specialtyTitle,
      keywords: `${ROLE_LABELS[summary.role]} ${summary.role} tim ai`,
      badge: AGGREGATE_STATUS_META[summary.status].label,
      icon: "team" as const,
      onRun: () => openRoleDrawer(summary.role, summary.activeTaskId),
    })),
  ];

  const currentBreadcrumb =
    activeView === "assets"
      ? "Aset & Ekspor"
      : (WORKSPACE_NAVIGATION.find((item) => item.id === activeView)
          ?.breadcrumb ?? "Buat Video");

  return (
    <div className="min-h-screen bg-[#0B0E1A] text-slate-100 lg:flex">
      {/* LEFT SIDEBAR */}
      <aside className="hidden w-[238px] shrink-0 flex-col justify-between gap-4 border-r border-[#252D54] bg-[#13182B] p-3.5 lg:flex">
        <div className="space-y-4">
          {/* Brand */}
          <div className="flex items-center gap-2.5 px-1">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-violet-300/40 bg-gradient-to-br from-violet-600 via-indigo-600 to-cyan-500 shadow-[0_0_18px_rgba(139,92,246,0.5)]">
              <Play size={15} className="ml-0.5 fill-white text-white" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold leading-none tracking-tight text-white">
                Albet AI Studio
              </p>
              <p className="mt-1 text-[10.5px] font-medium text-violet-300">
                Content Factory v5.0
              </p>
            </div>
          </div>

          {/* Ctrl+K Search */}
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#252D54] bg-[#0B0E1A] px-3 py-2 text-left text-[11px] text-slate-400 transition hover:border-cyan-400/45 hover:text-slate-200"
          >
            <span className="flex items-center gap-2">
              <Search size={13} className="text-cyan-400" aria-hidden="true" />
              <span>Cari fitur...</span>
            </span>
            <kbd className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
              Ctrl K
            </kbd>
          </button>

          {/* Navigation */}
          <nav aria-label="Navigasi utama" className="space-y-3.5">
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
                    const isActive =
                      activeView === id ||
                      (id === "production" && activeView === "assets");
                    const navBadge =
                      id === "production"
                        ? waitingReviewCount > 0
                          ? `${waitingReviewCount} ACC`
                          : tasksByProject.size > 0
                            ? String(tasksByProject.size)
                            : undefined
                        : id === "autopilot24h" && autopilot24hSnap.config.enabled
                          ? "ON"
                          : undefined;

                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setActiveView(id)}
                        aria-current={isActive ? "page" : undefined}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                          isActive
                            ? "border border-violet-400/40 bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[0_0_16px_rgba(124,58,237,0.4)]"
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
                            className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none ${
                              isActive
                                ? "bg-white/20 text-white"
                                : id === "production" && waitingReviewCount > 0
                                  ? "bg-amber-500/20 text-amber-200"
                                  : "bg-emerald-500/20 text-emerald-200"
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

        {/* Compact Active Format & Style Footer */}
        <div className="space-y-2 rounded-2xl border border-[#252D54] bg-[#0B0E1A] p-3">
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
              16:9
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
              9:16
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 px-0.5 text-[10.5px]">
            <span className="truncate text-slate-400">
              Gaya:{" "}
              <strong className="text-slate-200">
                {preferredAiStyleMeta.shortLabel}
              </strong>
            </span>
            <div className="flex shrink-0 overflow-hidden rounded border border-white/15">
              {preferredAiStyleMeta.swatches.map((hex) => (
                <span
                  key={hex}
                  className="h-3 w-2"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
        </div>
      </aside>

      {/* MAIN COLUMN */}
      <div className="min-w-0 flex-1">
        {/* MINIMAL, CLEAN TOPBAR */}
        <header className="sticky top-0 z-30 border-b border-[#252D54] bg-[#13182B]/90 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between gap-3 px-4 lg:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-violet-300/40 bg-gradient-to-br from-violet-600 to-cyan-500 text-white lg:hidden">
                <Play size={13} className="ml-0.5 fill-white" />
              </div>
              <p className="truncate text-xs font-semibold text-slate-200 sm:text-sm">
                Albet AI Studio{" "}
                <span className="font-normal text-slate-500">
                  / {currentBreadcrumb}
                </span>
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                title="Cari fitur cepat (Ctrl+K)"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#252D54] bg-[#0B0E1A] px-2.5 text-[11px] font-medium text-slate-300 hover:border-cyan-400/45 hover:text-white lg:hidden"
              >
                <Command size={12} className="text-cyan-300" aria-hidden="true" />
              </button>

              {/* Single clean AI Status button -> opens Pengaturan Otak AI */}
              <button
                type="button"
                onClick={() => openSettingsTab("ai")}
                title="Buka Pengaturan Otak AI & API Key"
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition ${
                  isAiActive
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/20"
                    : "border-violet-400/35 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20"
                }`}
              >
                <Wifi size={12} aria-hidden="true" />
                <span className="hidden sm:inline">
                  {isAiActive ? llmStatus.resolvedLabel : "Mode DEMO"}
                </span>
              </button>

              {/* Notification Bell (CEO Approval Queue) */}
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
                    ? `${waitingReviewCount} tugas menunggu ACC CEO`
                    : "Lihat semua proyek"
                }
                className="relative flex size-8 items-center justify-center rounded-full border border-[#252D54] bg-[#0B0E1A] text-slate-200 transition hover:border-violet-400/45 hover:bg-[#1B2240]"
              >
                <Bell size={14} aria-hidden="true" />
                {waitingReviewCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-amber-400 text-[9.5px] font-extrabold text-slate-950">
                    {waitingReviewCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setQuickGuideOpen(true)}
                title="Panduan singkat studio"
                className="flex size-8 items-center justify-center rounded-full border border-[#252D54] bg-[#0B0E1A] text-slate-300 transition hover:border-cyan-400/45 hover:text-cyan-200"
              >
                <HelpCircle size={14} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Tablet horizontal nav */}
          <nav
            aria-label="Navigasi workspace"
            className="flex gap-1 overflow-x-auto border-t border-white/[0.05] px-3 py-1.5 lg:hidden"
          >
            {WORKSPACE_NAVIGATION.map(({ id, label, icon: Icon }) => {
              const isActive = activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveView(id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? "bg-violet-500/20 text-violet-100"
                      : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                  }`}
                >
                  <Icon size={13} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </nav>
        </header>

        {/* WORKSPACE CONTENT */}
        <main
          id="workspace-main"
          className="mx-auto w-full max-w-[1580px] space-y-4 px-3.5 py-4 pb-24 sm:px-5 lg:pb-8"
        >
          {/* VIEW 1: BUAT VIDEO (FOKUS & BERSIH) */}
          {activeView === "studio" && (
            <div className="space-y-4">
              <StudioWorkflowBar
                steps={workflowSteps}
                activeProjectTopic={activeProjectRecord?.brief.topic}
                onSelectStep={handleSelectWorkflowStep}
                onOpenGuide={() => setQuickGuideOpen(true)}
              />

              {waitingApprovalTaskGlobal && (
                <section
                  role="region"
                  aria-label="Tugas menunggu persetujuan CEO"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/50 bg-amber-500/10 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <AlertTriangle
                      size={18}
                      aria-hidden="true"
                      className="shrink-0 text-amber-300"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-amber-100">
                        {waitingReviewCount} Tugas Menunggu Persetujuan CEO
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
                      Tinjau &amp; ACC
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openEditorForProject(
                          waitingApprovalTaskGlobal.projectId,
                          false,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0B0E1A] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400/45"
                    >
                      <Film size={13} aria-hidden="true" />
                      Buka Editor
                    </button>
                  </div>
                </section>
              )}

              <ScriptGenerationErrorBanner
                tasks={snapshot.tasks}
                orchestrator={orchestrator}
                stepDelayMs={stepDelayMs}
                onOpenSettings={() => openSettingsTab("ai")}
                onRegenerated={(projectId) => setLatestProjectId(projectId)}
              />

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

              {/* Compact Active Project Bar (muncul hanya saat ada proyek) */}
              {activeProjectRecord && (
                <section
                  aria-label="Aksi cepat proyek aktif"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#252D54] bg-[#13182B] px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-violet-300">
                      Proyek Aktif Terakhir
                    </p>
                    <p className="truncate text-sm font-bold text-white">
                      {activeProjectRecord.brief.topic}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {activeProjectRecord.artifacts.script
                        ? `${activeProjectRecord.artifacts.script.scenes.length} scene · ${activeProjectRecord.artifacts.script.totalDurationSeconds}d · ${
                            activeProjectRecord.artifacts.qcReport?.passed
                              ? "QC Lolos"
                              : activeProjectRecord.artifacts.script.approved
                                ? "Disetujui CEO"
                                : "Menunggu ACC"
                          }`
                        : "Sedang menyusun naskah..."}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!activeProjectRecord.artifacts.script}
                      onClick={() =>
                        openEditorForProject(activeProjectRecord.projectId, true)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:from-emerald-400 hover:to-cyan-400 disabled:opacity-40"
                    >
                      <Zap size={13} aria-hidden="true" />
                      Auto-Render .webm
                    </button>
                    <button
                      type="button"
                      disabled={!activeProjectRecord.artifacts.script}
                      onClick={() =>
                        openEditorForProject(activeProjectRecord.projectId, false)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/45 bg-violet-500/15 px-3 py-2 text-xs font-semibold text-violet-100 hover:bg-violet-500/25 disabled:opacity-40"
                    >
                      <Film size={13} aria-hidden="true" />
                      Editor
                    </button>
                    <button
                      type="button"
                      disabled={!activeProjectRecord.artifacts.script}
                      onClick={() =>
                        openThumbnailForProject(activeProjectRecord.projectId)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#0B0E1A] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/45 disabled:opacity-40"
                    >
                      <ImageIcon size={13} aria-hidden="true" />
                      Thumbnail
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openAutoPublishForProject(activeProjectRecord.projectId)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#0B0E1A] px-3 py-2 text-xs font-semibold text-cyan-200 hover:border-cyan-400/45"
                    >
                      <Share2 size={13} aria-hidden="true" />
                      Publish
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* VIEW 2: KANTOR VIRTUAL 3D & WORKFORCE MONITOR */}
          {activeView === "office" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-base font-bold text-white sm:text-lg">
                    Kantor Virtual &amp; Tim AI
                  </h1>
                  <p className="text-xs text-slate-400">
                    Pantau status real-time seluruh 11 divisi AI, klik ruangan atau nama karyawan untuk detail &amp; coaching.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveView("studio")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-violet-500"
                >
                  <Sparkles size={13} aria-hidden="true" />
                  Buat Video Baru
                </button>
              </div>

              {/* Compact 4-KPI Strip */}
              <section
                aria-label="Ringkasan KPI operasional"
                className="grid grid-cols-2 gap-3 lg:grid-cols-4"
              >
                <div className="flex items-center gap-3 rounded-2xl border border-[#252D54] bg-[#13182B] p-3.5">
                  <Play size={16} className="text-violet-300" aria-hidden="true" />
                  <div>
                    <p className="text-[11px] text-slate-400">Total Proyek</p>
                    <p className="text-lg font-extrabold tabular-nums text-white">
                      {tasksByProject.size}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-2xl border border-[#252D54] bg-[#13182B] p-3.5">
                  <CheckCircle2
                    size={16}
                    className="text-emerald-300"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-[11px] text-slate-400">Selesai (QC)</p>
                    <p className="text-lg font-extrabold tabular-nums text-white">
                      {completedProjectCount}{" "}
                      <span className="font-mono text-xs font-semibold text-emerald-400">
                        {formatQcPercent(passedQcChecks, totalQcChecks)}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-2xl border border-[#252D54] bg-[#13182B] p-3.5">
                  <Clock3 size={16} className="text-sky-300" aria-hidden="true" />
                  <div>
                    <p className="text-[11px] text-slate-400">Dalam Proses</p>
                    <p className="text-lg font-extrabold tabular-nums text-white">
                      {activeProjectCount}{" "}
                      <span className="font-mono text-xs font-semibold text-sky-300">
                        ({runningRolesCount} aktif)
                      </span>
                    </p>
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
                    } else {
                      setActiveView("production");
                    }
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-[#13182B] p-3.5 text-left transition hover:bg-[#192038]"
                >
                  <AlertTriangle
                    size={16}
                    className="text-amber-300"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-[11px] text-amber-200">Perlu Perhatian</p>
                    <p className="text-lg font-extrabold tabular-nums text-white">
                      {waitingReviewCount + attentionRolesCount}
                    </p>
                  </div>
                </button>
              </section>

              <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
                <section
                  aria-label="Kantor virtual 3D"
                  className="overflow-hidden rounded-2xl border border-[#252D54] bg-[#0F1426] xl:col-span-8"
                >
                  <Suspense fallback={<ViewFallback label="Kantor Virtual 3D" />}>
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
                  </Suspense>
                </section>

                <aside className="space-y-4 xl:col-span-4">
                  <WorkforceMonitorPanel
                    roleSummaries={roleSummaries}
                    tasksById={snapshot.tasksById}
                    selectedRole={selectedRole}
                    animationsActive={animationsActive}
                    onSelectRole={openRoleDrawer}
                  />
                  <ActivityFeed
                    eventLog={eventLog}
                    store={store}
                    onSelectRole={openRoleDrawer}
                  />
                </aside>
              </div>
            </div>
          )}

          {/* LAZY VIEWS */}
          {activeView === "autopilot24h" && (
            <Suspense fallback={<ViewFallback label="Auto-Pilot 24 Jam" />}>
              <Autopilot24hPanel
                store={store}
                orchestrator={orchestrator}
                eventLog={eventLog}
                onProjectCreated={(projectId) => setLatestProjectId(projectId)}
                onOpenEditor={(projectId) => openEditorForProject(projectId, false)}
                onOpenThumbnail={openThumbnailForProject}
                onOpenSettings={() => openSettingsTab("ai")}
              />
            </Suspense>
          )}

          {activeView === "production" && (
            <Suspense fallback={<ViewFallback label="Daftar Proyek" />}>
              <ProductionOverview
                store={store}
                orchestrator={orchestrator}
                stepDelayMs={stepDelayMs}
                onOpenRoleDrawer={openRoleDrawer}
                onOpenEditor={(projectId) => openEditorForProject(projectId, false)}
                onOpenThumbnailLab={openThumbnailForProject}
                onOpenAutoPublish={(projectId) =>
                  openAutoPublishForProject(projectId)
                }
                onOpenAssets={openAssetsForProject}
                onCreateNewProduction={openNewProductionInStudio}
              />
            </Suspense>
          )}

          {activeView === "editor" && (
            <Suspense fallback={<ViewFallback label="Editor Video" />}>
              <StoryboardEditor
                key={focusedEditorProjectId ?? "editor-default"}
                initialProjectId={focusedEditorProjectId}
                autoRunProduceOnMount={editorAutoRunFlag}
                onAutoRunConsumed={() => setEditorAutoRunFlag(false)}
                store={store}
                orchestrator={orchestrator}
                stepDelayMs={stepDelayMs}
                reducedMotion={reducedMotion}
                onOpenRoleDrawer={openRoleDrawer}
                onOpenAssets={openAssetsForProject}
                onOpenThumbnailLab={openThumbnailForProject}
                onOpenAutoPublish={(projectId) =>
                  openAutoPublishForProject(projectId)
                }
                onCreateNewProduction={openNewProductionInStudio}
                onOpenSettings={() => openSettingsTab("ai")}
              />
            </Suspense>
          )}

          {activeView === "autopublish" && (
            <Suspense fallback={<ViewFallback label="Auto-Publish Sosmed" />}>
              <AutoPublishHub
                key={
                  focusedAutoPublishProjectId ??
                  activeProjectRecord?.projectId ??
                  "autopublish-default"
                }
                initialProjectId={
                  focusedAutoPublishProjectId ??
                  activeProjectRecord?.projectId ??
                  null
                }
                onOpenEditor={(projectId) => openEditorForProject(projectId, false)}
                onOpenThumbnailLab={openThumbnailForProject}
                onOpenSettings={() => openSettingsTab("ai")}
                onOpenAutoPilotSettings={() => openSettingsTab("autopilot")}
                onLaunchAutoProduceInStudio={handleLaunchAutoProduceFromHub}
              />
            </Suspense>
          )}

          {activeView === "thumbnail" && (
            <Suspense fallback={<ViewFallback label="Thumbnail SEO" />}>
              <ThumbnailLab
                key={focusedEditorProjectId ?? "thumbnail-default"}
                initialProjectId={focusedEditorProjectId}
                store={store}
                orchestrator={orchestrator}
                onOpenEditor={(projectId) => openEditorForProject(projectId, false)}
                onOpenAutoPublish={(projectId) =>
                  openAutoPublishForProject(projectId)
                }
              />
            </Suspense>
          )}

          {activeView === "assets" && (
            <Suspense fallback={<ViewFallback label="Aset & Ekspor" />}>
              <AssetLibrary
                key={focusedAssetProjectId ?? "assets-default"}
                initialProjectId={focusedAssetProjectId}
                store={store}
                orchestrator={orchestrator}
                onOpenEditor={openEditorForProject}
                onOpenThumbnailLab={openThumbnailForProject}
                onOpenAutoPublish={(projectId) =>
                  openAutoPublishForProject(projectId)
                }
                onCreateNewProduction={openNewProductionInStudio}
              />
            </Suspense>
          )}

          {activeView === "settings" && (
            <Suspense fallback={<ViewFallback label="Pengaturan" />}>
              <StudioSettingsView
                activeTab={settingsTab}
                onTabChange={setSettingsTab}
                reducedMotion={reducedMotion}
                onToggleReducedMotion={() =>
                  setUserReducedMotion(!reducedMotion)
                }
                projectCount={projectsSnapshot.length}
                taskCount={snapshot.tasks.length}
                eventCount={eventsSnapshot.length}
                onResetStudio={handleResetStudio}
              />
            </Suspense>
          )}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION */}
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
              badge:
                waitingReviewCount > 0 ? waitingReviewCount : tasksByProject.size,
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
                  <span className="absolute right-2 top-1 rounded-full bg-violet-500 px-1.5 font-mono text-[8.5px] font-bold text-white">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* DRAWERS & MODALS */}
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
