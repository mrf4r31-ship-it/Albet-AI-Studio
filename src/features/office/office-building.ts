import {
  EMPLOYEE_ROLES,
  type EmployeeRole,
  type RoleAggregateStatus,
  type WorkTask,
} from "../../agents/agent-types.ts";
import {
  getContentPresetById,
  type ContentPresetId,
} from "../../agents/content-presets.ts";
import { EMPLOYEE_SKILL_PROFILES } from "../../agents/employee-skills.ts";

export type BuildingRoomId =
  | "workspace"
  | "meeting_room"
  | "break_room"
  | "refreshing_zone"
  | "research_lab";

export interface BuildingRoomDefinition {
  id: BuildingRoomId;
  floorNumber: number;
  floorLabel: string;
  name: string;
  shortName: string;
  description: string;
  accentColor: string;
  badgeClass: string;
  purposeSummary: string;
  /** Titik-titik duduk/berdiri karyawan dalam koordinat 0..100 untuk ruangan ini */
  spots: readonly { x: number; y: number; activityLabel: string }[];
}

export const BUILDING_ROOMS: readonly BuildingRoomDefinition[] = [
  {
    id: "workspace",
    floorNumber: 1,
    floorLabel: "Lt. 1",
    name: "Ruang Kerja Produksi",
    shortName: "Ruang Kerja",
    description:
      "Lantai produksi utama dengan 11 workstation spesialis & Holo Hub. Seluruh tugas aktif (running) dan audit QC dikerjakan langsung di sini.",
    accentColor: "#38bdf8",
    badgeClass: "border-cyan-400/35 bg-cyan-500/15 text-cyan-200",
    purposeSummary: "Eksekusi tugas produksi, penulisan, animasi, editing & QC",
    spots: [
      { x: 16, y: 18, activityLabel: "Riset data di workstation" },
      { x: 48, y: 15, activityLabel: "Menulis naskah di workstation" },
      { x: 80, y: 20, activityLabel: "Mengarahkan visual di meja kreatif" },
      { x: 14, y: 48, activityLabel: "Merancang komposisi visual" },
      { x: 31, y: 41, activityLabel: "Merender motion & animasi" },
      { x: 48, y: 61, activityLabel: "Mengatur alur kerja di Manager Hub" },
      { x: 78, y: 48, activityLabel: "Merakit timeline & audio video" },
      { x: 18, y: 78, activityLabel: "Mendesain variasi thumbnail CTR" },
      { x: 49, y: 83, activityLabel: "Merekam & menyelaraskan voiceover" },
      { x: 80, y: 78, activityLabel: "Menjalankan validasi QC akhir" },
      { x: 64, y: 69, activityLabel: "Menyiapkan jadwal publikasi sosmed" },
    ],
  },
  {
    id: "meeting_room",
    floorNumber: 2,
    floorLabel: "Lt. 2",
    name: "Ruang Rapat & Briefing CEO",
    shortName: "Ruang Rapat",
    description:
      "Ruang strategi kaca dengan meja konferensi & layar presentasi untuk peninjauan draf CEO (Gate Approval) dan sinkronisasi strategi tim.",
    accentColor: "#a78bfa",
    badgeClass: "border-violet-400/35 bg-violet-500/15 text-violet-200",
    purposeSummary: "Presentasi draf menunggu ACC CEO & rapat strategi tim",
    spots: [
      { x: 50, y: 24, activityLabel: "Mempresentasikan draf di layar utama" },
      { x: 30, y: 42, activityLabel: "Berdiskusi strategi konten di meja rapat" },
      { x: 70, y: 42, activityLabel: "Mencatat revisi & arahan CEO" },
      { x: 32, y: 62, activityLabel: "Menyelaraskan brief lintas divisi" },
      { x: 68, y: 62, activityLabel: "Meninjau target retensi & KPI" },
      { x: 50, y: 74, activityLabel: "Menyiapkan ringkasan hasil rapat" },
    ],
  },
  {
    id: "break_room",
    floorNumber: 3,
    floorLabel: "Lt. 3",
    name: "Ruang Istirahat & Pantry Kopi",
    shortName: "Istirahat",
    description:
      "Area pantry kopi espresso, meja bar hangat, dan sofa empuk untuk memulihkan stamina karyawan setelah menyelesaikan tugas produksi.",
    accentColor: "#f59e0b",
    badgeClass: "border-amber-400/35 bg-amber-500/15 text-amber-200",
    purposeSummary: "Ngopi, rehat sejenak, & memulihkan energi kerja",
    spots: [
      { x: 24, y: 28, activityLabel: "Menyeduh kopi di mesin espresso" },
      { x: 42, y: 30, activityLabel: "Mengambil camilan di meja pantry" },
      { x: 72, y: 34, activityLabel: "Duduk santai di sofa lounge" },
      { x: 66, y: 62, activityLabel: "Ngobrol ringan sambil minum teh" },
      { x: 30, y: 66, activityLabel: "Istirahat mata & peregangan ringan" },
      { x: 50, y: 74, activityLabel: "Mengisi ulang stamina setelah sprint" },
    ],
  },
  {
    id: "refreshing_zone",
    floorNumber: 4,
    floorLabel: "Lt. 4",
    name: "Zona Refreshing & Arcade",
    shortName: "Refreshing",
    description:
      "Lantai hiburan dengan mesin game arcade neon, meja pingpong, beanbag musik lofi, & taman santai untuk menyegarkan kreativitas tim.",
    accentColor: "#ec4899",
    badgeClass: "border-fuchsia-400/35 bg-fuchsia-500/15 text-fuchsia-200",
    purposeSummary: "Main arcade, pingpong, musik lofi & recharge kreativitas",
    spots: [
      { x: 24, y: 26, activityLabel: "Main game retro di mesin arcade" },
      { x: 52, y: 46, activityLabel: "Bermain pingpong santai bareng rekan" },
      { x: 76, y: 28, activityLabel: "Mendengarkan musik lofi di beanbag" },
      { x: 24, y: 68, activityLabel: "Menyegarkan pikiran di sudut taman" },
      { x: 74, y: 68, activityLabel: "Rehat kreatif & cari inspirasi baru" },
      { x: 48, y: 76, activityLabel: "Peregangan & relaksasi santai" },
    ],
  },
  {
    id: "research_lab",
    floorNumber: 5,
    floorLabel: "Lt. 5",
    name: "Lab Riset & Ruang Ide",
    shortName: "Lab Riset",
    description:
      "Perpustakaan digital, papan tren viral, dan monitor referensi untuk riset ide, analisis kompetitor, dan eksperimen gaya visual baru.",
    accentColor: "#34d399",
    badgeClass: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
    purposeSummary: "Riset tren viral, baca referensi & brainstorming ide baru",
    spots: [
      { x: 26, y: 28, activityLabel: "Menganalisis grafik tren di dinding layar" },
      { x: 52, y: 26, activityLabel: "Membaca arsip referensi viral" },
      { x: 76, y: 34, activityLabel: "Menyusun papan ide & sudut pandang baru" },
      { x: 30, y: 64, activityLabel: "Menguji referensi visual & komposisi" },
      { x: 68, y: 66, activityLabel: "Merangkum temuan riset untuk produksi" },
      { x: 48, y: 74, activityLabel: "Mengkaji metrik retensi audiens" },
    ],
  },
] as const;

export function getBuildingRoomById(id: BuildingRoomId): BuildingRoomDefinition {
  return (
    BUILDING_ROOMS.find((room) => room.id === id) ?? BUILDING_ROOMS[0]
  );
}

export interface EmployeeCoachingMessage {
  id: string;
  sender: "ceo" | "employee";
  text: string;
  timestampMs: number;
  effectTag?: string;
}

export interface EmployeePerformanceState {
  role: EmployeeRole;
  /** Energi stamina karyawan (20..100). Pulih cepat di Ruang Istirahat & Refreshing. */
  energy: number;
  /** Fokus & semangat kerja (30..100). Meningkat saat diajak ngobrol & diberi arahan CEO. */
  morale: number;
  /** Bonus performa hasil coaching CEO (0..25%). */
  performanceBoostPct: number;
  /** Arahan kinerja aktif terakhir dari CEO untuk divisi ini. */
  activeDirective?: string;
  /** Override ruangan manual dari CEO (mis. disuruh istirahat/refreshing/rapat), otomatis lepas saat ada tugas running. */
  preferredRoom?: BuildingRoomId;
  /** Riwayat obrolan 1-on-1 CEO dengan karyawan ini. */
  messages: EmployeeCoachingMessage[];
  lastCoachedAtMs?: number;
}

export type CoachingQuickAction =
  | "motivate"
  | "give_strategy"
  | "send_break"
  | "send_refreshing"
  | "call_to_work"
  | "call_to_meeting";

const COACHING_STORAGE_KEY = "albet_ai_studio_employee_coaching_v1";

function clampStat(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function createDefaultPerformanceState(
  role: EmployeeRole,
  index: number,
): EmployeePerformanceState {
  const profile = EMPLOYEE_SKILL_PROFILES[role];
  return {
    role,
    energy: clampStat(84 - (index % 4) * 5, 60, 96),
    morale: clampStat(82 + (index % 3) * 4, 70, 95),
    performanceBoostPct: 0,
    messages: [
      {
        id: `welcome_${role}`,
        sender: "employee",
        text: `Halo CEO! Saya ${profile.displayName} (${profile.codename}). Ajak saya ngobrol kapan saja untuk kasih arahan gaya, tingkatkan kinerja, atau atur waktu istirahat.`,
        timestampMs: Date.now() - 60_000,
      },
    ],
  };
}

function resolveBrowserStorage(): Storage | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export interface CoachingReplyContext {
  status: RoleAggregateStatus;
  activeTask?: WorkTask;
  currentRoom: BuildingRoomId;
  activePresetId?: ContentPresetId | null;
}

/**
 * Menghasilkan respons obrolan yang 100% selaras dengan peran, ruangan saat ini,
 * dan tugas nyata karyawan di TaskStore (deterministik Rp 0, cepat & jujur).
 */
export function buildContextualCoachingReply(
  role: EmployeeRole,
  ceoText: string,
  ctx: CoachingReplyContext,
  quickAction?: CoachingQuickAction,
): {
  replyText: string;
  energyDelta: number;
  moraleDelta: number;
  boostDelta: number;
  nextRoom?: BuildingRoomId;
  directive?: string;
  effectTag: string;
} {
  const profile = EMPLOYEE_SKILL_PROFILES[role];
  const roomDef = getBuildingRoomById(ctx.currentRoom);
  const preset = getContentPresetById(ctx.activePresetId);
  const genreLabel = preset ? preset.shortLabel : "konten studio";
  const taskLabel = ctx.activeTask
    ? `"${ctx.activeTask.currentStep ?? ctx.activeTask.title}"`
    : null;
  const lower = ceoText.toLowerCase();

  if (
    quickAction === "send_break" ||
    /\b(istirahat|rehat|ngopi|kopi|makan|capek|lelah|pantry)\b/i.test(lower)
  ) {
    if (ctx.status === "running") {
      return {
        replyText: `Terima kasih perhatiannya CEO! Saya selesaikan dulu tugas aktif ${taskLabel ?? "di meja kerja"}, begitu beres langsung saya ke Ruang Istirahat buat ngopi.`,
        energyDelta: 8,
        moraleDelta: 10,
        boostDelta: 2,
        effectTag: "+10% Semangat · Lanjut istirahat usai tugas",
      };
    }
    return {
      replyText: `Siap CEO! Saya jalan ke Ruang Istirahat (Lt. 3) buat seduh kopi & pulihkan tenaga biar nanti balik kerja makin tajam.`,
      energyDelta: 18,
      moraleDelta: 10,
      boostDelta: 2,
      nextRoom: "break_room",
      effectTag: "Pindah ke Ruang Istirahat · +18% Energi",
    };
  }

  if (
    quickAction === "send_refreshing" ||
    /\b(refreshing|main|game|arcade|pingpong|santai|hiburan|musik)\b/i.test(lower)
  ) {
    if (ctx.status === "running") {
      return {
        replyText: `Mantap CEO! Tugas ${taskLabel ?? "produksi"} sedang jalan di Ruang Kerja—habis ini saya langsung mampir ke Zona Refreshing (Lt. 4) biar ide makin segar.`,
        energyDelta: 6,
        moraleDelta: 12,
        boostDelta: 2,
        effectTag: "+12% Kreativitas · Antre ke Zona Refreshing",
      };
    }
    return {
      replyText: `Asyik, makasih CEO! Saya ke Zona Refreshing (Lt. 4) sebentar buat main arcade & dengar lofi biar otak fresh untuk proyek ${genreLabel} berikutnya!`,
      energyDelta: 20,
      moraleDelta: 14,
      boostDelta: 3,
      nextRoom: "refreshing_zone",
      effectTag: "Pindah ke Zona Refreshing · +20% Energi · +14% Fokus",
    };
  }

  if (
    quickAction === "call_to_meeting" ||
    /\b(rapat|briefing|meeting|diskusi|evaluasi)\b/i.test(lower)
  ) {
    return {
      replyText:
        ctx.status === "running"
          ? `Siap CEO! Saya catat poin evaluasi sambil tetap menjaga tugas ${taskLabel ?? "aktif"} berjalan lancar di Ruang Kerja.`
          : `Siap CEO! Saya langsung menuju Ruang Rapat (Lt. 2) membawa catatan ${profile.handoffPackageLabel} untuk kita bahas bareng.`,
      energyDelta: -2,
      moraleDelta: 8,
      boostDelta: 4,
      nextRoom: ctx.status === "running" ? undefined : "meeting_room",
      effectTag:
        ctx.status === "running"
          ? "+4% Kinerja · Sinkronisasi aktif"
          : "Pindah ke Ruang Rapat · +4% Kinerja",
    };
  }

  if (
    quickAction === "call_to_work" ||
    /\b(kerja|meja|workstation|gas|mulai|fokus\s+produksi|balik)\b/i.test(lower)
  ) {
    return {
      replyText: `Siap gerak CEO! Saya langsung kembali ke workstation ${profile.displayName} di Ruang Kerja (Lt. 1) dan siap eksekusi ${profile.specialtyTitle} maksimal.`,
      energyDelta: 0,
      moraleDelta: 8,
      boostDelta: 4,
      nextRoom: "workspace",
      effectTag: "Kembali ke Ruang Kerja · +4% Kinerja",
    };
  }

  if (
    quickAction === "motivate" ||
    /\b(keren|bagus|mantap|hebat|terima\s+kasih|makasih|semangat|good\s+job)\b/i.test(
      lower,
    )
  ) {
    const contextBit = taskLabel
      ? `Saya lagi fokus di ${taskLabel} — apresiasi CEO bikin makin semangat!`
      : `Saat ini saya di ${roomDef.shortName} dan makin bersemangat menyambut proyek ${genreLabel} berikutnya!`;
    return {
      replyText: `Terima kasih banyak CEO! ${contextBit} Kualitas ${profile.specialtyTitle} bakal saya jaga tetap di atas standar.`,
      energyDelta: 6,
      moraleDelta: 14,
      boostDelta: 4,
      effectTag: "+14% Semangat · +4% Boost Kinerja",
    };
  }

  // Arahan kinerja / strategi spesifik (simpan sebagai directive aktif karyawan!)
  const cleanDirective = ceoText.trim().slice(0, 140);
  const roleSpecificReply: Record<EmployeeRole, string> = {
    manager: `Arahan CEO saya kunci di papan koordinasi: "${cleanDirective}". Seluruh 11 divisi langsung saya selaraskan ke target ini.`,
    researcher: `Siap CEO! Riset sudut pandang & data kontras akan saya arahkan persis ke: "${cleanDirective}".`,
    scriptwriter: `Dicatat CEO! Struktur Hook 3 detik, gaya bicara natural anti-AI, dan alur naskah langsung saya sesuaikan ke: "${cleanDirective}".`,
    animator: `Siap CEO! Ritme kamera, transisi, dan dinamika animasi bakal saya kunci mengikuti arahan: "${cleanDirective}".`,
    creative_director: `Arahan kreatif diterima CEO! Mood visual, konsistensi gaya, dan tempo storytelling saya pastikan mengikuti: "${cleanDirective}".`,
    visual_designer: `Oke CEO! Komposisi visual, palet warna, dan kejelasan subjek akan saya optimalkan sesuai: "${cleanDirective}".`,
    voice_artist: `Siap CEO! Intonasi suara, tempo bicara, dan jeda napas Edge TTS Ardi akan saya arahkan ke: "${cleanDirective}".`,
    video_editor: `Noted CEO! Potongan scene, sinkronisasi audio-timeline, dan pacing editing saya kunci mengikuti: "${cleanDirective}".`,
    thumbnail_designer: `Siap CEO! Kontras visual & 3 variasi sampul CTR tinggi akan saya buat tajam sesuai: "${cleanDirective}".`,
    quality_control: `Siap CEO! Checklist validasi QC & konsistensi output akan saya perketat sesuai instruksi: "${cleanDirective}".`,
    social_publisher: `Dicatat CEO! Judul SEO, caption bebas klise, dan strategi jadwal tayang WIB saya selaraskan dengan: "${cleanDirective}".`,
  };

  return {
    replyText: `${roleSpecificReply[role]}${taskLabel ? ` (Aktif diterapkan pada ${taskLabel})` : ""}`,
    energyDelta: -2,
    moraleDelta: 10,
    boostDelta: 6,
    directive: cleanDirective,
    effectTag: "+6% Boost Kinerja · Arahan Kerja Tersimpan",
  };
}

type CoachingListener = () => void;

export class EmployeeCoachingStore {
  private state: Record<EmployeeRole, EmployeePerformanceState>;
  private listeners = new Set<CoachingListener>();

  constructor() {
    this.state = this.loadInitialState();
  }

  private loadInitialState(): Record<EmployeeRole, EmployeePerformanceState> {
    const defaults = {} as Record<EmployeeRole, EmployeePerformanceState>;
    EMPLOYEE_ROLES.forEach((role, idx) => {
      defaults[role] = createDefaultPerformanceState(role, idx);
    });

    const storage = resolveBrowserStorage();
    if (!storage) {
      return defaults;
    }

    try {
      const raw = storage.getItem(COACHING_STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<
        Record<EmployeeRole, Partial<EmployeePerformanceState>>
      >;
      if (!parsed || typeof parsed !== "object") return defaults;
      for (const role of EMPLOYEE_ROLES) {
        const saved = parsed[role];
        if (!saved || typeof saved !== "object") continue;
        const base = defaults[role];
        const validRoom =
          saved.preferredRoom &&
          BUILDING_ROOMS.some((r) => r.id === saved.preferredRoom)
            ? saved.preferredRoom
            : undefined;
        defaults[role] = {
          ...base,
          energy:
            typeof saved.energy === "number" && Number.isFinite(saved.energy)
              ? clampStat(saved.energy, 20, 100)
              : base.energy,
          morale:
            typeof saved.morale === "number" && Number.isFinite(saved.morale)
              ? clampStat(saved.morale, 30, 100)
              : base.morale,
          performanceBoostPct:
            typeof saved.performanceBoostPct === "number" &&
            Number.isFinite(saved.performanceBoostPct)
              ? clampStat(saved.performanceBoostPct, 0, 25)
              : base.performanceBoostPct,
          ...(typeof saved.activeDirective === "string" &&
          saved.activeDirective.trim()
            ? { activeDirective: saved.activeDirective.trim().slice(0, 160) }
            : {}),
          ...(validRoom ? { preferredRoom: validRoom } : {}),
          ...(Array.isArray(saved.messages) && saved.messages.length > 0
            ? {
                messages: saved.messages
                  .filter(
                    (m): m is EmployeeCoachingMessage =>
                      Boolean(m) &&
                      (m.sender === "ceo" || m.sender === "employee") &&
                      typeof m.text === "string",
                  )
                  .slice(-24),
              }
            : {}),
          ...(typeof saved.lastCoachedAtMs === "number"
            ? { lastCoachedAtMs: saved.lastCoachedAtMs }
            : {}),
        };
      }
    } catch {
      // Gunakan default jika data storage korup.
    }
    return defaults;
  }

  private persist(): void {
    const storage = resolveBrowserStorage();
    if (!storage) return;
    try {
      storage.setItem(COACHING_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Abaikan jika storage penuh.
    }
  }

  private emit(): void {
    this.persist();
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe(listener: CoachingListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): Readonly<Record<EmployeeRole, EmployeePerformanceState>> {
    return this.state;
  }

  getEmployee(role: EmployeeRole): EmployeePerformanceState {
    return this.state[role];
  }

  sendMessageToEmployee(
    role: EmployeeRole,
    ceoText: string,
    ctx: CoachingReplyContext,
    quickAction?: CoachingQuickAction,
  ): {
    employeeState: EmployeePerformanceState;
    replyText: string;
    effectTag: string;
    nextRoom?: BuildingRoomId;
  } {
    const trimmed = ceoText.trim();
    const now = Date.now();
    const current = this.state[role];
    const outcome = buildContextualCoachingReply(role, trimmed, ctx, quickAction);

    const ceoMsg: EmployeeCoachingMessage = {
      id: `ceo_${now}_${Math.random().toString(36).slice(2, 6)}`,
      sender: "ceo",
      text: trimmed,
      timestampMs: now,
    };
    const replyMsg: EmployeeCoachingMessage = {
      id: `emp_${now + 1}_${Math.random().toString(36).slice(2, 6)}`,
      sender: "employee",
      text: outcome.replyText,
      timestampMs: now + 1,
      effectTag: outcome.effectTag,
    };

    const nextEmployee: EmployeePerformanceState = {
      ...current,
      energy: clampStat(current.energy + outcome.energyDelta, 20, 100),
      morale: clampStat(current.morale + outcome.moraleDelta, 30, 100),
      performanceBoostPct: clampStat(
        current.performanceBoostPct + outcome.boostDelta,
        0,
        25,
      ),
      ...(outcome.directive ? { activeDirective: outcome.directive } : {}),
      ...(outcome.nextRoom ? { preferredRoom: outcome.nextRoom } : {}),
      messages: [...current.messages, ceoMsg, replyMsg].slice(-24),
      lastCoachedAtMs: now,
    };

    this.state = {
      ...this.state,
      [role]: nextEmployee,
    };
    this.emit();

    return {
      employeeState: nextEmployee,
      replyText: outcome.replyText,
      effectTag: outcome.effectTag,
      nextRoom: outcome.nextRoom,
    };
  }

  assignRoom(role: EmployeeRole, roomId: BuildingRoomId | undefined): void {
    const current = this.state[role];
    const energyBonus =
      roomId === "break_room" || roomId === "refreshing_zone" ? 8 : 0;
    const moraleBonus = roomId === "refreshing_zone" ? 6 : 0;
    const next: EmployeePerformanceState = {
      ...current,
      energy: clampStat(current.energy + energyBonus, 20, 100),
      morale: clampStat(current.morale + moraleBonus, 30, 100),
      preferredRoom: roomId,
    };
    this.state = {
      ...this.state,
      [role]: next,
    };
    this.emit();
  }

  /**
   * Memulihkan energi perlahan saat karyawan berada di Ruang Istirahat / Zona Refreshing,
   * atau mengurangi sedikit saat menyelesaikan tugas berat.
   */
  adjustEnergy(role: EmployeeRole, delta: number): void {
    const current = this.state[role];
    const nextEnergy = clampStat(current.energy + delta, 20, 100);
    if (nextEnergy === current.energy) return;
    this.state = {
      ...this.state,
      [role]: {
        ...current,
        energy: nextEnergy,
      },
    };
    this.emit();
  }

  resetAll(): void {
    const defaults = {} as Record<EmployeeRole, EmployeePerformanceState>;
    EMPLOYEE_ROLES.forEach((role, idx) => {
      defaults[role] = createDefaultPerformanceState(role, idx);
    });
    this.state = defaults;
    this.emit();
  }
}

export const employeeCoachingStore = new EmployeeCoachingStore();
