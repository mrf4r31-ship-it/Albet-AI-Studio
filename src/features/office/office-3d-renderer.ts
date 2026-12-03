import {
  EMPLOYEE_ROLES,
  type EmployeeRole,
  type RoleAggregateStatus,
} from "../../agents/agent-types.ts";
import { EMPLOYEE_SKILL_PROFILES } from "../../agents/employee-skills.ts";
import {
  BUILDING_ROOMS,
  getBuildingRoomById,
  type BuildingRoomId,
} from "./office-building.ts";
import {
  OFFICE_WAYPOINTS,
  type OfficeSimulationState,
  type SimulatedEmployeeAgent,
} from "./office-simulation.ts";

export interface Office3DCamera {
  /** Sudut rotasi horizontal kamera dalam radian (default -0.785 = isometrik klasik) */
  yawRad: number;
  /** Kemiringan vertikal kamera dalam radian (0.35 = sinematik, 0.56 = isometrik, 0.88 = top-down) */
  pitchRad: number;
  /** Faktor zoom kamera (0.75..2.2) */
  zoom: number;
  /** Geser kamera layar (pixel relatif kanvas) */
  panX: number;
  panY: number;
}

export const DEFAULT_OFFICE_3D_CAMERA: Office3DCamera = {
  yawRad: -Math.PI / 4,
  pitchRad: 0.54,
  zoom: 1,
  panX: 0,
  panY: 0,
};

export const DEFAULT_TOWER_3D_CAMERA: Office3DCamera = {
  yawRad: -0.74,
  pitchRad: 0.42,
  zoom: 1,
  panX: 28,
  panY: 0,
};

export interface Office3DHitTarget {
  role: EmployeeRole;
  screenX: number;
  screenY: number;
  radius: number;
}

export interface Office3DFloorHitTarget {
  roomId: BuildingRoomId;
  floorNumber: number;
  /** Bounding box klik untuk badge penanda lantai di samping gedung */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Polygon 4 sudut lantai untuk klik langsung pada badan lantai gedung */
  polygon: readonly { x: number; y: number }[];
}

export interface Office3DTowerRenderResult {
  employeeTargets: Office3DHitTarget[];
  floorTargets: Office3DFloorHitTarget[];
}

export interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
}

const WORLD_HALF_SPAN = 9.8;

export function simPercentToWorld(simX: number, simY: number): {
  wx: number;
  wy: number;
} {
  return {
    wx: ((simX - 50) / 50) * 8.4,
    wy: ((simY - 50) / 50) * 8.4,
  };
}

/**
 * Proyeksi 3D ortografik-isometrik penuh dengan kamera orbit (yaw + pitch + zoom + pan).
 */
export function project3DPoint(
  wx: number,
  wy: number,
  wz: number,
  camera: Office3DCamera,
  width: number,
  height: number,
): ProjectedPoint {
  const cosY = Math.cos(camera.yawRad);
  const sinY = Math.sin(camera.yawRad);
  const cosP = Math.cos(camera.pitchRad);
  const sinP = Math.sin(camera.pitchRad);

  const rx = wx * cosY - wy * sinY;
  const ry = wx * sinY + wy * cosY;

  const scale = Math.min(width / 32.0, height / 19.0) * camera.zoom;
  const sx = width * 0.5 + camera.panX + rx * scale;
  const sy =
    height * 0.585 +
    camera.panY +
    ry * sinP * scale -
    wz * cosP * scale;

  return {
    x: sx,
    y: sy,
    depth: ry + wz * 0.035,
  };
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) {
    return hex;
  }
  const r = Math.max(
    0,
    Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)),
  );
  const g = Math.max(
    0,
    Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)),
  );
  const b = Math.max(
    0,
    Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)),
  );
  return `rgb(${r},${g},${b})`;
}

interface Box3DColors {
  top: string;
  front: string;
  side: string;
  stroke?: string;
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  pts: readonly ProjectedPoint[],
  fill: string,
  stroke?: string,
  lineWidth = 0.8,
) {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

/**
 * Menggambar balok 3D sejati dengan backface culling dinamis mengikuti sudut orbit kamera.
 */
function drawBox3D(
  ctx: CanvasRenderingContext2D,
  camera: Office3DCamera,
  w: number,
  h: number,
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  colors: Box3DColors,
) {
  const hx = sx / 2;
  const hy = sy / 2;
  const x0 = cx - hx;
  const x1 = cx + hx;
  const y0 = cy - hy;
  const y1 = cy + hy;
  const z0 = cz;
  const z1 = cz + sz;

  const p000 = project3DPoint(x0, y0, z0, camera, w, h);
  const p100 = project3DPoint(x1, y0, z0, camera, w, h);
  const p110 = project3DPoint(x1, y1, z0, camera, w, h);
  const p010 = project3DPoint(x0, y1, z0, camera, w, h);

  const p001 = project3DPoint(x0, y0, z1, camera, w, h);
  const p101 = project3DPoint(x1, y0, z1, camera, w, h);
  const p111 = project3DPoint(x1, y1, z1, camera, w, h);
  const p011 = project3DPoint(x0, y1, z1, camera, w, h);

  const viewX = Math.sin(camera.yawRad);
  const viewY = Math.cos(camera.yawRad);

  if (viewY >= 0) {
    drawPolygon(ctx, [p010, p110, p111, p011], colors.front, colors.stroke);
  } else {
    drawPolygon(ctx, [p000, p100, p101, p001], colors.front, colors.stroke);
  }

  if (viewX >= 0) {
    drawPolygon(ctx, [p100, p110, p111, p101], colors.side, colors.stroke);
  } else {
    drawPolygon(ctx, [p000, p010, p011, p001], colors.side, colors.stroke);
  }

  drawPolygon(ctx, [p001, p101, p111, p011], colors.top, colors.stroke);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

const ROLE_STATION_TITLES: Record<EmployeeRole, { title: string; short: string }> =
  {
    researcher: { title: "Research", short: "Riset" },
    scriptwriter: { title: "Scriptwriting", short: "Naskah" },
    creative_director: { title: "Creative Studio", short: "Creative" },
    visual_designer: { title: "Visual Design", short: "Visual" },
    animator: { title: "Animator AI", short: "Animator" },
    manager: { title: "Manager Hub", short: "Manager" },
    video_editor: { title: "Video Editing", short: "Video" },
    thumbnail_designer: { title: "Thumbnail Lab", short: "Thumbnail" },
    voice_artist: { title: "Audio Studio", short: "Audio" },
    quality_control: { title: "Quality Control", short: "QC" },
    social_publisher: { title: "Social Publisher", short: "Publish" },
  };

function getStatusGlowColor(status: RoleAggregateStatus): {
  main: string;
  soft: string;
} {
  switch (status) {
    case "running":
      return { main: "#34d399", soft: "rgba(52,211,153,0.25)" };
    case "waiting_user":
      return { main: "#fbbf24", soft: "rgba(251,191,36,0.28)" };
    case "failed":
    case "blocked":
      return { main: "#fb7185", soft: "rgba(251,113,133,0.28)" };
    case "completed":
      return { main: "#22d3ee", soft: "rgba(34,211,238,0.2)" };
    case "queued":
      return { main: "#a78bfa", soft: "rgba(167,139,250,0.2)" };
    default:
      return { main: "#94a3b8", soft: "rgba(148,163,184,0.14)" };
  }
}

interface Drawable3DItem {
  depth: number;
  draw: () => void;
}

/**
 * Menggambar tanaman 3D bertingkat berpot keramik + rumpun daun melengkung (bukan kubus polos).
 */
function drawDetailedPlant3D(
  ctx: CanvasRenderingContext2D,
  camera: Office3DCamera,
  w: number,
  h: number,
  wx: number,
  wy: number,
) {
  // Pot terakota bertingkat
  drawBox3D(ctx, camera, w, h, wx, wy, 0, 0.62, 0.62, 0.52, {
    top: "#431407",
    front: "#9a3412",
    side: "#7c2d12",
    stroke: "rgba(251,146,60,0.25)",
  });
  drawBox3D(ctx, camera, w, h, wx, wy, 0.48, 0.72, 0.72, 0.14, {
    top: "#c2410c",
    front: "#9a3412",
    side: "#7c2d12",
  });

  // Batang & 6 rumpun daun tropis melengkung
  const stem = project3DPoint(wx, wy, 0.62, camera, w, h);
  const crown = project3DPoint(wx, wy, 1.38, camera, w, h);
  const s = camera.zoom;

  ctx.save();
  ctx.strokeStyle = "#15803d";
  ctx.lineWidth = Math.max(1.8, 2.4 * s);
  ctx.beginPath();
  ctx.moveTo(stem.x, stem.y);
  ctx.lineTo(crown.x, crown.y);
  ctx.stroke();

  const leaves = [
    { dx: -11, dy: 4, rx: 9, ry: 4.5, rot: -0.45, col: "#15803d" },
    { dx: 11, dy: 4, rx: 9, ry: 4.5, rot: 0.45, col: "#16a34a" },
    { dx: -9, dy: -4, rx: 8.5, ry: 4.2, rot: -0.25, col: "#22c55e" },
    { dx: 9, dy: -4, rx: 8.5, ry: 4.2, rot: 0.25, col: "#22c55e" },
    { dx: 0, dy: -9, rx: 7.5, ry: 5.5, rot: 0, col: "#4ade80" },
    { dx: 0, dy: 2, rx: 7, ry: 4, rot: 0, col: "#16a34a" },
  ];
  for (const lf of leaves) {
    ctx.beginPath();
    ctx.ellipse(
      crown.x + lf.dx * s,
      crown.y + lf.dy * s,
      lf.rx * s,
      lf.ry * s,
      lf.rot,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = lf.col;
    ctx.fill();
    ctx.strokeStyle = "rgba(5,46,22,0.5)";
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Menggambar rak buku 3D terisi deretan buku warna-warni di dinding kantor.
 */
function drawBookshelf3D(
  ctx: CanvasRenderingContext2D,
  camera: Office3DCamera,
  w: number,
  h: number,
  wx: number,
  wy: number,
  alongY: boolean,
) {
  const sx = alongY ? 0.55 : 2.1;
  const sy = alongY ? 2.1 : 0.55;
  drawBox3D(ctx, camera, w, h, wx, wy, 0, sx, sy, 2.35, {
    top: "#7c4a2d",
    front: "#4a2a19",
    side: "#5c3520",
    stroke: "rgba(255,255,255,0.1)",
  });
  const bookColors = ["#38bdf8", "#a78bfa", "#f472b6", "#fbbf24", "#34d399"];
  for (let shelf = 0; shelf < 3; shelf += 1) {
    const z = 0.45 + shelf * 0.62;
    for (let b = 0; b < 4; b += 1) {
      const offset = -0.65 + b * 0.44;
      const bx = alongY ? wx + 0.12 : wx + offset;
      const by = alongY ? wy + offset : wy + 0.12;
      const col = bookColors[(shelf * 3 + b) % bookColors.length];
      drawBox3D(
        ctx,
        camera,
        w,
        h,
        bx,
        by,
        z,
        alongY ? 0.36 : 0.28,
        alongY ? 0.28 : 0.36,
        0.44,
        {
          top: shadeHex(col, 1.15),
          front: col,
          side: shadeHex(col, 0.78),
        },
      );
    }
  }
}

/**
 * Menggambar kursi kantor/gaming 3D dengan kaki, dudukan, dan sandaran ergonomis.
 */
function drawOfficeChair3D(
  ctx: CanvasRenderingContext2D,
  camera: Office3DCamera,
  w: number,
  h: number,
  wx: number,
  wy: number,
  accent: string,
) {
  // Tiang roda
  drawBox3D(ctx, camera, w, h, wx, wy, 0, 0.18, 0.18, 0.42, {
    top: "#475569",
    front: "#1e293b",
    side: "#0f172a",
  });
  // Dudukan empuk
  drawBox3D(ctx, camera, w, h, wx, wy, 0.42, 0.72, 0.72, 0.14, {
    top: "#334155",
    front: "#1e293b",
    side: "#0f172a",
    stroke: `${accent}66`,
  });
  // Sandaran punggung ergonomis di belakang
  drawBox3D(ctx, camera, w, h, wx, wy + 0.3, 0.56, 0.68, 0.14, 0.74, {
    top: accent,
    front: "#1e293b",
    side: "#0f172a",
    stroke: `${accent}88`,
  });
}

/**
 * Menggambar meja workstation 3D berkaki 4, keyboard, mug, & dual/triple monitor dengan UI mini hidup!
 */
function drawWorkstation3D(
  ctx: CanvasRenderingContext2D,
  camera: Office3DCamera,
  w: number,
  h: number,
  params: {
    role: EmployeeRole;
    wx: number;
    wy: number;
    agent: SimulatedEmployeeAgent;
    glowColor: string;
    glowSoft: string;
    isSelected: boolean;
    isHovered: boolean;
    timeSec: number;
    animate: boolean;
  },
) {
  const {
    role,
    wx,
    wy,
    agent,
    glowColor,
    glowSoft,
    isSelected,
    isHovered,
    timeSec,
    animate,
  } = params;
  const deskY = wy - 0.88;
  const deskW = role === "creative_director" || role === "video_editor" ? 2.65 : 2.15;
  const deskD = 1.05;
  const isHoloDesk = role === "animator" || role === "manager";
  const isRunning = agent.status === "running";
  const profile = EMPLOYEE_SKILL_PROFILES[role];

  // 1. Karpet zona lantai 3D
  const padPts = [
    project3DPoint(wx - deskW * 0.66, wy - 1.55, 0.02, camera, w, h),
    project3DPoint(wx + deskW * 0.66, wy - 1.55, 0.02, camera, w, h),
    project3DPoint(wx + deskW * 0.66, wy + 0.95, 0.02, camera, w, h),
    project3DPoint(wx - deskW * 0.66, wy + 0.95, 0.02, camera, w, h),
  ];
  drawPolygon(
    ctx,
    padPts,
    isSelected || isHovered ? "rgba(139,92,246,0.22)" : glowSoft,
    isSelected ? "#c4b5fd" : isHovered ? "#67e8f9" : `${glowColor}55`,
    isSelected ? 1.8 : 0.9,
  );

  // 2. Kursi kantor 3D tepat di posisi duduk
  drawOfficeChair3D(ctx, camera, w, h, wx, wy + 0.25, profile.avatarPalette.accent);

  // 3. Kaki meja metal 4 buah (membuat meja terasa 3D melayang realistis, bukan balok padat!)
  const legOffX = deskW * 0.43;
  const legOffY = deskD * 0.38;
  const legCol = isHoloDesk
    ? { top: "#38bdf8", front: "#0f294a", side: "#081a33" }
    : { top: "#475569", front: "#1e293b", side: "#0f172a" };
  drawBox3D(ctx, camera, w, h, wx - legOffX, deskY - legOffY, 0, 0.14, 0.14, 0.84, legCol);
  drawBox3D(ctx, camera, w, h, wx + legOffX, deskY - legOffY, 0, 0.14, 0.14, 0.84, legCol);
  drawBox3D(ctx, camera, w, h, wx - legOffX, deskY + legOffY, 0, 0.14, 0.14, 0.84, legCol);
  drawBox3D(ctx, camera, w, h, wx + legOffX, deskY + legOffY, 0, 0.14, 0.14, 0.84, legCol);

  // 4. Permukaan meja 3D elegan
  drawBox3D(
    ctx,
    camera,
    w,
    h,
    wx,
    deskY,
    0.84,
    deskW,
    deskD,
    0.16,
    isHoloDesk
      ? {
          top: "#1d4ed8",
          front: "#0f172a",
          side: "#1e3a8a",
          stroke: "#38bdf8",
        }
      : {
          top: "#9c6644",
          front: "#583520",
          side: "#74472c",
          stroke: "rgba(255,255,255,0.16)",
        },
  );

  // Keyboard & Mug Kopi di atas meja
  drawBox3D(ctx, camera, w, h, wx - 0.12, deskY + 0.22, 1.0, 0.72, 0.25, 0.05, {
    top: "#334155",
    front: "#0f172a",
    side: "#1e293b",
    stroke: isRunning ? "#38bdf8" : undefined,
  });
  drawBox3D(ctx, camera, w, h, wx + deskW * 0.34, deskY + 0.2, 1.0, 0.18, 0.18, 0.22, {
    top: "#f8fafc",
    front: profile.avatarPalette.accent,
    side: shadeHex(profile.avatarPalette.accent, 0.8),
  });

  // 5. Dual / Triple Monitor 3D dengan layar UI mini hidup!
  const screenColor = isRunning
    ? "#22d3ee"
    : agent.status === "failed" || agent.status === "blocked"
      ? "#fb7185"
      : agent.status === "waiting_user"
        ? "#fbbf24"
        : role === "quality_control"
          ? "#34d399"
          : "#38bdf8";
  const monitorOffsets =
    role === "visual_designer" ? [-0.68, 0, 0.68] : [-0.46, 0.46];

  for (let mIdx = 0; mIdx < monitorOffsets.length; mIdx += 1) {
    const ox = monitorOffsets[mIdx];
    // Stand monitor
    drawBox3D(ctx, camera, w, h, wx + ox, deskY - 0.16, 1.0, 0.14, 0.14, 0.24, {
      top: "#475569",
      front: "#1e293b",
      side: "#0f172a",
    });
    // Bingkai layar monitor
    drawBox3D(ctx, camera, w, h, wx + ox, deskY - 0.16, 1.2, 0.68, 0.12, 0.56, {
      top: "#334155",
      front: "#091224",
      side: "#1e293b",
      stroke: "#475569",
    });
    // Layar menyala + grafik UI mini aktif di tengah layar
    const scrPt = project3DPoint(wx + ox, deskY - 0.08, 1.48, camera, w, h);
    const s = camera.zoom;
    ctx.save();
    ctx.fillStyle = screenColor;
    ctx.globalAlpha = isRunning ? 0.92 : 0.62;
    ctx.fillRect(scrPt.x - 8 * s, scrPt.y - 5 * s, 16 * s, 10 * s);
    // Bar grafik / timeline mini di dalam layar
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = "#080d18";
    const pulse = animate ? Math.sin(timeSec * 5 + mIdx * 2) * 2.2 : 0;
    ctx.fillRect(scrPt.x - 6 * s, scrPt.y - 3 * s, (8 + pulse) * s, 2 * s);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(scrPt.x - 6 * s, scrPt.y + 0.5 * s, (11 - pulse * 0.6) * s, 1.8 * s);
    ctx.restore();
  }

  // Properti ikonik khusus divisi
  if (role === "voice_artist") {
    // Boom mic kondensor studio emas
    drawBox3D(ctx, camera, w, h, wx + 0.92, deskY + 0.08, 1.0, 0.12, 0.12, 0.78, {
      top: "#fbbf24",
      front: "#475569",
      side: "#334155",
    });
    const micHead = project3DPoint(wx + 0.82, deskY + 0.12, 1.78, camera, w, h);
    ctx.beginPath();
    ctx.arc(micHead.x, micHead.y, 4.2 * camera.zoom, 0, Math.PI * 2);
    ctx.fillStyle = "#fbbf24";
    ctx.fill();
  } else if (role === "creative_director") {
    // Kamera studio di atas tripod 3D
    drawBox3D(ctx, camera, w, h, wx + 1.55, deskY + 0.3, 0, 0.16, 0.16, 1.32, {
      top: "#64748b",
      front: "#334155",
      side: "#1e293b",
    });
    drawBox3D(ctx, camera, w, h, wx + 1.55, deskY + 0.3, 1.32, 0.44, 0.32, 0.3, {
      top: "#f472b6",
      front: "#1e293b",
      side: "#0f172a",
      stroke: "#f472b6",
    });
  } else if (role === "quality_control") {
    // Monitor audit QC raksasa dengan ikon centang hijau / tanda seru merah
    drawBox3D(ctx, camera, w, h, wx + 1.15, deskY - 0.35, 0.98, 0.92, 0.16, 1.12, {
      top: "#1e293b",
      front: agent.status === "failed" ? "#f43f5e" : "#10b981",
      side: "#0f172a",
      stroke: "#6ee7b7",
    });
    const qcPt = project3DPoint(wx + 1.15, deskY - 0.25, 1.54, camera, w, h);
    ctx.save();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(1.8, 2.2 * camera.zoom);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    if (agent.status === "failed") {
      ctx.moveTo(qcPt.x, qcPt.y - 5 * camera.zoom);
      ctx.lineTo(qcPt.x, qcPt.y + 2 * camera.zoom);
    } else {
      ctx.moveTo(qcPt.x - 5 * camera.zoom, qcPt.y);
      ctx.lineTo(qcPt.x - 1 * camera.zoom, qcPt.y + 4 * camera.zoom);
      ctx.lineTo(qcPt.x + 6 * camera.zoom, qcPt.y - 4 * camera.zoom);
    }
    ctx.stroke();
    ctx.restore();
  } else if (role === "social_publisher") {
    // Tiang sinyal siaran sosial media & 3 indikator platform (YT/TT/IG)
    drawBox3D(ctx, camera, w, h, wx + 1.05, deskY - 0.15, 0.98, 0.16, 0.16, 0.96, {
      top: "#38bdf8",
      front: "#0284c7",
      side: "#0369a1",
      stroke: "#7dd3fc",
    });
    const beaconPt = project3DPoint(wx + 1.05, deskY - 0.15, 1.98, camera, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(beaconPt.x, beaconPt.y, 4.4 * camera.zoom, 0, Math.PI * 2);
    ctx.fillStyle = "#38bdf8";
    ctx.fill();
    ctx.strokeStyle = "rgba(125,211,252,0.55)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(
      beaconPt.x,
      beaconPt.y,
      (7.2 + (animate ? Math.sin(timeSec * 4) * 1.6 : 0)) * camera.zoom,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();
  }

  // 6. Label workstation rapi di tepi depan karpet lantai (TIDAK menutup wajah karakter!)
  const labelPt = project3DPoint(wx, wy + 1.12, 0.08, camera, w, h);
  const info = ROLE_STATION_TITLES[role];
  ctx.save();
  ctx.font = `700 ${Math.max(8.5, Math.round(9.5 * camera.zoom))}px Inter, system-ui, sans-serif`;
  const textW = ctx.measureText(info.title).width;
  const pillW = textW + 16;
  const pillH = Math.max(15, Math.round(16 * camera.zoom));
  drawRoundedRectPath(ctx, labelPt.x - pillW / 2, labelPt.y - pillH / 2, pillW, pillH, 5);
  ctx.fillStyle = "rgba(7,12,24,0.88)";
  ctx.fill();
  ctx.strokeStyle = isSelected ? "#c4b5fd" : `${glowColor}88`;
  ctx.lineWidth = isSelected ? 1.5 : 0.9;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(labelPt.x - pillW / 2 + 6, labelPt.y, 2.5, 0, Math.PI * 2);
  ctx.fillStyle = glowColor;
  ctx.fill();

  ctx.fillStyle = "#e2e8f0";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(info.title, labelPt.x - pillW / 2 + 11.5, labelPt.y + 0.5);
  ctx.restore();
}

/**
 * Menggambar figur Chibi 3D Artikulasi (kepala bulat ekspresif + mata berkedip + rambut bervolume
 * + jaket 3D + 2 lengan terpisah mengetik/berjalan + sepatu + aksesori divisi).
 */
function drawArticulatedCharacter3D(
  ctx: CanvasRenderingContext2D,
  params: {
    agent: SimulatedEmployeeAgent;
    wx: number;
    wy: number;
    camera: Office3DCamera;
    width: number;
    height: number;
    palette: {
      shirt: string;
      hair: string;
      skin: string;
      accent: string;
      accessory: string;
    };
    shortLabel: string;
    glowColor: string;
    isSelected: boolean;
    isHovered: boolean;
    animate: boolean;
    timeSec: number;
  },
) {
  const {
    agent,
    wx,
    wy,
    camera,
    width,
    height,
    palette,
    shortLabel,
    glowColor,
    isSelected,
    isHovered,
    animate,
    timeSec,
  } = params;

  const isWalking = agent.path.length > 0;
  const isWorking = agent.activity === "working";
  const bobZ =
    animate && isWalking
      ? Math.abs(Math.sin(agent.walkCycle)) * 0.2
      : animate && isWorking
        ? Math.sin(agent.walkCycle * 1.4) * 0.05
        : 0;
  const legSwing = animate && isWalking ? Math.sin(agent.walkCycle) * 0.26 : 0;
  const armSwing =
    animate && isWalking
      ? -Math.sin(agent.walkCycle) * 0.22
      : animate && isWorking
        ? Math.sin(agent.walkCycle * 2.6) * 0.12
        : 0;
  const s = camera.zoom;

  // 1. Bayangan lembut & ring status pijakan di lantai 3D
  const footPt = project3DPoint(wx, wy, 0.04, camera, width, height);
  ctx.beginPath();
  ctx.ellipse(footPt.x, footPt.y, 12 * s, 7 * s, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(2,6,23,0.62)";
  ctx.fill();

  if (isSelected || isHovered || agent.status === "running" || agent.status === "waiting_user") {
    const pulseR = (15 + (animate ? Math.sin(timeSec * 4.5) * 2.2 : 0)) * s;
    ctx.beginPath();
    ctx.ellipse(footPt.x, footPt.y, pulseR, pulseR * 0.56, 0, 0, Math.PI * 2);
    ctx.strokeStyle = isSelected ? "#e9d5ff" : glowColor;
    ctx.lineWidth = isSelected ? 2.2 : 1.5;
    ctx.stroke();
  }

  // 2. Sepatu & Kaki 3D kiri/kanan terpisah
  drawBox3D(ctx, camera, width, height, wx - 0.16, wy + legSwing * 0.5, 0, 0.22, 0.3, 0.16, {
    top: "#475569",
    front: "#0f172a",
    side: "#020617",
  });
  drawBox3D(ctx, camera, width, height, wx + 0.16, wy - legSwing * 0.5, 0, 0.22, 0.3, 0.16, {
    top: "#475569",
    front: "#0f172a",
    side: "#020617",
  });
  drawBox3D(ctx, camera, width, height, wx - 0.16, wy + legSwing * 0.4, 0.16, 0.2, 0.22, 0.44, {
    top: "#334155",
    front: "#1e293b",
    side: "#0f172a",
  });
  drawBox3D(ctx, camera, width, height, wx + 0.16, wy - legSwing * 0.4, 0.16, 0.2, 0.22, 0.44, {
    top: "#334155",
    front: "#1e293b",
    side: "#0f172a",
  });

  // 3. Torso Jaket / Hoodie 3D berkerah & strip aksen
  drawBox3D(ctx, camera, width, height, wx, wy, 0.6 + bobZ, 0.64, 0.42, 0.68, {
    top: shadeHex(palette.shirt, 1.18),
    front: palette.shirt,
    side: shadeHex(palette.shirt, 0.75),
    stroke: "rgba(15,23,42,0.45)",
  });
  // Kerah / Strip zipper aksen neon
  drawBox3D(ctx, camera, width, height, wx, wy + 0.16, 0.72 + bobZ, 0.16, 0.14, 0.54, {
    top: palette.accent,
    front: palette.accent,
    side: shadeHex(palette.accent, 0.8),
  });

  // 4. Lengan Kiri & Kanan 3D Artikulasi (mengayun saat jalan / mengetik ke depan saat working)
  const typingReach = isWorking ? -0.22 : 0;
  drawBox3D(
    ctx,
    camera,
    width,
    height,
    wx - 0.42,
    wy + typingReach + armSwing * 0.6,
    0.72 + bobZ,
    0.18,
    0.2,
    0.5,
    {
      top: shadeHex(palette.shirt, 1.12),
      front: shadeHex(palette.shirt, 0.92),
      side: shadeHex(palette.shirt, 0.72),
    },
  );
  drawBox3D(
    ctx,
    camera,
    width,
    height,
    wx + 0.42,
    wy + typingReach - armSwing * 0.6,
    0.72 + bobZ,
    0.18,
    0.2,
    0.5,
    {
      top: shadeHex(palette.shirt, 1.12),
      front: shadeHex(palette.shirt, 0.92),
      side: shadeHex(palette.shirt, 0.72),
    },
  );

  // 5. Kepala 3D Bulat-Berdimensi (Chibi Stylized Sphere + Wajah Ekspresif + Mata Berkedip + Rambut!)
  const headCenter = project3DPoint(wx, wy, 1.66 + bobZ, camera, width, height);
  const headR = 11.5 * s;

  ctx.save();
  // Shading 3D bola kepala
  const headGrad = ctx.createRadialGradient(
    headCenter.x - headR * 0.3,
    headCenter.y - headR * 0.3,
    headR * 0.15,
    headCenter.x,
    headCenter.y,
    headR,
  );
  headGrad.addColorStop(0, shadeHex(palette.skin, 1.08));
  headGrad.addColorStop(0.72, palette.skin);
  headGrad.addColorStop(1, shadeHex(palette.skin, 0.78));
  ctx.beginPath();
  ctx.arc(headCenter.x, headCenter.y, headR, 0, Math.PI * 2);
  ctx.fillStyle = headGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(15,23,42,0.55)";
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Gaya rambut 3D bervolume & poni
  ctx.beginPath();
  ctx.arc(headCenter.x, headCenter.y - headR * 0.12, headR * 1.04, Math.PI * 0.95, Math.PI * 2.05);
  ctx.lineTo(headCenter.x + headR * 0.95, headCenter.y - headR * 0.1);
  ctx.quadraticCurveTo(headCenter.x + headR * 0.35, headCenter.y - headR * 0.55, headCenter.x, headCenter.y - headR * 0.22);
  ctx.quadraticCurveTo(headCenter.x - headR * 0.45, headCenter.y - headR * 0.58, headCenter.x - headR * 0.98, headCenter.y - headR * 0.08);
  ctx.closePath();
  ctx.fillStyle = palette.hair;
  ctx.fill();

  // Mata ekspresif + kedip alami
  const faceDirX = agent.facing === "left" ? -1.8 * s : 1.8 * s;
  const blinkCycle = (timeSec * 0.9 + wx * 0.7) % 4.2;
  const isBlinking = animate && blinkCycle > 4.04;
  const eyeY = headCenter.y + 1.4 * s;
  const leftEyeX = headCenter.x + faceDirX - 3.6 * s;
  const rightEyeX = headCenter.x + faceDirX + 3.6 * s;

  if (isBlinking) {
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 2 * s, eyeY);
    ctx.lineTo(leftEyeX + 2 * s, eyeY);
    ctx.moveTo(rightEyeX - 2 * s, eyeY);
    ctx.lineTo(rightEyeX + 2 * s, eyeY);
    ctx.stroke();
  } else {
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(leftEyeX, eyeY, 1.9 * s, 0, Math.PI * 2);
    ctx.arc(rightEyeX, eyeY, 1.9 * s, 0, Math.PI * 2);
    ctx.fill();
    // Kilau mata putih
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(leftEyeX - 0.6 * s, eyeY - 0.6 * s, 0.7 * s, 0, Math.PI * 2);
    ctx.arc(rightEyeX - 0.6 * s, eyeY - 0.6 * s, 0.7 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pipi hangat & senyum/fokus
  ctx.fillStyle = "rgba(244,114,182,0.28)";
  ctx.beginPath();
  ctx.arc(leftEyeX - 1.5 * s, eyeY + 2.8 * s, 1.7 * s, 0, Math.PI * 2);
  ctx.arc(rightEyeX + 1.5 * s, eyeY + 2.8 * s, 1.7 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#7c2d12";
  ctx.lineWidth = 1.1 * s;
  ctx.beginPath();
  ctx.arc(headCenter.x + faceDirX, eyeY + 3.2 * s, 2.2 * s, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // 6. Aksesori Ikonik 3D di Kepala/Tubuh per Divisi
  if (palette.accessory === "headset") {
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath();
    ctx.arc(headCenter.x, headCenter.y - 1 * s, headR * 1.08, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.fillRect(headCenter.x - headR * 1.18, headCenter.y - 2 * s, 3.2 * s, 6.2 * s);
    ctx.fillRect(headCenter.x + headR * 0.9, headCenter.y - 2 * s, 3.2 * s, 6.2 * s);
  } else if (palette.accessory === "glasses") {
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.3 * s;
    ctx.strokeRect(leftEyeX - 2.8 * s, eyeY - 2.2 * s, 5.6 * s, 4.4 * s);
    ctx.strokeRect(rightEyeX - 2.8 * s, eyeY - 2.2 * s, 5.6 * s, 4.4 * s);
    ctx.beginPath();
    ctx.moveTo(leftEyeX + 2.8 * s, eyeY);
    ctx.lineTo(rightEyeX - 2.8 * s, eyeY);
    ctx.stroke();
  } else if (palette.accessory === "cap") {
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(headCenter.x, headCenter.y - headR * 0.35, headR * 1.05, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(headCenter.x - headR * 0.6, headCenter.y - headR * 0.45, headR * 1.75, 2.8 * s);
  }
  ctx.restore();

  // Perisai QC 3D atau Paket Artefak Emas 3D saat Handoff
  if (palette.accessory === "shield") {
    drawBox3D(ctx, camera, width, height, wx + 0.52, wy + 0.1, 0.72 + bobZ, 0.16, 0.32, 0.48, {
      top: "#86efac",
      front: "#4ade80",
      side: "#16a34a",
    });
  }
  if (agent.carryingLabel) {
    drawBox3D(ctx, camera, width, height, wx + 0.42, wy + 0.25, 0.85 + bobZ, 0.44, 0.34, 0.3, {
      top: "#fef08a",
      front: "#facc15",
      side: "#ca8a04",
      stroke: "#854d0e",
    });
  }

  // Tag nama mengambang HANYA saat berjalan / di-hover / dipilih (dan tidak tumpang tindih dengan speech bubble)
  if ((isWalking && !agent.speechBubble) || isSelected || isHovered) {
    ctx.save();
    ctx.font = "700 9px Inter, system-ui, sans-serif";
    const tw = ctx.measureText(shortLabel).width + 12;
    drawRoundedRectPath(ctx, headCenter.x - tw / 2, headCenter.y - headR - 17 * s, tw, 14, 5);
    ctx.fillStyle = "rgba(8,13,26,0.92)";
    ctx.fill();
    ctx.strokeStyle = isSelected ? "#c4b5fd" : glowColor;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(shortLabel, headCenter.x, headCenter.y - headR - 10 * s);
    ctx.restore();
  }
}

/**
 * Menggambar seluruh Diorama Kantor 3D Albet AI Studio (lantai granit neon, dinding berdetail peta dunia,
 * whiteboard flowchart, logo neon 3D, galeri 6 frame, pintu neon, sofa, kucing tidur, tanaman berdaun,
 * Central Holo Hub 3D berputar, 10 workstation detail, & 10 karakter 3D artikulasi).
 */
export function renderOffice3DScene(
  ctx: CanvasRenderingContext2D,
  params: {
    width: number;
    height: number;
    camera: Office3DCamera;
    simState: OfficeSimulationState;
    selectedRole: EmployeeRole | null;
    hoveredRole: EmployeeRole | null;
    timeSec: number;
    animate: boolean;
    activeRoom?: BuildingRoomId;
  },
): Office3DHitTarget[] {
  const {
    width,
    height,
    camera,
    simState,
    selectedRole,
    hoveredRole,
    timeSec,
    animate,
    activeRoom = "workspace",
  } = params;

  const hitTargets: Office3DHitTarget[] = [];
  const roomDef = getBuildingRoomById(activeRoom);
  const roomTheme: Record<
    BuildingRoomId,
    {
      bgTop: string;
      floorTop: string;
      tileA: string;
      tileB: string;
      ledLeft: string;
      ledRight: string;
      signTitle: string;
      signSub: string;
      glowColor: string;
    }
  > = {
    workspace: {
      bgTop: "#1a1e3e",
      floorTop: "#1a1d36",
      tileA: "rgba(40,45,82,0.34)",
      tileB: "rgba(22,25,48,0.22)",
      ledLeft: "#8b5cf6",
      ledRight: "#c084fc",
      signTitle: "ALBET AI",
      signSub: "LT.1 · RUANG KERJA",
      glowColor: "rgba(34,211,238,0.32)",
    },
    meeting_room: {
      bgTop: "#1d1842",
      floorTop: "#1b1938",
      tileA: "rgba(67,56,120,0.32)",
      tileB: "rgba(25,24,56,0.24)",
      ledLeft: "#818cf8",
      ledRight: "#a78bfa",
      signTitle: "ALBET HQ",
      signSub: "LT.2 · RUANG RAPAT",
      glowColor: "rgba(167,139,250,0.3)",
    },
    break_room: {
      bgTop: "#261c2e",
      floorTop: "#282030",
      tileA: "rgba(120,76,42,0.28)",
      tileB: "rgba(74,48,34,0.22)",
      ledLeft: "#f59e0b",
      ledRight: "#fbbf24",
      signTitle: "ALBET CAFE",
      signSub: "LT.3 · ISTIRAHAT & KOPI",
      glowColor: "rgba(245,158,11,0.26)",
    },
    refreshing_zone: {
      bgTop: "#24143a",
      floorTop: "#1f1535",
      tileA: "rgba(192,38,211,0.2)",
      tileB: "rgba(30,27,75,0.26)",
      ledLeft: "#ec4899",
      ledRight: "#22d3ee",
      signTitle: "PLAY ZONE",
      signSub: "LT.4 · REFRESHING",
      glowColor: "rgba(236,72,153,0.28)",
    },
    research_lab: {
      bgTop: "#102835",
      floorTop: "#122334",
      tileA: "rgba(16,185,129,0.2)",
      tileB: "rgba(15,35,54,0.26)",
      ledLeft: "#10b981",
      ledRight: "#38bdf8",
      signTitle: "IDEATION",
      signSub: "LT.5 · LAB RISET",
      glowColor: "rgba(52,211,153,0.28)",
    },
  };
  const theme = roomTheme[activeRoom];

  // 1. Latar studio malam neon dalam sesuai lantai gedung
  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    width * 0.06,
    width * 0.5,
    height * 0.5,
    width * 0.72,
  );
  bgGrad.addColorStop(0, theme.bgTop);
  bgGrad.addColorStop(0.55, "#0d1126");
  bgGrad.addColorStop(1, "#060814");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Plinth & Lantai Granit/Parket 3D
  drawBox3D(
    ctx,
    camera,
    width,
    height,
    0,
    0,
    -0.68,
    WORLD_HALF_SPAN * 2,
    WORLD_HALF_SPAN * 2,
    0.68,
    {
      top: theme.floorTop,
      front: "#0f1124",
      side: "#14162c",
      stroke: "rgba(99,102,241,0.24)",
    },
  );

  // Ubin checkerboard halus + jalur koridor neon samar
  const tileCount = 10;
  const tileSize = (WORLD_HALF_SPAN * 2) / tileCount;
  for (let ix = 0; ix < tileCount; ix += 1) {
    for (let iy = 0; iy < tileCount; iy += 1) {
      const tx0 = -WORLD_HALF_SPAN + ix * tileSize;
      const ty0 = -WORLD_HALF_SPAN + iy * tileSize;
      const p0 = project3DPoint(tx0, ty0, 0.01, camera, width, height);
      const p1 = project3DPoint(tx0 + tileSize, ty0, 0.01, camera, width, height);
      const p2 = project3DPoint(tx0 + tileSize, ty0 + tileSize, 0.01, camera, width, height);
      const p3 = project3DPoint(tx0, ty0 + tileSize, 0.01, camera, width, height);
      const isAlt = (ix + iy) % 2 === 0;
      drawPolygon(
        ctx,
        [p0, p1, p2, p3],
        isAlt ? theme.tileA : theme.tileB,
        "rgba(129,140,248,0.08)",
        0.65,
      );
    }
  }

  // Cahaya pantulan radial di tengah ruangan
  const hubWorld = simPercentToWorld(
    OFFICE_WAYPOINTS.central_hub.x,
    OFFICE_WAYPOINTS.central_hub.y,
  );
  const hubFloor = project3DPoint(hubWorld.wx, hubWorld.wy, 0.02, camera, width, height);
  const floorGlowR = Math.max(48, width * 0.24 * camera.zoom);
  const floorGlow = ctx.createRadialGradient(
    hubFloor.x,
    hubFloor.y,
    8,
    hubFloor.x,
    hubFloor.y,
    floorGlowR,
  );
  floorGlow.addColorStop(0, theme.glowColor);
  floorGlow.addColorStop(0.45, "rgba(139,92,246,0.12)");
  floorGlow.addColorStop(1, "rgba(139,92,246,0)");
  ctx.fillStyle = floorGlow;
  ctx.beginPath();
  ctx.arc(hubFloor.x, hubFloor.y, floorGlowR, 0, Math.PI * 2);
  ctx.fill();

  // 3. Dinding 3D Belakang (Kiri wx = -9.8 & Kanan wy = -9.8) dengan dekorasi detail!
  const wallH = 4.6;
  const viewX = Math.sin(camera.yawRad);
  const viewY = Math.cos(camera.yawRad);

  if (viewX <= 0.65) {
    drawBox3D(
      ctx,
      camera,
      width,
      height,
      -WORLD_HALF_SPAN - 0.28,
      0,
      0,
      0.56,
      WORLD_HALF_SPAN * 2,
      wallH,
      {
        top: "#28254b",
        front: "#181732",
        side: "#1e1d3e",
        stroke: "rgba(139,92,246,0.25)",
      },
    );

    // Strip LED neon atas dinding kiri sesuai lantai gedung
    const ledA = project3DPoint(-WORLD_HALF_SPAN + 0.02, -WORLD_HALF_SPAN, wallH - 0.14, camera, width, height);
    const ledB = project3DPoint(-WORLD_HALF_SPAN + 0.02, WORLD_HALF_SPAN, wallH - 0.14, camera, width, height);
    ctx.save();
    ctx.strokeStyle = theme.ledLeft;
    ctx.shadowColor = theme.ledLeft;
    ctx.shadowBlur = 14;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(ledA.x, ledA.y);
    ctx.lineTo(ledB.x, ledB.y);
    ctx.stroke();
    ctx.restore();

    // Layar Peta Dunia Neon Biru Detail (Grid + 5 Benua + Garis Koneksi Sinyal!)
    const mapPts = [
      project3DPoint(-WORLD_HALF_SPAN + 0.06, -7.2, 1.55, camera, width, height),
      project3DPoint(-WORLD_HALF_SPAN + 0.06, -1.6, 1.55, camera, width, height),
      project3DPoint(-WORLD_HALF_SPAN + 0.06, -1.6, 3.95, camera, width, height),
      project3DPoint(-WORLD_HALF_SPAN + 0.06, -7.2, 3.95, camera, width, height),
    ];
    drawPolygon(ctx, mapPts, "#071836", "#38bdf8", 1.8);
    // Grid lintang/bujur peta dunia
    for (let gy = -6.2; gy <= -2.4; gy += 1.2) {
      const g0 = project3DPoint(-WORLD_HALF_SPAN + 0.08, gy, 1.6, camera, width, height);
      const g1 = project3DPoint(-WORLD_HALF_SPAN + 0.08, gy, 3.9, camera, width, height);
      ctx.strokeStyle = "rgba(56,189,248,0.18)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(g0.x, g0.y);
      ctx.lineTo(g1.x, g1.y);
      ctx.stroke();
    }
    const nodes = [
      { y: -6.1, z: 3.15, r: 10 },
      { y: -4.9, z: 2.35, r: 7 },
      { y: -3.9, z: 3.05, r: 11 },
      { y: -3.1, z: 2.25, r: 8 },
      { y: -2.2, z: 2.85, r: 8 },
    ];
    const nodeScreenPts = nodes.map((n) =>
      project3DPoint(-WORLD_HALF_SPAN + 0.1, n.y, n.z, camera, width, height),
    );
    ctx.save();
    ctx.strokeStyle = "rgba(103,232,249,0.5)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    nodeScreenPts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    nodeScreenPts.forEach((pt, idx) => {
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, nodes[idx].r * camera.zoom, nodes[idx].r * 0.58 * camera.zoom, -0.25, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(56,189,248,0.45)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, (2.2 + (animate ? Math.sin(timeSec * 3.5 + idx) * 0.9 : 0)) * camera.zoom, 0, Math.PI * 2);
      ctx.fillStyle = "#67e8f9";
      ctx.fill();
    });
    ctx.restore();

    // Jendela Kota Malam Neon di belakang Visual Design
    const winPts = [
      project3DPoint(-WORLD_HALF_SPAN + 0.06, 0.8, 1.45, camera, width, height),
      project3DPoint(-WORLD_HALF_SPAN + 0.06, 5.4, 1.45, camera, width, height),
      project3DPoint(-WORLD_HALF_SPAN + 0.06, 5.4, 3.9, camera, width, height),
      project3DPoint(-WORLD_HALF_SPAN + 0.06, 0.8, 3.9, camera, width, height),
    ];
    drawPolygon(ctx, winPts, "#0b1433", "rgba(129,140,248,0.65)", 1.5);
    // Siluet gedung & bintang di balik jendela
    const bldgs = [
      { y0: 1.2, y1: 2.1, h: 2.9 },
      { y0: 2.2, y1: 3.3, h: 3.45 },
      { y0: 3.5, y1: 4.9, h: 2.75 },
    ];
    for (const b of bldgs) {
      drawPolygon(
        ctx,
        [
          project3DPoint(-WORLD_HALF_SPAN + 0.08, b.y0, 1.7, camera, width, height),
          project3DPoint(-WORLD_HALF_SPAN + 0.08, b.y1, 1.7, camera, width, height),
          project3DPoint(-WORLD_HALF_SPAN + 0.08, b.y1, b.h, camera, width, height),
          project3DPoint(-WORLD_HALF_SPAN + 0.08, b.y0, b.h, camera, width, height),
        ],
        "rgba(30,41,82,0.92)",
        "rgba(56,189,248,0.28)",
        0.7,
      );
    }
  }

  if (viewY >= -0.65) {
    drawBox3D(
      ctx,
      camera,
      width,
      height,
      0,
      -WORLD_HALF_SPAN - 0.28,
      0,
      WORLD_HALF_SPAN * 2,
      0.56,
      wallH,
      {
        top: "#2d2a54",
        front: "#1f1d40",
        side: "#161530",
        stroke: "rgba(139,92,246,0.25)",
      },
    );

    // Strip LED neon atas dinding kanan sesuai lantai gedung
    const ledC = project3DPoint(-WORLD_HALF_SPAN, -WORLD_HALF_SPAN + 0.02, wallH - 0.14, camera, width, height);
    const ledD = project3DPoint(WORLD_HALF_SPAN, -WORLD_HALF_SPAN + 0.02, wallH - 0.14, camera, width, height);
    ctx.save();
    ctx.strokeStyle = theme.ledRight;
    ctx.shadowColor = theme.ledRight;
    ctx.shadowBlur = 15;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(ledC.x, ledC.y);
    ctx.lineTo(ledD.x, ledD.y);
    ctx.stroke();
    ctx.restore();

    // Papan Whiteboard Berisi Diagram Flowchart Warna-Warni (belakang Scriptwriting)
    const boardPts = [
      project3DPoint(-5.6, -WORLD_HALF_SPAN + 0.06, 1.55, camera, width, height),
      project3DPoint(-1.2, -WORLD_HALF_SPAN + 0.06, 1.55, camera, width, height),
      project3DPoint(-1.2, -WORLD_HALF_SPAN + 0.06, 3.65, camera, width, height),
      project3DPoint(-5.6, -WORLD_HALF_SPAN + 0.06, 3.65, camera, width, height),
    ];
    drawPolygon(ctx, boardPts, "#f1f5f9", "#64748b", 1.8);
    // Sticky notes & diagram alur warna di whiteboard
    const notes = [
      { x0: -5.2, x1: -4.2, z0: 2.75, z1: 3.3, col: "#38bdf8" },
      { x0: -3.8, x1: -2.8, z0: 2.75, z1: 3.3, col: "#a78bfa" },
      { x0: -2.4, x1: -1.5, z0: 2.75, z1: 3.3, col: "#34d399" },
      { x0: -4.6, x1: -3.4, z0: 1.9, z1: 2.45, col: "#fbbf24" },
      { x0: -3.0, x1: -1.8, z0: 1.9, z1: 2.45, col: "#f472b6" },
    ];
    for (const nt of notes) {
      drawPolygon(
        ctx,
        [
          project3DPoint(nt.x0, -WORLD_HALF_SPAN + 0.09, nt.z0, camera, width, height),
          project3DPoint(nt.x1, -WORLD_HALF_SPAN + 0.09, nt.z0, camera, width, height),
          project3DPoint(nt.x1, -WORLD_HALF_SPAN + 0.09, nt.z1, camera, width, height),
          project3DPoint(nt.x0, -WORLD_HALF_SPAN + 0.09, nt.z1, camera, width, height),
        ],
        nt.col,
      );
    }

    // SIGNAGE NEON 3D "ALBET AI STUDIO" (posisi nyaman & bebas tabrakan dengan galeri karya)
    const signAnchor = project3DPoint(1.5, -WORLD_HALF_SPAN + 0.14, 3.62, camera, width, height);
    const signRight = project3DPoint(6.1, -WORLD_HALF_SPAN + 0.14, 3.62, camera, width, height);
    const signAngle = Math.atan2(signRight.y - signAnchor.y, signRight.x - signAnchor.x);
    ctx.save();
    ctx.translate(signAnchor.x, signAnchor.y);
    ctx.rotate(signAngle);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.shadowColor = "#c084fc";
    ctx.shadowBlur = 18;
    ctx.strokeStyle = "#e879f9";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-26, -13);
    ctx.lineTo(-26, 13);
    ctx.lineTo(-3, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = "#f5d0fe";
    ctx.font = "900 15px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(theme.signTitle, 5, -7);
    ctx.fillStyle = "#67e8f9";
    ctx.shadowColor = "#22d3ee";
    ctx.font = "800 11px Inter, system-ui, sans-serif";
    ctx.fillText(theme.signSub, 5, 9);
    ctx.restore();

    // Galeri 6 Frame Karya Warna-Warni + Pintu Studio Neon Ungu di kanan Creative Studio
    const galleryCols = ["#fbbf24", "#38bdf8", "#f472b6", "#34d399", "#a78bfa", "#fb923c"];
    for (let g = 0; g < 6; g += 1) {
      const colIdx = g % 3;
      const rowIdx = Math.floor(g / 3);
      const gx0 = 3.8 + colIdx * 1.05;
      const gz0 = 1.05 + rowIdx * 0.74;
      drawPolygon(
        ctx,
        [
          project3DPoint(gx0, -WORLD_HALF_SPAN + 0.08, gz0, camera, width, height),
          project3DPoint(gx0 + 0.84, -WORLD_HALF_SPAN + 0.08, gz0, camera, width, height),
          project3DPoint(gx0 + 0.84, -WORLD_HALF_SPAN + 0.08, gz0 + 0.58, camera, width, height),
          project3DPoint(gx0, -WORLD_HALF_SPAN + 0.08, gz0 + 0.58, camera, width, height),
        ],
        galleryCols[g],
        "#1e1b4b",
        1.2,
      );
    }

    // Pintu Studio Neon Ungu berkaca
    drawPolygon(
      ctx,
      [
        project3DPoint(7.5, -WORLD_HALF_SPAN + 0.07, 0.05, camera, width, height),
        project3DPoint(9.1, -WORLD_HALF_SPAN + 0.07, 0.05, camera, width, height),
        project3DPoint(9.1, -WORLD_HALF_SPAN + 0.07, 3.65, camera, width, height),
        project3DPoint(7.5, -WORLD_HALF_SPAN + 0.07, 3.65, camera, width, height),
      ],
      "#312e81",
      "#a855f7",
      2,
    );
    drawPolygon(
      ctx,
      [
        project3DPoint(7.78, -WORLD_HALF_SPAN + 0.09, 1.9, camera, width, height),
        project3DPoint(8.82, -WORLD_HALF_SPAN + 0.09, 1.9, camera, width, height),
        project3DPoint(8.82, -WORLD_HALF_SPAN + 0.09, 3.3, camera, width, height),
        project3DPoint(7.78, -WORLD_HALF_SPAN + 0.09, 3.3, camera, width, height),
      ],
      "rgba(192,132,252,0.35)",
      "#e879f9",
      1,
    );
  }

  // 4. Kumpulkan seluruh objek 3D sesuai ruangan gedung aktif untuk Painter's Depth Sort!
  const drawables: Drawable3DItem[] = [];

  if (activeRoom === "workspace") {
    // 4a. Rak Buku 3D di dinding kiri & kanan
    drawables.push({
      depth: project3DPoint(-9.3, -8.1, 0.8, camera, width, height).depth,
      draw: () => drawBookshelf3D(ctx, camera, width, height, -9.2, -8.0, true),
    });
    drawables.push({
      depth: project3DPoint(0.4, -9.2, 0.8, camera, width, height).depth,
      draw: () => drawBookshelf3D(ctx, camera, width, height, 0.5, -9.2, false),
    });

    // 4b. Sofa Lounge 3D ber-armrest + 2 bantal + meja kopi di pojok kanan
    const sofaPos = { wx: 8.2, wy: -4.2 };
    drawables.push({
      depth: project3DPoint(sofaPos.wx, sofaPos.wy, 0.5, camera, width, height).depth,
      draw: () => {
        drawBox3D(ctx, camera, width, height, sofaPos.wx, sofaPos.wy, 0, 1.3, 2.5, 0.55, {
          top: "#7c68a6",
          front: "#4a3d66",
          side: "#5c4c80",
          stroke: "rgba(196,181,253,0.22)",
        });
        drawBox3D(ctx, camera, width, height, sofaPos.wx + 0.48, sofaPos.wy, 0.55, 0.36, 2.5, 0.72, {
          top: "#8b74ba",
          front: "#4a3d66",
          side: "#5c4c80",
        });
        drawBox3D(ctx, camera, width, height, sofaPos.wx, sofaPos.wy - 1.15, 0.55, 1.25, 0.25, 0.32, {
          top: "#8b74ba",
          front: "#4a3d66",
          side: "#5c4c80",
        });
        drawBox3D(ctx, camera, width, height, sofaPos.wx, sofaPos.wy + 1.15, 0.55, 1.25, 0.25, 0.32, {
          top: "#8b74ba",
          front: "#4a3d66",
          side: "#5c4c80",
        });
        drawBox3D(ctx, camera, width, height, sofaPos.wx + 0.1, sofaPos.wy - 0.55, 0.55, 0.32, 0.55, 0.35, {
          top: "#f472b6",
          front: "#db2777",
          side: "#be185d",
        });
        drawBox3D(ctx, camera, width, height, sofaPos.wx + 0.1, sofaPos.wy + 0.55, 0.55, 0.32, 0.55, 0.35, {
          top: "#38bdf8",
          front: "#0284c7",
          side: "#0369a1",
        });
        drawBox3D(ctx, camera, width, height, sofaPos.wx - 1.35, sofaPos.wy, 0, 0.85, 1.45, 0.44, {
          top: "#8c5636",
          front: "#4d2d1d",
          side: "#613a25",
        });
      },
    });

    // 4c. Tanaman Hias 3D Berdaun Bertingkat di sudut ruangan
    const plants = [
      { wx: -8.6, wy: -8.6 },
      { wx: -8.6, wy: 8.6 },
      { wx: 8.6, wy: 8.6 },
      { wx: -2.2, wy: -8.7 },
    ];
    for (const pl of plants) {
      drawables.push({
        depth: project3DPoint(pl.wx, pl.wy, 0.6, camera, width, height).depth,
        draw: () => drawDetailedPlant3D(ctx, camera, width, height, pl.wx, pl.wy),
      });
    }

    // 4d. Kucing Oranye Lucu tidur di bantal sebelah Visual Design
    const catPos = { wx: -8.1, wy: 2.8 };
    drawables.push({
      depth: project3DPoint(catPos.wx, catPos.wy, 0.2, camera, width, height).depth,
      draw: () => {
        const cp = project3DPoint(catPos.wx, catPos.wy, 0.12, camera, width, height);
        const s = camera.zoom;
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(cp.x, cp.y, 14 * s, 8.5 * s, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#5b3b2c";
        ctx.fill();
        ctx.strokeStyle = "#b45309";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(cp.x, cp.y - 2 * s, 9 * s, 5.5 * s, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#fb923c";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cp.x + 5 * s, cp.y - 4 * s, 4.2 * s, 0, Math.PI * 2);
        ctx.fillStyle = "#fdba74";
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cp.x + 2.5 * s, cp.y - 6.5 * s);
        ctx.lineTo(cp.x + 4 * s, cp.y - 10 * s);
        ctx.lineTo(cp.x + 6 * s, cp.y - 7 * s);
        ctx.fillStyle = "#ea580c";
        ctx.fill();
        ctx.restore();
      },
    });

    // 4e. Central Holo Hub 3D Mewah
    drawables.push({
      depth: project3DPoint(hubWorld.wx, hubWorld.wy, 1.0, camera, width, height).depth,
      draw: () => {
        const baseP = project3DPoint(hubWorld.wx, hubWorld.wy, 0.08, camera, width, height);
        const topP = project3DPoint(hubWorld.wx, hubWorld.wy, 0.48, camera, width, height);
        const s = camera.zoom;
        const rOuter = 48 * s;
        const rInner = 36 * s;
        const ryScale = Math.sin(camera.pitchRad) * 0.9;

        ctx.beginPath();
        ctx.ellipse(baseP.x, baseP.y + 4 * s, rOuter, rOuter * ryScale, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#162040";
        ctx.fill();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(topP.x, topP.y, rInner, rInner * ryScale, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#1d3163";
        ctx.fill();
        ctx.strokeStyle = "#67e8f9";
        ctx.lineWidth = 2.4;
        ctx.stroke();

        const lampAngles = [0.4, 2.05, 3.7, 5.3];
        for (const a of lampAngles) {
          const lx = topP.x + Math.cos(a) * rOuter * 0.85;
          const ly = topP.y + Math.sin(a) * rOuter * ryScale * 0.85;
          ctx.fillStyle = "#475569";
          ctx.fillRect(lx - 1.5 * s, ly - 8 * s, 3 * s, 8 * s);
          ctx.beginPath();
          ctx.arc(lx, ly - 9 * s, 3.4 * s, 0, Math.PI * 2);
          ctx.fillStyle = "#fde047";
          ctx.fill();
        }

        const beamH = 82 * s;
        const beamGrad = ctx.createLinearGradient(topP.x, topP.y, topP.x, topP.y - beamH);
        beamGrad.addColorStop(0, "rgba(34,211,238,0.44)");
        beamGrad.addColorStop(0.55, "rgba(56,189,248,0.16)");
        beamGrad.addColorStop(1, "rgba(139,92,246,0)");
        ctx.fillStyle = beamGrad;
        ctx.fillRect(topP.x - rInner * 0.62, topP.y - beamH, rInner * 1.24, beamH);

        const floatY = animate ? Math.sin(timeSec * 2.4) * 5 * s : 0;
        const spinScale = animate ? Math.max(0.32, Math.abs(Math.cos(timeSec * 1.1))) : 0.9;
        const triY = topP.y - 38 * s + floatY;
        const triSize = 20 * s;
        ctx.save();
        ctx.translate(topP.x, triY);
        ctx.shadowColor = "#22d3ee";
        ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.moveTo(-triSize * 0.65 * spinScale + 4.5, -triSize * 0.85);
        ctx.lineTo(-triSize * 0.65 * spinScale + 4.5, triSize * 0.85);
        ctx.lineTo(triSize * 0.92 * spinScale + 4.5, 0);
        ctx.closePath();
        ctx.fillStyle = "rgba(14,165,233,0.58)";
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-triSize * 0.65 * spinScale, -triSize * 0.85);
        ctx.lineTo(-triSize * 0.65 * spinScale, triSize * 0.85);
        ctx.lineTo(triSize * 0.92 * spinScale, 0);
        ctx.closePath();
        ctx.fillStyle = "rgba(103,232,249,0.92)";
        ctx.strokeStyle = "#e0f2fe";
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      },
    });

    // 4f. 11 Workstation 3D Detail
    for (const role of EMPLOYEE_ROLES) {
      const wp = OFFICE_WAYPOINTS[role];
      const { wx, wy } = simPercentToWorld(wp.x, wp.y);
      const agent = simState.agents[role];
      const glow = getStatusGlowColor(agent.status);
      drawables.push({
        depth: project3DPoint(wx, wy - 0.85, 0.5, camera, width, height).depth,
        draw: () =>
          drawWorkstation3D(ctx, camera, width, height, {
            role,
            wx,
            wy,
            agent,
            glowColor: glow.main,
            glowSoft: glow.soft,
            isSelected: selectedRole === role,
            isHovered: hoveredRole === role,
            timeSec,
            animate,
          }),
      });
    }
  } else if (activeRoom === "meeting_room") {
    // Furnitur 3D Ruang Rapat & Briefing CEO (Lt. 2)
    drawables.push({
      depth: project3DPoint(0, 0.4, 0.6, camera, width, height).depth,
      draw: () => {
        // Meja konferensi besar + kaca tengah neon
        drawBox3D(ctx, camera, width, height, 0, 0.4, 0, 6.2, 3.2, 0.95, {
          top: "#312e66",
          front: "#1c1a3e",
          side: "#242152",
          stroke: "rgba(167,139,250,0.45)",
        });
        drawBox3D(ctx, camera, width, height, 0, 0.4, 0.96, 4.4, 1.3, 0.08, {
          top: "#38bdf8",
          front: "#0284c7",
          side: "#0369a1",
        });
        // 4 laptop rapat di atas meja
        for (const lx of [-2.1, -0.7, 0.7, 2.1]) {
          drawBox3D(ctx, camera, width, height, lx, -0.5, 0.96, 0.65, 0.48, 0.07, {
            top: "#94a3b8",
            front: "#475569",
            side: "#334155",
          });
          drawBox3D(ctx, camera, width, height, lx, 1.3, 0.96, 0.65, 0.48, 0.07, {
            top: "#94a3b8",
            front: "#475569",
            side: "#334155",
          });
        }
      },
    });
    // Podium presentasi depan layar
    drawables.push({
      depth: project3DPoint(0, -5.6, 0.7, camera, width, height).depth,
      draw: () => {
        drawBox3D(ctx, camera, width, height, 0, -5.8, 0, 1.5, 0.9, 1.35, {
          top: "#6366f1",
          front: "#312e81",
          side: "#3730a3",
          stroke: "rgba(165,180,252,0.4)",
        });
      },
    });
    for (const pl of [{ wx: -8.2, wy: -8.0 }, { wx: 8.2, wy: 7.8 }]) {
      drawables.push({
        depth: project3DPoint(pl.wx, pl.wy, 0.6, camera, width, height).depth,
        draw: () => drawDetailedPlant3D(ctx, camera, width, height, pl.wx, pl.wy),
      });
    }
  } else if (activeRoom === "break_room") {
    // Furnitur 3D Ruang Istirahat & Pantry Kopi (Lt. 3)
    drawables.push({
      depth: project3DPoint(-4.6, -5.6, 0.8, camera, width, height).depth,
      draw: () => {
        // Konter Bar Kopi Kayu Hangat
        drawBox3D(ctx, camera, width, height, -4.4, -5.8, 0, 5.4, 1.5, 1.15, {
          top: "#b45309",
          front: "#78350f",
          side: "#92400e",
          stroke: "rgba(251,191,36,0.35)",
        });
        // Mesin Espresso Stainless + Cangkir Kopi
        drawBox3D(ctx, camera, width, height, -5.6, -5.8, 1.15, 1.1, 0.9, 0.95, {
          top: "#e2e8f0",
          front: "#64748b",
          side: "#94a3b8",
        });
        drawBox3D(ctx, camera, width, height, -3.2, -5.8, 1.15, 0.7, 0.7, 0.45, {
          top: "#f59e0b",
          front: "#b45309",
          side: "#d97706",
        });
        // Kulkas Minuman Kaca
        drawBox3D(ctx, camera, width, height, -8.1, -5.2, 0, 1.35, 1.35, 2.7, {
          top: "#cbd5e1",
          front: "#38bdf8",
          side: "#475569",
          stroke: "rgba(186,230,253,0.45)",
        });
      },
    });
    // 2 Sofa Santai + Meja Kopi Tengah
    drawables.push({
      depth: project3DPoint(4.8, -1.8, 0.6, camera, width, height).depth,
      draw: () => {
        drawBox3D(ctx, camera, width, height, 5.2, -2.2, 0, 1.8, 3.6, 0.65, {
          top: "#d97706",
          front: "#78350f",
          side: "#92400e",
          stroke: "rgba(253,230,138,0.3)",
        });
        drawBox3D(ctx, camera, width, height, 5.8, -2.2, 0.65, 0.45, 3.6, 0.85, {
          top: "#f59e0b",
          front: "#92400e",
          side: "#b45309",
        });
        drawBox3D(ctx, camera, width, height, 2.6, -2.2, 0, 1.4, 2.2, 0.55, {
          top: "#a16207",
          front: "#451a03",
          side: "#713f12",
        });
      },
    });
    // Meja Bundar Kafe Bawah
    drawables.push({
      depth: project3DPoint(-2.8, 3.8, 0.5, camera, width, height).depth,
      draw: () => {
        drawBox3D(ctx, camera, width, height, -2.8, 3.8, 0, 2.2, 2.2, 0.85, {
          top: "#ca8a04",
          front: "#713f12",
          side: "#854d0e",
          stroke: "rgba(254,240,138,0.28)",
        });
      },
    });
    for (const pl of [{ wx: 8.2, wy: -7.8 }, { wx: -8.2, wy: 7.8 }, { wx: 8.0, wy: 7.8 }]) {
      drawables.push({
        depth: project3DPoint(pl.wx, pl.wy, 0.6, camera, width, height).depth,
        draw: () => drawDetailedPlant3D(ctx, camera, width, height, pl.wx, pl.wy),
      });
    }
  } else if (activeRoom === "refreshing_zone") {
    // Furnitur 3D Zona Refreshing & Arcade (Lt. 4)
    // 2 Mesin Arcade Neon
    for (const [idx, ax] of [-6.0, -3.6].entries()) {
      drawables.push({
        depth: project3DPoint(ax, -6.2, 1.0, camera, width, height).depth,
        draw: () => {
          drawBox3D(ctx, camera, width, height, ax, -6.2, 0, 1.4, 1.4, 2.6, {
            top: idx === 0 ? "#ec4899" : "#22d3ee",
            front: "#1e1b4b",
            side: "#312e81",
            stroke: idx === 0 ? "#f472b6" : "#67e8f9",
          });
          drawBox3D(ctx, camera, width, height, ax, -5.5, 1.3, 1.1, 0.25, 0.9, {
            top: "#fde047",
            front: idx === 0 ? "#f472b6" : "#38bdf8",
            side: "#a855f7",
          });
        },
      });
    }
    // Meja Pingpong 3D di tengah ruangan
    drawables.push({
      depth: project3DPoint(0.2, 0.2, 0.7, camera, width, height).depth,
      draw: () => {
        drawBox3D(ctx, camera, width, height, 0.2, 0.2, 0, 4.6, 2.8, 0.92, {
          top: "#0284c7",
          front: "#0f172a",
          side: "#1e293b",
          stroke: "#e0f2fe",
        });
        // Net pingpong tengah
        drawBox3D(ctx, camera, width, height, 0.2, 0.2, 0.92, 0.14, 2.85, 0.32, {
          top: "#f8fafc",
          front: "#cbd5e1",
          side: "#94a3b8",
        });
      },
    });
    // 3 Beanbag warna-warni & sudut santai
    const beanbags = [
      { wx: 5.8, wy: -4.4, col: "#ec4899" },
      { wx: 6.2, wy: 3.4, col: "#8b5cf6" },
      { wx: -5.8, wy: 4.4, col: "#22d3ee" },
    ];
    for (const bb of beanbags) {
      drawables.push({
        depth: project3DPoint(bb.wx, bb.wy, 0.4, camera, width, height).depth,
        draw: () => {
          drawBox3D(ctx, camera, width, height, bb.wx, bb.wy, 0, 1.6, 1.6, 0.62, {
            top: bb.col,
            front: shadeHex(bb.col, 0.65),
            side: shadeHex(bb.col, 0.8),
            stroke: "rgba(255,255,255,0.22)",
          });
        },
      });
    }
    for (const pl of [{ wx: -8.2, wy: 7.8 }, { wx: 8.2, wy: 7.8 }]) {
      drawables.push({
        depth: project3DPoint(pl.wx, pl.wy, 0.6, camera, width, height).depth,
        draw: () => drawDetailedPlant3D(ctx, camera, width, height, pl.wx, pl.wy),
      });
    }
  } else {
    // Furnitur 3D Lab Riset & Ruang Ide (Lt. 5)
    drawables.push({
      depth: project3DPoint(-8.8, -5.5, 1.0, camera, width, height).depth,
      draw: () => drawBookshelf3D(ctx, camera, width, height, -8.8, -5.5, true),
    });
    drawables.push({
      depth: project3DPoint(-8.8, 1.5, 1.0, camera, width, height).depth,
      draw: () => drawBookshelf3D(ctx, camera, width, height, -8.8, 1.5, true),
    });
    // Server Analitik & Meja Riset Data
    drawables.push({
      depth: project3DPoint(5.6, -6.2, 1.1, camera, width, height).depth,
      draw: () => {
        drawBox3D(ctx, camera, width, height, 5.6, -6.2, 0, 1.6, 1.4, 2.9, {
          top: "#10b981",
          front: "#064e3b",
          side: "#065f46",
          stroke: "#34d399",
        });
      },
    });
    drawables.push({
      depth: project3DPoint(0.2, 0.4, 0.6, camera, width, height).depth,
      draw: () => {
        drawBox3D(ctx, camera, width, height, 0.2, 0.4, 0, 5.0, 2.6, 0.9, {
          top: "#0f766e",
          front: "#134e4a",
          side: "#115e59",
          stroke: "rgba(52,211,153,0.45)",
        });
      },
    });
    for (const pl of [{ wx: 8.2, wy: 7.8 }, { wx: -8.2, wy: 7.8 }]) {
      drawables.push({
        depth: project3DPoint(pl.wx, pl.wy, 0.6, camera, width, height).depth,
        draw: () => drawDetailedPlant3D(ctx, camera, width, height, pl.wx, pl.wy),
      });
    }
  }

  // 4g. Karakter 3D Artikulasi yang sedang berada di ruangan gedung aktif
  const visibleRoles = EMPLOYEE_ROLES.filter(
    (role) => simState.agents[role].currentRoom === activeRoom,
  );
  const visiblePosMap = new Map<EmployeeRole, { wx: number; wy: number }>();

  for (const role of visibleRoles) {
    const agent = simState.agents[role];
    let simX = agent.x;
    let simY = agent.y;
    if (activeRoom !== "workspace") {
      const spot = roomDef.spots[agent.roomSpotIndex % roomDef.spots.length];
      simX = spot.x;
      simY = spot.y;
    }
    const { wx, wy } = simPercentToWorld(simX, simY);
    visiblePosMap.set(role, { wx, wy });
    const profile = EMPLOYEE_SKILL_PROFILES[role];
    const glow = getStatusGlowColor(agent.status);

    drawables.push({
      depth: project3DPoint(wx, wy + 0.2, 0.9, camera, width, height).depth,
      draw: () => {
        drawArticulatedCharacter3D(ctx, {
          agent,
          wx,
          wy,
          camera,
          width,
          height,
          palette: profile.avatarPalette,
          shortLabel: ROLE_STATION_TITLES[role].short,
          glowColor: glow.main,
          isSelected: selectedRole === role,
          isHovered: hoveredRole === role,
          animate,
          timeSec,
        });

        const bodyCenter = project3DPoint(wx, wy, 1.05, camera, width, height);
        hitTargets.push({
          role,
          screenX: bodyCenter.x,
          screenY: bodyCenter.y,
          radius: Math.max(19, 23 * camera.zoom),
        });
      },
    });
  }

  // Painter's Algorithm Depth Sort
  drawables.sort((a, b) => a.depth - b.depth);
  for (const item of drawables) {
    item.draw();
  }

  // 5. Pagar Balkon Depan 3D dengan tiang besi detail
  const railZ = 0.88;
  const railCorners = [
    project3DPoint(-WORLD_HALF_SPAN, WORLD_HALF_SPAN, 0, camera, width, height),
    project3DPoint(WORLD_HALF_SPAN, WORLD_HALF_SPAN, 0, camera, width, height),
    project3DPoint(WORLD_HALF_SPAN, -WORLD_HALF_SPAN, 0, camera, width, height),
  ];
  const railTops = [
    project3DPoint(-WORLD_HALF_SPAN, WORLD_HALF_SPAN, railZ, camera, width, height),
    project3DPoint(WORLD_HALF_SPAN, WORLD_HALF_SPAN, railZ, camera, width, height),
    project3DPoint(WORLD_HALF_SPAN, -WORLD_HALF_SPAN, railZ, camera, width, height),
  ];
  ctx.save();
  ctx.strokeStyle = "rgba(99,102,241,0.42)";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(railTops[0].x, railTops[0].y);
  ctx.lineTo(railTops[1].x, railTops[1].y);
  ctx.lineTo(railTops[2].x, railTops[2].y);
  ctx.stroke();
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.moveTo(railCorners[i].x, railCorners[i].y);
    ctx.lineTo(railTops[i].x, railTops[i].y);
    ctx.stroke();
  }
  ctx.restore();

  // 6. Busur Sinar Kolaborasi 3D di Udara saat Handoff / Interaksi (hanya jika keduanya berada di lantai aktif)
  for (const link of simState.activeLinks) {
    const w1 = visiblePosMap.get(link.fromRole);
    const w2 = visiblePosMap.get(link.toRole);
    if (!w1 || !w2) continue;
    const p1 = project3DPoint(w1.wx, w1.wy, 2.0, camera, width, height);
    const p2 = project3DPoint(w2.wx, w2.wy, 2.0, camera, width, height);
    const mid = project3DPoint(
      (w1.wx + w2.wx) / 2,
      (w1.wy + w2.wy) / 2,
      3.8,
      camera,
      width,
      height,
    );

    const beamColor =
      link.kind === "alert"
        ? "#fb7185"
        : link.kind === "handoff"
          ? "#34d399"
          : "#38bdf8";

    ctx.save();
    ctx.strokeStyle = beamColor;
    ctx.shadowColor = beamColor;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 2.1;
    ctx.setLineDash([6, 5]);
    ctx.lineDashOffset = animate ? -timeSec * 28 : 0;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.quadraticCurveTo(mid.x, mid.y, p2.x, p2.y);
    ctx.stroke();
    ctx.restore();
  }

  // 7. Maksimal 2 Speech Bubble paling prioritas & anti-tumpang-tindih di lantai aktif!
  const speakingAgents = visibleRoles
    .map((r) => simState.agents[r])
    .filter((a) => Boolean(a.speechBubble))
    .sort((a, b) => (b.speechExpiresAt ?? 0) - (a.speechExpiresAt ?? 0))
    .slice(0, 2);

  const placedBoxes: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const agent of speakingAgents) {
    const pos = visiblePosMap.get(agent.role);
    if (!pos) continue;
    const anchor = project3DPoint(pos.wx, pos.wy, 2.7, camera, width, height);
    drawNonOverlappingSpeechBubble(ctx, anchor.x, anchor.y, agent, width, placedBoxes);
  }

  return hitTargets;
}

function drawNonOverlappingSpeechBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  agent: SimulatedEmployeeAgent,
  canvasWidth: number,
  placedBoxes: Array<{ x: number; y: number; w: number; h: number }>,
) {
  const text = agent.speechBubble?.trim();
  if (!text) return;
  const clipped = text.length > 42 ? `${text.slice(0, 40)}…` : text;

  ctx.save();
  ctx.font = "600 10px Inter, system-ui, sans-serif";
  const padX = 9;
  const boxW = Math.min(205, Math.max(80, ctx.measureText(clipped).width + padX * 2));
  const boxH = 22;
  const bx = Math.max(8, Math.min(canvasWidth - boxW - 8, x - boxW / 2));
  let by = Math.max(8, y - boxH - 8);

  // Geser ke atas jika menabrak bubble sebelumnya
  for (const existing of placedBoxes) {
    const overlapX = bx < existing.x + existing.w + 6 && bx + boxW + 6 > existing.x;
    const overlapY = by < existing.y + existing.h + 4 && by + boxH + 4 > existing.y;
    if (overlapX && overlapY) {
      by = Math.max(6, existing.y - boxH - 6);
    }
  }
  placedBoxes.push({ x: bx, y: by, w: boxW, h: boxH });

  const isWarn = agent.status === "waiting_user";
  const isErr = agent.status === "failed" || agent.status === "blocked";
  const isWork = agent.activity === "working";

  drawRoundedRectPath(ctx, bx, by, boxW, boxH, 7);
  ctx.fillStyle = isWarn
    ? "rgba(69,26,3,0.94)"
    : isErr
      ? "rgba(76,5,25,0.94)"
      : isWork
        ? "rgba(6,78,59,0.94)"
        : "rgba(10,18,38,0.94)";
  ctx.fill();
  ctx.strokeStyle = isWarn
    ? "#fbbf24"
    : isErr
      ? "#fb7185"
      : isWork
        ? "#34d399"
        : "#38bdf8";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = "#f8fafc";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(clipped, bx + boxW / 2, by + boxH / 2 + 0.5, boxW - padX * 1.5);
  ctx.restore();
}

const TOWER_HALF_SPAN = 6.6;
const TOWER_FLOOR_HEIGHT = 4.1;
const TOWER_CENTER_Z = 10.6;

/**
 * Uji titik berada di dalam poligon 2D (ray-casting) untuk deteksi klik slab lantai gedung 3D.
 */
export function isPointInPolygon(
  px: number,
  py: number,
  polygon: readonly { x: number; y: number }[],
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Proyeksi 3D khusus Gedung Bertingkat 5 Lantai Albet AI Studio HQ
 * agar seluruh tinggi menara (Plaza Jalan, Lt. 1 sampai Atap & Antena) tampil proporsional dan tajam.
 */
export function projectTower3DPoint(
  wx: number,
  wy: number,
  wz: number,
  camera: Office3DCamera,
  width: number,
  height: number,
): ProjectedPoint {
  const cosY = Math.cos(camera.yawRad);
  const sinY = Math.sin(camera.yawRad);
  const cosP = Math.cos(camera.pitchRad);
  const sinP = Math.sin(camera.pitchRad);

  const rx = wx * cosY - wy * sinY;
  const ry = wx * sinY + wy * cosY;
  const wzRel = wz - TOWER_CENTER_Z;

  const scale = Math.min(width / 35.5, height / 33.0) * camera.zoom;
  const sx = width * 0.53 + camera.panX + rx * scale;
  const sy =
    height * 0.56 +
    camera.panY +
    ry * sinP * scale -
    wzRel * cosP * scale;

  return {
    x: sx,
    y: sy,
    depth: ry + wz * 0.04,
  };
}

function simPercentToTowerWorld(simX: number, simY: number): {
  wx: number;
  wy: number;
} {
  return {
    wx: ((simX - 50) / 50) * (TOWER_HALF_SPAN - 1.35),
    wy: ((simY - 50) / 50) * (TOWER_HALF_SPAN - 1.35),
  };
}

function drawTowerBox3D(
  ctx: CanvasRenderingContext2D,
  camera: Office3DCamera,
  w: number,
  h: number,
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  colors: Box3DColors,
) {
  const hx = sx / 2;
  const hy = sy / 2;
  const x0 = cx - hx;
  const x1 = cx + hx;
  const y0 = cy - hy;
  const y1 = cy + hy;
  const z0 = cz;
  const z1 = cz + sz;

  const p000 = projectTower3DPoint(x0, y0, z0, camera, w, h);
  const p100 = projectTower3DPoint(x1, y0, z0, camera, w, h);
  const p110 = projectTower3DPoint(x1, y1, z0, camera, w, h);
  const p010 = projectTower3DPoint(x0, y1, z0, camera, w, h);

  const p001 = projectTower3DPoint(x0, y0, z1, camera, w, h);
  const p101 = projectTower3DPoint(x1, y0, z1, camera, w, h);
  const p111 = projectTower3DPoint(x1, y1, z1, camera, w, h);
  const p011 = projectTower3DPoint(x0, y1, z1, camera, w, h);

  const viewX = Math.sin(camera.yawRad);
  const viewY = Math.cos(camera.yawRad);

  if (viewY >= 0) {
    drawPolygon(ctx, [p010, p110, p111, p011], colors.front, colors.stroke);
  } else {
    drawPolygon(ctx, [p000, p100, p101, p001], colors.front, colors.stroke);
  }

  if (viewX >= 0) {
    drawPolygon(ctx, [p100, p110, p111, p101], colors.side, colors.stroke);
  } else {
    drawPolygon(ctx, [p000, p010, p011, p001], colors.side, colors.stroke);
  }

  drawPolygon(ctx, [p001, p101, p111, p011], colors.top, colors.stroke);
}

/**
 * Menggambar pohon lanskap plaza isometrik realistis (pot beton, batang kayu, & 3 tingkat tajuk daun).
 */
function drawTowerTree3D(
  ctx: CanvasRenderingContext2D,
  camera: Office3DCamera,
  width: number,
  height: number,
  wx: number,
  wy: number,
  zBase: number,
  treeScale = 1,
) {
  // Pot beton persegi
  drawTowerBox3D(
    ctx,
    camera,
    width,
    height,
    wx,
    wy,
    zBase,
    0.85 * treeScale,
    0.85 * treeScale,
    0.42 * treeScale,
    {
      top: "#475569",
      front: "#334155",
      side: "#1e293b",
      stroke: "rgba(148,163,184,0.35)",
    },
  );
  // Batang pohon
  drawTowerBox3D(
    ctx,
    camera,
    width,
    height,
    wx,
    wy,
    zBase + 0.42 * treeScale,
    0.22 * treeScale,
    0.22 * treeScale,
    0.85 * treeScale,
    {
      top: "#78350f",
      front: "#451a03",
      side: "#5c260a",
    },
  );
  const s = camera.zoom * treeScale;
  const crownBase = projectTower3DPoint(
    wx,
    wy,
    zBase + 1.45 * treeScale,
    camera,
    width,
    height,
  );
  ctx.save();
  const puffs = [
    { dx: -6, dy: 3, r: 7.5, col: "#14532d" },
    { dx: 6, dy: 3, r: 7.5, col: "#166534" },
    { dx: 0, dy: 5, r: 7, col: "#15803d" },
    { dx: -4, dy: -3, r: 6.5, col: "#16a34a" },
    { dx: 4, dy: -2, r: 6.5, col: "#22c55e" },
    { dx: 0, dy: -6, r: 5.5, col: "#4ade80" },
  ];
  for (const pf of puffs) {
    ctx.beginPath();
    ctx.arc(crownBase.x + pf.dx * s, crownBase.y + pf.dy * s, pf.r * s, 0, Math.PI * 2);
    ctx.fillStyle = pf.col;
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Menggambar lampu taman / lampu jalan arsitektural dengan pendaran cahaya hangat ke trotoar.
 */
function drawTowerStreetLamp3D(
  ctx: CanvasRenderingContext2D,
  camera: Office3DCamera,
  width: number,
  height: number,
  wx: number,
  wy: number,
  zBase: number,
) {
  const baseP = projectTower3DPoint(wx, wy, zBase, camera, width, height);
  const topP = projectTower3DPoint(wx, wy, zBase + 2.15, camera, width, height);
  const s = camera.zoom;

  ctx.save();
  // Pendaran cahaya hangat di lantai plaza
  const poolR = 16 * s;
  const poolGrad = ctx.createRadialGradient(baseP.x, baseP.y, 1, baseP.x, baseP.y, poolR);
  poolGrad.addColorStop(0, "rgba(253,224,71,0.28)");
  poolGrad.addColorStop(1, "rgba(253,224,71,0)");
  ctx.fillStyle = poolGrad;
  ctx.beginPath();
  ctx.ellipse(baseP.x, baseP.y, poolR, poolR * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tiang baja gelap
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = Math.max(1.4, 2 * s);
  ctx.beginPath();
  ctx.moveTo(baseP.x, baseP.y);
  ctx.lineTo(topP.x, topP.y);
  ctx.stroke();

  // Bohlam LED hangat bercahaya
  ctx.shadowColor = "#fde047";
  ctx.shadowBlur = 10;
  ctx.fillStyle = "#fef08a";
  ctx.beginPath();
  ctx.arc(topP.x, topP.y, Math.max(2, 2.8 * s), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Menggambar tanaman hias pot keramik mini di dalam ruangan gedung.
 */
function drawTowerMiniPlant3D(
  ctx: CanvasRenderingContext2D,
  camera: Office3DCamera,
  width: number,
  height: number,
  wx: number,
  wy: number,
  zBase: number,
) {
  drawTowerBox3D(ctx, camera, width, height, wx, wy, zBase, 0.45, 0.45, 0.4, {
    top: "#9a3412",
    front: "#7c2d12",
    side: "#431407",
  });
  const topP = projectTower3DPoint(wx, wy, zBase + 0.72, camera, width, height);
  const s = camera.zoom;
  ctx.save();
  ctx.fillStyle = "#16a34a";
  ctx.beginPath();
  ctx.arc(topP.x - 2.5 * s, topP.y + 1 * s, 3.6 * s, 0, Math.PI * 2);
  ctx.arc(topP.x + 2.5 * s, topP.y + 1 * s, 3.6 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#4ade80";
  ctx.beginPath();
  ctx.arc(topP.x, topP.y - 1.8 * s, 3.4 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Menggambar karyawan 3D terdefinisi dengan kaki, celana, jaket berkerah, kepala ber-shading,
 * rambut, mata, dan cincin status aktif di dalam lantainya masing-masing.
 */
function drawTowerCharacter3D(
  ctx: CanvasRenderingContext2D,
  params: {
    agent: SimulatedEmployeeAgent;
    wx: number;
    wy: number;
    zBase: number;
    camera: Office3DCamera;
    width: number;
    height: number;
    palette: {
      skin: string;
      hair: string;
      shirt: string;
      accent: string;
      accessory: string;
    };
    shortLabel: string;
    glowColor: string;
    isSelected: boolean;
    isHovered: boolean;
    animate: boolean;
    timeSec: number;
  },
): { screenX: number; screenY: number } {
  const {
    agent,
    wx,
    wy,
    zBase,
    camera,
    width,
    height,
    palette,
    shortLabel,
    glowColor,
    isSelected,
    isHovered,
    animate,
    timeSec,
  } = params;

  const s = camera.zoom * 0.76;
  const isWalking = agent.path.length > 0;
  const isWorking = agent.activity === "working";
  const bobZ = animate
    ? isWalking
      ? Math.abs(Math.sin(agent.walkCycle * 1.4)) * 0.14
      : isWorking
        ? Math.sin(timeSec * 5.2 + wx) * 0.05
        : Math.sin(timeSec * 1.8 + wy) * 0.025
    : 0;

  const foot = projectTower3DPoint(wx, wy, zBase + 0.03, camera, width, height);
  ctx.save();
  // Bayangan kontak tajam di lantai
  ctx.beginPath();
  ctx.ellipse(foot.x, foot.y, 10.5 * s, 5.4 * s, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(2,6,23,0.72)";
  ctx.fill();

  // Aura status aktif / terpilih / hover
  if (
    isSelected ||
    isHovered ||
    agent.status === "running" ||
    agent.status === "waiting_user" ||
    agent.status === "failed"
  ) {
    const pulse = animate ? 1 + Math.sin(timeSec * 4.5 + wx) * 0.12 : 1;
    ctx.beginPath();
    ctx.ellipse(foot.x, foot.y, 14.5 * s * pulse, 7.6 * s * pulse, 0, 0, Math.PI * 2);
    ctx.strokeStyle = isSelected ? "#e9d5ff" : glowColor;
    ctx.lineWidth = isSelected ? 2.1 : 1.4;
    ctx.stroke();
  }
  ctx.restore();

  // Kaki & celana gelap (memberi siluet manusia yang jelas)
  drawTowerBox3D(ctx, camera, width, height, wx - 0.14, wy, zBase + 0.02, 0.22, 0.26, 0.42, {
    top: "#334155",
    front: "#1e293b",
    side: "#0f172a",
  });
  drawTowerBox3D(ctx, camera, width, height, wx + 0.14, wy, zBase + 0.02, 0.22, 0.26, 0.42, {
    top: "#334155",
    front: "#1e293b",
    side: "#0f172a",
  });

  // Torso jaket & kerah aksen
  drawTowerBox3D(ctx, camera, width, height, wx, wy, zBase + 0.42 + bobZ, 0.68, 0.46, 0.72, {
    top: shadeHex(palette.shirt, 1.22),
    front: palette.shirt,
    side: shadeHex(palette.shirt, 0.72),
    stroke: "rgba(15,23,42,0.55)",
  });
  drawTowerBox3D(ctx, camera, width, height, wx, wy + 0.18, zBase + 0.5 + bobZ, 0.18, 0.12, 0.58, {
    top: palette.accent,
    front: palette.accent,
    side: shadeHex(palette.accent, 0.78),
  });

  // Kepala 3D bershading radial
  const head = projectTower3DPoint(wx, wy, zBase + 1.54 + bobZ, camera, width, height);
  const headR = Math.max(5.5, 9.0 * s);
  ctx.save();
  const headGrad = ctx.createRadialGradient(
    head.x - headR * 0.3,
    head.y - headR * 0.3,
    headR * 0.15,
    head.x,
    head.y,
    headR,
  );
  headGrad.addColorStop(0, shadeHex(palette.skin, 1.08));
  headGrad.addColorStop(0.75, palette.skin);
  headGrad.addColorStop(1, shadeHex(palette.skin, 0.76));
  ctx.beginPath();
  ctx.arc(head.x, head.y, headR, 0, Math.PI * 2);
  ctx.fillStyle = headGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(15,23,42,0.62)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Rambut bervolume
  ctx.beginPath();
  ctx.arc(head.x, head.y - headR * 0.14, headR * 1.05, Math.PI * 0.94, Math.PI * 2.06);
  ctx.quadraticCurveTo(head.x + headR * 0.3, head.y - headR * 0.5, head.x, head.y - headR * 0.22);
  ctx.quadraticCurveTo(head.x - headR * 0.35, head.y - headR * 0.5, head.x - headR * 0.96, head.y - headR * 0.08);
  ctx.closePath();
  ctx.fillStyle = palette.hair;
  ctx.fill();

  // Mata ekspresif + kilau
  const eyeY = head.y + 1.1 * s;
  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.arc(head.x - 2.3 * s, eyeY, Math.max(1, 1.35 * s), 0, Math.PI * 2);
  ctx.arc(head.x + 2.3 * s, eyeY, Math.max(1, 1.35 * s), 0, Math.PI * 2);
  ctx.fill();

  if (palette.accessory === "headset") {
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.arc(head.x, head.y - 0.5 * s, headR * 1.1, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
  }

  if (isSelected || isHovered || agent.status === "running") {
    ctx.font = "700 8.5px Inter, system-ui, sans-serif";
    const tw = ctx.measureText(shortLabel).width + 10;
    drawRoundedRectPath(ctx, head.x - tw / 2, head.y - headR - 15, tw, 13, 4);
    ctx.fillStyle = "rgba(7,12,24,0.94)";
    ctx.fill();
    ctx.strokeStyle = isSelected ? "#e9d5ff" : glowColor;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(shortLabel, head.x, head.y - headR - 8.5);
  }
  ctx.restore();

  const center = projectTower3DPoint(wx, wy, zBase + 1.05, camera, width, height);
  return { screenX: center.x, screenY: center.y };
}

/**
 * Menggambar tekstur lantai arsitektural (ubin/parket/karpet) + cahaya pendaran ruang interior
 * di setiap lantai gedung bertingkat.
 */
function drawTowerFloorSurfaceAndLighting(
  ctx: CanvasRenderingContext2D,
  roomId: BuildingRoomId,
  zBase: number,
  camera: Office3DCamera,
  width: number,
  height: number,
) {
  const gridCount = 6;
  const step = (TOWER_HALF_SPAN * 2) / gridCount;
  const surfaceConfig: Record<
    BuildingRoomId,
    { tileA: string; tileB: string; line: string; lightColor: string }
  > = {
    workspace: {
      tileA: "rgba(37,51,92,0.42)",
      tileB: "rgba(21,30,58,0.3)",
      line: "rgba(56,189,248,0.12)",
      lightColor: "rgba(56,189,248,0.22)",
    },
    meeting_room: {
      tileA: "rgba(55,48,107,0.38)",
      tileB: "rgba(30,27,75,0.3)",
      line: "rgba(167,139,250,0.14)",
      lightColor: "rgba(167,139,250,0.2)",
    },
    break_room: {
      tileA: "rgba(120,74,40,0.36)",
      tileB: "rgba(92,55,30,0.28)",
      line: "rgba(251,191,36,0.13)",
      lightColor: "rgba(251,191,36,0.2)",
    },
    refreshing_zone: {
      tileA: "rgba(88,28,135,0.32)",
      tileB: "rgba(30,27,75,0.35)",
      line: "rgba(236,72,153,0.16)",
      lightColor: "rgba(236,72,153,0.2)",
    },
    research_lab: {
      tileA: "rgba(17,94,89,0.28)",
      tileB: "rgba(15,41,61,0.35)",
      line: "rgba(52,211,153,0.15)",
      lightColor: "rgba(52,211,153,0.2)",
    },
  };
  const cfg = surfaceConfig[roomId];

  // Pola ubin / parket isometrik terdefinisi
  for (let ix = 0; ix < gridCount; ix += 1) {
    for (let iy = 0; iy < gridCount; iy += 1) {
      const x0 = -TOWER_HALF_SPAN + ix * step;
      const y0 = -TOWER_HALF_SPAN + iy * step;
      const p0 = projectTower3DPoint(x0, y0, zBase + 0.01, camera, width, height);
      const p1 = projectTower3DPoint(x0 + step, y0, zBase + 0.01, camera, width, height);
      const p2 = projectTower3DPoint(x0 + step, y0 + step, zBase + 0.01, camera, width, height);
      const p3 = projectTower3DPoint(x0, y0 + step, zBase + 0.01, camera, width, height);
      const isAlt = roomId === "break_room" ? iy % 2 === 0 : (ix + iy) % 2 === 0;
      drawPolygon(ctx, [p0, p1, p2, p3], isAlt ? cfg.tileA : cfg.tileB, cfg.line, 0.55);
    }
  }

  // Karpet eksekutif di tengah Ruang Rapat (Lt. 2)
  if (roomId === "meeting_room") {
    const r0 = projectTower3DPoint(-4.0, -2.2, zBase + 0.02, camera, width, height);
    const r1 = projectTower3DPoint(4.0, -2.2, zBase + 0.02, camera, width, height);
    const r2 = projectTower3DPoint(4.0, 3.0, zBase + 0.02, camera, width, height);
    const r3 = projectTower3DPoint(-4.0, 3.0, zBase + 0.02, camera, width, height);
    drawPolygon(ctx, [r0, r1, r2, r3], "rgba(76,29,149,0.45)", "rgba(196,181,253,0.38)", 1);
  }

  // Pendaran lampu plafon interior ke lantai
  const centerP = projectTower3DPoint(0, 0, zBase + 0.03, camera, width, height);
  const glowR = 54 * camera.zoom;
  const g = ctx.createRadialGradient(centerP.x, centerP.y, 4, centerP.x, centerP.y, glowR);
  g.addColorStop(0, cfg.lightColor);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(centerP.x, centerP.y, glowR, glowR * 0.54, 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Menggambar detail arsitektur dinding belakang tiap lantai (jendela panorama, layar analitik,
 * papan menu kafe, pintu lift baja bercahaya bernomor lantai, dan tangga darurat kaca).
 */
function drawTowerBackWallDetails(
  ctx: CanvasRenderingContext2D,
  roomId: BuildingRoomId,
  floorNumber: number,
  zBase: number,
  wallH: number,
  accent: string,
  camera: Office3DCamera,
  width: number,
  height: number,
  animate: boolean,
  timeSec: number,
) {
  const viewX = Math.sin(camera.yawRad);
  const viewY = Math.cos(camera.yawRad);

  // A. Dinding Kiri-Belakang (wx = -TOWER_HALF_SPAN)
  if (viewX <= 0.65) {
    // Jendela Panorama Kaca Gelap dengan Bingkai Aluminium (mullion)
    const winPts = [
      projectTower3DPoint(-TOWER_HALF_SPAN + 0.05, -0.4, zBase + 0.95, camera, width, height),
      projectTower3DPoint(-TOWER_HALF_SPAN + 0.05, 4.8, zBase + 0.95, camera, width, height),
      projectTower3DPoint(-TOWER_HALF_SPAN + 0.05, 4.8, zBase + wallH - 0.55, camera, width, height),
      projectTower3DPoint(-TOWER_HALF_SPAN + 0.05, -0.4, zBase + wallH - 0.55, camera, width, height),
    ];
    drawPolygon(ctx, winPts, "#09142c", "rgba(148,163,184,0.5)", 1.1);
    // Garis mullion kaca & refleksi diagonal
    for (const my of [1.3, 3.1]) {
      const m0 = projectTower3DPoint(-TOWER_HALF_SPAN + 0.06, my, zBase + 0.95, camera, width, height);
      const m1 = projectTower3DPoint(-TOWER_HALF_SPAN + 0.06, my, zBase + wallH - 0.55, camera, width, height);
      ctx.strokeStyle = "rgba(148,163,184,0.38)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(m0.x, m0.y);
      ctx.lineTo(m1.x, m1.y);
      ctx.stroke();
    }
    const sheen = [
      projectTower3DPoint(-TOWER_HALF_SPAN + 0.07, 0.2, zBase + 1.1, camera, width, height),
      projectTower3DPoint(-TOWER_HALF_SPAN + 0.07, 1.0, zBase + 1.1, camera, width, height),
      projectTower3DPoint(-TOWER_HALF_SPAN + 0.07, 1.6, zBase + wallH - 0.7, camera, width, height),
      projectTower3DPoint(-TOWER_HALF_SPAN + 0.07, 0.8, zBase + wallH - 0.7, camera, width, height),
    ];
    drawPolygon(ctx, sheen, "rgba(186,230,253,0.12)");

    // Tangga Interior Mini di Pojok Kiri-Belakang (menghubungkan antar lantai secara realistis)
    for (let st = 0; st < 5; st += 1) {
      drawTowerBox3D(
        ctx,
        camera,
        width,
        height,
        -TOWER_HALF_SPAN + 0.72,
        -4.9 + st * 0.65,
        zBase + st * (wallH / 5.4),
        0.95,
        0.65,
        0.24,
        {
          top: "#475569",
          front: "#1e293b",
          side: "#334155",
          stroke: "rgba(148,163,184,0.28)",
        },
      );
    }
  }

  // B. Dinding Kanan-Belakang (wy = -TOWER_HALF_SPAN)
  if (viewY >= -0.65) {
    // Pintu Lift Stainless Steel dengan Indikator Lantai Digital (di sisi kanan dekat shaft lift)
    const doorPts = [
      projectTower3DPoint(3.9, -TOWER_HALF_SPAN + 0.06, zBase + 0.02, camera, width, height),
      projectTower3DPoint(5.55, -TOWER_HALF_SPAN + 0.06, zBase + 0.02, camera, width, height),
      projectTower3DPoint(5.55, -TOWER_HALF_SPAN + 0.06, zBase + 2.55, camera, width, height),
      projectTower3DPoint(3.9, -TOWER_HALF_SPAN + 0.06, zBase + 2.55, camera, width, height),
    ];
    drawPolygon(ctx, doorPts, "#1e293b", "#64748b", 1.2);
    // Belahan tengah pintu lift
    const dMid0 = projectTower3DPoint(4.72, -TOWER_HALF_SPAN + 0.07, zBase + 0.04, camera, width, height);
    const dMid1 = projectTower3DPoint(4.72, -TOWER_HALF_SPAN + 0.07, zBase + 2.52, camera, width, height);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(dMid0.x, dMid0.y);
    ctx.lineTo(dMid1.x, dMid1.y);
    ctx.stroke();
    // Panel LED Nomor Lantai di atas pintu lift
    const indPts = [
      projectTower3DPoint(4.35, -TOWER_HALF_SPAN + 0.07, zBase + 2.7, camera, width, height),
      projectTower3DPoint(5.1, -TOWER_HALF_SPAN + 0.07, zBase + 2.7, camera, width, height),
      projectTower3DPoint(5.1, -TOWER_HALF_SPAN + 0.07, zBase + 3.12, camera, width, height),
      projectTower3DPoint(4.35, -TOWER_HALF_SPAN + 0.07, zBase + 3.12, camera, width, height),
    ];
    drawPolygon(ctx, indPts, "#020617", accent, 1);
    const indCenter = projectTower3DPoint(4.72, -TOWER_HALF_SPAN + 0.08, zBase + 2.91, camera, width, height);
    ctx.save();
    ctx.fillStyle = accent;
    ctx.font = "800 7.5px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`0${floorNumber}`, indCenter.x, indCenter.y);
    ctx.restore();

    // Dekorasi Layar / Papan Khas Tiap Lantai di Dinding Kanan-Belakang
    if (roomId === "workspace") {
      // 3 Layar Monitor Produksi & Timeline Video
      for (const [idx, sx] of [-4.2, -1.6, 1.0].entries()) {
        const scrPts = [
          projectTower3DPoint(sx, -TOWER_HALF_SPAN + 0.07, zBase + 1.35, camera, width, height),
          projectTower3DPoint(sx + 2.1, -TOWER_HALF_SPAN + 0.07, zBase + 1.35, camera, width, height),
          projectTower3DPoint(sx + 2.1, -TOWER_HALF_SPAN + 0.07, zBase + 2.95, camera, width, height),
          projectTower3DPoint(sx, -TOWER_HALF_SPAN + 0.07, zBase + 2.95, camera, width, height),
        ];
        drawPolygon(ctx, scrPts, "#081c36", idx === 1 ? "#38bdf8" : "#6366f1", 1.1);
        // Garis gelombang timeline di layar
        const w0 = projectTower3DPoint(sx + 0.25, -TOWER_HALF_SPAN + 0.09, zBase + 2.15, camera, width, height);
        const w1 = projectTower3DPoint(sx + 1.85, -TOWER_HALF_SPAN + 0.09, zBase + 2.15, camera, width, height);
        ctx.strokeStyle = idx === 1 ? "#34d399" : "#38bdf8";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(w0.x, w0.y);
        ctx.lineTo(w1.x, w1.y);
        ctx.stroke();
      }
    } else if (roomId === "meeting_room") {
      // Layar Presentasi Konferensi Besar + Bar Grafik KPI
      const scrPts = [
        projectTower3DPoint(-3.8, -TOWER_HALF_SPAN + 0.07, zBase + 1.1, camera, width, height),
        projectTower3DPoint(2.6, -TOWER_HALF_SPAN + 0.07, zBase + 1.1, camera, width, height),
        projectTower3DPoint(2.6, -TOWER_HALF_SPAN + 0.07, zBase + 3.15, camera, width, height),
        projectTower3DPoint(-3.8, -TOWER_HALF_SPAN + 0.07, zBase + 3.15, camera, width, height),
      ];
      drawPolygon(ctx, scrPts, "#0f1738", "#a78bfa", 1.3);
      const barCols = ["#38bdf8", "#a78bfa", "#34d399", "#fbbf24"];
      for (let b = 0; b < 4; b += 1) {
        const bx = -2.9 + b * 1.2;
        const bh = 0.65 + (b % 3) * 0.42;
        drawPolygon(
          ctx,
          [
            projectTower3DPoint(bx, -TOWER_HALF_SPAN + 0.09, zBase + 1.35, camera, width, height),
            projectTower3DPoint(bx + 0.72, -TOWER_HALF_SPAN + 0.09, zBase + 1.35, camera, width, height),
            projectTower3DPoint(bx + 0.72, -TOWER_HALF_SPAN + 0.09, zBase + 1.35 + bh, camera, width, height),
            projectTower3DPoint(bx, -TOWER_HALF_SPAN + 0.09, zBase + 1.35 + bh, camera, width, height),
          ],
          barCols[b],
        );
      }
    } else if (roomId === "break_room") {
      // Papan Menu Kafe Hangat + Rak Cangkir Kopi Backlit
      const menuPts = [
        projectTower3DPoint(-3.8, -TOWER_HALF_SPAN + 0.07, zBase + 1.45, camera, width, height),
        projectTower3DPoint(1.8, -TOWER_HALF_SPAN + 0.07, zBase + 1.45, camera, width, height),
        projectTower3DPoint(1.8, -TOWER_HALF_SPAN + 0.07, zBase + 3.1, camera, width, height),
        projectTower3DPoint(-3.8, -TOWER_HALF_SPAN + 0.07, zBase + 3.1, camera, width, height),
      ];
      drawPolygon(ctx, menuPts, "#1c1917", "#f59e0b", 1.2);
      const menuCenter = projectTower3DPoint(-1.0, -TOWER_HALF_SPAN + 0.09, zBase + 2.45, camera, width, height);
      ctx.save();
      ctx.fillStyle = "#fde68a";
      ctx.font = "800 8px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("ALBET CAFE · ESPRESSO", menuCenter.x, menuCenter.y);
      ctx.restore();
    } else if (roomId === "refreshing_zone") {
      // Layar Game Neon + Equalizer Musik Lofi Berdenyut
      const tvPts = [
        projectTower3DPoint(-3.6, -TOWER_HALF_SPAN + 0.07, zBase + 1.35, camera, width, height),
        projectTower3DPoint(2.2, -TOWER_HALF_SPAN + 0.07, zBase + 1.35, camera, width, height),
        projectTower3DPoint(2.2, -TOWER_HALF_SPAN + 0.07, zBase + 3.05, camera, width, height),
        projectTower3DPoint(-3.6, -TOWER_HALF_SPAN + 0.07, zBase + 3.05, camera, width, height),
      ];
      drawPolygon(ctx, tvPts, "#1a0b2e", "#ec4899", 1.3);
      for (let eq = 0; eq < 7; eq += 1) {
        const ex = -3.1 + eq * 0.72;
        const amp = animate
          ? 0.4 + 0.85 * Math.abs(Math.sin(timeSec * 3.8 + eq * 0.9))
          : 0.75;
        drawPolygon(
          ctx,
          [
            projectTower3DPoint(ex, -TOWER_HALF_SPAN + 0.09, zBase + 1.5, camera, width, height),
            projectTower3DPoint(ex + 0.42, -TOWER_HALF_SPAN + 0.09, zBase + 1.5, camera, width, height),
            projectTower3DPoint(ex + 0.42, -TOWER_HALF_SPAN + 0.09, zBase + 1.5 + amp, camera, width, height),
            projectTower3DPoint(ex, -TOWER_HALF_SPAN + 0.09, zBase + 1.5 + amp, camera, width, height),
          ],
          eq % 2 === 0 ? "#ec4899" : "#22d3ee",
        );
      }
    } else {
      // Lab Riset: Papan Tren Viral Emerald & Garis Grafik Naik
      const labPts = [
        projectTower3DPoint(-3.6, -TOWER_HALF_SPAN + 0.07, zBase + 1.25, camera, width, height),
        projectTower3DPoint(2.6, -TOWER_HALF_SPAN + 0.07, zBase + 1.25, camera, width, height),
        projectTower3DPoint(2.6, -TOWER_HALF_SPAN + 0.07, zBase + 3.15, camera, width, height),
        projectTower3DPoint(-3.6, -TOWER_HALF_SPAN + 0.07, zBase + 3.15, camera, width, height),
      ];
      drawPolygon(ctx, labPts, "#062028", "#34d399", 1.2);
      const pts = [
        [-3.1, 1.55], [-1.9, 1.95], [-0.8, 1.75], [0.5, 2.55], [2.1, 2.85],
      ].map(([gx, gz]) =>
        projectTower3DPoint(gx, -TOWER_HALF_SPAN + 0.09, zBase + gz, camera, width, height),
      );
      ctx.save();
      ctx.strokeStyle = "#34d399";
      ctx.shadowColor = "#34d399";
      ctx.shadowBlur = 6;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      pts.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawTowerFloorInterior(
  ctx: CanvasRenderingContext2D,
  roomId: BuildingRoomId,
  zBase: number,
  camera: Office3DCamera,
  width: number,
  height: number,
  animate: boolean,
  timeSec: number,
) {
  if (roomId === "workspace") {
    // Lt. 1: Central Holo Hub + 6 Workstation Dual-Monitor + Kursi Kantor + Tanaman
    const hubP = projectTower3DPoint(0, 0.4, zBase + 0.14, camera, width, height);
    const r = 22 * camera.zoom;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(hubP.x, hubP.y, r, r * Math.sin(camera.pitchRad) * 0.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(14,165,233,0.22)";
    ctx.fill();
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Sinar kolom hologram & simbol Play
    const beamH = 26 * camera.zoom;
    const beamGrad = ctx.createLinearGradient(hubP.x, hubP.y, hubP.x, hubP.y - beamH);
    beamGrad.addColorStop(0, "rgba(34,211,238,0.42)");
    beamGrad.addColorStop(1, "rgba(34,211,238,0)");
    ctx.fillStyle = beamGrad;
    ctx.fillRect(hubP.x - 10 * camera.zoom, hubP.y - beamH, 20 * camera.zoom, beamH);
    const floatY = animate ? Math.sin(timeSec * 2.5) * 3 : 0;
    ctx.beginPath();
    ctx.moveTo(hubP.x - 5 * camera.zoom, hubP.y - 18 * camera.zoom + floatY);
    ctx.lineTo(hubP.x - 5 * camera.zoom, hubP.y - 7 * camera.zoom + floatY);
    ctx.lineTo(hubP.x + 7 * camera.zoom, hubP.y - 12.5 * camera.zoom + floatY);
    ctx.closePath();
    ctx.fillStyle = "#a5f3fc";
    ctx.fill();
    ctx.restore();

    const desks = [
      { wx: -3.4, wy: -3.5 },
      { wx: 0.4, wy: -3.5 },
      { wx: 3.6, wy: -2.8 },
      { wx: -3.6, wy: 2.3 },
      { wx: 3.5, wy: 2.4 },
    ];
    for (const d of desks) {
      // Meja kayu-baja modern
      drawTowerBox3D(ctx, camera, width, height, d.wx, d.wy, zBase, 1.95, 0.95, 0.72, {
        top: "#475569",
        front: "#1e293b",
        side: "#0f172a",
        stroke: "rgba(56,189,248,0.34)",
      });
      // Dual monitor bezel gelap + layar neon menyala
      drawTowerBox3D(ctx, camera, width, height, d.wx - 0.34, d.wy - 0.22, zBase + 0.74, 0.62, 0.14, 0.54, {
        top: "#0f172a",
        front: "#38bdf8",
        side: "#0284c7",
      });
      drawTowerBox3D(ctx, camera, width, height, d.wx + 0.36, d.wy - 0.22, zBase + 0.74, 0.62, 0.14, 0.54, {
        top: "#0f172a",
        front: "#a78bfa",
        side: "#6d28d9",
      });
      // Kursi kantor di depan meja
      drawTowerBox3D(ctx, camera, width, height, d.wx, d.wy + 0.75, zBase, 0.56, 0.52, 0.44, {
        top: "#334155",
        front: "#1e293b",
        side: "#0f172a",
      });
    }
    drawTowerMiniPlant3D(ctx, camera, width, height, 5.4, 5.1, zBase);
  } else if (roomId === "meeting_room") {
    // Lt. 2: Meja Konferensi Eksekutif + 6 Kursi + Laptop + Podium + Tanaman
    drawTowerBox3D(ctx, camera, width, height, 0, 0.5, zBase, 4.8, 2.3, 0.78, {
      top: "#3b3578",
      front: "#1c1a3e",
      side: "#242152",
      stroke: "rgba(196,181,253,0.52)",
    });
    drawTowerBox3D(ctx, camera, width, height, 0, 0.5, zBase + 0.79, 3.2, 0.85, 0.07, {
      top: "#38bdf8",
      front: "#0284c7",
      side: "#0369a1",
    });
    // 6 Kursi konferensi rapi mengelilingi meja
    for (const cx of [-1.6, 0, 1.6]) {
      drawTowerBox3D(ctx, camera, width, height, cx, -1.05, zBase, 0.55, 0.48, 0.62, {
        top: "#6366f1",
        front: "#312e81",
        side: "#1e1b4b",
      });
      drawTowerBox3D(ctx, camera, width, height, cx, 2.05, zBase, 0.55, 0.48, 0.62, {
        top: "#6366f1",
        front: "#312e81",
        side: "#1e1b4b",
      });
    }
    // Podium presentasi
    drawTowerBox3D(ctx, camera, width, height, -0.4, -3.9, zBase, 1.25, 0.72, 1.18, {
      top: "#818cf8",
      front: "#312e81",
      side: "#3730a3",
      stroke: "rgba(199,210,254,0.45)",
    });
    drawTowerMiniPlant3D(ctx, camera, width, height, 5.4, 4.9, zBase);
    drawTowerMiniPlant3D(ctx, camera, width, height, -5.2, 5.0, zBase);
  } else if (roomId === "break_room") {
    // Lt. 3: Konter Bar Kopi Kayu + Mesin Espresso + Kulkas Minuman + Sofa Lounge + Meja Kafe
    drawTowerBox3D(ctx, camera, width, height, -2.0, -3.9, zBase, 4.2, 1.15, 0.96, {
      top: "#d97706",
      front: "#78350f",
      side: "#92400e",
      stroke: "rgba(253,230,138,0.45)",
    });
    drawTowerBox3D(ctx, camera, width, height, -3.1, -3.9, zBase + 0.96, 0.92, 0.72, 0.78, {
      top: "#e2e8f0",
      front: "#64748b",
      side: "#94a3b8",
    });
    drawTowerBox3D(ctx, camera, width, height, -1.0, -3.9, zBase + 0.96, 0.55, 0.55, 0.34, {
      top: "#fbbf24",
      front: "#b45309",
      side: "#92400e",
    });
    // Kulkas Kaca Berisi Minuman Dingin
    drawTowerBox3D(ctx, camera, width, height, -5.0, -3.1, zBase, 1.1, 1.1, 2.15, {
      top: "#cbd5e1",
      front: "#38bdf8",
      side: "#475569",
      stroke: "#bae6fd",
    });
    // Sofa L-Shape + Bantal + Meja Kopi
    drawTowerBox3D(ctx, camera, width, height, 3.6, -0.6, zBase, 1.45, 3.1, 0.58, {
      top: "#d97706",
      front: "#78350f",
      side: "#92400e",
      stroke: "rgba(253,230,138,0.3)",
    });
    drawTowerBox3D(ctx, camera, width, height, 4.15, -0.6, zBase + 0.58, 0.36, 3.1, 0.72, {
      top: "#f59e0b",
      front: "#92400e",
      side: "#b45309",
    });
    drawTowerBox3D(ctx, camera, width, height, 1.5, -0.6, zBase, 1.15, 1.7, 0.48, {
      top: "#a16207",
      front: "#451a03",
      side: "#713f12",
    });
    // Meja kafe bundar + 2 kursi bar di depan
    drawTowerBox3D(ctx, camera, width, height, -2.4, 2.7, zBase, 1.8, 1.8, 0.76, {
      top: "#ca8a04",
      front: "#713f12",
      side: "#854d0e",
    });
    drawTowerMiniPlant3D(ctx, camera, width, height, 5.4, 4.9, zBase);
  } else if (roomId === "refreshing_zone") {
    // Lt. 4: 2 Mesin Arcade Neon + Meja Pingpong Detail + 3 Beanbag Warna-Warni
    for (const [idx, ax] of [-3.9, -2.0].entries()) {
      drawTowerBox3D(ctx, camera, width, height, ax, -4.3, zBase, 1.1, 1.1, 2.15, {
        top: idx === 0 ? "#ec4899" : "#22d3ee",
        front: "#1e1b4b",
        side: "#312e81",
        stroke: idx === 0 ? "#f472b6" : "#67e8f9",
      });
      drawTowerBox3D(ctx, camera, width, height, ax, -3.72, zBase + 1.05, 0.85, 0.2, 0.76, {
        top: "#fde047",
        front: idx === 0 ? "#f472b6" : "#38bdf8",
        side: "#a855f7",
      });
    }
    // Meja Pingpong Pro + Garis Tengah + Net
    drawTowerBox3D(ctx, camera, width, height, 0.2, 0.4, zBase, 3.7, 2.15, 0.76, {
      top: "#0284c7",
      front: "#0f172a",
      side: "#1e293b",
      stroke: "#e0f2fe",
    });
    drawTowerBox3D(ctx, camera, width, height, 0.2, 0.4, zBase + 0.76, 0.12, 2.2, 0.28, {
      top: "#f8fafc",
      front: "#cbd5e1",
      side: "#94a3b8",
    });
    // 3 Beanbag empuk
    for (const bb of [
      { wx: 4.1, wy: -2.2, col: "#ec4899" },
      { wx: 4.2, wy: 2.8, col: "#8b5cf6" },
      { wx: -3.8, wy: 3.0, col: "#22d3ee" },
    ]) {
      drawTowerBox3D(ctx, camera, width, height, bb.wx, bb.wy, zBase, 1.35, 1.35, 0.52, {
        top: bb.col,
        front: shadeHex(bb.col, 0.62),
        side: shadeHex(bb.col, 0.78),
        stroke: "rgba(255,255,255,0.25)",
      });
    }
    drawTowerMiniPlant3D(ctx, camera, width, height, -5.2, 5.0, zBase);
  } else {
    // Lt. 5: Lab Riset — Rak Buku Berwarna, Rak Server Analitik Berkedip, Meja Riset + Monitor
    drawTowerBox3D(ctx, camera, width, height, -5.3, -1.2, zBase, 0.7, 3.2, 2.2, {
      top: "#7c4a2d",
      front: "#4a2a19",
      side: "#5c3520",
      stroke: "rgba(52,211,153,0.35)",
    });
    // Rak Server Analitik AI dengan lampu LED hijau berkedip
    drawTowerBox3D(ctx, camera, width, height, 3.1, -4.1, zBase, 1.3, 1.15, 2.4, {
      top: "#10b981",
      front: "#064e3b",
      side: "#065f46",
      stroke: "#34d399",
    });
    for (let led = 0; led < 3; led += 1) {
      const lp = projectTower3DPoint(
        3.1,
        -3.5,
        zBase + 0.65 + led * 0.55,
        camera,
        width,
        height,
      );
      ctx.fillStyle =
        animate && Math.sin(timeSec * 5 + led * 2) > 0 ? "#6ee7b7" : "#10b981";
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 1.9 * camera.zoom, 0, Math.PI * 2);
      ctx.fill();
    }
    // Meja Riset & Ideasi + Monitor Analitik
    drawTowerBox3D(ctx, camera, width, height, 0.1, 0.6, zBase, 3.9, 2.0, 0.76, {
      top: "#0f766e",
      front: "#134e4a",
      side: "#115e59",
      stroke: "rgba(52,211,153,0.48)",
    });
    drawTowerBox3D(ctx, camera, width, height, 0.1, 0.2, zBase + 0.76, 1.1, 0.16, 0.58, {
      top: "#0f172a",
      front: "#34d399",
      side: "#059669",
    });
    drawTowerMiniPlant3D(ctx, camera, width, height, 5.4, 4.9, zBase);
  }
}

/**
 * Menggambar Gedung Bertingkat 5 Lantai Albet AI Studio HQ secara realistis dan terdefinisi:
 * - Jalan boulevard, trotoar, tangga lobby, pintu kaca ganda, kanopi masuk, pohon plaza & lampu jalan
 * - 5 lantai arsitektural bertingkat (beton fascia, tekstur lantai, dinding kaca/layar/tangga,
 *   pintu lift digital 01..05, furnitur khas tiap ruangan, & karyawan aktif di lantainya)
 * - Inti Lift Kaca Panoramik berangka baja + jembatan akses tiap lantai + kabin lift bercahaya
 * - Atap Skydeck lengkap dengan ruang mesin lift, unit HVAC, panel surya, helipad, & billboard HQ.
 */
export function renderBuildingTower3DScene(
  ctx: CanvasRenderingContext2D,
  params: {
    width: number;
    height: number;
    camera: Office3DCamera;
    simState: OfficeSimulationState;
    selectedRole: EmployeeRole | null;
    hoveredRole: EmployeeRole | null;
    hoveredRoom: BuildingRoomId | null;
    activeRoom: BuildingRoomId;
    timeSec: number;
    animate: boolean;
  },
): Office3DTowerRenderResult {
  const {
    width,
    height,
    camera,
    simState,
    selectedRole,
    hoveredRole,
    hoveredRoom,
    activeRoom,
    timeSec,
    animate,
  } = params;

  const employeeTargets: Office3DHitTarget[] = [];
  const floorTargets: Office3DFloorHitTarget[] = [];

  // 1. Langit malam atmosferik + bintang + cakrawala kota berlapis (depth parallax)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
  skyGrad.addColorStop(0, "#070b1e");
  skyGrad.addColorStop(0.45, "#0d1330");
  skyGrad.addColorStop(0.82, "#0b1026");
  skyGrad.addColorStop(1, "#050712");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height);

  // Pendaran atmosfer kota neon halus di belakang gedung utama
  const cityGlow = ctx.createRadialGradient(
    width * 0.53,
    height * 0.56,
    width * 0.04,
    width * 0.53,
    height * 0.56,
    width * 0.45,
  );
  cityGlow.addColorStop(0, "rgba(79,70,229,0.22)");
  cityGlow.addColorStop(0.5, "rgba(14,165,233,0.08)");
  cityGlow.addColorStop(1, "rgba(5,7,18,0)");
  ctx.fillStyle = cityGlow;
  ctx.fillRect(0, 0, width, height);

  const stars = [
    [0.07, 0.09], [0.15, 0.17], [0.23, 0.07], [0.34, 0.13], [0.42, 0.06],
    [0.64, 0.08], [0.76, 0.14], [0.85, 0.1], [0.93, 0.2], [0.11, 0.28], [0.89, 0.3],
  ];
  ctx.save();
  for (let i = 0; i < stars.length; i += 1) {
    const [sx, sy] = stars[i];
    const twinkle = animate ? 0.35 + 0.5 * Math.abs(Math.sin(timeSec * 1.4 + i * 1.9)) : 0.6;
    ctx.fillStyle = `rgba(186,230,253,${twinkle.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(width * sx, height * sy, i % 3 === 0 ? 1.5 : 1.0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Siluet gedung pencakar langit kota sekitar (kiri & kanan jauh)
  const skyline = [
    { x: 0.01, w: 0.055, h: 0.36 },
    { x: 0.07, w: 0.048, h: 0.26 },
    { x: 0.125, w: 0.042, h: 0.19 },
    { x: 0.825, w: 0.045, h: 0.22 },
    { x: 0.875, w: 0.058, h: 0.35 },
    { x: 0.94, w: 0.052, h: 0.24 },
  ];
  for (const b of skyline) {
    const bx = width * b.x;
    const bw = width * b.w;
    const bh = height * b.h;
    const by = height - bh;
    ctx.fillStyle = "rgba(13,20,44,0.82)";
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = "rgba(99,102,241,0.16)";
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, bw, bh);
    for (let wy = by + 9; wy < height - 10; wy += 12) {
      for (let wx = bx + 5; wx < bx + bw - 7; wx += 9) {
        const hash = Math.round(wx * 3 + wy * 5) % 5;
        if (hash === 0 || hash === 2) {
          ctx.fillStyle = hash === 0 ? "rgba(56,189,248,0.22)" : "rgba(253,224,71,0.16)";
          ctx.fillRect(wx, wy, 4.5, 5.5);
        }
      }
    }
  }
  ctx.restore();

  // 2. Jalan Raya Aspal, Trotoar Plaza, Tangga Lobby, Kanopi HQ, Pohon & Lampu Jalan
  // Aspal boulevard luas di bawah plaza
  drawTowerBox3D(
    ctx,
    camera,
    width,
    height,
    0,
    0,
    -1.35,
    (TOWER_HALF_SPAN + 4.4) * 2,
    (TOWER_HALF_SPAN + 4.4) * 2,
    0.45,
    {
      top: "#0c1020",
      front: "#060812",
      side: "#080b18",
      stroke: "rgba(51,65,85,0.45)",
    },
  );
  // Marka jalan putus-putus di depan gedung
  for (const mx of [-6.5, -3.5, -0.5, 2.5, 5.5]) {
    const m0 = projectTower3DPoint(mx, TOWER_HALF_SPAN + 3.5, -0.88, camera, width, height);
    const m1 = projectTower3DPoint(mx + 1.6, TOWER_HALF_SPAN + 3.5, -0.88, camera, width, height);
    ctx.strokeStyle = "rgba(148,163,184,0.38)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(m0.x, m0.y);
    ctx.lineTo(m1.x, m1.y);
    ctx.stroke();
  }

  // Trotoar & Pondasi Plaza Granit
  drawTowerBox3D(
    ctx,
    camera,
    width,
    height,
    0,
    0,
    -0.9,
    (TOWER_HALF_SPAN + 2.6) * 2,
    (TOWER_HALF_SPAN + 2.6) * 2,
    0.9,
    {
      top: "#171f38",
      front: "#0d1224",
      side: "#11172d",
      stroke: "rgba(100,116,139,0.5)",
    },
  );

  // Tangga batu masuk lobby (3 anak tangga) + Karpet penyambut neon
  for (let st = 0; st < 3; st += 1) {
    drawTowerBox3D(
      ctx,
      camera,
      width,
      height,
      0,
      TOWER_HALF_SPAN + 1.45 - st * 0.35,
      -0.02 + st * 0.14,
      3.5 - st * 0.25,
      0.55,
      0.16,
      {
        top: "#334155",
        front: "#1e293b",
        side: "#0f172a",
        stroke: "rgba(148,163,184,0.3)",
      },
    );
  }
  drawTowerBox3D(ctx, camera, width, height, 0, TOWER_HALF_SPAN + 1.6, 0.01, 2.2, 2.0, 0.05, {
    top: "#312e81",
    front: "#1e1b4b",
    side: "#1e1b4b",
    stroke: "#38bdf8",
  });

  // Pohon lanskap plaza & lampu jalan di 4 sudut trotoar
  drawTowerTree3D(ctx, camera, width, height, -TOWER_HALF_SPAN - 1.5, -TOWER_HALF_SPAN - 1.4, 0, 0.92);
  drawTowerTree3D(ctx, camera, width, height, -TOWER_HALF_SPAN - 1.5, TOWER_HALF_SPAN + 1.3, 0, 0.96);
  drawTowerTree3D(ctx, camera, width, height, TOWER_HALF_SPAN + 1.5, TOWER_HALF_SPAN + 1.3, 0, 0.96);
  drawTowerStreetLamp3D(ctx, camera, width, height, -3.2, TOWER_HALF_SPAN + 2.1, 0);
  drawTowerStreetLamp3D(ctx, camera, width, height, 3.2, TOWER_HALF_SPAN + 2.1, 0);

  // 3. Inti Lift Kaca Panoramik Berangka Baja (Kanan-Belakang: Lt. 1 ↔ Lt. 5)
  const totalBuildingH = BUILDING_ROOMS.length * TOWER_FLOOR_HEIGHT;
  const elevX = TOWER_HALF_SPAN + 1.15;
  const elevY = -TOWER_HALF_SPAN + 1.55;

  // Jembatan penghubung antar lantai ke shaft lift
  for (let f = 0; f < BUILDING_ROOMS.length; f += 1) {
    drawTowerBox3D(
      ctx,
      camera,
      width,
      height,
      TOWER_HALF_SPAN + 0.35,
      elevY,
      f * TOWER_FLOOR_HEIGHT - 0.25,
      0.85,
      1.5,
      0.26,
      {
        top: "#334155",
        front: "#1e293b",
        side: "#0f172a",
        stroke: "rgba(56,189,248,0.35)",
      },
    );
  }
  // Tabung kaca & rangka baja lift panoramik
  drawTowerBox3D(ctx, camera, width, height, elevX, elevY, 0, 1.55, 1.55, totalBuildingH, {
    top: "rgba(56,189,248,0.28)",
    front: "rgba(14,24,52,0.48)",
    side: "rgba(22,36,74,0.55)",
    stroke: "rgba(125,211,252,0.58)",
  });
  // Rel kabel vertikal lift
  const railA0 = projectTower3DPoint(elevX, elevY, 0.2, camera, width, height);
  const railA1 = projectTower3DPoint(elevX, elevY, totalBuildingH, camera, width, height);
  ctx.strokeStyle = "rgba(148,163,184,0.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(railA0.x, railA0.y);
  ctx.lineTo(railA1.x, railA1.y);
  ctx.stroke();
  // Kabin Lift Kaca Bercahaya Hangat-Cyan Bergerak Halus
  const elevProgress = animate
    ? (Math.sin(timeSec * 0.5) + 1) * 0.5
    : 0.38;
  const elevCabinZ = 0.35 + elevProgress * (totalBuildingH - 2.65);
  drawTowerBox3D(ctx, camera, width, height, elevX, elevY, elevCabinZ, 1.22, 1.22, 2.05, {
    top: "#bae6fd",
    front: "rgba(56,189,248,0.88)",
    side: "rgba(129,140,248,0.8)",
    stroke: "#f0f9ff",
  });
  // Cahaya interior kabin lift
  drawTowerBox3D(ctx, camera, width, height, elevX, elevY, elevCabinZ + 0.35, 0.9, 0.9, 1.2, {
    top: "#fef08a",
    front: "rgba(254,240,138,0.55)",
    side: "rgba(253,224,71,0.45)",
  });

  const floorTintMap: Record<
    BuildingRoomId,
    { floorTop: string; wallFront: string; wallSide: string; accent: string }
  > = {
    workspace: {
      floorTop: "#192242",
      wallFront: "#151b38",
      wallSide: "#1d2448",
      accent: "#38bdf8",
    },
    meeting_room: {
      floorTop: "#1f1c45",
      wallFront: "#19163a",
      wallSide: "#231e4d",
      accent: "#a78bfa",
    },
    break_room: {
      floorTop: "#2c2130",
      wallFront: "#231a29",
      wallSide: "#302336",
      accent: "#f59e0b",
    },
    refreshing_zone: {
      floorTop: "#25173d",
      wallFront: "#1e1233",
      wallSide: "#2a1847",
      accent: "#ec4899",
    },
    research_lab: {
      floorTop: "#112838",
      wallFront: "#0d202f",
      wallSide: "#132c3f",
      accent: "#34d399",
    },
  };

  const employeeWorldPosMap = new Map<
    EmployeeRole,
    { wx: number; wy: number; zBase: number }
  >();

  // 4. Render 5 Lantai Arsitektural Bertingkat dari Lt. 1 ke Lt. 5
  const orderedRooms = [...BUILDING_ROOMS].sort(
    (a, b) => a.floorNumber - b.floorNumber,
  );
  const viewX = Math.sin(camera.yawRad);
  const viewY = Math.cos(camera.yawRad);

  for (const room of orderedRooms) {
    const floorIdx = room.floorNumber - 1;
    const zBase = floorIdx * TOWER_FLOOR_HEIGHT;
    const tint = floorTintMap[room.id];
    const isHoveredFloor = hoveredRoom === room.id;
    const isActiveFloor = activeRoom === room.id;
    const floorRoles = EMPLOYEE_ROLES.filter(
      (role) => simState.agents[role].currentRoom === room.id,
    );
    const hasRunning = floorRoles.some(
      (role) => simState.agents[role].status === "running",
    );
    const hasWaiting = floorRoles.some(
      (role) => simState.agents[role].status === "waiting_user",
    );

    // 4a. Slab Beton Arsitektural Berlapis (Fascia Beton + Lis Baja + Ambient Occlusion)
    if (floorIdx > 0) {
      // Bayangan ambient occlusion tipis di bawah plat lantai
      const aoPoly = [
        projectTower3DPoint(-TOWER_HALF_SPAN, -TOWER_HALF_SPAN, zBase - 0.56, camera, width, height),
        projectTower3DPoint(TOWER_HALF_SPAN, -TOWER_HALF_SPAN, zBase - 0.56, camera, width, height),
        projectTower3DPoint(TOWER_HALF_SPAN, TOWER_HALF_SPAN, zBase - 0.56, camera, width, height),
        projectTower3DPoint(-TOWER_HALF_SPAN, TOWER_HALF_SPAN, zBase - 0.56, camera, width, height),
      ];
      drawPolygon(ctx, aoPoly, "rgba(2,6,23,0.34)");
    }

    drawTowerBox3D(
      ctx,
      camera,
      width,
      height,
      0,
      0,
      zBase - 0.44,
      (TOWER_HALF_SPAN + 0.16) * 2,
      (TOWER_HALF_SPAN + 0.16) * 2,
      0.44,
      {
        top: tint.floorTop,
        front: "#1e293b",
        side: "#27344c",
        stroke: isHoveredFloor
          ? "#ffffff"
          : isActiveFloor
            ? tint.accent
            : "rgba(148,163,184,0.42)",
      },
    );

    // Garis aksen LED halus di tepi fascia beton lantai
    const trim0 = projectTower3DPoint(-TOWER_HALF_SPAN - 0.16, TOWER_HALF_SPAN + 0.16, zBase - 0.18, camera, width, height);
    const trim1 = projectTower3DPoint(TOWER_HALF_SPAN + 0.16, TOWER_HALF_SPAN + 0.16, zBase - 0.18, camera, width, height);
    const trim2 = projectTower3DPoint(TOWER_HALF_SPAN + 0.16, -TOWER_HALF_SPAN - 0.16, zBase - 0.18, camera, width, height);
    ctx.save();
    ctx.strokeStyle = isHoveredFloor ? "#ffffff" : `${tint.accent}cc`;
    ctx.shadowColor = tint.accent;
    ctx.shadowBlur = isHoveredFloor ? 12 : 5;
    ctx.lineWidth = isHoveredFloor ? 2.2 : 1.3;
    ctx.beginPath();
    ctx.moveTo(trim0.x, trim0.y);
    ctx.lineTo(trim1.x, trim1.y);
    ctx.lineTo(trim2.x, trim2.y);
    ctx.stroke();
    ctx.restore();

    // Polygon 4 sudut permukaan lantai untuk deteksi klik langsung
    const slabPoly = [
      projectTower3DPoint(-TOWER_HALF_SPAN, -TOWER_HALF_SPAN, zBase, camera, width, height),
      projectTower3DPoint(TOWER_HALF_SPAN, -TOWER_HALF_SPAN, zBase, camera, width, height),
      projectTower3DPoint(TOWER_HALF_SPAN, TOWER_HALF_SPAN, zBase, camera, width, height),
      projectTower3DPoint(-TOWER_HALF_SPAN, TOWER_HALF_SPAN, zBase, camera, width, height),
    ];

    // Tekstur ubin/parket/karpet lantai & cahaya lampu plafon
    drawTowerFloorSurfaceAndLighting(ctx, room.id, zBase, camera, width, height);

    if (isHoveredFloor || isActiveFloor) {
      ctx.save();
      ctx.strokeStyle = isHoveredFloor ? "#ffffff" : tint.accent;
      ctx.shadowColor = tint.accent;
      ctx.shadowBlur = isHoveredFloor ? 16 : 9;
      ctx.lineWidth = isHoveredFloor ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.moveTo(slabPoly[0].x, slabPoly[0].y);
      ctx.lineTo(slabPoly[1].x, slabPoly[1].y);
      ctx.lineTo(slabPoly[2].x, slabPoly[2].y);
      ctx.lineTo(slabPoly[3].x, slabPoly[3].y);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // 4b. Dinding Belakang Cutaway + Pilaster Struktural + Strip LED Plafon
    const wallH = TOWER_FLOOR_HEIGHT - 0.44;
    if (viewX <= 0.65) {
      drawTowerBox3D(
        ctx,
        camera,
        width,
        height,
        -TOWER_HALF_SPAN - 0.24,
        0,
        zBase,
        0.48,
        TOWER_HALF_SPAN * 2,
        wallH,
        {
          top: "#334155",
          front: tint.wallFront,
          side: tint.wallSide,
          stroke: "rgba(148,163,184,0.28)",
        },
      );
      const ledL0 = projectTower3DPoint(-TOWER_HALF_SPAN + 0.04, -TOWER_HALF_SPAN, zBase + wallH - 0.16, camera, width, height);
      const ledL1 = projectTower3DPoint(-TOWER_HALF_SPAN + 0.04, TOWER_HALF_SPAN, zBase + wallH - 0.16, camera, width, height);
      ctx.save();
      ctx.strokeStyle = tint.accent;
      ctx.shadowColor = tint.accent;
      ctx.shadowBlur = 7;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(ledL0.x, ledL0.y);
      ctx.lineTo(ledL1.x, ledL1.y);
      ctx.stroke();
      ctx.restore();
    }

    if (viewY >= -0.65) {
      drawTowerBox3D(
        ctx,
        camera,
        width,
        height,
        0,
        -TOWER_HALF_SPAN - 0.24,
        zBase,
        TOWER_HALF_SPAN * 2,
        0.48,
        wallH,
        {
          top: "#334155",
          front: tint.wallFront,
          side: tint.wallSide,
          stroke: "rgba(148,163,184,0.28)",
        },
      );
      const ledR0 = projectTower3DPoint(-TOWER_HALF_SPAN, -TOWER_HALF_SPAN + 0.04, zBase + wallH - 0.16, camera, width, height);
      const ledR1 = projectTower3DPoint(TOWER_HALF_SPAN, -TOWER_HALF_SPAN + 0.04, zBase + wallH - 0.16, camera, width, height);
      ctx.save();
      ctx.strokeStyle = tint.accent;
      ctx.shadowColor = tint.accent;
      ctx.shadowBlur = 7;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(ledR0.x, ledR0.y);
      ctx.lineTo(ledR1.x, ledR1.y);
      ctx.stroke();
      ctx.restore();
    }

    // Detail arsitektur dinding belakang (jendela panorama, tangga, pintu lift digital, layar/papan khas)
    drawTowerBackWallDetails(
      ctx,
      room.id,
      room.floorNumber,
      zBase,
      wallH,
      tint.accent,
      camera,
      width,
      height,
      animate,
      timeSec,
    );

    // 4c. Furnitur Detail Khas Lantai
    drawTowerFloorInterior(ctx, room.id, zBase, camera, width, height, animate, timeSec);

    // 4d. Karyawan Aktif yang Berada di Lantai Ini (diurutkan berdasarkan depth)
    const floorChars: Array<{ depth: number; draw: () => void }> = [];
    for (const role of floorRoles) {
      const agent = simState.agents[role];
      let simX = agent.x;
      let simY = agent.y;
      if (room.id !== "workspace") {
        const spot = room.spots[agent.roomSpotIndex % room.spots.length];
        simX = spot.x;
        simY = spot.y;
      }
      const { wx, wy } = simPercentToTowerWorld(simX, simY);
      employeeWorldPosMap.set(role, { wx, wy, zBase });
      const profile = EMPLOYEE_SKILL_PROFILES[role];
      const glow = getStatusGlowColor(agent.status);

      floorChars.push({
        depth: projectTower3DPoint(wx, wy, zBase + 0.8, camera, width, height).depth,
        draw: () => {
          const hit = drawTowerCharacter3D(ctx, {
            agent,
            wx,
            wy,
            zBase,
            camera,
            width,
            height,
            palette: profile.avatarPalette,
            shortLabel: ROLE_STATION_TITLES[role].short,
            glowColor: glow.main,
            isSelected: selectedRole === role,
            isHovered: hoveredRole === role,
            animate,
            timeSec,
          });
          employeeTargets.push({
            role,
            screenX: hit.screenX,
            screenY: hit.screenY,
            radius: Math.max(14, 17 * camera.zoom),
          });
        },
      });
    }
    floorChars.sort((a, b) => a.depth - b.depth);
    for (const ch of floorChars) {
      ch.draw();
    }

    // 4e. Kolom Baja Struktural Sudut + Balustrade Kaca Tempered Transparan Depan
    const pillarCorners = [
      { wx: -TOWER_HALF_SPAN, wy: TOWER_HALF_SPAN },
      { wx: TOWER_HALF_SPAN, wy: -TOWER_HALF_SPAN },
      { wx: TOWER_HALF_SPAN, wy: TOWER_HALF_SPAN },
    ];
    for (const pc of pillarCorners) {
      drawTowerBox3D(ctx, camera, width, height, pc.wx, pc.wy, zBase, 0.44, 0.44, wallH, {
        top: "#64748b",
        front: "#334155",
        side: "#1e293b",
        stroke: "rgba(148,163,184,0.45)",
      });
    }
    // Panel kaca balustrade transparan setinggi pinggang agar kesan gedung modern sangat kuat
    const glassH = 0.86;
    const gFront = [
      projectTower3DPoint(-TOWER_HALF_SPAN, TOWER_HALF_SPAN, zBase, camera, width, height),
      projectTower3DPoint(TOWER_HALF_SPAN, TOWER_HALF_SPAN, zBase, camera, width, height),
      projectTower3DPoint(TOWER_HALF_SPAN, TOWER_HALF_SPAN, zBase + glassH, camera, width, height),
      projectTower3DPoint(-TOWER_HALF_SPAN, TOWER_HALF_SPAN, zBase + glassH, camera, width, height),
    ];
    const gRight = [
      projectTower3DPoint(TOWER_HALF_SPAN, TOWER_HALF_SPAN, zBase, camera, width, height),
      projectTower3DPoint(TOWER_HALF_SPAN, -TOWER_HALF_SPAN, zBase, camera, width, height),
      projectTower3DPoint(TOWER_HALF_SPAN, -TOWER_HALF_SPAN, zBase + glassH, camera, width, height),
      projectTower3DPoint(TOWER_HALF_SPAN, TOWER_HALF_SPAN, zBase + glassH, camera, width, height),
    ];
    drawPolygon(ctx, gFront, "rgba(125,211,252,0.09)", `${tint.accent}77`, 1.1);
    drawPolygon(ctx, gRight, "rgba(125,211,252,0.07)", `${tint.accent}66`, 1.1);

    // Khusus Lt. 1: Kanopi Kaca Pintu Masuk Lobby Utama di Depan Gedung
    if (floorIdx === 0) {
      // 2 tiang penyangga baja kanopi
      drawTowerBox3D(ctx, camera, width, height, -1.65, TOWER_HALF_SPAN + 1.15, 0, 0.16, 0.16, 2.05, {
        top: "#94a3b8",
        front: "#475569",
        side: "#334155",
      });
      drawTowerBox3D(ctx, camera, width, height, 1.65, TOWER_HALF_SPAN + 1.15, 0, 0.16, 0.16, 2.05, {
        top: "#94a3b8",
        front: "#475569",
        side: "#334155",
      });
      // Atap kanopi kaca & frame aluminium + tulisan "LOBBY HQ"
      drawTowerBox3D(ctx, camera, width, height, 0, TOWER_HALF_SPAN + 0.65, 2.05, 3.8, 1.35, 0.24, {
        top: "rgba(56,189,248,0.45)",
        front: "#1e293b",
        side: "#334155",
        stroke: "#7dd3fc",
      });
      const canopyP = projectTower3DPoint(0, TOWER_HALF_SPAN + 1.35, 2.18, camera, width, height);
      ctx.save();
      ctx.fillStyle = "#e0f2fe";
      ctx.shadowColor = "#38bdf8";
      ctx.shadowBlur = 8;
      ctx.font = "800 7.5px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("LOBBY · ALBET HQ", canopyP.x, canopyP.y);
      ctx.restore();
    }

    // 4f. Penanda Lantai Arsitektural Terdefinisi di Sisi Kiri Gedung
    const anchorLeft = projectTower3DPoint(
      -TOWER_HALF_SPAN - 0.35,
      TOWER_HALF_SPAN - 0.3,
      zBase + wallH * 0.48,
      camera,
      width,
      height,
    );
    const badgeW = 154;
    const badgeH = 25;
    const badgeX = Math.max(10, Math.min(anchorLeft.x - badgeW - 24, width * 0.32));
    const badgeY = Math.max(8, Math.min(height - badgeH - 8, anchorLeft.y - badgeH / 2));

    ctx.save();
    // Garis penunjuk arsitektural (siku halus) ke lantai
    const elbowX = badgeX + badgeW + 10;
    ctx.strokeStyle = isHoveredFloor ? "#ffffff" : `${tint.accent}bb`;
    ctx.lineWidth = isHoveredFloor ? 1.8 : 1.15;
    ctx.beginPath();
    ctx.moveTo(badgeX + badgeW, badgeY + badgeH / 2);
    ctx.lineTo(elbowX, badgeY + badgeH / 2);
    ctx.lineTo(anchorLeft.x, anchorLeft.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(anchorLeft.x, anchorLeft.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = isHoveredFloor ? "#ffffff" : tint.accent;
    ctx.fill();

    drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 7);
    ctx.fillStyle = isHoveredFloor
      ? "rgba(24,37,74,0.96)"
      : isActiveFloor
        ? "rgba(15,27,58,0.94)"
        : "rgba(8,13,28,0.9)";
    ctx.fill();
    ctx.strokeStyle = isHoveredFloor
      ? "#ffffff"
      : isActiveFloor
        ? tint.accent
        : `${tint.accent}78`;
    ctx.lineWidth = isHoveredFloor || isActiveFloor ? 1.5 : 1;
    ctx.stroke();

    // Strip warna vertikal kiri di dalam badge
    drawRoundedRectPath(ctx, badgeX + 3, badgeY + 4, 3, badgeH - 8, 2);
    ctx.fillStyle = hasRunning
      ? "#34d399"
      : hasWaiting
        ? "#fbbf24"
        : tint.accent;
    ctx.fill();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 10px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(
      `${room.floorLabel} · ${room.shortName}`,
      badgeX + 12,
      badgeY + badgeH / 2 + 0.5,
      badgeW - 46,
    );

    ctx.fillStyle = floorRoles.length > 0 ? tint.accent : "#64748b";
    ctx.font = "700 9.5px ui-monospace, monospace";
    ctx.textAlign = "right";
    ctx.fillText(
      `${floorRoles.length} org`,
      badgeX + badgeW - 8,
      badgeY + badgeH / 2 + 0.5,
    );
    ctx.restore();

    floorTargets.push({
      roomId: room.id,
      floorNumber: room.floorNumber,
      x: badgeX,
      y: badgeY,
      w: badgeW,
      h: badgeH,
      polygon: slabPoly.map((pt) => ({ x: pt.x, y: pt.y })),
    });
  }

  // 5. Atap Skydeck Arsitektural Realistis (Parapet, Ruang Mesin Lift, HVAC, Panel Surya, Helipad & Billboard HQ)
  const roofZ = totalBuildingH;
  // Plat atap beton utama
  drawTowerBox3D(
    ctx,
    camera,
    width,
    height,
    0,
    0,
    roofZ - 0.42,
    (TOWER_HALF_SPAN + 0.36) * 2,
    (TOWER_HALF_SPAN + 0.36) * 2,
    0.58,
    {
      top: "#1e2745",
      front: "#151c36",
      side: "#1c2442",
      stroke: "rgba(148,163,184,0.55)",
    },
  );
  // Tembok parapet pengaman keliling atap (sisi belakang & kanan-kiri)
  drawTowerBox3D(ctx, camera, width, height, -TOWER_HALF_SPAN - 0.1, 0, roofZ + 0.16, 0.36, (TOWER_HALF_SPAN + 0.25) * 2, 0.55, {
    top: "#475569",
    front: "#1e293b",
    side: "#334155",
  });
  drawTowerBox3D(ctx, camera, width, height, 0, -TOWER_HALF_SPAN - 0.1, roofZ + 0.16, (TOWER_HALF_SPAN + 0.25) * 2, 0.36, 0.55, {
    top: "#475569",
    front: "#1e293b",
    side: "#334155",
  });

  // Ruang Mesin Lift (Elevator Overrun Penthouse) di atas shaft lift
  drawTowerBox3D(ctx, camera, width, height, elevX - 0.15, elevY, roofZ + 0.05, 1.95, 1.95, 1.95, {
    top: "#475569",
    front: "#1e293b",
    side: "#334155",
    stroke: "rgba(125,211,252,0.45)",
  });

  // 2 Unit Pendingin HVAC Atap dengan kisi-kisi kipas realistis
  for (const hx of [-4.6, -2.9]) {
    drawTowerBox3D(ctx, camera, width, height, hx, -2.2, roofZ + 0.16, 1.25, 1.25, 0.92, {
      top: "#64748b",
      front: "#334155",
      side: "#475569",
      stroke: "rgba(203,213,225,0.35)",
    });
    const fanP = projectTower3DPoint(hx, -2.2, roofZ + 1.1, camera, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(fanP.x, fanP.y, 5.5 * camera.zoom, 3.2 * camera.zoom, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  }

  // Array Panel Surya Fotovoltaik Berbingkai Aluminium
  drawTowerBox3D(ctx, camera, width, height, -3.7, 2.5, roofZ + 0.18, 2.9, 1.8, 0.22, {
    top: "#0369a1",
    front: "#1e3a8a",
    side: "#1d4ed8",
    stroke: "#7dd3fc",
  });

  // Helipad Skydeck + Lampu Suar 4 Sudut
  const roofCenter = projectTower3DPoint(1.2, 1.4, roofZ + 0.2, camera, width, height);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(
    roofCenter.x,
    roofCenter.y,
    26 * camera.zoom,
    26 * camera.zoom * Math.sin(camera.pitchRad) * 0.9,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = "rgba(15,23,49,0.88)";
  ctx.fill();
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 1.8;
  ctx.stroke();
  // Lingkaran dalam helipad + ikon Play Studio
  ctx.beginPath();
  ctx.ellipse(
    roofCenter.x,
    roofCenter.y,
    19 * camera.zoom,
    19 * camera.zoom * Math.sin(camera.pitchRad) * 0.9,
    0,
    0,
    Math.PI * 2,
  );
  ctx.strokeStyle = "rgba(250,204,21,0.75)";
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(roofCenter.x - 5 * camera.zoom, roofCenter.y - 5.5 * camera.zoom);
  ctx.lineTo(roofCenter.x - 5 * camera.zoom, roofCenter.y + 5.5 * camera.zoom);
  ctx.lineTo(roofCenter.x + 7.5 * camera.zoom, roofCenter.y);
  ctx.closePath();
  ctx.fillStyle = "#67e8f9";
  ctx.fill();
  ctx.restore();

  // Tanaman teras atap
  drawTowerMiniPlant3D(ctx, camera, width, height, 5.2, 4.9, roofZ + 0.16);
  drawTowerMiniPlant3D(ctx, camera, width, height, -5.2, 4.9, roofZ + 0.16);

  // Antena Siaran & Penanda Penerbangan Berkedip di Atap
  for (const [idx, ant] of [
    { wx: -5.3, wy: -5.3, h: 3.3, col: "#22d3ee" },
    { wx: 5.3, wy: -5.3, h: 2.7, col: "#f43f5e" },
  ].entries()) {
    const aBase = projectTower3DPoint(ant.wx, ant.wy, roofZ + 0.2, camera, width, height);
    const aTip = projectTower3DPoint(ant.wx, ant.wy, roofZ + 0.2 + ant.h, camera, width, height);
    ctx.save();
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(aBase.x, aBase.y);
    ctx.lineTo(aTip.x, aTip.y);
    ctx.stroke();
    const blink = animate ? 0.5 + 0.5 * Math.sin(timeSec * 4.2 + idx * 2.2) : 0.9;
    ctx.beginPath();
    ctx.arc(aTip.x, aTip.y, 3.2 * camera.zoom, 0, Math.PI * 2);
    ctx.fillStyle = ant.col;
    ctx.globalAlpha = blink;
    ctx.shadowColor = ant.col;
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.restore();
  }

  // Rangka Baja + Papan Billboard Neon Arsitektural "ALBET AI STUDIO HQ" di Atap
  drawTowerBox3D(ctx, camera, width, height, -3.5, -4.5, roofZ + 0.16, 0.28, 0.28, 1.0, {
    top: "#94a3b8",
    front: "#475569",
    side: "#334155",
  });
  drawTowerBox3D(ctx, camera, width, height, 3.5, -4.5, roofZ + 0.16, 0.28, 0.28, 1.0, {
    top: "#94a3b8",
    front: "#475569",
    side: "#334155",
  });
  drawTowerBox3D(ctx, camera, width, height, 0, -4.5, roofZ + 0.72, 8.8, 0.52, 2.25, {
    top: "#4c1d95",
    front: "#18163b",
    side: "#2e1065",
    stroke: "#c084fc",
  });
  const roofSignL = projectTower3DPoint(-3.8, -4.16, roofZ + 1.84, camera, width, height);
  const roofSignR = projectTower3DPoint(3.8, -4.16, roofZ + 1.84, camera, width, height);
  const roofSignAngle = Math.atan2(roofSignR.y - roofSignL.y, roofSignR.x - roofSignL.x);
  const roofSignMidX = (roofSignL.x + roofSignR.x) / 2;
  const roofSignMidY = (roofSignL.y + roofSignR.y) / 2;
  ctx.save();
  ctx.translate(roofSignMidX, roofSignMidY);
  ctx.rotate(roofSignAngle);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.shadowColor = "#c084fc";
  ctx.shadowBlur = 16;
  ctx.fillStyle = "#f5d0fe";
  ctx.font = "900 11.5px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("ALBET AI STUDIO HQ", 0, -4.5);
  ctx.fillStyle = "#67e8f9";
  ctx.shadowColor = "#22d3ee";
  ctx.font = "800 7.5px Inter, system-ui, sans-serif";
  ctx.fillText("TOWER PRODUKSI 5 LANTAI", 0, 7);
  ctx.restore();

  // 6. Maksimal 2 Speech Bubble Lintas Gedung (anti tumpang tindih)
  const speakingAgents = EMPLOYEE_ROLES.map((r) => simState.agents[r])
    .filter((a) => Boolean(a.speechBubble))
    .sort((a, b) => (b.speechExpiresAt ?? 0) - (a.speechExpiresAt ?? 0))
    .slice(0, 2);

  const placedBoxes: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const agent of speakingAgents) {
    const pos = employeeWorldPosMap.get(agent.role);
    if (!pos) continue;
    const anchor = projectTower3DPoint(
      pos.wx,
      pos.wy,
      pos.zBase + 2.45,
      camera,
      width,
      height,
    );
    drawNonOverlappingSpeechBubble(ctx, anchor.x, anchor.y, agent, width, placedBoxes);
  }

  return { employeeTargets, floorTargets };
}
