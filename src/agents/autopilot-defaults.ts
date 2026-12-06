import type { VideoStyleCategoryId } from "./reference-style-dna.ts";
import type {
  BlueprintVideoStyle,
  DeliveryChannel,
} from "./studio-api-client.ts";
import type {
  BriefDurationSeconds,
  BriefTone,
} from "./task-orchestrator.ts";
import type { VideoAspectRatio } from "./workers/scriptwriter.worker.ts";

export const AUTOPILOT_DEFAULTS_STORAGE_KEY =
  "albet_ai_studio_autopilot_defaults";

export type AutoPilotRawAssetSource = "broll" | "ai_illustration" | "personal";
export type AutoPilotPrimeTimeSlot = "12:00" | "18:30" | "20:00";

export interface AutoPilotStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface AutoPilotProductionDefaults {
  /** Sumber aset mentahan utama konten default (default: B-Roll HD) */
  rawAssetSource: AutoPilotRawAssetSource;
  /** Rasio aspek default (default: 9:16 Reels/TikTok/Shorts) */
  aspectRatio: VideoAspectRatio;
  /** Durasi default proyek baru (default: 30 detik) */
  durationSeconds: BriefDurationSeconds;
  /** Gaya bahasa naskah default */
  tone: BriefTone;
  /** Kategori gaya video default di Studio */
  videoStyleCategory: VideoStyleCategoryId;
  /** Aktifkan Auto-Pilot secara default di Command Center & Auto-Publish */
  autoPilotEnabled: boolean;
  /** Lanjut otomatis ke Editor -> Aset -> Suara -> Render .webm & Simpan */
  autoRenderWebm: boolean;
  /** Simpan hasil & tunggu cek CEO (Gate 2) sebelum Up Otomatis */
  holdForReviewBeforePublish: boolean;
  /** Mode jadwal Auto-Publish default */
  publishMode: "scheduled" | "immediate";
  /** Slot prime-time WIB default saat mode terjadwal */
  primeTimeSlot: AutoPilotPrimeTimeSlot;
  /** Jalur pengiriman Auto-Publish default */
  deliveryChannel: DeliveryChannel;
}

export const RECOMMENDED_AUTOPILOT_DEFAULTS: Readonly<AutoPilotProductionDefaults> =
  {
    rawAssetSource: "ai_illustration",
    aspectRatio: "16:9",
    durationSeconds: 180,
    tone: "edukatif",
    videoStyleCategory: "cartoon_2d",
    autoPilotEnabled: true,
    autoRenderWebm: true,
    holdForReviewBeforePublish: true,
    publishMode: "scheduled",
    primeTimeSlot: "18:30",
    deliveryChannel: "local_queue",
  };

export const RAW_ASSET_SOURCE_OPTIONS: readonly {
  id: AutoPilotRawAssetSource;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: "ai_illustration",
    label: "Gambar AI · Anime 2D (Default · 1 Panel/Scene)",
    shortLabel: "Gambar AI",
    description:
      "Menghasilkan 1 panel ilustrasi Gambar AI (default Anime 2D) relevan topik untuk setiap scene.",
  },
  {
    id: "broll",
    label: "B-Roll HD (Pixabay / Pexels)",
    shortLabel: "B-Roll HD",
    description:
      "Mengambil video & foto B-Roll HD otomatis sebagai aset mentahan utama setiap scene.",
  },
  {
    id: "personal",
    label: "Hybrid Footage Pribadi + Overlay",
    shortLabel: "Footage Pribadi",
    description:
      "Mengutamakan rekaman video pribadi Anda dengan auto-cut hening & overlay motion.",
  },
];

export const PRIME_TIME_SLOT_OPTIONS: readonly {
  id: AutoPilotPrimeTimeSlot;
  label: string;
  hour: number;
  minute: number;
}[] = [
  { id: "12:00", label: "Siang 12:00 WIB", hour: 12, minute: 0 },
  { id: "18:30", label: "Sore 18:30 WIB (Prime)", hour: 18, minute: 30 },
  { id: "20:00", label: "Malam 20:00 WIB", hour: 20, minute: 0 },
];

const VALID_DURATIONS = new Set<number>([15, 30, 45, 60, 180, 300]);
const VALID_TONES = new Set<string>([
  "edukatif",
  "santai",
  "profesional",
  "energik",
  "storytelling",
]);
const VALID_STYLE_CATEGORIES = new Set<string>([
  "motion_graph",
  "cartoon_2d",
  "illustration_3d",
  "hybrid_talking",
  "cinematic_story",
  "whiteboard_doodle",
]);
const VALID_RAW_SOURCES = new Set<string>([
  "broll",
  "ai_illustration",
  "personal",
]);
const VALID_PRIME_SLOTS = new Set<string>(["12:00", "18:30", "20:00"]);
const VALID_CHANNELS = new Set<string>([
  "local_queue",
  "webhook_aggregator",
  "official_api",
]);

export function mapStudioStyleToBlueprintStyle(
  category: VideoStyleCategoryId,
): BlueprintVideoStyle {
  switch (category) {
    case "cinematic_story":
      return "cinematic_storytelling";
    case "hybrid_talking":
      return "hybrid_talking_head";
    default:
      return category;
  }
}

export function getRawAssetSourceLabel(source: AutoPilotRawAssetSource): string {
  const found = RAW_ASSET_SOURCE_OPTIONS.find((item) => item.id === source);
  return found ? found.shortLabel : "B-Roll HD";
}

export function normalizeAutoPilotDefaults(
  raw: unknown,
): AutoPilotProductionDefaults {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...RECOMMENDED_AUTOPILOT_DEFAULTS };
  }
  const obj = raw as Record<string, unknown>;
  const rawAssetSource =
    typeof obj.rawAssetSource === "string" &&
    VALID_RAW_SOURCES.has(obj.rawAssetSource)
      ? (obj.rawAssetSource as AutoPilotRawAssetSource)
      : RECOMMENDED_AUTOPILOT_DEFAULTS.rawAssetSource;

  const aspectRatio: VideoAspectRatio =
    obj.aspectRatio === "9:16"
      ? "9:16"
      : obj.aspectRatio === "16:9"
        ? "16:9"
        : RECOMMENDED_AUTOPILOT_DEFAULTS.aspectRatio;

  const durationSeconds: BriefDurationSeconds =
    typeof obj.durationSeconds === "number" &&
    VALID_DURATIONS.has(obj.durationSeconds)
      ? (obj.durationSeconds as BriefDurationSeconds)
      : RECOMMENDED_AUTOPILOT_DEFAULTS.durationSeconds;

  const tone: BriefTone =
    typeof obj.tone === "string" && VALID_TONES.has(obj.tone)
      ? (obj.tone as BriefTone)
      : RECOMMENDED_AUTOPILOT_DEFAULTS.tone;

  const videoStyleCategory: VideoStyleCategoryId =
    typeof obj.videoStyleCategory === "string" &&
    VALID_STYLE_CATEGORIES.has(obj.videoStyleCategory)
      ? (obj.videoStyleCategory as VideoStyleCategoryId)
      : RECOMMENDED_AUTOPILOT_DEFAULTS.videoStyleCategory;

  const autoPilotEnabled =
    typeof obj.autoPilotEnabled === "boolean"
      ? obj.autoPilotEnabled
      : RECOMMENDED_AUTOPILOT_DEFAULTS.autoPilotEnabled;

  const autoRenderWebm =
    typeof obj.autoRenderWebm === "boolean"
      ? obj.autoRenderWebm
      : RECOMMENDED_AUTOPILOT_DEFAULTS.autoRenderWebm;

  const holdForReviewBeforePublish =
    typeof obj.holdForReviewBeforePublish === "boolean"
      ? obj.holdForReviewBeforePublish
      : RECOMMENDED_AUTOPILOT_DEFAULTS.holdForReviewBeforePublish;

  const publishMode: "scheduled" | "immediate" =
    obj.publishMode === "immediate" ? "immediate" : "scheduled";

  const primeTimeSlot: AutoPilotPrimeTimeSlot =
    typeof obj.primeTimeSlot === "string" &&
    VALID_PRIME_SLOTS.has(obj.primeTimeSlot)
      ? (obj.primeTimeSlot as AutoPilotPrimeTimeSlot)
      : RECOMMENDED_AUTOPILOT_DEFAULTS.primeTimeSlot;

  const deliveryChannel: DeliveryChannel =
    typeof obj.deliveryChannel === "string" &&
    VALID_CHANNELS.has(obj.deliveryChannel)
      ? (obj.deliveryChannel as DeliveryChannel)
      : RECOMMENDED_AUTOPILOT_DEFAULTS.deliveryChannel;

  return {
    rawAssetSource,
    aspectRatio,
    durationSeconds,
    tone,
    videoStyleCategory,
    autoPilotEnabled,
    autoRenderWebm,
    holdForReviewBeforePublish,
    publishMode,
    primeTimeSlot,
    deliveryChannel,
  };
}

function getBrowserStorage(): AutoPilotStorageLike | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      const storage = globalThis.localStorage;
      if (
        storage &&
        typeof storage.getItem === "function" &&
        typeof storage.setItem === "function" &&
        typeof storage.removeItem === "function"
      ) {
        return storage;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function resolveStorage(
  storage?: AutoPilotStorageLike | null,
): AutoPilotStorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  return getBrowserStorage();
}

type AutoPilotListener = () => void;
const listeners = new Set<AutoPilotListener>();

let cachedSignature: string | null = null;
let cachedSnapshot: AutoPilotProductionDefaults = {
  ...RECOMMENDED_AUTOPILOT_DEFAULTS,
};

function emitChange(): void {
  cachedSignature = null;
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeAutoPilotDefaults(
  listener: AutoPilotListener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAutoPilotDefaults(
  storage?: AutoPilotStorageLike | null,
): AutoPilotProductionDefaults {
  const target = resolveStorage(storage);
  if (!target) {
    return { ...RECOMMENDED_AUTOPILOT_DEFAULTS };
  }
  try {
    const raw = target.getItem(AUTOPILOT_DEFAULTS_STORAGE_KEY);
    if (!raw) {
      return { ...RECOMMENDED_AUTOPILOT_DEFAULTS };
    }
    return normalizeAutoPilotDefaults(JSON.parse(raw));
  } catch {
    return { ...RECOMMENDED_AUTOPILOT_DEFAULTS };
  }
}

export function getAutoPilotDefaultsSnapshot(): AutoPilotProductionDefaults {
  const current = getAutoPilotDefaults();
  const sig = JSON.stringify(current);
  if (cachedSignature === sig) {
    return cachedSnapshot;
  }
  cachedSignature = sig;
  cachedSnapshot = current;
  return cachedSnapshot;
}

export function saveAutoPilotDefaults(
  patch: Partial<AutoPilotProductionDefaults>,
  storage?: AutoPilotStorageLike | null,
): AutoPilotProductionDefaults {
  const current = getAutoPilotDefaults(storage);
  const next = normalizeAutoPilotDefaults({ ...current, ...patch });
  const target = resolveStorage(storage);
  if (target) {
    try {
      target.setItem(AUTOPILOT_DEFAULTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Abaikan bila localStorage tidak bisa ditulis.
    }
  }
  emitChange();
  return next;
}

export function resetAutoPilotDefaults(
  storage?: AutoPilotStorageLike | null,
): AutoPilotProductionDefaults {
  const target = resolveStorage(storage);
  if (target) {
    try {
      target.removeItem(AUTOPILOT_DEFAULTS_STORAGE_KEY);
    } catch {
      // Abaikan bila localStorage tidak bisa dihapus.
    }
  }
  emitChange();
  return { ...RECOMMENDED_AUTOPILOT_DEFAULTS };
}
