import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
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
  KeyRound,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UsersRound,
  Wifi,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  EmployeeRole,
  RoleAggregateStatus,
  WorkTask,
} from "../../agents/agent-types.ts";
import {
  clearGeminiApiKey,
  hasGeminiApiKey,
  setGeminiApiKey,
  subscribeGeminiApiKey,
} from "../../agents/gemini-client.ts";
import { TaskEventLog, taskEventLog } from "../../agents/task-event-log.ts";
import { resetStudioState } from "../../agents/studio-persistence.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
} from "../../agents/task-orchestrator.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import ActivityFeed from "./ActivityFeed.tsx";
import AssetLibrary from "./AssetLibrary.tsx";
import CeoCommandCenter from "./CeoCommandCenter.tsx";
import EmployeeDetailDrawer from "./EmployeeDetailDrawer.tsx";
import ProductionHistory from "./ProductionHistory.tsx";
import ProductionOverview from "./ProductionOverview.tsx";
import StoryboardEditor from "./StoryboardEditor.tsx";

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

const MIN_OFFICE_ZOOM = 1;
const MAX_OFFICE_ZOOM = 2;
const OFFICE_ZOOM_STEP = 0.25;
const KEYBOARD_PAN_STEP = 36;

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
    subtitle: "Penyuntingan & preview storyboard",
    icon: Film,
  },
  {
    id: "assets",
    label: "Aset Saya",
    breadcrumb: "Aset Saya",
    subtitle: "Pustaka ekspor .json, .md & .txt",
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
  creative_director: "Creative Director",
  visual_designer: "Desainer Visual",
  voice_artist: "Pengisi Suara",
  video_editor: "Editor Video",
  thumbnail_designer: "Desainer Thumbnail",
  quality_control: "Quality Control",
};

const OFFICE_SEATS: readonly {
  role: EmployeeRole;
  shortLabel: string;
  position: CSSProperties;
}[] = [
  {
    role: "researcher",
    shortLabel: "Riset",
    position: { left: "22%", top: "16%" },
  },
  {
    role: "scriptwriter",
    shortLabel: "Naskah",
    position: { left: "49%", top: "15%" },
  },
  {
    role: "creative_director",
    shortLabel: "Creative",
    position: { left: "73%", top: "24%" },
  },
  {
    role: "manager",
    shortLabel: "Manager",
    position: { left: "45%", top: "58%" },
  },
  {
    role: "visual_designer",
    shortLabel: "Visual",
    position: { left: "15%", top: "43%" },
  },
  {
    role: "thumbnail_designer",
    shortLabel: "Thumbnail",
    position: { left: "28%", top: "63%" },
  },
  {
    role: "voice_artist",
    shortLabel: "Audio",
    position: { left: "53%", top: "70%" },
  },
  {
    role: "video_editor",
    shortLabel: "Video",
    position: { left: "67%", top: "49%" },
  },
  {
    role: "quality_control",
    shortLabel: "QC",
    position: { left: "85%", top: "62%" },
  },
];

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

  const [officeZoom, setOfficeZoom] = useState<number>(MIN_OFFICE_ZOOM);
  const [officePan, setOfficePan] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [isPanning, setIsPanning] = useState<boolean>(false);

  const officeViewportRef = useRef<HTMLDivElement | null>(null);
  const apiKeyPopoverRef = useRef<HTMLDivElement | null>(null);
  const mobileTabRefs = useRef<
    Partial<Record<MobileSectionTab, HTMLButtonElement | null>>
  >({});
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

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

  const clampPan = useCallback(
    (nextX: number, nextY: number, zoom: number): { x: number; y: number } => {
      if (zoom <= MIN_OFFICE_ZOOM) {
        return { x: 0, y: 0 };
      }

      const rect = officeViewportRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        return { x: nextX, y: nextY };
      }

      const maxX = ((zoom - 1) * rect.width) / 2;
      const maxY = ((zoom - 1) * rect.height) / 2;

      return {
        x: Math.max(-maxX, Math.min(maxX, nextX)),
        y: Math.max(-maxY, Math.min(maxY, nextY)),
      };
    },
    [],
  );

  const applyZoom = useCallback(
    (nextZoom: number) => {
      const clampedZoom = Math.max(
        MIN_OFFICE_ZOOM,
        Math.min(MAX_OFFICE_ZOOM, Number(nextZoom.toFixed(2))),
      );
      setOfficeZoom(clampedZoom);
      setOfficePan((prev) => clampPan(prev.x, prev.y, clampedZoom));
    },
    [clampPan],
  );

  const handleZoomIn = useCallback(() => {
    applyZoom(officeZoom + OFFICE_ZOOM_STEP);
  }, [applyZoom, officeZoom]);

  const handleZoomOut = useCallback(() => {
    applyZoom(officeZoom - OFFICE_ZOOM_STEP);
  }, [applyZoom, officeZoom]);

  const handleFitToView = useCallback(() => {
    setOfficeZoom(MIN_OFFICE_ZOOM);
    setOfficePan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    const viewport = officeViewportRef.current;
    if (!viewport || officeZoom <= MIN_OFFICE_ZOOM) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      setOfficePan((prev) =>
        clampPan(prev.x - event.deltaX, prev.y - event.deltaY, officeZoom),
      );
    };

    viewport.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      viewport.removeEventListener("wheel", handleWheel);
    };
  }, [clampPan, officeZoom]);

  const handleOfficePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (officeZoom <= MIN_OFFICE_ZOOM) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target?.closest("button")) {
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    panDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: officePan.x,
      originY: officePan.y,
    };
    setIsPanning(true);
  };

  const handleOfficePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    setOfficePan(clampPan(drag.originX + dx, drag.originY + dy, officeZoom));
  };

  const handleOfficePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    panDragRef.current = null;
    setIsPanning(false);
  };

  const handleOfficeCanvasKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) {
      return;
    }

    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      handleZoomIn();
      return;
    }
    if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      handleZoomOut();
      return;
    }
    if (event.key === "0") {
      event.preventDefault();
      handleFitToView();
      return;
    }

    if (officeZoom <= MIN_OFFICE_ZOOM) {
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setOfficePan((prev) =>
        clampPan(prev.x + KEYBOARD_PAN_STEP, prev.y, officeZoom),
      );
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setOfficePan((prev) =>
        clampPan(prev.x - KEYBOARD_PAN_STEP, prev.y, officeZoom),
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setOfficePan((prev) =>
        clampPan(prev.x, prev.y + KEYBOARD_PAN_STEP, officeZoom),
      );
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setOfficePan((prev) =>
        clampPan(prev.x, prev.y - KEYBOARD_PAN_STEP, officeZoom),
      );
    }
  };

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

  const isViewDefault =
    officeZoom === MIN_OFFICE_ZOOM && officePan.x === 0 && officePan.y === 0;
  const zoomPercent = Math.round(officeZoom * 100);

  const isAiActive = useSyncExternalStore(
    (listener) => subscribeGeminiApiKey(listener),
    () => hasGeminiApiKey(),
    () => false,
  );

  useEffect(() => {
    if (!apiKeyPopoverOpen || typeof document === "undefined") {
      return;
    }

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        apiKeyPopoverRef.current &&
        target &&
        !apiKeyPopoverRef.current.contains(target)
      ) {
        setApiKeyPopoverOpen(false);
      }
    };

    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setApiKeyPopoverOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [apiKeyPopoverOpen]);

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
  const roleSummaryMap = new Map(
    roleSummaries.map((summary) => [summary.role, summary]),
  );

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

              <div ref={apiKeyPopoverRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setApiKeyPopoverOpen((prev) => !prev);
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
              onOpenRoleDrawer={(role, taskId) => openRoleDrawer(role, taskId)}
              onOpenAssets={openAssetsForProject}
              onCreateNewProduction={openNewProductionInStudio}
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
                  Kelola kunci Gemini API lokal, preferensi animasi aksesibilitas, dan penyimpanan snapshot studio.
                </p>
              </section>

              <div className="grid gap-5 lg:grid-cols-2">
                <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-5">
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
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3.5 sm:px-5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2
                      id="office-title"
                      className="text-sm font-semibold text-white"
                    >
                      Office floor
                    </h2>
                    <DemoLabel />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Klik badge workstation untuk detail tugas. Gunakan zoom &amp; geser saat diperbesar.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div
                    role="group"
                    aria-label="Kontrol zoom area kantor"
                    className="flex items-center rounded-lg border border-white/[0.08] bg-[#080d18] p-0.5"
                  >
                    <button
                      type="button"
                      onClick={handleZoomOut}
                      disabled={officeZoom <= MIN_OFFICE_ZOOM}
                      aria-label="Perkecil tampilan kantor"
                      title="Perkecil (Zoom Out)"
                      className="flex size-7 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ZoomOut size={14} aria-hidden="true" />
                    </button>
                    <span
                      aria-live="polite"
                      className="min-w-[44px] px-1.5 text-center text-[11px] font-medium tabular-nums text-slate-200"
                    >
                      {zoomPercent}%
                    </span>
                    <button
                      type="button"
                      onClick={handleZoomIn}
                      disabled={officeZoom >= MAX_OFFICE_ZOOM}
                      aria-label="Perbesar tampilan kantor"
                      title="Perbesar (Zoom In)"
                      className="flex size-7 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ZoomIn size={14} aria-hidden="true" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleFitToView}
                    disabled={isViewDefault}
                    aria-label="Sesuaikan tampilan kantor ke layar"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#080d18] px-2.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-white/20 hover:bg-white/[0.05] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Maximize2 size={12} aria-hidden="true" />
                    <span>Fit to view</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={reducedMotion}
                    onClick={() => setUserReducedMotion(!reducedMotion)}
                    title={
                      reducedMotion
                        ? "Animasi dikurangi aktif (menghormati prefers-reduced-motion)"
                        : "Kurangi animasi indikator status kantor"
                    }
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                      reducedMotion
                        ? "border-violet-400/40 bg-violet-500/20 text-violet-100"
                        : "border-white/[0.08] bg-[#080d18] text-slate-300 hover:border-white/20 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    {reducedMotion ? (
                      <Play size={12} aria-hidden="true" />
                    ) : (
                      <Pause size={12} aria-hidden="true" />
                    )}
                    <span>Kurangi Animasi</span>
                  </button>
                </div>
              </div>

              <div
                ref={officeViewportRef}
                tabIndex={0}
                role="region"
                aria-label="Area kantor isometrik interaktif. Gunakan tombol plus, minus, nol untuk zoom, dan tombol panah saat diperbesar."
                onPointerDown={handleOfficePointerDown}
                onPointerMove={handleOfficePointerMove}
                onPointerUp={handleOfficePointerEnd}
                onPointerCancel={handleOfficePointerEnd}
                onKeyDown={handleOfficeCanvasKeyDown}
                className={`relative isolate aspect-[16/9] min-h-[240px] select-none overflow-hidden bg-[#10182a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400/70 sm:min-h-[300px] ${
                  officeZoom > MIN_OFFICE_ZOOM
                    ? isPanning
                      ? "cursor-grabbing touch-none"
                      : "cursor-grab touch-none"
                    : "cursor-default"
                }`}
              >
                <div
                  style={{
                    transform: `translate3d(${officePan.x}px, ${officePan.y}px, 0) scale(${officeZoom})`,
                    transformOrigin: "center center",
                  }}
                  className={`relative size-full will-change-transform ${
                    !isPanning && animationsActive
                      ? "transition-transform duration-200 ease-out"
                      : ""
                  }`}
                >
                  <img
                    src="/assets/office-bg.png"
                    alt="Ilustrasi kantor isometrik Albet AI Studio"
                    draggable={false}
                    className="pointer-events-none absolute inset-0 size-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080d18]/55 via-transparent to-[#080d18]/15" />

                  {OFFICE_SEATS.map(({ role, shortLabel, position }) => {
                    const summary = roleSummaryMap.get(role);
                    const status: RoleAggregateStatus =
                      summary?.status ?? "idle";
                    const meta = AGGREGATE_STATUS_META[status];
                    const isSelected = selectedRole === role;
                    const isRunning = status === "running";

                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => openRoleDrawer(role, summary?.activeTaskId)}
                        style={position}
                        title={`${ROLE_LABELS[role]}: ${meta.label}`}
                        aria-label={`Buka detail ${ROLE_LABELS[role]}, status ${meta.label}`}
                        className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-md border bg-[#090e1b]/92 px-2 py-1 text-left shadow-lg shadow-black/40 backdrop-blur-sm transition-colors hover:bg-[#11192e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 sm:gap-2 sm:px-2.5 sm:py-1.5 ${
                          isSelected
                            ? "border-violet-300 ring-2 ring-violet-400/40"
                            : meta.seatBorderClass
                        }`}
                      >
                        <span className="relative flex items-center justify-center">
                          {isRunning && animationsActive && (
                            <span
                              aria-hidden="true"
                              className="absolute inline-flex size-3 animate-ping rounded-full bg-emerald-400/50"
                            />
                          )}
                          {renderAggregateStatusIcon(status, animationsActive)}
                        </span>
                        <span className="whitespace-nowrap text-[9px] font-semibold leading-none text-white sm:text-[10px]">
                          {shortLabel}
                        </span>
                        <span className="hidden whitespace-nowrap text-[9px] leading-none text-slate-300 sm:inline">
                          · {meta.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5 rounded-md border border-white/10 bg-[#080d18]/85 px-2.5 py-1 text-[9px] text-slate-300 backdrop-blur-sm sm:bottom-3 sm:left-3 sm:text-[10px]">
                  <span className="size-1.5 rounded-full bg-violet-300" />
                  {OFFICE_SEATS.length} workstation
                  <span className="text-slate-600">·</span>
                  {runningRolesCount} aktif
                  {officeZoom > MIN_OFFICE_ZOOM && (
                    <>
                      <span className="text-slate-600">·</span>
                      <span className="text-violet-200">Geser untuk pan</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/[0.06] px-4 py-3 text-[10px] text-slate-400 sm:px-5">
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-emerald-300" />
                  Aktif / Selesai
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-amber-300" />
                  Menunggu Review
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-rose-400" />
                  Gagal / Terhambat
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-slate-400" />
                  Siaga / Antrean
                </span>
                <span className="ml-auto text-slate-500">
                  {reducedMotion
                    ? "Animasi dikurangi · TaskStore nyata"
                    : "Sumber: TaskStore nyata"}
                </span>
              </div>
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
                            : "border-white/[0.06] bg-[#080d18] hover:border-white/15 hover:bg-white/[0.03]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-medium text-white">
                            {ROLE_LABELS[summary.role]}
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
                        <p className="mt-1 truncate text-[11px] text-slate-400">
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
        onClose={() => {
          setSelectedRole(null);
          setSelectedTaskId(null);
        }}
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
