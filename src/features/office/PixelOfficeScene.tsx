import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  ArrowLeft,
  BatteryCharging,
  Building2,
  Coffee,
  Compass,
  Gamepad2,
  Laptop,
  Layers,
  Maximize2,
  MessageSquare,
  Microscope,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Send,
  Sparkles,
  Users,
  Zap,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  EMPLOYEE_ROLES,
  type EmployeeRole,
  type RoleStatusSummary,
  type WorkTask,
} from "../../agents/agent-types.ts";
import {
  getContentPresetById,
  type ContentPresetId,
} from "../../agents/content-presets.ts";
import { EMPLOYEE_SKILL_PROFILES } from "../../agents/employee-skills.ts";
import { taskEventLog } from "../../agents/task-event-log.ts";
import {
  DEFAULT_OFFICE_3D_CAMERA,
  DEFAULT_TOWER_3D_CAMERA,
  isPointInPolygon,
  renderBuildingTower3DScene,
  renderOffice3DScene,
  type Office3DCamera,
  type Office3DFloorHitTarget,
  type Office3DHitTarget,
} from "./office-3d-renderer.ts";
import {
  BUILDING_ROOMS,
  employeeCoachingStore,
  getBuildingRoomById,
  type BuildingRoomId,
  type CoachingQuickAction,
} from "./office-building.ts";
import {
  applyCeoChatToSimulation,
  createInitialOfficeSimulation,
  stepOfficeSimulation,
  syncOfficeSimulationWithTasks,
  triggerPeerInteraction,
  triggerTeamBriefing,
  type OfficeSimulationState,
} from "./office-simulation.ts";

export interface PixelOfficeSceneProps {
  tasks: readonly WorkTask[];
  roleSummaries: readonly RoleStatusSummary[];
  selectedRole: EmployeeRole | null;
  activePresetId?: ContentPresetId | null;
  reducedMotion: boolean;
  isPageVisible: boolean;
  onToggleReducedMotion: () => void;
  onSelectRole: (role: EmployeeRole, activeTaskId?: string) => void;
}

type CameraAnglePreset = "isometric" | "cinematic" | "topdown";
type OfficeViewMode = "tower" | "room";

const CAMERA_PRESETS: Record<
  CameraAnglePreset,
  { label: string; yawRad: number; pitchRad: number }
> = {
  isometric: { label: "Iso 3D", yawRad: -Math.PI / 4, pitchRad: 0.56 },
  cinematic: { label: "Sinematik", yawRad: -0.58, pitchRad: 0.39 },
  topdown: { label: "Atas", yawRad: -Math.PI / 4, pitchRad: 0.88 },
};

const TOWER_CAMERA_PRESETS: Record<
  CameraAnglePreset,
  { label: string; yawRad: number; pitchRad: number }
> = {
  isometric: { label: "Iso 3D", yawRad: -0.74, pitchRad: 0.42 },
  cinematic: { label: "Sinematik", yawRad: -0.52, pitchRad: 0.3 },
  topdown: { label: "Atas", yawRad: -0.78, pitchRad: 0.68 },
};

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 2.0;

function renderRoomIcon(roomId: BuildingRoomId, size = 12) {
  switch (roomId) {
    case "workspace":
      return <Laptop size={size} aria-hidden="true" />;
    case "meeting_room":
      return <Users size={size} aria-hidden="true" />;
    case "break_room":
      return <Coffee size={size} aria-hidden="true" />;
    case "refreshing_zone":
      return <Gamepad2 size={size} aria-hidden="true" />;
    case "research_lab":
      return <Microscope size={size} aria-hidden="true" />;
  }
}

export function PixelOfficeScene({
  tasks,
  roleSummaries,
  selectedRole,
  activePresetId,
  reducedMotion,
  isPageVisible,
  onToggleReducedMotion,
  onSelectRole,
}: PixelOfficeSceneProps) {
  const coachingSnapshot = useSyncExternalStore(
    (listener) => employeeCoachingStore.subscribe(listener),
    () => employeeCoachingStore.getSnapshot(),
    () => employeeCoachingStore.getSnapshot(),
  );

  const [simState, setSimState] = useState<OfficeSimulationState>(() =>
    createInitialOfficeSimulation(),
  );
  const [viewMode, setViewMode] = useState<OfficeViewMode>("tower");
  const [activeRoom, setActiveRoom] = useState<BuildingRoomId>("workspace");
  const [hoveredRoom, setHoveredRoom] = useState<BuildingRoomId | null>(null);
  const [chatTargetRole, setChatTargetRole] = useState<EmployeeRole>("manager");
  const [chatInput, setChatInput] = useState<string>("");
  const [simPaused, setSimPaused] = useState(false);
  const [camera, setCamera] = useState<Office3DCamera>(DEFAULT_TOWER_3D_CAMERA);
  const [anglePreset, setAnglePreset] = useState<CameraAnglePreset>("isometric");
  const [hoveredRole, setHoveredRole] = useState<EmployeeRole | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const hitTargetsRef = useRef<Office3DHitTarget[]>([]);
  const floorTargetsRef = useRef<Office3DFloorHitTarget[]>([]);
  const simStateRef = useRef<OfficeSimulationState>(simState);
  const cameraRef = useRef<Office3DCamera>(camera);
  const viewModeRef = useRef<OfficeViewMode>(viewMode);
  const activeRoomRef = useRef<BuildingRoomId>(activeRoom);
  const hoveredRoomRef = useRef<BuildingRoomId | null>(hoveredRoom);
  const coachingRef = useRef(coachingSnapshot);
  const selectedRoleRef = useRef(selectedRole);
  const hoveredRoleRef = useRef(hoveredRole);
  const tasksRef = useRef(tasks);
  const roleSummariesRef = useRef(roleSummaries);
  const activePresetRef = useRef(activePresetId);
  const manualPairIndexRef = useRef(0);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originYaw: number;
    originPitch: number;
    originPanX: number;
    originPanY: number;
    mode: "orbit" | "pan";
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    tasksRef.current = tasks;
    roleSummariesRef.current = roleSummaries;
    activePresetRef.current = activePresetId;
    selectedRoleRef.current = selectedRole;
    hoveredRoleRef.current = hoveredRole;
    cameraRef.current = camera;
    viewModeRef.current = viewMode;
    activeRoomRef.current = activeRoom;
    hoveredRoomRef.current = hoveredRoom;
    coachingRef.current = coachingSnapshot;
  }, [
    tasks,
    roleSummaries,
    activePresetId,
    selectedRole,
    hoveredRole,
    camera,
    viewMode,
    activeRoom,
    hoveredRoom,
    coachingSnapshot,
  ]);

  const animationsActive = !reducedMotion && isPageVisible && !simPaused;

  // Loop simulasi kantor + render 3D Canvas HiDPI real-time
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    let rafId = 0;
    let lastFrameMs = performance.now();
    let lastUiSyncMs = 0;

    const frame = (nowPerf: number) => {
      const dtSec = Math.min(0.1, Math.max(0.004, (nowPerf - lastFrameMs) / 1000));
      lastFrameMs = nowPerf;
      const nowWall = Date.now();

      const preferredRooms: Partial<Record<EmployeeRole, BuildingRoomId>> = {};
      for (const r of EMPLOYEE_ROLES) {
        const pref = coachingRef.current[r]?.preferredRoom;
        if (pref) {
          preferredRooms[r] = pref;
        }
      }

      let nextSim = syncOfficeSimulationWithTasks(
        simStateRef.current,
        tasksRef.current,
        roleSummariesRef.current,
        activePresetRef.current,
        nowWall,
        preferredRooms,
      );

      if (animationsActive) {
        nextSim = stepOfficeSimulation(nextSim, dtSec, nowWall, {
          allowAmbientChat: true,
          activePresetId: activePresetRef.current,
        });
      }

      if (nextSim !== simStateRef.current) {
        simStateRef.current = nextSim;
        if (nowPerf - lastUiSyncMs > 180) {
          lastUiSyncMs = nowPerf;
          setSimState(nextSim);
        }
      }

      const canvas = canvasRef.current;
      const viewport = viewportRef.current;
      if (canvas && viewport) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cssW = Math.max(320, viewport.clientWidth);
        const cssH = Math.max(240, viewport.clientHeight);
        const pixelW = Math.round(cssW * dpr);
        const pixelH = Math.round(cssH * dpr);

        if (canvas.width !== pixelW || canvas.height !== pixelH) {
          canvas.width = pixelW;
          canvas.height = pixelH;
        }

        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          if (viewModeRef.current === "tower") {
            const towerResult = renderBuildingTower3DScene(ctx, {
              width: cssW,
              height: cssH,
              camera: cameraRef.current,
              simState: simStateRef.current,
              selectedRole: selectedRoleRef.current,
              hoveredRole: hoveredRoleRef.current,
              hoveredRoom: hoveredRoomRef.current,
              activeRoom: activeRoomRef.current,
              timeSec: nowPerf / 1000,
              animate: animationsActive,
            });
            hitTargetsRef.current = towerResult.employeeTargets;
            floorTargetsRef.current = towerResult.floorTargets;
          } else {
            hitTargetsRef.current = renderOffice3DScene(ctx, {
              width: cssW,
              height: cssH,
              camera: cameraRef.current,
              simState: simStateRef.current,
              selectedRole: selectedRoleRef.current,
              hoveredRole: hoveredRoleRef.current,
              timeSec: nowPerf / 1000,
              animate: animationsActive,
              activeRoom: activeRoomRef.current,
            });
            floorTargetsRef.current = [];
          }
          ctx.restore();
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [animationsActive]);

  const pickRoleAtClientPos = (
    clientX: number,
    clientY: number,
  ): EmployeeRole | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    let bestRole: EmployeeRole | null = null;
    let bestDist = Infinity;
    for (const target of hitTargetsRef.current) {
      const dist = Math.hypot(x - target.screenX, y - target.screenY);
      if (dist <= target.radius && dist < bestDist) {
        bestDist = dist;
        bestRole = target.role;
      }
    }
    return bestRole;
  };

  const pickFloorAtClientPos = (
    clientX: number,
    clientY: number,
  ): BuildingRoomId | null => {
    if (viewModeRef.current !== "tower") return null;
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    // 1. Cek klik pada badge penanda lantai di sebelah kiri
    for (let i = floorTargetsRef.current.length - 1; i >= 0; i -= 1) {
      const ft = floorTargetsRef.current[i];
      if (x >= ft.x && x <= ft.x + ft.w && y >= ft.y && y <= ft.y + ft.h) {
        return ft.roomId;
      }
    }
    // 2. Cek klik langsung pada slab lantai dari lantai tertinggi ke terendah
    for (let i = floorTargetsRef.current.length - 1; i >= 0; i -= 1) {
      const ft = floorTargetsRef.current[i];
      if (isPointInPolygon(x, y, ft.polygon)) {
        return ft.roomId;
      }
    }
    return null;
  };

  const enterTowerView = () => {
    setViewMode("tower");
    setHoveredRoom(null);
    setAnglePreset("isometric");
    setCamera(DEFAULT_TOWER_3D_CAMERA);
  };

  const enterFloorRoomView = (roomId: BuildingRoomId) => {
    setActiveRoom(roomId);
    setViewMode("room");
    setHoveredRoom(null);
    setAnglePreset("isometric");
    setCamera(DEFAULT_OFFICE_3D_CAMERA);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const isPanMode = event.shiftKey || event.button === 2;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originYaw: cameraRef.current.yawRad,
      originPitch: cameraRef.current.pitchRad,
      originPanX: cameraRef.current.panX,
      originPanY: cameraRef.current.panY,
      mode: isPanMode ? "pan" : "orbit",
      moved: false,
    };
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      const picked = pickRoleAtClientPos(event.clientX, event.clientY);
      if (picked !== hoveredRoleRef.current) {
        setHoveredRole(picked);
      }
      const pickedFloor = picked
        ? null
        : pickFloorAtClientPos(event.clientX, event.clientY);
      if (pickedFloor !== hoveredRoomRef.current) {
        setHoveredRoom(pickedFloor);
      }
      return;
    }

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 4) {
      drag.moved = true;
    }

    if (drag.mode === "pan") {
      setCamera((prev) => ({
        ...prev,
        panX: Math.max(-260, Math.min(260, drag.originPanX + dx)),
        panY: Math.max(-180, Math.min(180, drag.originPanY + dy)),
      }));
    } else {
      setCamera((prev) => ({
        ...prev,
        yawRad: drag.originYaw + dx * 0.007,
        pitchRad: Math.max(0.24, Math.min(1.02, drag.originPitch + dy * 0.004)),
      }));
    }
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    setIsDragging(false);

    if (!drag.moved) {
      const picked = pickRoleAtClientPos(event.clientX, event.clientY);
      if (picked) {
        setChatTargetRole(picked);
        const summary = roleSummariesRef.current.find((s) => s.role === picked);
        onSelectRole(picked, summary?.activeTaskId);
        return;
      }
      const pickedFloor = pickFloorAtClientPos(event.clientX, event.clientY);
      if (pickedFloor) {
        enterFloorRoomView(pickedFloor);
      }
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      setCamera((c) => ({ ...c, zoom: Math.min(MAX_ZOOM, +(c.zoom + 0.15).toFixed(2)) }));
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      setCamera((c) => ({ ...c, zoom: Math.max(MIN_ZOOM, +(c.zoom - 0.15).toFixed(2)) }));
    } else if (event.key === "0") {
      event.preventDefault();
      setCamera(
        viewModeRef.current === "tower"
          ? DEFAULT_TOWER_3D_CAMERA
          : DEFAULT_OFFICE_3D_CAMERA,
      );
      setAnglePreset("isometric");
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setCamera((c) => ({ ...c, yawRad: c.yawRad - 0.18 }));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setCamera((c) => ({ ...c, yawRad: c.yawRad + 0.18 }));
    }
  };

  const handleApplyCameraPreset = (preset: CameraAnglePreset) => {
    setAnglePreset(preset);
    const target =
      viewMode === "tower"
        ? TOWER_CAMERA_PRESETS[preset]
        : CAMERA_PRESETS[preset];
    setCamera((prev) => ({
      ...prev,
      yawRad: target.yawRad,
      pitchRad: target.pitchRad,
    }));
  };

  const handleResetCamera = () => {
    setAnglePreset("isometric");
    setCamera(
      viewMode === "tower"
        ? DEFAULT_TOWER_3D_CAMERA
        : DEFAULT_OFFICE_3D_CAMERA,
    );
  };

  const handleTriggerBriefing = () => {
    const next = triggerTeamBriefing(
      simStateRef.current,
      activePresetId,
      Date.now(),
    );
    simStateRef.current = next;
    setSimState(next);
  };

  const handleTriggerPeerCollaboration = () => {
    const pairs: readonly [EmployeeRole, EmployeeRole][] = [
      ["researcher", "scriptwriter"],
      ["scriptwriter", "animator"],
      ["creative_director", "visual_designer"],
      ["voice_artist", "video_editor"],
      ["thumbnail_designer", "creative_director"],
      ["video_editor", "quality_control"],
      ["quality_control", "social_publisher"],
      ["thumbnail_designer", "social_publisher"],
    ];
    const [fromRole, toRole] =
      pairs[manualPairIndexRef.current % pairs.length];
    manualPairIndexRef.current += 1;
    const next = triggerPeerInteraction(
      simStateRef.current,
      fromRole,
      toRole,
      activePresetId,
      Date.now(),
      "peer_chat",
    );
    simStateRef.current = next;
    setSimState(next);
  };

  const summaryMap = new Map(roleSummaries.map((item) => [item.role, item]));
  const tasksById = new Map(tasks.map((t) => [t.id, t]));
  const runningRolesCount = roleSummaries.filter((s) => s.status === "running").length;
  const movingRolesCount = EMPLOYEE_ROLES.filter(
    (r) => simState.agents[r].path.length > 0,
  ).length;
  const activePreset = getContentPresetById(activePresetId);
  const latestInteraction = simState.interactions[0];
  const hoveredProfile = hoveredRole ? EMPLOYEE_SKILL_PROFILES[hoveredRole] : null;
  const hoveredAgent = hoveredRole ? simState.agents[hoveredRole] : null;
  const zoomPercent = Math.round(camera.zoom * 100);
  const activeRoomDef = getBuildingRoomById(activeRoom);
  const rolesInActiveRoom = EMPLOYEE_ROLES.filter(
    (role) => simState.agents[role].currentRoom === activeRoom,
  );
  const chatAgent = simState.agents[chatTargetRole];
  const chatProfile = EMPLOYEE_SKILL_PROFILES[chatTargetRole];
  const chatPerf = coachingSnapshot[chatTargetRole];
  const chatSummary = summaryMap.get(chatTargetRole);
  const chatActiveTask = chatSummary?.activeTaskId
    ? tasksById.get(chatSummary.activeTaskId)
    : undefined;

  const dispatchCeoChat = (
    role: EmployeeRole,
    text: string,
    quickAction?: CoachingQuickAction,
  ) => {
    const clean = text.trim();
    if (!clean) return;
    const summary = summaryMap.get(role);
    const activeTask = summary?.activeTaskId
      ? tasksById.get(summary.activeTaskId)
      : undefined;
    const currentAgent = simStateRef.current.agents[role];
    const res = employeeCoachingStore.sendMessageToEmployee(
      role,
      clean,
      {
        status: summary?.status ?? "idle",
        activeTask,
        currentRoom: currentAgent.currentRoom,
        activePresetId,
      },
      quickAction,
    );
    const nextSim = applyCeoChatToSimulation(
      simStateRef.current,
      role,
      res.replyText,
      res.nextRoom,
    );
    simStateRef.current = nextSim;
    setSimState(nextSim);
    if (res.nextRoom) {
      setActiveRoom(res.nextRoom);
    }
    taskEventLog.appendEvent({
      taskId: activeTask?.id ?? `coaching_${role}`,
      type: "approval",
      message: `Coaching CEO → ${EMPLOYEE_SKILL_PROFILES[role].displayName}: ${res.effectTag}`,
      metadata: {
        role,
        room: res.nextRoom ?? currentAgent.currentRoom,
        boostPct: res.employeeState.performanceBoostPct,
      },
    });
  };

  const handleSubmitCeoChat = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!chatInput.trim()) return;
    dispatchCeoChat(chatTargetRole, chatInput);
    setChatInput("");
  };

  const handleMoveEmployeeRoom = (role: EmployeeRole, targetRoom: BuildingRoomId) => {
    const status = summaryMap.get(role)?.status ?? "idle";
    if (status === "running" && targetRoom !== "workspace") {
      dispatchCeoChat(
        role,
        `Nanti setelah tugas selesai, istirahat sebentar di ${getBuildingRoomById(targetRoom).shortName} ya!`,
        targetRoom === "break_room"
          ? "send_break"
          : targetRoom === "refreshing_zone"
            ? "send_refreshing"
            : undefined,
      );
      return;
    }
    employeeCoachingStore.assignRoom(role, targetRoom);
    const roomName = getBuildingRoomById(targetRoom).shortName;
    const nextSim = applyCeoChatToSimulation(
      simStateRef.current,
      role,
      `Siap CEO! Saya pindah ke ${roomName} sekarang.`,
      targetRoom,
    );
    simStateRef.current = nextSim;
    setSimState(nextSim);
    setActiveRoom(targetRoom);
  };

  return (
    <div className="flex flex-col">
      {/* Header Gedung Kantor 3D + Kontrol Orbit & Simulasi */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="office-title"
              className="flex items-center gap-1.5 text-sm font-semibold text-white"
            >
              <Building2 size={15} className="text-cyan-300" aria-hidden="true" />
              Albet AI Studio HQ — Gedung 5 Lantai Interaktif
            </h2>
            <span className="rounded border border-cyan-400/35 bg-cyan-500/15 px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] text-cyan-200">
              {viewMode === "tower"
                ? "GEDUNG BERTINGKAT · 5 LANTAI"
                : `${activeRoomDef.floorLabel} · ${activeRoomDef.shortName.toUpperCase()}`}
            </span>
            {activePreset && (
              <span className="rounded border border-violet-400/35 bg-violet-500/15 px-1.5 py-0.5 text-[9px] font-medium text-violet-200">
                Genre: {activePreset.shortLabel}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            Pilih lantai gedung di bawah untuk melihat aktivitas karyawan di tiap ruangan &amp; ajak ngobrol untuk meningkatkan kinerja mereka.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Aksi Tim */}
          <button
            type="button"
            onClick={handleTriggerBriefing}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-violet-400/35 bg-violet-500/15 px-2.5 text-[11px] font-medium text-violet-100 transition-colors hover:bg-violet-500/25"
            title="Panggil perwakilan tim berkumpul di Central Holo Hub 3D"
          >
            <Users size={12} aria-hidden="true" />
            <span>Briefing Tim</span>
          </button>

          <button
            type="button"
            onClick={handleTriggerPeerCollaboration}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 text-[11px] font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25"
            title="Arahkan 2 karyawan berjalan saling berinteraksi & berdiskusi"
          >
            <MessageSquare size={12} aria-hidden="true" />
            <span>Interaksi Tim</span>
          </button>

          {/* Kontrol Sudut Kamera 3D */}
          <div
            role="group"
            aria-label="Sudut kamera 3D"
            className="flex items-center rounded-lg border border-white/[0.08] bg-[#080d18] p-0.5"
          >
            {(Object.keys(CAMERA_PRESETS) as CameraAnglePreset[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => handleApplyCameraPreset(key)}
                className={`rounded-md px-2 py-1 text-[10px] font-medium transition-colors ${
                  anglePreset === key
                    ? "bg-violet-500/25 text-violet-100"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {CAMERA_PRESETS[key].label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Putar & Zoom kamera 3D"
            className="flex items-center rounded-lg border border-white/[0.08] bg-[#080d18] p-0.5"
          >
            <button
              type="button"
              onClick={() => setCamera((c) => ({ ...c, yawRad: c.yawRad - 0.25 }))}
              aria-label="Putar kamera 3D ke kiri"
              title="Putar Kiri"
              className="flex size-7 items-center justify-center rounded-md text-slate-300 hover:bg-white/[0.06] hover:text-white"
            >
              <RotateCcw size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setCamera((c) => ({ ...c, yawRad: c.yawRad + 0.25 }))}
              aria-label="Putar kamera 3D ke kanan"
              title="Putar Kanan"
              className="flex size-7 items-center justify-center rounded-md text-slate-300 hover:bg-white/[0.06] hover:text-white"
            >
              <RotateCw size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() =>
                setCamera((c) => ({
                  ...c,
                  zoom: Math.max(MIN_ZOOM, +(c.zoom - 0.15).toFixed(2)),
                }))
              }
              disabled={camera.zoom <= MIN_ZOOM}
              aria-label="Perkecil zoom 3D"
              className="flex size-7 items-center justify-center rounded-md text-slate-300 hover:bg-white/[0.06] hover:text-white disabled:opacity-40"
            >
              <ZoomOut size={13} aria-hidden="true" />
            </button>
            <span className="min-w-[36px] text-center text-[10px] font-medium tabular-nums text-slate-200">
              {zoomPercent}%
            </span>
            <button
              type="button"
              onClick={() =>
                setCamera((c) => ({
                  ...c,
                  zoom: Math.min(MAX_ZOOM, +(c.zoom + 0.15).toFixed(2)),
                }))
              }
              disabled={camera.zoom >= MAX_ZOOM}
              aria-label="Perbesar zoom 3D"
              className="flex size-7 items-center justify-center rounded-md text-slate-300 hover:bg-white/[0.06] hover:text-white disabled:opacity-40"
            >
              <ZoomIn size={13} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetCamera}
            title="Reset sudut & posisi kamera 3D"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#080d18] px-2 text-[11px] font-medium text-slate-300 hover:border-white/20 hover:text-white"
          >
            <Maximize2 size={12} aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={() => setSimPaused((prev) => !prev)}
            aria-pressed={simPaused}
            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
              simPaused
                ? "border-amber-400/40 bg-amber-500/15 text-amber-100"
                : "border-white/[0.08] bg-[#080d18] text-slate-300 hover:border-white/20 hover:text-white"
            }`}
          >
            {simPaused ? <Play size={12} /> : <Pause size={12} />}
            <span className="hidden md:inline">{simPaused ? "Lanjut" : "Jeda"}</span>
          </button>

          <button
            type="button"
            aria-pressed={reducedMotion}
            onClick={onToggleReducedMotion}
            title="Kurangi animasi gerakan 3D"
            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
              reducedMotion
                ? "border-violet-400/40 bg-violet-500/20 text-violet-100"
                : "border-white/[0.08] bg-[#080d18] text-slate-300 hover:border-white/20 hover:text-white"
            }`}
          >
            <Sparkles size={12} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Navigator Lantai Gedung Albet AI Studio HQ (Gedung Utuh + 5 Ruangan Fungsional) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-[#080d18]/90 px-4 py-2.5 sm:px-5">
        <div
          role="tablist"
          aria-label="Pilih tampilan gedung bertingkat atau lantai ruangan Albet AI Studio HQ"
          className="flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "tower"}
            onClick={enterTowerView}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
              viewMode === "tower"
                ? "border-violet-400/65 bg-violet-500/25 text-white shadow-[0_0_14px_rgba(167,139,250,0.28)]"
                : "border-white/[0.08] bg-[#0d1324] text-slate-300 hover:border-white/20 hover:text-white"
            }`}
          >
            <Layers size={13} className="text-violet-300" aria-hidden="true" />
            <span>Gedung 5 Lantai</span>
            <span className="rounded-full bg-white/10 px-1.5 py-0.2 font-mono text-[10px] font-bold text-white">
              {EMPLOYEE_ROLES.length}
            </span>
          </button>

          {BUILDING_ROOMS.map((room) => {
            const count = EMPLOYEE_ROLES.filter(
              (r) => simState.agents[r].currentRoom === room.id,
            ).length;
            const hasRunning = EMPLOYEE_ROLES.some(
              (r) =>
                simState.agents[r].currentRoom === room.id &&
                simState.agents[r].status === "running",
            );
            const hasWaiting = EMPLOYEE_ROLES.some(
              (r) =>
                simState.agents[r].currentRoom === room.id &&
                simState.agents[r].status === "waiting_user",
            );
            const isSelected = viewMode === "room" && activeRoom === room.id;
            return (
              <button
                key={room.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => enterFloorRoomView(room.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-all ${
                  isSelected
                    ? "border-cyan-400/55 bg-cyan-500/20 text-white shadow-[0_0_12px_rgba(34,211,238,0.18)]"
                    : "border-white/[0.08] bg-[#0d1324] text-slate-300 hover:border-white/20 hover:text-white"
                }`}
              >
                <span style={{ color: room.accentColor }}>
                  {renderRoomIcon(room.id, 13)}
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {room.floorLabel}
                </span>
                <span>{room.shortName}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] font-bold ${
                    count > 0
                      ? "bg-white/10 text-white"
                      : "bg-white/[0.04] text-slate-500"
                  }`}
                >
                  {count}
                </span>
                {hasRunning && (
                  <span
                    className="size-1.5 rounded-full bg-emerald-400"
                    title="Ada tugas produksi sedang berjalan"
                  />
                )}
                {!hasRunning && hasWaiting && (
                  <span
                    className="size-1.5 rounded-full bg-amber-300"
                    title="Menunggu persetujuan CEO"
                  />
                )}
              </button>
            );
          })}
        </div>
        <p className="text-[10.5px] text-slate-400">
          {viewMode === "tower"
            ? "Klik lantai mana saja di gedung 3D untuk masuk ke ruangan, atau klik karyawan untuk coaching."
            : activeRoomDef.purposeSummary}
        </p>
      </div>

      {/* Viewport Kanvas Kantor 3D */}
      <div
        ref={viewportRef}
        tabIndex={0}
        role="region"
        aria-label="Kanvas gedung kantor 3D interaktif Albet AI Studio. Seret untuk memutar sudut kamera, klik lantai untuk masuk ruangan, atau klik karyawan untuk detail."
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={handleKeyDown}
        className={`relative select-none overflow-hidden bg-[#060814] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400/70 ${
          viewMode === "tower"
            ? "aspect-[16/10] min-h-[400px] sm:min-h-[480px]"
            : "aspect-[16/9] min-h-[300px] sm:min-h-[380px]"
        } ${
          isDragging
            ? "cursor-grabbing"
            : hoveredRole || hoveredRoom
              ? "cursor-pointer"
              : "cursor-grab"
        }`}
      >
        <canvas
          ref={canvasRef}
          className="block size-full"
        />

        {/* Tombol kembali cepat ke Gedung Bertingkat saat berada di dalam 1 lantai */}
        {viewMode === "room" && (
          <button
            type="button"
            onClick={enterTowerView}
            className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-lg border border-violet-400/45 bg-[#080d18]/92 px-2.5 py-1.5 text-[11px] font-semibold text-violet-100 shadow-lg backdrop-blur-md transition-colors hover:bg-violet-500/25"
          >
            <ArrowLeft size={12} aria-hidden="true" />
            <span>Lihat Gedung 5 Lantai</span>
          </button>
        )}

        {/* Tooltip Hover Lantai Gedung 3D */}
        {viewMode === "tower" && hoveredRoom && !hoveredRole && !isDragging && (
          <div className="pointer-events-none absolute right-3 top-3 max-w-[260px] rounded-xl border border-violet-400/40 bg-[#080e1e]/94 px-3 py-2 text-[10px] shadow-xl backdrop-blur-md">
            {(() => {
              const rDef = getBuildingRoomById(hoveredRoom);
              const rCount = EMPLOYEE_ROLES.filter(
                (r) => simState.agents[r].currentRoom === hoveredRoom,
              ).length;
              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      {rDef.floorLabel} · {rDef.name}
                    </span>
                    <span className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-[9px] text-cyan-200">
                      {rCount} karyawan
                    </span>
                  </div>
                  <p className="mt-1 text-slate-300">{rDef.purposeSummary}</p>
                  <p className="mt-1 text-[9px] font-medium text-violet-200">
                    Klik lantai ini untuk masuk ke tampilan detail ruangan →
                  </p>
                </>
              );
            })()}
          </div>
        )}

        {/* Tooltip Hover Karyawan 3D */}
        {hoveredProfile && hoveredAgent && !isDragging && (
          <div className="pointer-events-none absolute right-3 top-3 max-w-[250px] rounded-xl border border-cyan-400/35 bg-[#080e1e]/92 px-3 py-2 text-[10px] shadow-xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white">
                {hoveredProfile.displayName}
              </span>
              <span className="rounded border border-violet-400/35 bg-violet-500/20 px-1.5 py-0.5 font-mono text-[9px] text-violet-200">
                {getBuildingRoomById(hoveredAgent.currentRoom).floorLabel}
              </span>
            </div>
            <p className="mt-0.5 text-cyan-200/90">
              {hoveredProfile.specialtyTitle}
            </p>
            <p className="mt-1 text-slate-300">{hoveredAgent.activityNote}</p>
            <p className="mt-1 text-[9px] text-slate-400">
              Klik untuk ngobrol coaching &amp; buka detail tugas
            </p>
          </div>
        )}

        {/* Indikator Status & Orbit Kiri Bawah */}
        <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap items-center gap-1.5 rounded-md border border-white/10 bg-[#080d18]/88 px-2.5 py-1 text-[9px] text-slate-300 backdrop-blur-sm sm:bottom-3 sm:left-3 sm:text-[10px]">
          <Compass size={11} className="text-cyan-300" aria-hidden="true" />
          <span>
            {viewMode === "tower"
              ? `Albet AI Studio HQ · 5 Lantai · ${EMPLOYEE_ROLES.length} karyawan aktif di gedung`
              : `${activeRoomDef.floorLabel} ${activeRoomDef.name} · ${rolesInActiveRoom.length} karyawan di sini`}
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-emerald-200">{runningRolesCount} kerja aktif</span>
          <span className="text-slate-600">·</span>
          <span className="text-cyan-200">{movingRolesCount} bergerak</span>
        </div>
      </div>

      {/* Panel Aktivitas Penghuni Gedung/Ruangan + Obrolan 1-on-1 Coaching CEO */}
      <div className="grid gap-3 border-t border-white/[0.06] bg-[#0a0f1f] p-4 lg:grid-cols-12 sm:px-5">
        {/* Kiri: Denah 5 Lantai (mode Gedung) atau Kartu Penghuni (mode Lantai) */}
        <div className="space-y-2.5 lg:col-span-6">
          {viewMode === "tower" ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers size={14} className="text-violet-300" aria-hidden="true" />
                  <h3 className="text-xs font-semibold text-white">
                    Denah Aktivitas Gedung Bertingkat (Lt. 5 → Lt. 1)
                  </h3>
                </div>
                <span className="text-[10px] text-slate-400">
                  Klik lantai untuk masuk · Klik nama untuk ngobrol
                </span>
              </div>

              <div className="space-y-2">
                {[...BUILDING_ROOMS]
                  .sort((a, b) => b.floorNumber - a.floorNumber)
                  .map((room) => {
                    const occupants = EMPLOYEE_ROLES.filter(
                      (r) => simState.agents[r].currentRoom === room.id,
                    );
                    const hasRunning = occupants.some(
                      (r) => simState.agents[r].status === "running",
                    );
                    return (
                      <div
                        key={room.id}
                        className="rounded-xl border border-white/[0.08] bg-[#080d18] p-2.5 transition-colors hover:border-white/20"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold"
                              style={{
                                borderColor: `${room.accentColor}55`,
                                backgroundColor: `${room.accentColor}1a`,
                                color: room.accentColor,
                              }}
                            >
                              {renderRoomIcon(room.id, 11)}
                              {room.floorLabel}
                            </span>
                            <span className="text-xs font-semibold text-white">
                              {room.name}
                            </span>
                            {hasRunning && (
                              <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-medium text-emerald-200">
                                Produksi Aktif
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => enterFloorRoomView(room.id)}
                            className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-cyan-200 hover:border-cyan-400/40 hover:bg-cyan-500/15"
                          >
                            Masuk {room.floorLabel} →
                          </button>
                        </div>

                        {occupants.length === 0 ? (
                          <p className="mt-1.5 text-[10.5px] text-slate-500">
                            Lantai sedang kosong — arahkan karyawan ke sini lewat obrolan CEO di kanan.
                          </p>
                        ) : (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {occupants.map((role) => {
                              const ag = simState.agents[role];
                              const prof = EMPLOYEE_SKILL_PROFILES[role];
                              const perf = coachingSnapshot[role];
                              const isTalking = chatTargetRole === role;
                              return (
                                <button
                                  key={role}
                                  type="button"
                                  onClick={() => setChatTargetRole(role)}
                                  title={`${prof.displayName}: ${ag.activityNote}`}
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-left text-[10px] transition-colors ${
                                    isTalking
                                      ? "border-cyan-400/60 bg-cyan-500/18 text-white"
                                      : "border-white/[0.07] bg-white/[0.03] text-slate-200 hover:border-white/20 hover:bg-white/[0.06]"
                                  }`}
                                >
                                  <span
                                    className={`size-1.5 shrink-0 rounded-full ${
                                      ag.status === "running"
                                        ? "bg-emerald-400"
                                        : ag.status === "waiting_user"
                                          ? "bg-amber-300"
                                          : "bg-cyan-300"
                                    }`}
                                  />
                                  <span className="font-semibold">
                                    {prof.displayName}
                                  </span>
                                  {perf.performanceBoostPct > 0 && (
                                    <span className="font-mono text-[9px] text-emerald-300">
                                      +{perf.performanceBoostPct}%
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span style={{ color: activeRoomDef.accentColor }}>
                    {renderRoomIcon(activeRoomDef.id, 14)}
                  </span>
                  <h3 className="text-xs font-semibold text-white">
                    Aktivitas di {activeRoomDef.name} ({rolesInActiveRoom.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={enterTowerView}
                  className="text-[10px] font-medium text-violet-300 hover:text-violet-200"
                >
                  ← Lihat Gedung 5 Lantai
                </button>
              </div>

              {rolesInActiveRoom.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 bg-[#080d18] p-4 text-center">
                  <p className="text-xs text-slate-300">
                    Belum ada karyawan di {activeRoomDef.name} saat ini.
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Pilih karyawan di lantai lain atau ajak ngobrol di sebelah kanan lalu arahkan ke ruangan ini.
                  </p>
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {rolesInActiveRoom.map((role) => {
                    const ag = simState.agents[role];
                    const prof = EMPLOYEE_SKILL_PROFILES[role];
                    const perf = coachingSnapshot[role];
                    const isTalking = chatTargetRole === role;
                    return (
                      <div
                        key={role}
                        className={`rounded-xl border p-2.5 transition-colors ${
                          isTalking
                            ? "border-cyan-400/50 bg-cyan-500/[0.08]"
                            : "border-white/[0.07] bg-[#080d18] hover:border-white/15"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-white">
                              {prof.displayName}
                            </p>
                            <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-slate-300">
                              {ag.activityNote}
                            </p>
                          </div>
                          {perf.performanceBoostPct > 0 && (
                            <span className="shrink-0 rounded border border-emerald-400/35 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-200">
                              +{perf.performanceBoostPct}%
                            </span>
                          )}
                        </div>

                        {/* Bar Energi & Fokus */}
                        <div className="mt-2 grid grid-cols-2 gap-2 text-[9.5px] text-slate-400">
                          <div>
                            <div className="flex justify-between">
                              <span>Energi</span>
                              <span className="font-mono text-amber-200">
                                {perf.energy}%
                              </span>
                            </div>
                            <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full bg-amber-400"
                                style={{ width: `${perf.energy}%` }}
                              />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between">
                              <span>Fokus</span>
                              <span className="font-mono text-cyan-200">
                                {perf.morale}%
                              </span>
                            </div>
                            <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full bg-cyan-400"
                                style={{ width: `${perf.morale}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setChatTargetRole(role)}
                            className="inline-flex items-center gap-1 rounded-md border border-cyan-400/35 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-medium text-cyan-100 hover:bg-cyan-500/25"
                          >
                            <MessageSquare size={10} />
                            Ngobrol
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSelectRole(role, summaryMap.get(role)?.activeTaskId)
                            }
                            className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300 hover:text-white"
                          >
                            Detail
                          </button>
                          {activeRoom !== "break_room" && ag.status !== "running" && (
                            <button
                              type="button"
                              onClick={() => handleMoveEmployeeRoom(role, "break_room")}
                              title="Kirim ke Ruang Istirahat (Lt. 3)"
                              className="rounded-md border border-amber-400/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-200 hover:bg-amber-500/20"
                            >
                              Istirahat
                            </button>
                          )}
                          {activeRoom !== "workspace" && (
                            <button
                              type="button"
                              onClick={() => handleMoveEmployeeRoom(role, "workspace")}
                              title="Panggil kembali ke Ruang Kerja (Lt. 1)"
                              className="rounded-md border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-500/20"
                            >
                              Kerja
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Kanan: Kotak Obrolan 1-on-1 CEO ↔ Karyawan untuk Tingkatkan Kinerja */}
        <div className="flex flex-col rounded-xl border border-violet-400/25 bg-[#080d18] p-3.5 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
            <div className="flex items-center gap-2">
              <MessageSquare size={14} className="text-violet-300" />
              <div>
                <p className="text-xs font-semibold text-white">
                  Obrolan Coaching CEO ↔ {chatProfile.displayName}
                </p>
                <p className="text-[10px] text-slate-400">
                  Lokasi: {getBuildingRoomById(chatAgent.currentRoom).floorLabel}{" "}
                  {getBuildingRoomById(chatAgent.currentRoom).shortName} ·{" "}
                  {chatActiveTask
                    ? `Tugas: ${chatActiveTask.currentStep ?? chatActiveTask.title}`
                    : chatAgent.activityNote}
                </p>
              </div>
            </div>
            <select
              aria-label="Pilih karyawan untuk diajak ngobrol"
              value={chatTargetRole}
              onChange={(e) => {
                const nextRole = e.target.value as EmployeeRole;
                setChatTargetRole(nextRole);
                setActiveRoom(simState.agents[nextRole].currentRoom);
              }}
              className="rounded-lg border border-white/10 bg-[#0d1424] px-2 py-1 text-[11px] text-slate-100 focus:border-violet-400 focus:outline-none"
            >
              {EMPLOYEE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {EMPLOYEE_SKILL_PROFILES[r].displayName} (
                  {getBuildingRoomById(simState.agents[r].currentRoom).floorLabel})
                </option>
              ))}
            </select>
          </div>

          {/* Metrik Kinerja Live & Arahan Aktif */}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 font-mono text-amber-200">
              <BatteryCharging size={11} />
              Energi {chatPerf.energy}%
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-cyan-200">
              <Sparkles size={11} />
              Fokus {chatPerf.morale}%
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono font-bold text-emerald-200">
              <Zap size={11} />
              Boost Kinerja +{chatPerf.performanceBoostPct}%
            </span>
            {chatPerf.activeDirective && (
              <span
                title={chatPerf.activeDirective}
                className="truncate rounded-full border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 text-violet-200"
              >
                Arahan: {chatPerf.activeDirective}
              </span>
            )}
          </div>

          {/* Riwayat Pesan Obrolan */}
          <div className="mt-2.5 max-h-[150px] flex-1 space-y-2 overflow-y-auto pr-1">
            {chatPerf.messages.slice(-6).map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.sender === "ceo" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[90%] rounded-xl px-2.5 py-1.5 text-[11px] leading-relaxed ${
                    msg.sender === "ceo"
                      ? "bg-violet-600/35 text-violet-50"
                      : "border border-white/[0.07] bg-[#0f172a] text-slate-200"
                  }`}
                >
                  <p>{msg.text}</p>
                  {msg.effectTag && (
                    <p className="mt-1 font-mono text-[9.5px] font-semibold text-emerald-300">
                      ✓ {msg.effectTag}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Tombol Aksi Coaching Cepat 1-Klik */}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() =>
                dispatchCeoChat(
                  chatTargetRole,
                  "Kerja bagus tim! Pertahankan kualitas terbaik di proyek ini.",
                  "motivate",
                )
              }
              className="rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-500/20"
            >
              Apresiasi (+Semangat)
            </button>
            <button
              type="button"
              onClick={() =>
                dispatchCeoChat(
                  chatTargetRole,
                  "Istirahat dulu ke pantry kopi biar tenaga pulih 100%.",
                  "send_break",
                )
              }
              className="rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-[10px] font-medium text-amber-200 hover:bg-amber-500/20"
            >
              Suruh Istirahat (Lt.3)
            </button>
            <button
              type="button"
              onClick={() =>
                dispatchCeoChat(
                  chatTargetRole,
                  "Refreshing dulu ke zona arcade & musik lofi biar ide segar!",
                  "send_refreshing",
                )
              }
              className="rounded-md border border-fuchsia-400/30 bg-fuchsia-500/10 px-2 py-1 text-[10px] font-medium text-fuchsia-200 hover:bg-fuchsia-500/20"
            >
              Ajak Refreshing (Lt.4)
            </button>
            <button
              type="button"
              onClick={() =>
                dispatchCeoChat(
                  chatTargetRole,
                  "Ayo kembali ke Ruang Kerja, kita fokus kejar target produksi!",
                  "call_to_work",
                )
              }
              className="rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-medium text-cyan-200 hover:bg-cyan-500/20"
            >
              Panggil Kerja (Lt.1)
            </button>
          </div>

          {/* Input Obrolan Bebas CEO */}
          <form onSubmit={handleSubmitCeoChat} className="mt-2.5 flex gap-1.5">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={`Ngobrol / beri arahan ke ${chatProfile.displayName} (mis. buat hook lebih tajam)...`}
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0d1424] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!chatInput.trim()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-400 disabled:opacity-40"
            >
              <Send size={12} />
              <span>Kirim</span>
            </button>
          </form>
        </div>
      </div>

      {/* Live Interaction Ticker */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] bg-[#080d18]/85 px-4 py-2.5 sm:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-[11px]">
          <span className="inline-flex shrink-0 items-center gap-1 rounded border border-cyan-400/30 bg-cyan-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-cyan-200">
            <MessageSquare size={10} />
            Interaksi 3D Live
          </span>
          {latestInteraction ? (
            <button
              type="button"
              onClick={() =>
                onSelectRole(
                  latestInteraction.fromRole,
                  summaryMap.get(latestInteraction.fromRole)?.activeTaskId,
                )
              }
              className="truncate text-left text-slate-200 hover:text-cyan-200"
              title={latestInteraction.message}
            >
              {latestInteraction.message}
            </button>
          ) : (
            <span className="text-slate-400">Menunggu aktivitas tim...</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-400">
          <span className="flex items-center gap-1">
            <span className="size-1.5 rounded-full bg-emerald-300" />
            Aktif / Handoff
          </span>
          <span className="flex items-center gap-1">
            <span className="size-1.5 rounded-full bg-amber-300" />
            Review CEO
          </span>
          <span className="flex items-center gap-1">
            <span className="size-1.5 rounded-full bg-cyan-300" />
            Diskusi Siaga
          </span>
        </div>
      </div>
    </div>
  );
}

export default PixelOfficeScene;
