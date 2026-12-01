import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  Box,
  Compass,
  Maximize2,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  Users,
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
import {
  DEFAULT_OFFICE_3D_CAMERA,
  renderOffice3DScene,
  type Office3DCamera,
  type Office3DHitTarget,
} from "./office-3d-renderer.ts";
import {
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

const CAMERA_PRESETS: Record<
  CameraAnglePreset,
  { label: string; yawRad: number; pitchRad: number }
> = {
  isometric: { label: "Iso 3D", yawRad: -Math.PI / 4, pitchRad: 0.56 },
  cinematic: { label: "Sinematik", yawRad: -0.58, pitchRad: 0.39 },
  topdown: { label: "Atas", yawRad: -Math.PI / 4, pitchRad: 0.88 },
};

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 2.0;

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
  const [simState, setSimState] = useState<OfficeSimulationState>(() =>
    createInitialOfficeSimulation(),
  );
  const [simPaused, setSimPaused] = useState(false);
  const [camera, setCamera] = useState<Office3DCamera>(DEFAULT_OFFICE_3D_CAMERA);
  const [anglePreset, setAnglePreset] = useState<CameraAnglePreset>("isometric");
  const [hoveredRole, setHoveredRole] = useState<EmployeeRole | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const hitTargetsRef = useRef<Office3DHitTarget[]>([]);
  const simStateRef = useRef<OfficeSimulationState>(simState);
  const cameraRef = useRef<Office3DCamera>(camera);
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
  }, [tasks, roleSummaries, activePresetId, selectedRole, hoveredRole, camera]);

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

      let nextSim = syncOfficeSimulationWithTasks(
        simStateRef.current,
        tasksRef.current,
        roleSummariesRef.current,
        activePresetRef.current,
        nowWall,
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
          hitTargetsRef.current = renderOffice3DScene(ctx, {
            width: cssW,
            height: cssH,
            camera: cameraRef.current,
            simState: simStateRef.current,
            selectedRole: selectedRoleRef.current,
            hoveredRole: hoveredRoleRef.current,
            timeSec: nowPerf / 1000,
            animate: animationsActive,
          });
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
        pitchRad: Math.max(0.32, Math.min(1.02, drag.originPitch + dy * 0.004)),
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
        const summary = roleSummariesRef.current.find((s) => s.role === picked);
        onSelectRole(picked, summary?.activeTaskId);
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
      setCamera(DEFAULT_OFFICE_3D_CAMERA);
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
    const target = CAMERA_PRESETS[preset];
    setCamera((prev) => ({
      ...prev,
      yawRad: target.yawRad,
      pitchRad: target.pitchRad,
    }));
  };

  const handleResetCamera = () => {
    setAnglePreset("isometric");
    setCamera(DEFAULT_OFFICE_3D_CAMERA);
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
  const runningRolesCount = roleSummaries.filter((s) => s.status === "running").length;
  const movingRolesCount = EMPLOYEE_ROLES.filter(
    (r) => simState.agents[r].path.length > 0,
  ).length;
  const activePreset = getContentPresetById(activePresetId);
  const latestInteraction = simState.interactions[0];
  const hoveredProfile = hoveredRole ? EMPLOYEE_SKILL_PROFILES[hoveredRole] : null;
  const hoveredAgent = hoveredRole ? simState.agents[hoveredRole] : null;
  const zoomPercent = Math.round(camera.zoom * 100);

  return (
    <div className="flex flex-col">
      {/* Header Kantor 3D + Kontrol Orbit & Simulasi */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="office-title"
              className="flex items-center gap-1.5 text-sm font-semibold text-white"
            >
              <Box size={15} className="text-cyan-300" aria-hidden="true" />
              Albet AI Studio — Kantor 3D Interaktif
            </h2>
            <span className="rounded border border-cyan-400/35 bg-cyan-500/15 px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] text-cyan-200">
              3D ENGINE · Rp 0
            </span>
            {activePreset && (
              <span className="rounded border border-violet-400/35 bg-violet-500/15 px-1.5 py-0.5 text-[9px] font-medium text-violet-200">
                Genre: {activePreset.shortLabel}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            Seret kanvas untuk memutar kamera 3D (Shift+Seret untuk geser). Klik karyawan 3D untuk membuka kartu Skill Rp 0 &amp; detail tugas.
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

      {/* Viewport Kanvas Kantor 3D */}
      <div
        ref={viewportRef}
        tabIndex={0}
        role="region"
        aria-label="Kanvas kantor 3D interaktif Albet AI Studio. Seret untuk memutar sudut kamera, klik karyawan untuk detail."
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={handleKeyDown}
        className={`relative aspect-[16/9] min-h-[300px] select-none overflow-hidden bg-[#060814] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400/70 sm:min-h-[380px] ${
          isDragging
            ? "cursor-grabbing"
            : hoveredRole
              ? "cursor-pointer"
              : "cursor-grab"
        }`}
      >
        <canvas
          ref={canvasRef}
          className="block size-full"
        />

        {/* Tooltip Hover Karyawan 3D */}
        {hoveredProfile && hoveredAgent && !isDragging && (
          <div className="pointer-events-none absolute right-3 top-3 max-w-[250px] rounded-xl border border-cyan-400/35 bg-[#080e1e]/92 px-3 py-2 text-[10px] shadow-xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white">
                {hoveredProfile.displayName}
              </span>
              <span className="rounded border border-violet-400/35 bg-violet-500/20 px-1.5 py-0.5 font-mono text-[9px] text-violet-200">
                {hoveredProfile.masteryRating}%
              </span>
            </div>
            <p className="mt-0.5 text-cyan-200/90">
              {hoveredProfile.specialtyTitle}
            </p>
            <p className="mt-1 text-slate-300">{hoveredAgent.activityNote}</p>
            <p className="mt-1 text-[9px] text-slate-400">
              Klik untuk melihat Skill Rp 0 &amp; riwayat tugas
            </p>
          </div>
        )}

        {/* Indikator Status & Orbit Kiri Bawah */}
        <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap items-center gap-1.5 rounded-md border border-white/10 bg-[#080d18]/88 px-2.5 py-1 text-[9px] text-slate-300 backdrop-blur-sm sm:bottom-3 sm:left-3 sm:text-[10px]">
          <Compass size={11} className="text-cyan-300" aria-hidden="true" />
          <span>Kantor 3D · 10 karyawan Rp 0</span>
          <span className="text-slate-600">·</span>
          <span className="text-emerald-200">{runningRolesCount} aktif</span>
          <span className="text-slate-600">·</span>
          <span className="text-cyan-200">{movingRolesCount} bergerak</span>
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
