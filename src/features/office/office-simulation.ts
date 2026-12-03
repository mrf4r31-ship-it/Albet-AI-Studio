import {
  EMPLOYEE_ROLES,
  type EmployeeRole,
  type RoleAggregateStatus,
  type RoleStatusSummary,
  type WorkTask,
} from "../../agents/agent-types.ts";
import {
  getContentPresetById,
  type ContentPresetId,
} from "../../agents/content-presets.ts";
import { EMPLOYEE_SKILL_PROFILES } from "../../agents/employee-skills.ts";
import {
  getBuildingRoomById,
  type BuildingRoomId,
} from "./office-building.ts";

export type OfficeWaypointId =
  | EmployeeRole
  | "central_hub"
  | "corridor_north"
  | "corridor_west"
  | "corridor_east"
  | "corridor_south"
  | "corridor_se"
  | "lounge_spot";

export interface OfficePoint {
  x: number;
  y: number;
}

export const OFFICE_WAYPOINTS: Record<OfficeWaypointId, OfficePoint> = {
  researcher: { x: 16, y: 18 },
  scriptwriter: { x: 48, y: 15 },
  creative_director: { x: 80, y: 20 },
  visual_designer: { x: 14, y: 48 },
  animator: { x: 31, y: 41 },
  manager: { x: 48, y: 61 },
  video_editor: { x: 78, y: 48 },
  thumbnail_designer: { x: 18, y: 78 },
  voice_artist: { x: 49, y: 83 },
  quality_control: { x: 80, y: 78 },
  social_publisher: { x: 64, y: 69 },
  central_hub: { x: 48, y: 46 },
  corridor_north: { x: 34, y: 28 },
  corridor_west: { x: 26, y: 50 },
  corridor_east: { x: 64, y: 36 },
  corridor_south: { x: 48, y: 70 },
  corridor_se: { x: 66, y: 60 },
  lounge_spot: { x: 85, y: 34 },
};

const WAYPOINT_GRAPH: Record<OfficeWaypointId, readonly OfficeWaypointId[]> = {
  researcher: ["corridor_north", "corridor_west"],
  scriptwriter: ["corridor_north", "corridor_east"],
  creative_director: ["corridor_east", "lounge_spot"],
  visual_designer: ["corridor_west"],
  animator: ["corridor_north", "central_hub", "corridor_west"],
  manager: ["central_hub", "corridor_south"],
  video_editor: ["corridor_east", "corridor_se"],
  thumbnail_designer: ["corridor_west", "corridor_south"],
  voice_artist: ["corridor_south", "corridor_se"],
  quality_control: ["corridor_se", "lounge_spot", "social_publisher"],
  social_publisher: ["corridor_se", "corridor_south", "quality_control"],
  central_hub: ["corridor_north", "corridor_west", "corridor_east", "corridor_south", "animator", "manager"],
  corridor_north: ["researcher", "scriptwriter", "animator", "central_hub", "corridor_east"],
  corridor_west: ["researcher", "visual_designer", "thumbnail_designer", "animator", "central_hub", "corridor_south"],
  corridor_east: ["scriptwriter", "creative_director", "video_editor", "central_hub", "corridor_north", "lounge_spot"],
  corridor_south: ["manager", "thumbnail_designer", "voice_artist", "social_publisher", "central_hub", "corridor_west", "corridor_se"],
  corridor_se: ["video_editor", "voice_artist", "quality_control", "social_publisher", "corridor_south"],
  lounge_spot: ["creative_director", "quality_control", "corridor_east"],
};

export type SimulatedAgentActivity =
  | "at_desk"
  | "working"
  | "walking_to_peer"
  | "interacting"
  | "walking_home"
  | "presenting_hub"
  | "reviewing_alert"
  | "idle_chat"
  | "resting"
  | "refreshing"
  | "researching"
  | "in_meeting";

export interface SimulatedEmployeeAgent {
  role: EmployeeRole;
  x: number;
  y: number;
  facing: "left" | "right";
  walkCycle: number;
  activity: SimulatedAgentActivity;
  status: RoleAggregateStatus;
  currentRoom: BuildingRoomId;
  roomSpotIndex: number;
  path: OfficePoint[];
  targetPeer?: EmployeeRole;
  carryingLabel?: string;
  speechBubble?: string;
  speechExpiresAt?: number;
  activityTimerSec: number;
  activityNote: string;
}

export interface OfficeInteractionLogEntry {
  id: string;
  timestampMs: number;
  fromRole: EmployeeRole;
  toRole?: EmployeeRole;
  kind: "handoff" | "briefing" | "review" | "alert" | "peer_chat" | "ceo_chat";
  message: string;
}

export interface OfficeCollaborationLink {
  id: string;
  fromRole: EmployeeRole;
  toRole: EmployeeRole;
  label: string;
  kind: "handoff" | "review" | "alert" | "peer_chat";
  expiresAtMs: number;
}

export interface OfficeSimulationState {
  agents: Record<EmployeeRole, SimulatedEmployeeAgent>;
  interactions: OfficeInteractionLogEntry[];
  activeLinks: OfficeCollaborationLink[];
  seenTaskStates: Record<string, string>;
  nextAmbientEventAtMs: number;
  ambientCounter: number;
}

export function findOfficePath(
  from: OfficeWaypointId,
  to: OfficeWaypointId,
): OfficePoint[] {
  if (from === to) {
    return [{ ...OFFICE_WAYPOINTS[to] }];
  }

  const queue: OfficeWaypointId[][] = [[from]];
  const visited = new Set<OfficeWaypointId>([from]);

  while (queue.length > 0) {
    const currentPath = queue.shift()!;
    const last = currentPath[currentPath.length - 1];
    if (last === to) {
      return currentPath.slice(1).map((id) => ({ ...OFFICE_WAYPOINTS[id] }));
    }
    for (const neighbor of WAYPOINT_GRAPH[last] ?? []) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push([...currentPath, neighbor]);
      }
    }
  }

  return [{ ...OFFICE_WAYPOINTS[to] }];
}

function findNearestWaypoint(x: number, y: number): OfficeWaypointId {
  let bestId: OfficeWaypointId = "central_hub";
  let bestDist = Infinity;
  for (const [id, pt] of Object.entries(OFFICE_WAYPOINTS) as [
    OfficeWaypointId,
    OfficePoint,
  ][]) {
    const d = Math.hypot(pt.x - x, pt.y - y);
    if (d < bestDist) {
      bestDist = d;
      bestId = id;
    }
  }
  return bestId;
}

function offsetNearPoint(
  target: OfficePoint,
  dx: number,
  dy: number,
): OfficePoint {
  return {
    x: Math.max(8, Math.min(92, target.x + dx)),
    y: Math.max(14, Math.min(86, target.y + dy)),
  };
}

function buildPeerDialogue(
  fromRole: EmployeeRole,
  toRole: EmployeeRole,
  presetId?: ContentPresetId | null,
  kind: "handoff" | "peer_chat" | "alert" = "handoff",
): { fromLine: string; toLine: string; packageLabel: string } {
  const fromProfile = EMPLOYEE_SKILL_PROFILES[fromRole];
  const preset = getContentPresetById(presetId);
  const genreTag = preset ? preset.shortLabel : "konten studio";

  if (kind === "alert") {
    return {
      fromLine: `Cek kendala di meja ${EMPLOYEE_SKILL_PROFILES[toRole].displayName}!`,
      toLine: "Siap, sedang perbaiki agar lolos QC.",
      packageLabel: "Audit QC",
    };
  }

  if (kind === "handoff") {
    if (fromRole === "manager" && toRole === "scriptwriter") {
      return {
        fromLine: `Brief ${genreTag} siap! Fokus hook 3 detik.`,
        toLine: "Siap! Susun 3 hook & naskah anti-AI.",
        packageLabel: fromProfile.handoffPackageLabel,
      };
    }
    if (fromRole === "scriptwriter" && toRole === "animator") {
      return {
        fromLine: `Naskah ${genreTag} sudah disetujui CEO!`,
        toLine: preset
          ? `Pasang ${preset.animatorDefaults.cameraMotion} & ${preset.animatorDefaults.textAnimation}!`
          : "Oke, langsung racik motion & transisi!",
        packageLabel: fromProfile.handoffPackageLabel,
      };
    }
    if (fromRole === "animator" && toRole === "video_editor") {
      return {
        fromLine: `Paket motion & ilustrasi ${genreTag} beres!`,
        toLine: "Masuk timeline audio-locked, siap ekspor .webm!",
        packageLabel: fromProfile.handoffPackageLabel,
      };
    }
    if (fromRole === "video_editor" && toRole === "quality_control") {
      return {
        fromLine: "Timeline & audio sinkron, mohon audit QC!",
        toLine: "Oke, cek durasi, kelengkapan & konsistensi suara.",
        packageLabel: fromProfile.handoffPackageLabel,
      };
    }
    return {
      fromLine: `${fromProfile.handoffPackageLabel} ${genreTag} siap lanjut!`,
      toLine: "Diterima! Langsung saya proses di meja.",
      packageLabel: fromProfile.handoffPackageLabel,
    };
  }

  // peer_chat (diskusi kolaborasi saat siaga — jujur sebagai diskusi tim)
  const pairs: Partial<Record<`${EmployeeRole}->${EmployeeRole}`, [string, string]>> = {
    "researcher->scriptwriter": [
      `Angle ${genreTag}: buka dengan fakta mengejutkan!`,
      "Mantap, langsung jadikan Hook #1 nanti.",
    ],
    "creative_director->visual_designer": [
      `Untuk ${genreTag}, pakai kontras & ilustrasi progresif.`,
      "Siap, palet & 35mm grain sudah disiapkan!",
    ],
    "visual_designer->animator": [
      "Layer vektor & B-Roll gratis sudah rapi.",
      "Sip, saya selaraskan kamera & lip-sync puppet.",
    ],
    "voice_artist->video_editor": [
      `Tempo ${preset ? `${preset.recommendedTtsRate.toFixed(2)}x` : "1.0x"} + Mic EQ Rp 0 siap pakai.`,
      "Oke, durasi scene bakal ngunci penuh ke audio.",
    ],
    "thumbnail_designer->creative_director": [
      `3 variasi thumbnail ${preset ? preset.thumbnailArchetype : "CTR"} sesuai referensi siap uji mobile.`,
      "Pastikan aman dari zona timestamp YouTube ya!",
    ],
    "quality_control->social_publisher": [
      `Video ${genreTag} lolos QC! Siap naik ke YouTube, TikTok & Reels.`,
      "Siap! Saya racik caption anti-AI, hashtag niche & jadwal WIB.",
    ],
    "thumbnail_designer->social_publisher": [
      "3 variasi thumbnail kloning referensi sudah ter-ekspor!",
      "Mantap, langsung saya pasangkan dengan judul CTR & caption sosmed!",
    ],
    "manager->quality_control": [
      "Semua alur tetap efisien & bebas klise AI ya tim!",
      "Terverifikasi: lolos checklist & siap serah ke Social Publisher.",
    ],
  };

  const match =
    pairs[`${fromRole}->${toRole}`] ??
    pairs[`${toRole}->${fromRole}`];

  return {
    fromLine: match
      ? match[0]
      : `Diskusi strategi ${genreTag} Rp 0 yuk!`,
    toLine: match
      ? match[1]
      : "Siap, skill divisi saya siap dijalankan!",
    packageLabel: `Diskusi ${genreTag}`,
  };
}

const AMBIENT_PAIRS: readonly [EmployeeRole, EmployeeRole][] = [
  ["researcher", "scriptwriter"],
  ["creative_director", "visual_designer"],
  ["visual_designer", "animator"],
  ["voice_artist", "video_editor"],
  ["thumbnail_designer", "social_publisher"],
  ["quality_control", "social_publisher"],
  ["manager", "quality_control"],
];

/**
 * Menentukan ruangan gedung yang paling selaras dengan status tugas nyata karyawan
 * dan arahan ruangan opsional dari CEO.
 */
export function resolveEmployeeBuildingRoom(
  role: EmployeeRole,
  status: RoleAggregateStatus,
  preferredRoom?: BuildingRoomId,
  isInActiveHandoff = false,
): BuildingRoomId {
  // Tugas aktif (running), kendala (failed/blocked), atau sedang handoff WAJIB berada di Ruang Kerja!
  if (
    status === "running" ||
    status === "failed" ||
    status === "blocked" ||
    isInActiveHandoff
  ) {
    return "workspace";
  }

  // Menunggu persetujuan CEO -> presentasi draf di Ruang Rapat (kecuali CEO baru memindahkan manual)
  if (status === "waiting_user") {
    return preferredRoom ?? "meeting_room";
  }

  // Hormati ruangan pilihan CEO bila tidak sedang mengerjakan tugas aktif
  if (preferredRoom) {
    return preferredRoom;
  }

  // Baru selesai tugas -> istirahat / refreshing / riset lanjutan secara alami
  if (status === "completed") {
    if (role === "researcher") return "research_lab";
    if (
      role === "animator" ||
      role === "visual_designer" ||
      role === "thumbnail_designer" ||
      role === "creative_director"
    ) {
      return "refreshing_zone";
    }
    return "break_room";
  }

  // Mode siaga / antrean: distribusi realistis di tiap ruangan gedung
  switch (role) {
    case "researcher":
    case "scriptwriter":
    case "creative_director":
      return "research_lab";
    case "visual_designer":
    case "thumbnail_designer":
      return "refreshing_zone";
    case "animator":
    case "voice_artist":
      return "break_room";
    case "manager":
    case "video_editor":
    case "quality_control":
    case "social_publisher":
    default:
      return "workspace";
  }
}

function buildAlignedRoomActivityNote(
  role: EmployeeRole,
  room: BuildingRoomId,
  status: RoleAggregateStatus,
  spotIndex: number,
  activeTask?: WorkTask,
): { activity: SimulatedAgentActivity; note: string } {
  const roomDef = getBuildingRoomById(room);
  const spot = roomDef.spots[spotIndex % roomDef.spots.length];
  if (status === "running") {
    return {
      activity: "working",
      note:
        activeTask?.currentStep ??
        activeTask?.title ??
        `Aktif bekerja di ${roomDef.shortName}`,
    };
  }
  if (status === "waiting_user") {
    return {
      activity: "in_meeting",
      note: `Menunggu ACC CEO di ${roomDef.shortName} (${activeTask?.title ?? "draf siap"})`,
    };
  }
  if (status === "failed" || status === "blocked") {
    return {
      activity: "reviewing_alert",
      note:
        activeTask?.error?.message ??
        `Perlu perhatian CEO / QC di ${roomDef.shortName}`,
    };
  }
  if (room === "break_room") {
    return {
      activity: "resting",
      note:
        status === "completed"
          ? `Baru selesai tugas · ${spot.activityLabel}`
          : `Rehat sejenak · ${spot.activityLabel}`,
    };
  }
  if (room === "refreshing_zone") {
    return {
      activity: "refreshing",
      note:
        status === "completed"
          ? `Selesai sprint · ${spot.activityLabel}`
          : `Recharge kreativitas · ${spot.activityLabel}`,
    };
  }
  if (room === "research_lab") {
    return {
      activity: "researching",
      note: `${spot.activityLabel} (${EMPLOYEE_SKILL_PROFILES[role].codename})`,
    };
  }
  if (room === "meeting_room") {
    return {
      activity: "in_meeting",
      note: spot.activityLabel,
    };
  }
  return {
    activity: "at_desk",
    note:
      status === "completed"
        ? "Tugas selesai — siaga di workstation"
        : status === "queued"
          ? "Menunggu antrean tugas di workstation"
          : "Siaga di workstation Ruang Kerja",
  };
}

export function createInitialOfficeSimulation(
  nowMs = Date.now(),
): OfficeSimulationState {
  const agents = {} as Record<EmployeeRole, SimulatedEmployeeAgent>;
  const roomCounters: Record<BuildingRoomId, number> = {
    workspace: 0,
    meeting_room: 0,
    break_room: 0,
    refreshing_zone: 0,
    research_lab: 0,
  };

  for (const role of EMPLOYEE_ROLES) {
    const home = OFFICE_WAYPOINTS[role];
    const initialRoom = resolveEmployeeBuildingRoom(role, "idle");
    const spotIdx = roomCounters[initialRoom];
    roomCounters[initialRoom] += 1;
    const aligned = buildAlignedRoomActivityNote(role, initialRoom, "idle", spotIdx);

    agents[role] = {
      role,
      x: home.x,
      y: home.y,
      facing: home.x > 50 ? "left" : "right",
      walkCycle: 0,
      activity: aligned.activity,
      status: "idle",
      currentRoom: initialRoom,
      roomSpotIndex: spotIdx,
      path: [],
      activityTimerSec: 0,
      activityNote: aligned.note,
    };
  }

  return {
    agents,
    interactions: [
      {
        id: `sim_init_${nowMs}`,
        timestampMs: nowMs,
        fromRole: "manager",
        kind: "briefing",
        message:
          "Gedung 5 lantai Albet AI Studio HQ aktif — pantau tiap ruangan & ajak ngobrol 11 divisi untuk tingkatkan kinerja.",
      },
    ],
    activeLinks: [],
    seenTaskStates: {},
    nextAmbientEventAtMs: nowMs + 4500,
    ambientCounter: 0,
  };
}

function appendInteraction(
  interactions: OfficeInteractionLogEntry[],
  entry: OfficeInteractionLogEntry,
): OfficeInteractionLogEntry[] {
  return [entry, ...interactions].slice(0, 24);
}

export function triggerPeerInteraction(
  state: OfficeSimulationState,
  fromRole: EmployeeRole,
  toRole: EmployeeRole,
  activePresetId: ContentPresetId | null | undefined,
  nowMs: number,
  kind: "handoff" | "peer_chat" | "alert" = "peer_chat",
): OfficeSimulationState {
  if (fromRole === toRole) {
    return state;
  }
  const fromAgent = state.agents[fromRole];
  const toAgent = state.agents[toRole];
  if (!fromAgent || !toAgent) {
    return state;
  }

  // Jangan mengganggu karakter yang sedang benar-benar sibuk mengerjakan tugas (kecuali alert/handoff nyata)
  if (
    kind === "peer_chat" &&
    (fromAgent.status === "running" ||
      toAgent.status === "running" ||
      fromAgent.activity === "walking_to_peer" ||
      fromAgent.activity === "interacting")
  ) {
    return state;
  }

  const startNode = findNearestWaypoint(fromAgent.x, fromAgent.y);
  const rawPath = findOfficePath(startNode, toRole);
  const destBase = OFFICE_WAYPOINTS[toRole];
  const standPoint = offsetNearPoint(
    destBase,
    fromAgent.x < destBase.x ? -5.5 : 5.5,
    2.5,
  );
  const path =
    rawPath.length > 0
      ? [...rawPath.slice(0, -1), standPoint]
      : [standPoint];

  const dialogue = buildPeerDialogue(fromRole, toRole, activePresetId, kind);
  const fromProfile = EMPLOYEE_SKILL_PROFILES[fromRole];
  const toProfile = EMPLOYEE_SKILL_PROFILES[toRole];

  const nextFrom: SimulatedEmployeeAgent = {
    ...fromAgent,
    currentRoom: "workspace",
    activity: kind === "alert" ? "reviewing_alert" : "walking_to_peer",
    path,
    targetPeer: toRole,
    carryingLabel: dialogue.packageLabel,
    speechBubble: dialogue.fromLine,
    speechExpiresAt: nowMs + 7500,
    activityTimerSec: 4.5,
    activityNote:
      kind === "handoff"
        ? `Menyerahkan ${dialogue.packageLabel} ke ${toProfile.displayName}`
        : kind === "alert"
          ? `Memeriksa kendala di meja ${toProfile.displayName}`
          : `Diskusi siaga dengan ${toProfile.displayName}`,
  };

  const nextTo: SimulatedEmployeeAgent = {
    ...toAgent,
    currentRoom: kind === "handoff" || kind === "alert" ? "workspace" : toAgent.currentRoom,
    speechBubble: dialogue.toLine,
    speechExpiresAt: nowMs + 7500,
    activityNote:
      kind === "handoff"
        ? `Menerima ${dialogue.packageLabel} dari ${fromProfile.displayName}`
        : `Berdiskusi dengan ${fromProfile.displayName}`,
  };

  const link: OfficeCollaborationLink = {
    id: `link_${fromRole}_${toRole}_${nowMs}`,
    fromRole,
    toRole,
    label: dialogue.packageLabel,
    kind,
    expiresAtMs: nowMs + 8500,
  };

  const logEntry: OfficeInteractionLogEntry = {
    id: `log_${nowMs}_${fromRole}_${toRole}`,
    timestampMs: nowMs,
    fromRole,
    toRole,
    kind,
    message: `${fromProfile.displayName} → ${toProfile.displayName}: "${dialogue.fromLine}"`,
  };

  return {
    ...state,
    agents: {
      ...state.agents,
      [fromRole]: nextFrom,
      [toRole]: nextTo,
    },
    activeLinks: [
      link,
      ...state.activeLinks.filter((item) => item.expiresAtMs > nowMs),
    ].slice(0, 6),
    interactions: appendInteraction(state.interactions, logEntry),
  };
}

export function triggerTeamBriefing(
  state: OfficeSimulationState,
  activePresetId: ContentPresetId | null | undefined,
  nowMs: number,
): OfficeSimulationState {
  const preset = getContentPresetById(activePresetId);
  const genreName = preset ? preset.shortLabel : "Standar Studio";
  const hub = OFFICE_WAYPOINTS.central_hub;
  const participants: readonly EmployeeRole[] = [
    "manager",
    "researcher",
    "scriptwriter",
    "animator",
    "voice_artist",
    "video_editor",
  ];
  const ringOffsets: readonly OfficePoint[] = [
    { x: 0, y: 11 },
    { x: -14, y: -6 },
    { x: 0, y: -12 },
    { x: -13, y: 7 },
    { x: 13, y: 7 },
    { x: 14, y: -6 },
  ];

  const nextAgents = { ...state.agents };
  participants.forEach((role, idx) => {
    const current = nextAgents[role];
    if (current.status === "running") {
      return;
    }
    const startNode = findNearestWaypoint(current.x, current.y);
    const basePath = findOfficePath(startNode, "central_hub");
    const stand = offsetNearPoint(hub, ringOffsets[idx].x, ringOffsets[idx].y);
    nextAgents[role] = {
      ...current,
      currentRoom: "workspace",
      activity: "presenting_hub",
      path: [...basePath.slice(0, -1), stand],
      targetPeer: "manager",
      carryingLabel: role === "manager" ? `Brief ${genreName}` : undefined,
      speechBubble:
        role === "manager"
          ? `Briefing tim Rp 0: fokus kualitas ${genreName}!`
          : `Skill ${EMPLOYEE_SKILL_PROFILES[role].codename} siap!`,
      speechExpiresAt: nowMs + 7000,
      activityTimerSec: 5.5,
      activityNote: `Briefing tim di Holo Hub (${genreName})`,
    };
  });

  const logEntry: OfficeInteractionLogEntry = {
    id: `brief_${nowMs}`,
    timestampMs: nowMs,
    fromRole: "manager",
    kind: "briefing",
    message: `Manager memanggil briefing singkat di Holo Hub untuk strategi ${genreName} (Rp 0).`,
  };

  return {
    ...state,
    agents: nextAgents,
    interactions: appendInteraction(state.interactions, logEntry),
    nextAmbientEventAtMs: nowMs + 9000,
  };
}

export function applyCeoChatToSimulation(
  state: OfficeSimulationState,
  role: EmployeeRole,
  replyText: string,
  nextRoom: BuildingRoomId | undefined,
  nowMs = Date.now(),
): OfficeSimulationState {
  const prev = state.agents[role];
  if (!prev) return state;
  const targetRoom =
    prev.status === "running" ? "workspace" : (nextRoom ?? prev.currentRoom);
  const profile = EMPLOYEE_SKILL_PROFILES[role];
  const roomDef = getBuildingRoomById(targetRoom);
  const aligned = buildAlignedRoomActivityNote(
    role,
    targetRoom,
    prev.status,
    prev.roomSpotIndex,
  );

  const nextAgent: SimulatedEmployeeAgent = {
    ...prev,
    currentRoom: targetRoom,
    activity: prev.status === "running" ? "working" : aligned.activity,
    speechBubble: replyText.length > 60 ? `${replyText.slice(0, 58)}…` : replyText,
    speechExpiresAt: nowMs + 8500,
    activityNote:
      nextRoom && prev.status !== "running"
        ? `Arahan CEO · ${roomDef.shortName}: ${aligned.note}`
        : `Habis coaching CEO · ${aligned.note}`,
  };

  const logEntry: OfficeInteractionLogEntry = {
    id: `ceo_chat_${nowMs}_${role}`,
    timestampMs: nowMs,
    fromRole: role,
    kind: "ceo_chat",
    message: `CEO ↔ ${profile.displayName} (${roomDef.shortName}): "${replyText.slice(0, 88)}${replyText.length > 88 ? "…" : ""}"`,
  };

  return {
    ...state,
    agents: {
      ...state.agents,
      [role]: nextAgent,
    },
    interactions: appendInteraction(state.interactions, logEntry),
  };
}

export function syncOfficeSimulationWithTasks(
  state: OfficeSimulationState,
  tasks: readonly WorkTask[],
  roleSummaries: readonly RoleStatusSummary[],
  activePresetId: ContentPresetId | null | undefined,
  nowMs: number,
  preferredRooms?: Partial<Record<EmployeeRole, BuildingRoomId>>,
): OfficeSimulationState {
  let nextState = state;
  const summaryMap = new Map(roleSummaries.map((s) => [s.role, s]));
  const tasksById = new Map(tasks.map((t) => [t.id, t]));
  const nextSeen = { ...state.seenTaskStates };
  const updatedAgents = { ...state.agents };
  const roomSpotCounter: Record<BuildingRoomId, number> = {
    workspace: 0,
    meeting_room: 0,
    break_room: 0,
    refreshing_zone: 0,
    research_lab: 0,
  };

  // 1. Sinkron status nyata, ruangan gedung, & aktivitas kerja selaras TaskStore
  for (const role of EMPLOYEE_ROLES) {
    const summary = summaryMap.get(role);
    const status: RoleAggregateStatus = summary?.status ?? "idle";
    const activeTask = summary?.activeTaskId
      ? tasksById.get(summary.activeTaskId)
      : undefined;
    const prevAgent = updatedAgents[role];
    const isMovingInWorkspace =
      prevAgent.path.length > 0 ||
      prevAgent.activity === "walking_to_peer" ||
      prevAgent.activity === "interacting" ||
      prevAgent.activity === "presenting_hub";

    const nextRoom = resolveEmployeeBuildingRoom(
      role,
      status,
      preferredRooms?.[role],
      isMovingInWorkspace,
    );
    const spotIdx = roomSpotCounter[nextRoom];
    roomSpotCounter[nextRoom] += 1;

    if (status === "running") {
      const home = OFFICE_WAYPOINTS[role];
      const distHome = Math.hypot(prevAgent.x - home.x, prevAgent.y - home.y);
      const startNode = findNearestWaypoint(prevAgent.x, prevAgent.y);
      updatedAgents[role] = {
        ...prevAgent,
        status,
        currentRoom: "workspace",
        roomSpotIndex: spotIdx,
        activity: distHome > 2.5 ? "walking_home" : "working",
        path: distHome > 2.5 ? findOfficePath(startNode, role) : [],
        targetPeer: undefined,
        carryingLabel: undefined,
        speechBubble: activeTask?.currentStep ?? activeTask?.title ?? "Sedang bekerja...",
        speechExpiresAt: nowMs + 5000,
        activityNote: activeTask?.currentStep ?? activeTask?.title ?? "Aktif di meja kerja",
      };
    } else if (status === "waiting_user") {
      const hub = OFFICE_WAYPOINTS.central_hub;
      const stand = offsetNearPoint(hub, role === "scriptwriter" ? -6 : 6, -4);
      const distStand = Math.hypot(prevAgent.x - stand.x, prevAgent.y - stand.y);
      const startNode = findNearestWaypoint(prevAgent.x, prevAgent.y);
      updatedAgents[role] = {
        ...prevAgent,
        status,
        currentRoom: nextRoom,
        roomSpotIndex: spotIdx,
        activity: nextRoom === "meeting_room" ? "in_meeting" : "presenting_hub",
        path:
          nextRoom === "workspace" && distStand > 3 && prevAgent.path.length === 0
            ? [...findOfficePath(startNode, "central_hub").slice(0, -1), stand]
            : prevAgent.path,
        speechBubble: "CEO, draf siap ditinjau & disetujui!",
        speechExpiresAt: nowMs + 6000,
        activityTimerSec: 6,
        activityNote:
          nextRoom === "meeting_room"
            ? "Menunggu persetujuan CEO di Ruang Rapat (Lt. 2)"
            : "Menunggu persetujuan CEO di Holo Hub",
      };
    } else if (isMovingInWorkspace && nextRoom === "workspace") {
      updatedAgents[role] = {
        ...prevAgent,
        status,
        currentRoom: nextRoom,
        roomSpotIndex: spotIdx,
      };
    } else {
      const aligned = buildAlignedRoomActivityNote(
        role,
        nextRoom,
        status,
        spotIdx,
        activeTask,
      );
      updatedAgents[role] = {
        ...prevAgent,
        status,
        currentRoom: nextRoom,
        roomSpotIndex: spotIdx,
        activity: aligned.activity,
        activityNote: aligned.note,
      };
    }
  }

  nextState = {
    ...nextState,
    agents: updatedAgents,
    seenTaskStates: nextSeen,
  };

  // 2. Deteksi transisi tugas nyata untuk memicu gerakan handoff / review / alert
  for (const task of tasks) {
    const prevStatus = state.seenTaskStates[task.id];
    nextSeen[task.id] = task.status;

    if (!prevStatus || prevStatus === task.status) {
      continue;
    }

    if (task.status === "completed") {
      // Cari tugas penerus yang bergantung pada task ini
      const downstream = tasks.find((candidate) =>
        candidate.dependsOn.includes(task.id),
      );
      if (downstream && downstream.role !== task.role) {
        nextState = triggerPeerInteraction(
          nextState,
          task.role,
          downstream.role,
          activePresetId,
          nowMs,
          "handoff",
        );
      } else if (task.role === "quality_control") {
        // QC selesai → lapor ke Manager
        nextState = triggerPeerInteraction(
          nextState,
          "quality_control",
          "manager",
          activePresetId,
          nowMs,
          "handoff",
        );
      }
    } else if (task.status === "failed" || task.status === "blocked") {
      if (task.role !== "quality_control") {
        nextState = triggerPeerInteraction(
          nextState,
          "quality_control",
          task.role,
          activePresetId,
          nowMs,
          "alert",
        );
      }
    } else if (task.status === "waiting_user") {
      const logEntry: OfficeInteractionLogEntry = {
        id: `wait_${task.id}_${nowMs}`,
        timestampMs: nowMs,
        fromRole: task.role,
        toRole: "manager",
        kind: "review",
        message: `${EMPLOYEE_SKILL_PROFILES[task.role].displayName} membawa draf ke Holo Hub menunggu persetujuan CEO.`,
      };
      nextState = {
        ...nextState,
        interactions: appendInteraction(nextState.interactions, logEntry),
      };
    }
  }

  return {
    ...nextState,
    seenTaskStates: nextSeen,
  };
}

export interface StepOfficeSimulationOptions {
  allowAmbientChat: boolean;
  activePresetId?: ContentPresetId | null;
}

export function stepOfficeSimulation(
  state: OfficeSimulationState,
  dtSec: number,
  nowMs: number,
  options: StepOfficeSimulationOptions,
): OfficeSimulationState {
  const clampedDt = Math.max(0.008, Math.min(0.15, dtSec));
  const walkSpeedPerSec = 17; // persen koordinat lantai per detik
  const nextAgents = { ...state.agents };
  let changed = false;

  for (const role of EMPLOYEE_ROLES) {
    const agent = nextAgents[role];
    let { x, y, facing, walkCycle, activity, path, activityTimerSec } = agent;
    let { speechBubble, speechExpiresAt, carryingLabel, targetPeer, activityNote } =
      agent;

    if (speechExpiresAt && nowMs >= speechExpiresAt && activity !== "working") {
      speechBubble = undefined;
      speechExpiresAt = undefined;
      changed = true;
    }

    if (path.length > 0) {
      const target = path[0];
      const dx = target.x - x;
      const dy = target.y - y;
      const dist = Math.hypot(dx, dy);
      const step = walkSpeedPerSec * clampedDt;

      if (Math.abs(dx) > 0.2) {
        facing = dx >= 0 ? "right" : "left";
      }
      walkCycle = (walkCycle + clampedDt * 9.5) % (Math.PI * 2);

      if (dist <= step) {
        x = target.x;
        y = target.y;
        path = path.slice(1);
        if (path.length === 0) {
          walkCycle = 0;
          if (activity === "walking_to_peer" || activity === "reviewing_alert") {
            activity = "interacting";
            if (targetPeer) {
              const peerPos = OFFICE_WAYPOINTS[targetPeer];
              facing = peerPos.x >= x ? "right" : "left";
            }
          } else if (activity === "walking_home") {
            activity = agent.status === "running" ? "working" : "at_desk";
            carryingLabel = undefined;
            targetPeer = undefined;
            activityNote =
              agent.status === "running"
                ? activityNote
                : agent.status === "completed"
                  ? "Tugas selesai di workstation"
                  : "Siaga di workstation";
          }
        }
      } else {
        x += (dx / dist) * step;
        y += (dy / dist) * step;
      }
      changed = true;
    } else if (
      activity === "interacting" ||
      (activity === "presenting_hub" && agent.status !== "waiting_user")
    ) {
      activityTimerSec = Math.max(0, activityTimerSec - clampedDt);
      changed = true;
      if (activityTimerSec <= 0) {
        const startNode = findNearestWaypoint(x, y);
        const returnPath = findOfficePath(startNode, role);
        activity = "walking_home";
        path = returnPath;
        carryingLabel = undefined;
        activityNote = "Kembali ke workstation";
      }
    } else if (activity === "working") {
      walkCycle = (walkCycle + clampedDt * 6.5) % (Math.PI * 2);
      changed = true;
    }

    nextAgents[role] = {
      ...agent,
      x,
      y,
      facing,
      walkCycle,
      activity,
      path,
      activityTimerSec,
      speechBubble,
      speechExpiresAt,
      carryingLabel,
      targetPeer,
      activityNote,
    };
  }

  const prunedLinks = state.activeLinks.filter(
    (item) => item.expiresAtMs > nowMs,
  );
  if (prunedLinks.length !== state.activeLinks.length) {
    changed = true;
  }

  let nextState: OfficeSimulationState = changed
    ? {
        ...state,
        agents: nextAgents,
        activeLinks: prunedLinks,
      }
    : state;

  // Picu diskusi kolaborasi siaga berkala saat tab aktif & tidak ada konflik
  if (options.allowAmbientChat && nowMs >= nextState.nextAmbientEventAtMs) {
    const pair =
      AMBIENT_PAIRS[nextState.ambientCounter % AMBIENT_PAIRS.length];
    nextState = triggerPeerInteraction(
      nextState,
      pair[0],
      pair[1],
      options.activePresetId,
      nowMs,
      "peer_chat",
    );
    nextState = {
      ...nextState,
      ambientCounter: nextState.ambientCounter + 1,
      nextAmbientEventAtMs: nowMs + 8500,
    };
  }

  return nextState;
}
