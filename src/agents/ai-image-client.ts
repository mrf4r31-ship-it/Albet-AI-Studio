import type { TaskError } from "./agent-types.ts";
import type { ContentPresetId } from "./content-presets.ts";
import {
  getCustomAiImageStyleById,
  isCustomAiImageStyleId,
  type CustomAiImageStyleId,
} from "./custom-image-style-store.ts";
import {
  GEMINI_API_BASE_URL,
  getGeminiApiKey,
  type GeminiStorageLike,
} from "./gemini-client.ts";
import {
  DEFAULT_GEMINI_IMAGE_MODEL,
  PREFERRED_GEMINI_IMAGE_MODELS,
} from "./gemini-image-client.ts";
import {
  buildPixabaySearchQuery,
  hasPixabayApiKey,
  searchPixabayIllustrations,
} from "./pixabay-client.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import {
  GLOBAL_NEGATIVE_PROMPT,
  GLOBAL_STYLE_SUFFIX,
  SAFE_ZONE_COMPOSITION_DIRECTIVE,
  SCENE_DIRECTOR_SYSTEM_PROMPT,
  buildDeterministicSceneDirection,
  buildSceneDirectorUserPrompt,
  directAllScenesWithGemini,
  directScenePromptWithGemini,
  parseAndValidateSceneDirectorJson,
  sanitizeImagePrompt,
  type SceneDirectorContextInput,
  type SceneDirectorOutput,
} from "./scene-prompt-director.ts";

export {
  GLOBAL_NEGATIVE_PROMPT,
  GLOBAL_STYLE_SUFFIX,
  SAFE_ZONE_COMPOSITION_DIRECTIVE,
  SCENE_DIRECTOR_SYSTEM_PROMPT,
  buildDeterministicSceneDirection,
  buildSceneDirectorUserPrompt,
  directAllScenesWithGemini,
  directScenePromptWithGemini,
  parseAndValidateSceneDirectorJson,
  sanitizeImagePrompt,
  type SceneDirectorContextInput,
  type SceneDirectorOutput,
};
import type {
  SceneVisualMedia,
  ScriptScene,
  VideoAspectRatio,
} from "./workers/scriptwriter.worker.ts";

export const POLLINATIONS_IMAGE_BASE_URL = "https://image.pollinations.ai/prompt";
export const POLLINATIONS_GEN_IMAGE_BASE_URL = "https://gen.pollinations.ai/image";
export const AI_IMAGE_PROXY_ENDPOINT = "/api/ai-image";
export const POLLINATIONS_API_KEY_STORAGE_KEY = "albet_ai_studio_pollinations_api_key";
export const HUGGINGFACE_TOKEN_STORAGE_KEY = "albet_ai_studio_huggingface_token";
export const CLOUDFLARE_ACCOUNT_ID_STORAGE_KEY = "albet_ai_studio_cloudflare_account_id";
export const CLOUDFLARE_API_TOKEN_STORAGE_KEY = "albet_ai_studio_cloudflare_api_token";
export const AIHORDE_API_KEY_STORAGE_KEY = "albet_ai_studio_aihorde_api_key";
export const AIHORDE_ENABLED_STORAGE_KEY = "albet_ai_studio_aihorde_enabled";
export const CUSTOM_IMAGE_URL_STORAGE_KEY = "albet_ai_studio_custom_image_url";
export const CUSTOM_IMAGE_KEY_STORAGE_KEY = "albet_ai_studio_custom_image_key";
export const CUSTOM_IMAGE_MODEL_STORAGE_KEY = "albet_ai_studio_custom_image_model";
export const DEFAULT_POLLINATIONS_MODEL = "flux";
export const DEFAULT_HUGGINGFACE_IMAGE_MODEL = "black-forest-labs/FLUX.1-schnell";
export const DEFAULT_CLOUDFLARE_IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
export const DEFAULT_CUSTOM_IMAGE_MODEL = "black-forest-labs/FLUX.1-schnell-Free";
export const AI_IMAGE_BATCH_DELAY_MS = 350;
const DEFAULT_IMAGE_TIMEOUT_MS = 24_000;
const AI_HORDE_TIMEOUT_MS = 54_000;

interface ServerAiImageProvidersStatus {
  cloudflare: boolean;
  huggingface: boolean;
  pollinations: boolean;
  aihorde: boolean;
  custom: boolean;
}

let cachedServerProviders: {
  fetchedAt: number;
  status: ServerAiImageProvidersStatus;
} | null = null;
let inflightServerProvidersProbe: Promise<ServerAiImageProvidersStatus | null> | null = null;

async function probeServerAiImageProviders(
  fetchImpl: typeof fetch,
): Promise<ServerAiImageProvidersStatus | null> {
  if (
    cachedServerProviders &&
    Date.now() - cachedServerProviders.fetchedAt < 5 * 60_000
  ) {
    return cachedServerProviders.status;
  }
  if (inflightServerProvidersProbe) {
    return inflightServerProvidersProbe;
  }
  inflightServerProvidersProbe = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4_000);
    try {
      const resp = await fetchImpl(AI_IMAGE_PROXY_ENDPOINT, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!resp.ok) return null;
      const json = (await resp.json().catch(() => null)) as
        | Partial<ServerAiImageProvidersStatus>
        | null;
      if (!json || typeof json !== "object") return null;
      const status: ServerAiImageProvidersStatus = {
        cloudflare: Boolean(json.cloudflare),
        huggingface: Boolean(json.huggingface),
        pollinations: Boolean(json.pollinations),
        aihorde: json.aihorde !== false,
        custom: Boolean(json.custom),
      };
      cachedServerProviders = { fetchedAt: Date.now(), status };
      return status;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      inflightServerProvidersProbe = null;
    }
  })();
  return inflightServerProvidersProbe;
}

export function splitAiImageKeyPool(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const list: string[] = [];
  for (const part of raw.split(/[\n,;]+/)) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      list.push(trimmed);
    }
  }
  return list;
}

export function countAiImageKeyPool(raw: string | null | undefined): number {
  return splitAiImageKeyPool(raw).length;
}

type AiImageKeyListener = () => void;
const aiImageKeyListeners = new Set<AiImageKeyListener>();

function emitAiImageKeyChange(): void {
  for (const listener of aiImageKeyListeners) {
    listener();
  }
}

export function subscribeAiImageApiKeys(listener: AiImageKeyListener): () => void {
  aiImageKeyListeners.add(listener);
  return () => {
    aiImageKeyListeners.delete(listener);
  };
}

function resolveAiImageStorage(
  storage?: GeminiStorageLike | null,
): GeminiStorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      const target = globalThis.localStorage;
      if (
        target &&
        typeof target.getItem === "function" &&
        typeof target.setItem === "function" &&
        typeof target.removeItem === "function"
      ) {
        return target;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function getPollinationsApiKey(
  storage?: GeminiStorageLike | null,
): string | null {
  const target = resolveAiImageStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(POLLINATIONS_API_KEY_STORAGE_KEY);
    return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function setPollinationsApiKey(
  apiKey: string,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveAiImageStorage(storage);
  if (!target) return false;
  try {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      target.removeItem(POLLINATIONS_API_KEY_STORAGE_KEY);
    } else {
      target.setItem(POLLINATIONS_API_KEY_STORAGE_KEY, trimmed);
    }
    emitAiImageKeyChange();
    return true;
  } catch {
    return false;
  }
}

export function hasPollinationsApiKey(
  storage?: GeminiStorageLike | null,
): boolean {
  return getPollinationsApiKey(storage) !== null;
}

export function getHuggingFaceToken(
  storage?: GeminiStorageLike | null,
): string | null {
  const target = resolveAiImageStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(HUGGINGFACE_TOKEN_STORAGE_KEY);
    return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function setHuggingFaceToken(
  token: string,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveAiImageStorage(storage);
  if (!target) return false;
  try {
    const trimmed = token.trim();
    if (!trimmed) {
      target.removeItem(HUGGINGFACE_TOKEN_STORAGE_KEY);
    } else {
      target.setItem(HUGGINGFACE_TOKEN_STORAGE_KEY, trimmed);
    }
    emitAiImageKeyChange();
    return true;
  } catch {
    return false;
  }
}

export function hasHuggingFaceToken(
  storage?: GeminiStorageLike | null,
): boolean {
  return getHuggingFaceToken(storage) !== null;
}

export function getCloudflareAccountId(
  storage?: GeminiStorageLike | null,
): string | null {
  const target = resolveAiImageStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(CLOUDFLARE_ACCOUNT_ID_STORAGE_KEY);
    return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function setCloudflareAccountId(
  accountId: string,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveAiImageStorage(storage);
  if (!target) return false;
  try {
    const trimmed = accountId.trim();
    if (!trimmed) {
      target.removeItem(CLOUDFLARE_ACCOUNT_ID_STORAGE_KEY);
    } else {
      target.setItem(CLOUDFLARE_ACCOUNT_ID_STORAGE_KEY, trimmed);
    }
    emitAiImageKeyChange();
    return true;
  } catch {
    return false;
  }
}

export function getCloudflareApiToken(
  storage?: GeminiStorageLike | null,
): string | null {
  const target = resolveAiImageStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(CLOUDFLARE_API_TOKEN_STORAGE_KEY);
    return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function setCloudflareApiToken(
  token: string,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveAiImageStorage(storage);
  if (!target) return false;
  try {
    const trimmed = token.trim();
    if (!trimmed) {
      target.removeItem(CLOUDFLARE_API_TOKEN_STORAGE_KEY);
    } else {
      target.setItem(CLOUDFLARE_API_TOKEN_STORAGE_KEY, trimmed);
    }
    emitAiImageKeyChange();
    return true;
  } catch {
    return false;
  }
}

export function hasCloudflareWorkersAiCredentials(
  storage?: GeminiStorageLike | null,
): boolean {
  const tokRaw = getCloudflareApiToken(storage);
  if (!tokRaw) return false;
  // Dukung format "accountId:token" pada kolom token atau pasangan Account ID + Token
  if (splitAiImageKeyPool(tokRaw).some((entry) => entry.includes(":"))) {
    return true;
  }
  return getCloudflareAccountId(storage) !== null;
}

export function getAiHordeApiKey(
  storage?: GeminiStorageLike | null,
): string | null {
  const target = resolveAiImageStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(AIHORDE_API_KEY_STORAGE_KEY);
    return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function setAiHordeApiKey(
  apiKey: string,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveAiImageStorage(storage);
  if (!target) return false;
  try {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      target.removeItem(AIHORDE_API_KEY_STORAGE_KEY);
    } else {
      target.setItem(AIHORDE_API_KEY_STORAGE_KEY, trimmed);
    }
    emitAiImageKeyChange();
    return true;
  } catch {
    return false;
  }
}

export function isAiHordeEnabled(
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveAiImageStorage(storage);
  if (!target) return true;
  try {
    const raw = target.getItem(AIHORDE_ENABLED_STORAGE_KEY);
    return raw !== "false";
  } catch {
    return true;
  }
}

export function setAiHordeEnabled(
  enabled: boolean,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveAiImageStorage(storage);
  if (!target) return false;
  try {
    target.setItem(AIHORDE_ENABLED_STORAGE_KEY, enabled ? "true" : "false");
    emitAiImageKeyChange();
    return true;
  } catch {
    return false;
  }
}

export interface CustomAiImageEndpointConfig {
  endpointUrl: string;
  apiKey: string;
  model: string;
}

export function getCustomAiImageConfig(
  storage?: GeminiStorageLike | null,
): CustomAiImageEndpointConfig | null {
  const target = resolveAiImageStorage(storage);
  if (!target) return null;
  try {
    const endpointUrl = (target.getItem(CUSTOM_IMAGE_URL_STORAGE_KEY) ?? "").trim();
    if (!endpointUrl) return null;
    const apiKey = (target.getItem(CUSTOM_IMAGE_KEY_STORAGE_KEY) ?? "").trim();
    const model =
      (target.getItem(CUSTOM_IMAGE_MODEL_STORAGE_KEY) ?? "").trim() ||
      DEFAULT_CUSTOM_IMAGE_MODEL;
    return { endpointUrl, apiKey, model };
  } catch {
    return null;
  }
}

export function setCustomAiImageConfig(
  config: Partial<CustomAiImageEndpointConfig> | null,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveAiImageStorage(storage);
  if (!target) return false;
  try {
    if (!config || !config.endpointUrl?.trim()) {
      target.removeItem(CUSTOM_IMAGE_URL_STORAGE_KEY);
      target.removeItem(CUSTOM_IMAGE_KEY_STORAGE_KEY);
      target.removeItem(CUSTOM_IMAGE_MODEL_STORAGE_KEY);
    } else {
      target.setItem(CUSTOM_IMAGE_URL_STORAGE_KEY, config.endpointUrl.trim());
      if (config.apiKey?.trim()) {
        target.setItem(CUSTOM_IMAGE_KEY_STORAGE_KEY, config.apiKey.trim());
      } else {
        target.removeItem(CUSTOM_IMAGE_KEY_STORAGE_KEY);
      }
      if (config.model?.trim()) {
        target.setItem(CUSTOM_IMAGE_MODEL_STORAGE_KEY, config.model.trim());
      } else {
        target.removeItem(CUSTOM_IMAGE_MODEL_STORAGE_KEY);
      }
    }
    emitAiImageKeyChange();
    return true;
  } catch {
    return false;
  }
}

export function hasCustomAiImageEndpoint(
  storage?: GeminiStorageLike | null,
): boolean {
  return getCustomAiImageConfig(storage) !== null;
}

export function hasDedicatedAiImageApiKey(
  storage?: GeminiStorageLike | null,
): boolean {
  return (
    hasCustomAiImageEndpoint(storage) ||
    hasCloudflareWorkersAiCredentials(storage) ||
    hasPollinationsApiKey(storage) ||
    hasHuggingFaceToken(storage)
  );
}

export type BuiltinAiImageStyleId =
  | "comic_opinion_2d"
  | "stickman_moody_glow"
  | "stickman_spotlight"
  | "stickman"
  | "chalkboard_sketch"
  | "pixel_art_cozy"
  | "anime_ghibli"
  | "cartoon_2d"
  | "watercolor_book"
  | "paper_cutout_craft"
  | "editorial_kurzgesagt"
  | "isometric_3d"
  | "noir_comic"
  | "cyberpunk_neon"
  | "cinematic";

export type AiImageStyleId = BuiltinAiImageStyleId | CustomAiImageStyleId;

export type AiImageStyleGroupId =
  | "stickman_youtube"
  | "pixel_story"
  | "editorial_cinematic"
  | "custom_reference";

export interface AiImageStyleGroup {
  id: AiImageStyleGroupId;
  label: string;
  shortLabel: string;
  description: string;
}

export const AI_IMAGE_STYLE_GROUPS: readonly AiImageStyleGroup[] = [
  {
    id: "stickman_youtube",
    label: "Stickman & Komik YouTube (Referensi Utama)",
    shortLabel: "Stickman YouTube",
    description:
      "Stickman hoodie cerah, stickman bohlam reflektif, stickman spotlight, sketsa kertas, & papan kapur.",
  },
  {
    id: "pixel_story",
    label: "Pixel Art, Craft & Ilustrasi Cerita",
    shortLabel: "Pixel & Cerita",
    description:
      "Pixel art 16-bit lofi, anime Studio Ghibli, kartun 2D, cat air pastel, & kolase paper-cutout.",
  },
  {
    id: "editorial_cinematic",
    label: "Editorial, 3D & Sinematik",
    shortLabel: "Editorial & 3D",
    description:
      "Infografis Kurzgesagt, 3D Clay/Isometric, komik noir, cyberpunk neon, & sinematik 35mm.",
  },
] as const;

export interface AiImageStylePreset {
  id: AiImageStyleId;
  groupId: AiImageStyleGroupId;
  label: string;
  shortLabel: string;
  description: string;
  promptDirective: string;
  swatches: readonly [string, string, string];
  isReferenceCore?: boolean;
  isCustom?: boolean;
  referenceThumbDataUrl?: string;
}

export const AI_IMAGE_STYLE_PRESETS: readonly AiImageStylePreset[] = [
  {
    id: "comic_opinion_2d",
    groupId: "stickman_youtube",
    isReferenceCore: true,
    label: "Stickman Hoodie Cozy (Webcomic Cerah)",
    shortLabel: "Stickman Cozy",
    swatches: ["#E8DFC8", "#9CA3AF", "#708FAD"],
    description:
      "Kepala bulat putih + hoodie abu-abu + kaki stickman, garis tinta bersih, latar kamar/meja krem hangat ala explainer YouTube.",
    promptDirective:
      "Minimalist 2D YouTube explainer illustration, round pure-white circular stickman head with simple black dot eyes, subtle eyebrows, minimal line mouth, wearing a muted grey pullover hoodie with thin black stick-figure legs, clean hand-drawn black ink outlines, flat muted pastel cel-shading on cozy warm cream-beige interior rooms, soft warm desk lamp lighting, no realism, no neon",
  },
  {
    id: "stickman_moody_glow",
    groupId: "stickman_youtube",
    isReferenceCore: true,
    label: "Stickman Reflektif (Bohlam Hangat)",
    shortLabel: "Stickman Bohlam",
    swatches: ["#14191F", "#F5B863", "#6B5E4F"],
    description:
      "Stickman merenung di ruangan gelap smoky dengan sorotan cahaya bohlam amber hangat di lantai — pas untuk self-improvement & frugal living.",
    promptDirective:
      "Moody 2D minimalist stickman storytelling illustration beside a warm glowing amber lightbulb on the floor in a dark smoky charcoal room, round cream-shaded stickman sitting thoughtfully, soft chalk grain texture, warm golden light glow contrasting against deep muted shadows, emotional YouTube video essay look",
  },
  {
    id: "stickman_spotlight",
    groupId: "stickman_youtube",
    isReferenceCore: true,
    label: "Stickman Editorial Spotlight (Sorotan Kerucut)",
    shortLabel: "Stickman Spotlight",
    swatches: ["#1E2D3B", "#D9D2B8", "#3B4A58"],
    description:
      "Stickman duduk di meja di bawah sorotan lampu kerucut krem dengan latar siluet keramaian biru-gelap — cocok untuk ekonomi, psikologi & opini.",
    promptDirective:
      "Minimalist 2D dark-editorial YouTube essay stickman illustration, simple cream round-headed black stick figure seated at a minimalist desk inside a sharp warm beige-cream conical overhead spotlight beam, surrounded by a dark muted blue-slate background with faint silhouetted walking crowd figures and floating minimal paper notes, clean bold dark outlines, muted flat matte shading",
  },
  {
    id: "stickman",
    groupId: "stickman_youtube",
    label: "Stickman Sketsa Kertas (Whiteboard)",
    shortLabel: "Stickman Sketsa",
    swatches: ["#F8FAFC", "#0F172A", "#FACC15"],
    description:
      "Karakter stickman ekspresif dengan garis hitam tebal bersih di latar kertas putih minimalis, cocok untuk edukasi cepat & komedi.",
    promptDirective:
      "Expressive hand-drawn stickman character illustration, thick bold clean black ink lines on crisp minimalist warm off-white paper with high-contrast dark ink accents, expressive stick figure posture and facial emotion, clean whiteboard sketch explainer aesthetic",
  },
  {
    id: "chalkboard_sketch",
    groupId: "stickman_youtube",
    label: "Sketsa Kapur Papan Tulis (Chalkboard)",
    shortLabel: "Kapur Papan Tulis",
    swatches: ["#182924", "#F4F1E8", "#FACC15"],
    description:
      "Gambar tangan kapur putih & kuning di papan tulis hijau gelap bertekstur — cocok untuk edukasi, ekonomi, & kuliah singkat.",
    promptDirective:
      "Hand-drawn white and warm yellow chalk sketch illustration on a dusty dark slate-green classroom chalkboard, expressive minimalist chalk stick figure and one focused chalk illustration, authentic powdery chalk texture, nostalgic educational explainer aesthetic",
  },
  {
    id: "pixel_art_cozy",
    groupId: "pixel_story",
    isReferenceCore: true,
    label: "Pixel Art Cozy 16-Bit (Lofi Retro Desk)",
    shortLabel: "Pixel Art 16-Bit",
    swatches: ["#1E294A", "#3B82C4", "#D48C56"],
    description:
      "Pixel art 16-bit modern penuh detail di meja komputer malam, karakter hoodie ekspresif, jendela kota malam & pencahayaan hangat retro.",
    promptDirective:
      "Razor-sharp crisp modern 16-bit pixel art storytelling illustration, expressive pixel character in a cobalt-blue hoodie, ultra-clean defined pixel clusters, crisp hard pixel edges, high definition, rich warm-lamp vs cool-night-blue lighting, zero blur, no bokeh, no soft focus, no haze, indie adventure game single full-frame cutscene aesthetic",
  },
  {
    id: "anime_ghibli",
    groupId: "pixel_story",
    label: "Anime / Studio Ghibli 2D (Hangat & Sinematik)",
    shortLabel: "Anime 2D",
    swatches: ["#4F9FD8", "#FBE4B4", "#5C9E78"],
    description:
      "Ilustrasi anime 2D lukisan tangan bergaya Studio Ghibli dengan langit awan lembut, cahaya golden-hour, dan suasana hangat penuh emosi.",
    promptDirective:
      "Studio Ghibli 2D anime art style, warm golden sunlight, vibrant hand-painted anime cel shading, delicate ink linework, lush gouache clouds, pure 2D Japanese animation art",
  },
  {
    id: "cartoon_2d",
    groupId: "pixel_story",
    label: "Kartun 2D / Animasi Cerah",
    shortLabel: "Kartun 2D",
    swatches: ["#38BDF8", "#F97316", "#FEF3C7"],
    description:
      "Warna cerah hangat, karakter ramah ekspresif, dan komposisi bersih bergaya buku cerita animasi modern.",
    promptDirective:
      "Vibrant 2D cartoon storybook animation illustration, warm bright cheerful colors, friendly rounded expressive characters, clean smooth cel-shaded outlines, charming children picture book aesthetic",
  },
  {
    id: "watercolor_book",
    groupId: "pixel_story",
    label: "Cat Air / Buku Cerita Pastel (Watercolor)",
    shortLabel: "Cat Air",
    swatches: ["#FDF8EF", "#8BB08F", "#D98A6C"],
    description:
      "Lukisan cat air lembut di atas kertas krem bertekstur dengan garis pena tipis — cocok untuk refleksi diri, filosofi, & dongeng.",
    promptDirective:
      "Hand-painted soft watercolor storybook illustration on warm textured cream paper, delicate fine ink outlines, gentle translucent pastel washes of sage green, terracotta, sky blue, and warm ochre, poetic editorial book art",
  },
  {
    id: "paper_cutout_craft",
    groupId: "pixel_story",
    label: "Kolase Paper-Cutout (Sobekan Kertas Craft)",
    shortLabel: "Paper-Cutout",
    swatches: ["#E9DEC9", "#D97757", "#2B4C7E"],
    description:
      "Ilustrasi kolase guntingan kertas berlapis dengan bayangan timbul halus & tekstur kraft — khas explainer YouTube viral ala Vox/Gegara.",
    promptDirective:
      "Tactile layered paper-cutout craft diorama illustration on warm textured kraft paper backdrop, crisp hand-cut colored paper shapes with subtle drop shadows, charming handcrafted editorial stop-motion paper-art aesthetic, rich paper grain",
  },
  {
    id: "editorial_kurzgesagt",
    groupId: "editorial_cinematic",
    label: "Ilustrasi Editorial / Kurzgesagt",
    shortLabel: "Editorial Vector",
    swatches: ["#0B1126", "#22D3EE", "#A855F7"],
    description:
      "Flat vector modern dengan bentuk geometris bersih dan palet warna kontras ala video edukasi sains.",
    promptDirective:
      "Modern flat vector editorial illustration in Kurzgesagt style, crisp geometric shapes, rich high-contrast cyan violet amber color palette on deep dark navy slate backdrop, clean modern educational vector art",
  },
  {
    id: "isometric_3d",
    groupId: "editorial_cinematic",
    label: "3D Clay / Isometric (Pixar Cute & Modern)",
    shortLabel: "3D Clay / Iso",
    swatches: ["#F5F3FF", "#6366F1", "#34D399"],
    description:
      "Diorama 3D isometric bergaya clay/Pixar halus yang rapi, bersih, dan modern — cocok untuk bisnis, keuangan, & teknologi.",
    promptDirective:
      "Stylized 3D clay isometric diorama illustration in Pixar miniature aesthetic, smooth matte soft-touch clay textures, clean rounded geometric props on a floating pastel stage, soft diffused studio rim lighting, crisp modern explainer look",
  },
  {
    id: "noir_comic",
    groupId: "editorial_cinematic",
    label: "Komik Noir / Misteri Dramatis (Gelap & Tajam)",
    shortLabel: "Komik Noir",
    swatches: ["#090B10", "#E11D48", "#F8FAFC"],
    description:
      "Gaya novel grafis noir kontras tinggi dengan bayangan tinta dramatis & aksen merah/amber tajam untuk misteri atau kritik tajam.",
    promptDirective:
      "Dark noir 2D dramatic film-still illustration, dramatic chiaroscuro heavy black ink shadows, moody charcoal-indigo palette with sharp crimson and warm amber rim lighting, subtle rain streaks, tense cinematic storytelling",
  },
  {
    id: "cyberpunk_neon",
    groupId: "editorial_cinematic",
    label: "Cyberpunk Neon Futuristik (Sci-Fi Tech)",
    shortLabel: "Cyberpunk Neon",
    swatches: ["#0B0F29", "#06B6D4", "#EC4899"],
    description:
      "Gaya futuristik gelap penuh cahaya neon cyan & magenta — sangat cocok untuk topik AI, masa depan teknologi, crypto, & sains.",
    promptDirective:
      "Stylized futuristic cyberpunk 2D digital illustration, glowing cyan and magenta neon rim lighting, crisp cel-shaded anime-sci-fi aesthetic, high visual drama",
  },
  {
    id: "cinematic",
    groupId: "editorial_cinematic",
    label: "Sinematik / Realistis 35mm",
    shortLabel: "Sinematik",
    swatches: ["#090D1A", "#38BDF8", "#F59E0B"],
    description:
      "Pencahayaan dramatis, detail tinggi realistis, dan depth of field untuk sejarah, motivasi, atau horor.",
    promptDirective:
      "Cinematic photorealistic film still, dramatic volumetric lighting, rich atmospheric depth of field, ultra detailed realistic textures, moody cinematic color grading",
  },
] as const;

export const DEFAULT_AI_IMAGE_STYLE: AiImageStyleId = "anime_ghibli";
export const PREFERRED_AI_IMAGE_STYLE_STORAGE_KEY =
  "albet_ai_studio_preferred_ai_image_style";

const preferredStyleListeners = new Set<() => void>();

export function subscribePreferredAiImageStyle(listener: () => void): () => void {
  preferredStyleListeners.add(listener);
  return () => {
    preferredStyleListeners.delete(listener);
  };
}

export function getPreferredAiImageStyle(
  storage?: GeminiStorageLike | null,
): AiImageStyleId {
  const target = resolveAiImageStorage(storage);
  if (!target) return DEFAULT_AI_IMAGE_STYLE;
  try {
    const raw = target.getItem(PREFERRED_AI_IMAGE_STYLE_STORAGE_KEY);
    return isValidAiImageStyleId(raw) ? raw : DEFAULT_AI_IMAGE_STYLE;
  } catch {
    return DEFAULT_AI_IMAGE_STYLE;
  }
}

export function savePreferredAiImageStyle(
  styleId: AiImageStyleId,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveAiImageStorage(storage);
  if (!target || !isValidAiImageStyleId(styleId)) return false;
  try {
    target.setItem(PREFERRED_AI_IMAGE_STYLE_STORAGE_KEY, styleId);
    for (const listener of preferredStyleListeners) {
      listener();
    }
    return true;
  } catch {
    return false;
  }
}

export function getAiImageStylesByGroup(
  groupId: AiImageStyleGroupId,
): readonly AiImageStylePreset[] {
  return AI_IMAGE_STYLE_PRESETS.filter((item) => item.groupId === groupId);
}

export function isValidAiImageStyleId(value: unknown): value is AiImageStyleId {
  if (isCustomAiImageStyleId(value)) {
    return true;
  }
  return (
    value === "comic_opinion_2d" ||
    value === "stickman_moody_glow" ||
    value === "stickman_spotlight" ||
    value === "stickman" ||
    value === "chalkboard_sketch" ||
    value === "pixel_art_cozy" ||
    value === "anime_ghibli" ||
    value === "cartoon_2d" ||
    value === "watercolor_book" ||
    value === "paper_cutout_craft" ||
    value === "editorial_kurzgesagt" ||
    value === "isometric_3d" ||
    value === "noir_comic" ||
    value === "cyberpunk_neon" ||
    value === "cinematic"
  );
}

export function getAiImageStylePreset(
  styleId?: AiImageStyleId | string | null,
): AiImageStylePreset {
  if (isCustomAiImageStyleId(styleId)) {
    const custom = getCustomAiImageStyleById(styleId);
    if (custom) {
      return {
        id: custom.id,
        groupId: "custom_reference",
        label: custom.label,
        shortLabel: custom.shortLabel,
        description: custom.description,
        promptDirective: custom.promptDirective,
        swatches: custom.swatches,
        isCustom: true,
        referenceThumbDataUrl: custom.referenceThumbDataUrl,
      };
    }
  }
  const matched = AI_IMAGE_STYLE_PRESETS.find((item) => item.id === styleId);
  return matched ?? AI_IMAGE_STYLE_PRESETS[0];
}

export function isBrightAiImageStyle(
  styleId?: AiImageStyleId | string | null,
): boolean {
  if (!styleId) return false;
  if (isCustomAiImageStyleId(styleId)) {
    const custom = getCustomAiImageStyleById(styleId);
    return Boolean(custom?.isBrightStyle);
  }
  return (
    styleId === "comic_opinion_2d" ||
    styleId === "stickman_moody_glow" ||
    styleId === "stickman_spotlight" ||
    styleId === "pixel_art_cozy" ||
    styleId === "stickman" ||
    styleId === "chalkboard_sketch" ||
    styleId === "anime_ghibli" ||
    styleId === "isometric_3d" ||
    styleId === "watercolor_book" ||
    styleId === "paper_cutout_craft"
  );
}

export function resolveDefaultAiImageStyleForPreset(
  presetId?: ContentPresetId,
  topic?: string,
): AiImageStyleId {
  switch (presetId) {
    case "stickman_ai":
    case "komedi_storytime":
      return "stickman";
    case "dongeng_anak":
      return "cartoon_2d";
    case "horor_misteri":
    case "sejarah_biografi":
    case "motivasi_filosofi":
    case "iklan_ugc":
      return "cinematic";
    case "animasi_edukasi":
    case "fakta_sains":
    case "listicle":
    case "tutorial_howto":
    case "bedah_kasus":
    case "berita_tech":
    case "review_komparasi":
      return "editorial_kurzgesagt";
    default: {
      const lower = (topic ?? "").toLowerCase();
      if (/(pixel|16-bit|8-bit|retro|linux|coding\s+malam|lofi|game)/i.test(lower)) {
        return "pixel_art_cozy";
      }
      if (/(frugal|hemat|keuangan|finansial|utang|boros|kerja\s+keras)/i.test(lower)) {
        return "stickman_moody_glow";
      }
      if (/(spotlight|ekonomi|psikologi|keramaian|overthinking|kesepian)/i.test(lower)) {
        return "stickman_spotlight";
      }
      if (/(anime|ghibli|shinkai|jepang|manga)/i.test(lower)) {
        return "anime_ghibli";
      }
      if (/(3d|isometrik|isometric|clay|pixar|diorama)/i.test(lower)) {
        return "isometric_3d";
      }
      if (/(noir|detektif|kriminal|konspirasi|gelap)/i.test(lower)) {
        return "noir_comic";
      }
      if (/(cat air|watercolor|estetik|puisi|filosofi|tenang)/i.test(lower)) {
        return "watercolor_book";
      }
      if (/(kartun|cartoon|komik|dongeng|animasi\s+2d|animasi\s+kartun)/i.test(lower)) {
        return "cartoon_2d";
      }
      if (/(stickman|stikmen|whiteboard|sketsa|doodle)/i.test(lower)) {
        return "stickman";
      }
      if (/(sinematik|cinematic|horor|misteri|sejarah|film|realistis)/i.test(lower)) {
        return "cinematic";
      }
      if (/(infografis|kurzgesagt|coding|koding|program|teknologi|sains|tutorial|edukasi|belajar)/i.test(lower)) {
        return "editorial_kurzgesagt";
      }
      return DEFAULT_AI_IMAGE_STYLE;
    }
  }
}

export interface AiImageDimensions {
  width: number;
  height: number;
}

export function resolveAiImageDimensions(
  aspectRatio: VideoAspectRatio,
): AiImageDimensions {
  return aspectRatio === "16:9"
    ? { width: 1280, height: 720 }
    : { width: 720, height: 1280 };
}

/**
 * Menghasilkan seed integer stabil berbasis FNV-1a agar ilustrasi tiap scene konsisten,
 * dan berubah terprediksi saat `variantOffset` dinaikkan (regenerate).
 */
export function computeStableSceneSeed(input: {
  projectId?: string;
  sceneNumber: number;
  styleId: AiImageStyleId;
  aspectRatio: VideoAspectRatio;
  variantOffset?: number;
}): number {
  const key = `${input.projectId ?? "default"}|scene:${input.sceneNumber}|${input.styleId}|${input.aspectRatio}|v:${input.variantOffset ?? 0}`;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive = (hash >>> 0) % 2_147_483_646;
  return positive + 1;
}

function compactPromptSegment(text: string | undefined, maxLength: number): string {
  if (!text) {
    return "";
  }
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) {
    return clean;
  }
  return clean.slice(0, maxLength).replace(/\s+\S*$/, "").trim();
}

export interface ProjectVisualBible {
  /** Aturan garis, palet warna, pencahayaan, dan gaya ilustrasi yang dikunci identik untuk semua scene */
  styleLock: string;
  /** Karakter / dunia visual berulang agar Scene 1..N terasa satu episode yang sama */
  protagonistAnchor: string;
  /** Palet warna seragam antar panel */
  colorPaletteLock: string;
}

const VISUAL_NARRATIVE_PATTERNS: readonly [RegExp, string][] = [
  [
    /(gaji\s+bocor|bocor\s+halus|boros|habis\s+di\s+tengah\s+bulan|belanja\s+impulsif|ludes)/i,
    "an empty leather wallet resting on the left side of a wooden desk next to scattered coffee cups and crumpled blank paper sheets with soft shadows, no readable text",
  ],
  [
    /(lengan|otot|bisep|bicep|trisep|tricep|dumbbell|dumbel|barbel|gym|fitness|fitnes|workout|push\s*up|pull\s*up|angkat\s*beban|latihan\s*beban|bulking|cutting|kekar|berotot|bahu|dada|sixpack|kurus)/i,
    "a gym locker room and workout corner with iron dumbbells on a rack beside a tall mirror and training bench, warm sunlight streaming through a window, energetic fitness atmosphere",
  ],
  [
    /(investasi|saham|reksadana|obligasi|portofolio|dividen|crypto|kripto|bitcoin|trading|emas|aset)/i,
    "modern investing workspace with a glowing screen with abstract blurred shapes, no readable text, beside stacked brass coins on the upper-left of a tidy wooden desk",
  ],
  [
    /(guru|s\.pd|pendidik|mengajar|kelas|papan tulis|murid|sekolah|honorer)/i,
    "Indonesian teacher wearing a brown batik shirt standing on the left of a quiet sunlit classroom beside a clean blank chalkboard and wooden desks",
  ],
  [
    /(ijazah|gelar|sarjana|wisuda|kuliah|kampus|skripsi|dosen|belajar|ujian)/i,
    "focused university student framed on the left at a wooden desk beside a stack of closed study books under a warm glowing desk lamp",
  ],
  [
    /(tukang masak|koki|dapur|cuci piring|makan bergizi|makanan|chef|masak|kuliner|kopi|kafe)/i,
    "warm Indonesian cafe counter on the left with a single steaming ceramic dish and warm ambient evening light",
  ],
  [
    /(gaji|slip gaji|uang|murah|rupiah|amplop|honor|tunjangan|umk|umr|kantong|dompet)/i,
    "minimalist leather wallet resting on the left of a wooden desk beside a stack of brass coins under a warm evening desk lamp",
  ],
  [
    /(utang|pinjol|cicilan|tagihan|hemat|frugal|tabung|menabung|celengan|finansial|keuangan|boros|budget)/i,
    "clear glass savings jar filled with glowing coins on the left of a tidy wooden desk beside a closed minimalist leather notebook under focused warm lamp light",
  ],
  [
    /(bisnis|umkm|jualan|dagang|omzet|cuan|toko|warung|marketing|pelanggan|pasar|ekonomi|harga)/i,
    "modern Indonesian small-business workshop desk on the left with neatly stacked blank kraft packages and warm sunlit ambient depth",
  ],
  [
    /(timbangan|banding|lebih rendah|kalah|ketimpangan|tidak adil|harga diri)/i,
    "antique brass balance scale placed on the upper-left of a dark stone pedestal in dramatic moody rim lighting",
  ],
  [
    /(pejabat|menteri|presiden|pemerintah|birokrasi|apbn|anggaran|dpr|kursi|negara)/i,
    "lone formal silhouette in a dark suit positioned on the left behind a heavy mahogany desk inside a shadowy wood-paneled hall",
  ],
  [
    /(polisi|hoegeng|hukum|pengadilan|hakim|penjara|korupsi|suap|integritas|lurus)/i,
    "principled official silhouette standing firm on the left of a shadowy marble corridor with dramatic diagonal light shafts",
  ],
  [
    /(lilin|api|bakar|pengorbanan|pahlawan|jasa)/i,
    "single tall melting wax candle glowing warmly on the left of a dark wooden desk in a quiet shadowed room",
  ],
  [
    /(injak|sepatu|raksasa|tekanan|beban|batu|administrasi|tumpukan|kewalahan)/i,
    "wide moody shot of a lone figure silhouette on the left facing a towering stack of blank paper folders on a dark desk",
  ],
  [
    /(hp|ponsel|smartphone|scroll|notifikasi|media sosial|sosmed|tiktok|instagram|youtube|layar|algoritma|begadang)/i,
    "lone silhouette on the upper-left of a dim midnight bedroom illuminated by a small glowing screen with abstract blurred shapes, no readable text",
  ],
  [
    /(coding|koding|program|laptop|komputer|ai|kecerdasan buatan|robot|teknologi|aplikasi|otomasi|desain|skill|affiliate|konten|kreator)/i,
    "open modern laptop casting a glowing screen with abstract blurred shapes, no readable text, on the left of a minimalist dark creator desk beside a steaming coffee mug",
  ],
  [
    /(produktivitas|manajemen waktu|waktu|jam|deadline|terlambat|menunda|prokrastinasi|jadwal|rutinitas|kebiasaan|habit|pagi)/i,
    "brass hourglass and closed leather notebook on the upper-left of a tidy wooden desk with warm morning sunlight streaming through a window",
  ],
  [
    /(otak|pikiran|stres|pusing|mental|fokus|overthinking|cemas|psikologi|tidur|burnout|lelah)/i,
    "lone silhouette sitting thoughtfully on the left by a rain-streaked glass window overlooking blurred distant night city lights",
  ],
  [
    /(karir|kantor|pekerja|kerja|wawancara|interview|resign|freelance|remote)/i,
    "minimalist modern office desk on the left with a glowing laptop screen with abstract blurred shapes, no readable text, overlooking a twilight city skyline",
  ],
  [
    /(sejarah|kerajaan|nusantara|kolonial|penjajah|perang|kemerdekaan|zaman dulu|abad|biografi|tokoh)/i,
    "lone traditional Nusantara wooden sailing ship positioned on the upper-left gliding across calm misty waters at golden twilight",
  ],
  [
    /(sains|planet|bintang|bumi|angkasa|atom|energi|fisika|kimia|eksperimen|lab|ilmiah)/i,
    "luminous glass celestial sphere resting on the upper-left of a dark observatory table bathed in deep indigo ambient light",
  ],
  [
    /(sehat|olahraga|lari|gym|tubuh|jantung|dokter|rumah sakit|obat|gizi|diet)/i,
    "lone morning jogger framed on the left moving along a misty tree-lined park path bathed in golden sunrise light",
  ],
  [
    /(horor|seram|hantu|malam|gelap|lorong|pintu|bayangan|misteri|kamar kos|mencekam)/i,
    "empty dimly lit vintage corridor at night with a single warm flashlight beam across the upper-left doorway and deep shadows on the right",
  ],
  [
    /(alam|hutan|gunung|laut|pantai|hujan|banjir|sampah|lingkungan|iklim|desa|sawah)/i,
    "misty Indonesian tropical hills and quiet valley framed toward the upper-left under dramatic golden-hour clouds",
  ],
  [
    /(teman|keluarga|orang tua|ibu|ayah|pasangan|hubungan|ngobrol|komunikasi|konflik|anak|parenting)/i,
    "cozy Indonesian living room wooden table on the left with two steaming tea cups bathed in warm evening lamp light",
  ],
  [
    /(youtube|subscriber|views|thumbnail|monetisasi|adsense|channel|niche|retensi|viral|fyp|engagement)/i,
    "studio condenser microphone beside a creator monitor displaying a glowing screen with abstract blurred shapes, no readable text, on the upper-left of a moody dark studio desk",
  ],
  [
    /(psikologi|manipulasi|karisma|percaya diri|komunikasi|persuasi|stoik|ego|introvert|ekstrovert|kebiasaan buruk|dopamin)/i,
    "lone figure silhouette standing on the left in dramatic chiaroscuro light beside a quiet tall mirror in a dark room",
  ],
  [
    /(rumah|properti|kpr|kos|apartemen|tanah|sewa|kontrakan|arsitektur)/i,
    "single metallic house key resting on the left of a dark wooden window sill overlooking glowing twilight city roofs",
  ],
  [
    /(penipuan|scam|hacker|privasi|kebocoran data|keamanan|password|phishing|cyber)/i,
    "dark minimalist desk on the left with a glowing laptop screen with abstract blurred shapes, no readable text, and a luminous metallic padlock icon",
  ],
  [
    /(gula|puasa|kafein|nutrisi|kalori|berat badan|metabolisme|vitamin|air putih|minum)/i,
    "clear glass of fresh water beside vibrant whole fruit on the upper-left of a clean wooden kitchen table in soft morning light",
  ],
  [
    /(mobil|motor|listrik|ev|bensin|macet|transportasi|kereta|pesawat|bandara|travel|liburan)/i,
    "sleek lone vehicle parked along a rain-slicked city avenue on the left under warm glowing twilight streetlights",
  ],
  [
    /(e-commerce|ecommerce|dropship|marketplace|shopee|tokopedia|jualan online|packing|paket|kurir)/i,
    "neatly stacked blank kraft parcels beside a laptop showing a glowing screen with abstract blurred shapes, no readable text, on the left of a dimly lit studio desk",
  ],
  [
    /(simpan|praktik|langkah|solusi|mulai|ubah|putus|bangkit|sukses|berhasil|masa depan|strategi)/i,
    "lone silhouette standing on the left gazing toward a warm sunlit open doorway cutting through deep evening shadows",
  ],
];

const ID_EN_VISUAL_GLOSSARY: readonly [RegExp, string][] = [
  [/\b(investasi|saham|trading|dividen)\b/i, "investing desk with glowing screen with abstract blurred shapes, no readable text, and brass coins"],
  [/\b(keuangan|finansial|uang|gaji|rupiah)\b/i, "leather wallet and brass coins resting on a wooden desk"],
  [/\b(menabung|tabungan|hemat|frugal)\b/i, "clear glass savings jar and closed leather notebook"],
  [/\b(utang|cicilan|tagihan|pinjol)\b/i, "stack of blank paper folders under dim desk lamp"],
  [/\b(bisnis|umkm|jualan|dagang|warung|toko|omzet)\b/i, "tidy workshop table with stacked blank kraft parcels"],
  [/\b(produktivitas|fokus|kebiasaan|rutinitas)\b/i, "tidy wooden study desk with brass hourglass and coffee cup"],
  [/\b(waktu|deadline|menunda|jam)\b/i, "classic hourglass on a dimly lit wooden desk"],
  [/\b(burnout|stres|overthinking|cemas|lelah)\b/i, "lone silhouette resting quietly by a dark window"],
  [/\b(belajar|kuliah|skripsi|ujian|sekolah|buku)\b/i, "neat stack of closed textbooks under warm desk lamp"],
  [/\b(guru|kelas|murid)\b/i, "quiet classroom with clean blank chalkboard and wooden desks"],
  [/\b(ai|robot|teknologi|coding|koding|laptop|komputer|otomasi)\b/i, "modern laptop showing a glowing screen with abstract blurred shapes, no readable text"],
  [/\b(youtube|konten|kreator|thumbnail|viral|algoritma)\b/i, "creator studio desk with microphone and glowing screen with abstract blurred shapes, no readable text"],
  [/\b(hp|ponsel|sosmed|tiktok|instagram|scroll)\b/i, "small glowing screen with abstract blurred shapes, no readable text, in a dim bedroom at night"],
  [/\b(tidur|begadang|kasur|kamar)\b/i, "quiet dimly lit minimalist bedroom at night"],
  [/\b(lengan|otot|bisep|bicep|trisep|tricep|dumbbell|dumbel|barbel|gym|fitness|fitnes|workout|push\s*up|pull\s*up|bulking|kekar|kurus)\b/i, "a sunlit gym workout corner with iron dumbbells on a rack and a tall mirror, fitness atmosphere"],
  [/\b(olahraga|lari|sehat|jantung|badan|tubuh)\b/i, "lone morning runner on a sunlit park path"],
  [/\b(makan|masak|dapur|kopi|kafe|kuliner|gula|puasa|diet)\b/i, "warm cafe counter with a steaming ceramic coffee cup"],
  [/\b(sejarah|kerajaan|nusantara|perang|kemerdekaan)\b/i, "traditional Nusantara wooden sailing ship at twilight"],
  [/\b(horor|misteri|hantu|seram|lorong)\b/i, "shadowy night hallway with a single warm flashlight beam"],
  [/\b(alam|gunung|laut|pantai|hutan|hujan|sawah|desa)\b/i, "misty tropical hills and quiet landscape at dusk"],
  [/\b(keluarga|teman|pasangan|hubungan|ibu|ayah|anak)\b/i, "cozy living room table with steaming tea cups in warm light"],
  [/\b(kantor|karir|kerja|pekerja|freelance)\b/i, "minimalist office workspace overlooking twilight city"],
  [/\b(rumah|properti|kpr|kos|apartemen)\b/i, "metallic house key on wooden window sill at dusk"],
  [/\b(psikologi|otak|pikiran|dopamin|manipulasi|karisma)\b/i, "lone silhouette standing by a reflective window in moody light"],
  [/\b(penipuan|scam|hacker|privasi|keamanan)\b/i, "dark desk with metallic padlock and glowing screen with abstract blurred shapes, no readable text"],
  [/\b(kucing|hewan|burung)\b/i, "lone cat resting peacefully by a moonlit window"],
  [/\b(mobil|motor|jalan raya|jalanan|lalu lintas|macet|kereta|pesawat|bandara|liburan)\b/i, "quiet scenic avenue with a parked car under soft twilight streetlights"],
];

const MULTI_PANEL_NOISE_PATTERNS: readonly RegExp[] = [
  /\b(across\s+all\s+panels?|in\s+every\s+panel|every\s+single\s+panel(?:\s+of\s+the\s+series)?|multi[-\s]?panel|comic\s+strip|comic\s+panels?|webcomic|storyboard(?:\s+bersegmen|\s+frames?)?|split[-\s]?screen|collage|diptych|triptych|grid\s+layout|two[-\s]?sided\s+contrast)\b/gi,
  /\b(end[-\s]?card|end[-\s]?screen|slot\s+video\s+rekomendasi|albet\s+ai\s+studio|daftar\s+isi\s+bab|roadmap\s+\d+\s+bab|visual\s+\d+\s+kartu|kartu\s+studi\s+kasus|kartu\s+metrik\s+utama|tampilan\s+lembar\s+kerja|walkthrough\s+layar\s+storyboard|diagram\s+alur(?:\s+produksi|\s+langkah|\s+\d+\s+pilar)?|kurva\s+retensi\s+youtube|daftar\s+periksa\s+\d+\s+poin|timeline\s+mingguan\s+\d+\s+hari|perbandingan\s+metrik\s+sebelum\s+vs\s+sesudah|daftar\s+peringatan\s+dengan\s+kontras|visual\s+pendukung\s+sinkron\s+narasi(?:\s+untuk)?|ringkasan\s+hasil\s+validasi|checklist\s+brief\s+terstruktur|infografik\s+tren\s+singkat)\b/gi,
];

const INDONESIAN_CUE_STOPWORDS =
  /\b(yang|dan|dengan|untuk|pada|dari|dalam|akan|bisa|atau|tidak|masalah|umum|dampaknya|langkah|berulang|mudah|diikuti|muncul|bertahap|utama|penekanan|angka|kunci|sebelum|sesudah|lengkap|tampilan|bagian|bawah|layar|penanda|durasi|menit|detik|kontras|tinggi|warna|merah|hijau|solusi|peringatan|hasil|nyata|penerapan|ajakan|aksi|penutup|komentar|bab|pola|transisi|antar|penonton|dipadukan|contoh)\b/gi;

/**
 * Daftar kata Bahasa Indonesia yang TIDAK BOLEH lolos ke URL prompt Pollinations / generator gambar AI.
 */
const INDONESIAN_LEAK_WORD_PATTERN =
  /\b(yang|dan|dengan|untuk|pada|dari|dalam|akan|bisa|atau|tidak|tak|bukan|jangan|harus|sudah|belum|sedang|telah|karena|sebab|kalau|kalo|jika|bila|tapi|tetapi|namun|cuma|hanya|sangat|sekali|banget|lebih|paling|biar|supaya|agar|saat|ketika|waktu|hari|minggu|bulan|tahun|selalu|sering|jarang|pernah|semua|setiap|banyak|sedikit|cepat|lambat|mudah|sulit|susah|penting|rahasia|fakta|kesalahan|masalah|solusi|hasil|langkah|cara|kenapa|mengapa|bagaimana|apa|siapa|dimana|kapan|berapa|ini|itu|adalah|ialah|yaitu|orang|kamu|anda|kita|kami|mereka|saya|aku|gue|gw|lu|lo|lengan|kecil|besar|otot|bisep|trisep|badan|tubuh|tangan|kaki|wajah|rambut|kulit|bahu|dada|perut|kurus|gemuk|kekar|kuat|lemah|berat|tinggi|makan|minum|tidur|kerja|uang|gaji|hidup|dunia|rumah|kamar|meja|kursi|buku|layar|gambar|topik|narasi|adegan|latihan|olahraga|sehat|bikin|buat|jadi|punya|pakai|coba|lihat|mulai|berhenti|ubah|ganti|naik|turun|masuk|keluar|jalan|pintas|ternyata|padahal|malah|justru|memang|sebenarnya|seringkali|biasanya|berikut|berikutnya|sebelum|sesudah|antara|tentang|terhadap|melalui|seperti|bagaikan|tanpa|hingga|sampai|oleh|sebagai|bagi|demi|sehingga|meskipun|walaupun|sementara|selama|setelah|sejak|sebelumnya)\b/gi;

/**
 * Memeriksa apakah teks prompt masih mengandung kata Bahasa Indonesia.
 */
export function containsIndonesianWords(text: string | undefined): boolean {
  if (!text) return false;
  INDONESIAN_LEAK_WORD_PATTERN.lastIndex = 0;
  return INDONESIAN_LEAK_WORD_PATTERN.test(text);
}

/**
 * Memastikan prompt yang dikirim ke Pollinations / AI Image Provider 100% bebas kata Bahasa Indonesia.
 * Kata Indonesia yang lolos akan dibersihkan; jika terlalu banyak yang hilang, otomatis disisipkan fallback adegan Inggris.
 */
export function ensureEnglishImagePrompt(
  prompt: string,
  fallbackConcreteScene = "a warm sunlit everyday workspace with tidy props and clear storytelling atmosphere",
): string {
  if (!containsIndonesianWords(prompt)) {
    return prompt;
  }
  const cleaned = prompt
    .replace(INDONESIAN_LEAK_WORD_PATTERN, " ")
    .replace(/\(\s*[,;:\-–—]*\s*\)/g, "")
    .replace(/\s*,\s*,+\s*/g, ", ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,;.:]+|[\s,;.:]+$/g, "")
    .trim();

  if (cleaned.length < 36 || containsIndonesianWords(cleaned)) {
    return fallbackConcreteScene;
  }
  return cleaned;
}

/**
 * Mendeteksi apakah visualCue masih didominasi Bahasa Indonesia / deskripsi UI abstrak
 * agar tidak bocor mentah ke generator gambar berbahasa Inggris (FLUX/SDXL/Gemini).
 */
export function isIndonesianOrAbstractVisualCue(text: string | undefined): boolean {
  const clean = (text ?? "").trim();
  if (clean.length < 4) return true;
  if (containsIndonesianWords(clean)) {
    return true;
  }
  const matches = clean.match(INDONESIAN_CUE_STOPWORDS);
  const words = clean.split(/\s+/).filter(Boolean);
  if (!matches || words.length === 0) return false;
  return matches.length >= 2 || matches.length / words.length >= 0.3;
}

export const AI_IMAGE_NEGATIVE_PROMPT = GLOBAL_NEGATIVE_PROMPT;

export function buildAiImageNegativePrompt(styleId?: AiImageStyleId): string {
  const parts: string[] = [AI_IMAGE_NEGATIVE_PROMPT];
  const is2DStyle = styleId !== "cinematic" && styleId !== "isometric_3d";
  if (is2DStyle) {
    parts.push("3d render, photorealistic, photo");
  }
  if (isBrightAiImageStyle(styleId)) {
    parts.push("dark gloomy fog, muddy dark shadows, horror dark moody, gloomy smog");
  }
  if (styleId === "anime_ghibli") {
    parts.push("flat vector, clipart, stock vector, corporate memphis, infographic, minimalist icon");
  } else if (styleId === "cartoon_2d") {
    parts.push("realistic photography, stock clipart, flat icon, corporate infographic");
  } else if (styleId === "watercolor_book") {
    parts.push("digital flat vector, glossy 3d, neon cyberpunk, stock clipart");
  } else if (styleId === "paper_cutout_craft") {
    parts.push("anime, flat digital vector without paper texture, oil painting");
  } else if (styleId === "editorial_kurzgesagt") {
    parts.push("anime, watercolor, rough pencil sketch, oil painting");
  } else if (styleId === "isometric_3d") {
    parts.push("2d flat sketch, stickman, flat clipart, watercolor");
  } else if (styleId === "noir_comic") {
    parts.push("bright pastel, kids cartoon, stock clipart");
  } else if (styleId === "cyberpunk_neon") {
    parts.push("vintage sepia, watercolor, stickman, flat clipart");
  }
  const isStickman =
    styleId === "stickman" ||
    styleId === "comic_opinion_2d" ||
    styleId === "stickman_moody_glow" ||
    styleId === "stickman_spotlight" ||
    styleId === "chalkboard_sketch";
  if (isStickman) {
    parts.push("anime, realistic human face, glossy 3d, messy overlapping lines, extra heads, floating detached limbs");
  }
  if (styleId === "pixel_art_cozy") {
    parts.push("blurry anti-aliasing, soft airbrush, bokeh blur, mixels, smudged pixels, smooth vector, oil painting");
  }
  return parts.join(", ");
}

/**
 * Membersihkan frasa pemicu multi-panel/komik grid/UI meta agar FLUX & model AI lain
 * selalu merender tepat 1 panel ilustrasi tunggal yang utuh.
 */
export function sanitizeSingleFrameVisualText(text: string | undefined): string {
  if (!text) {
    return "";
  }
  let cleaned = text;
  for (const pattern of MULTI_PANEL_NOISE_PATTERNS) {
    cleaned = cleaned.replace(pattern, " ");
  }
  return cleaned
    .replace(/\bpanels\b/gi, "scene")
    .replace(/\bpanel\b/gi, "scene")
    .replace(/\s*[,;—–-]\s*[,;—–-]+\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Mengekstrak konteks visual Bahasa Inggris yang konkret langsung dari judul topik video
 * sehingga setiap scene (termasuk scene bridging/transisi) tetap sinkron dengan topik utama.
 */
export function extractTopicVisualContext(topic?: string): string {
  const cleanTopic = sanitizeSingleFrameVisualText(topic);
  if (!cleanTopic) {
    return "";
  }
  const lower = cleanTopic.toLowerCase();
  const matched: string[] = [];

  for (const [pattern, visualDesc] of VISUAL_NARRATIVE_PATTERNS) {
    if (pattern.test(lower)) {
      matched.push(visualDesc);
      if (matched.length >= 2) {
        break;
      }
    }
  }

  if (matched.length === 0) {
    for (const [pattern, enTerm] of ID_EN_VISUAL_GLOSSARY) {
      if (pattern.test(lower) && !matched.includes(enTerm)) {
        matched.push(enTerm);
        if (matched.length >= 3) {
          break;
        }
      }
    }
  }

  return matched.join(", ");
}

function resolveTopicCharacterArchetype(fullContext: string): string {
  if (/(guru|s\.pd|pendidik|honorer|sekolah|mengajar)/.test(fullContext)) {
    return "Indonesian teacher wearing a brown batik shirt in a sunlit classroom";
  }
  if (/(investasi|saham|keuangan|finansial|gaji|utang|tabung|menabung|bisnis|umkm|ekonomi|cuan)/.test(fullContext)) {
    return "young Indonesian professional in smart-casual shirt managing personal finances and growth plans";
  }
  if (/(pejabat|polisi|hoegeng|menteri|presiden|korupsi|dpr|hukum|pengadilan)/.test(fullContext)) {
    return "principled Indonesian official in classic dark formal attire inside a grand wood-paneled hall";
  }
  if (/(sarjana|mahasiswa|kampus|skripsi|kuliah|ijazah|belajar|ujian)/.test(fullContext)) {
    return "young Indonesian university student in casual collared shirt at a cozy study desk";
  }
  if (/(masak|dapur|koki|chef|kuliner|makanan|kopi|kafe)/.test(fullContext)) {
    return "warm Indonesian home cook or barista in a sunlit cozy kitchen";
  }
  if (/(lengan|otot|bisep|bicep|trisep|tricep|dumbbell|dumbel|barbel|gym|fitness|fitnes|workout|push\s*up|pull\s*up|bulking|kekar|kurus)/.test(fullContext)) {
    return "energetic young Indonesian fitness enthusiast in athletic training attire inside a sunlit gym";
  }
  if (/(sehat|olahraga|lari|dokter|gizi|tubuh|jantung)/.test(fullContext)) {
    return "energetic young Indonesian adult in activewear enjoying a healthy morning routine";
  }
  if (/(sejarah|kerajaan|nusantara|kolonial|perang|kemerdekaan|zaman dulu|biografi)/.test(fullContext)) {
    return "authentic Indonesian historical figure in traditional Nusantara attire";
  }
  if (/(horor|misteri|hantu|seram|mencekam|lorong)/.test(fullContext)) {
    return "lone Indonesian observer holding a warm flashlight in a shadowy quiet setting";
  }
  if (/(kantor|pekerja|kerja|karir|produktivitas|coding|koding|ai|teknologi|laptop|kreator)/.test(fullContext)) {
    return "focused young Indonesian creator in casual modern shirt at a tidy workspace";
  }
  if (/(alam|hutan|gunung|laut|pantai|desa|sawah|lingkungan)/.test(fullContext)) {
    return "young Indonesian traveler admiring a scenic tropical landscape";
  }
  if (/(keluarga|orang tua|ibu|ayah|pasangan|teman|hubungan)/.test(fullContext)) {
    return "warm Indonesian family members or close friends sharing a meaningful moment";
  }
  return "relatable young Indonesian protagonist in modern everyday attire";
}

function resolveSceneMomentVisualCue(
  scene: Pick<ScriptScene, "sceneNumber" | "label" | "narration" | "visualCue"> & {
    onScreenText?: string;
  },
): string {
  const combined = `${scene.label} ${scene.onScreenText ?? ""} ${scene.narration}`.toLowerCase();
  if (/(masalah|hambatan|jebakan|kesalahan|gagal|bahaya|risiko|menanti|peringatan|rugi|terhambat|kacau)/.test(combined)) {
    return "tense dramatic moment showing a concrete obstacle or critical mistake unfolding";
  }
  if (/(bridging|bab|selanjutnya|berikutnya|transisi|tahap|pilar|langkah|strategi|cara|tips|solusi|praktik)/.test(combined)) {
    return "focused purposeful moment demonstrating a clear practical action step";
  }
  if (/(studi kasus|bukti|hasil|berhasil|sukses|perubahan|payoff|terbukti|keuntungan|ringkasan)/.test(combined)) {
    return "uplifting breakthrough moment showing tangible positive progress and clarity";
  }
  if (/(hook|pembuka|kenapa|mengapa|rahasia|fakta|ternyata|pernah)/.test(combined)) {
    return "captivating opening storytelling moment sparking curiosity immediately";
  }
  if (/(cta|penutup|komentar|simpan|kesimpulan|mulai hari ini)/.test(combined)) {
    return "inspiring closing moment looking optimistically toward a bright horizon";
  }
  return "";
}

export type AiImageDensityMode = "standard" | "dynamic" | "dense";

export interface AiImageDensityOption {
  id: AiImageDensityMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const AI_IMAGE_DENSITY_OPTIONS: readonly AiImageDensityOption[] = [
  {
    id: "standard",
    label: "Standar (1 Panel / Scene · Hemat Kuota)",
    shortLabel: "1x Standar",
    description: "1 gambar AI tajam per scene — paling aman dari rate-limit kuota harian.",
  },
  {
    id: "dynamic",
    label: "Dinamis · 2x Panel",
    shortLabel: "2x Dinamis",
    description:
      "Memecah narasi menjadi 2–3 panel relevan topik per scene (ganti gambar tiap ~5–7 detik).",
  },
  {
    id: "dense",
    label: "Super Padat · 3x Panel (Cut Cepat)",
    shortLabel: "3x Padat",
    description:
      "Menghasilkan 2–4 panel relevan topik per scene dengan pergantian cepat tiap ~3–5 detik.",
  },
] as const;

export const DEFAULT_AI_IMAGE_DENSITY: AiImageDensityMode = "standard";

const BEAT_SHOT_PROGRESSION: readonly string[] = [
  "wide establishing shot introducing one unified scene and atmospheric setting",
  "medium wide shot focusing on a single focal subject reacting to this narrative moment",
  "focused medium shot highlighting a single symbolic object or visual metaphor",
  "atmospheric over-the-shoulder medium shot moving the story smoothly forward",
] as const;

export function resolveTargetBeatsForScene(
  scene: Pick<ScriptScene, "durationSeconds" | "narration">,
  density: AiImageDensityMode = "dynamic",
): number {
  if (density === "standard") {
    return 1;
  }
  const duration = Math.max(1, Math.round(scene.durationSeconds || 5));
  const wordCount = scene.narration.trim().split(/\s+/).filter(Boolean).length;

  if (density === "dense") {
    if (duration <= 5 && wordCount <= 12) return 2;
    if (duration <= 12) return 3;
    return 4;
  }

  // density === "dynamic"
  if (duration <= 5 && wordCount <= 11) return 1;
  if (duration <= 14) return 2;
  return 3;
}

export function countPlannedAiPanels(
  scenes: readonly Pick<ScriptScene, "durationSeconds" | "narration">[],
  density: AiImageDensityMode = "dynamic",
): number {
  return scenes.reduce(
    (sum, scene) => sum + resolveTargetBeatsForScene(scene, density),
    0,
  );
}

/**
 * Memecah narasi Bahasa Indonesia menjadi N potongan bermakna (mengikuti batas kalimat,
 * koma, atau kata hubung kontras) agar setiap panel gambar AI menggambarkan kalimat spesifiknya.
 */
export function splitNarrationIntoVisualBeats(
  narration: string,
  targetCount: number,
): string[] {
  const clean = narration.replace(/\s+/g, " ").trim();
  const count = Math.max(1, Math.min(4, Math.round(targetCount)));
  if (!clean || count === 1) {
    return [clean];
  }

  // 1) Coba pecah berdasarkan akhir kalimat (. ! ? ;)
  const sentenceParts = clean
    .split(/(?<=[.!?;])\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  if (sentenceParts.length >= count) {
    const grouped: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const start = Math.floor((i * sentenceParts.length) / count);
      const end = Math.floor(((i + 1) * sentenceParts.length) / count);
      grouped.push(sentenceParts.slice(start, Math.max(start + 1, end)).join(" "));
    }
    return grouped;
  }

  // 2) Coba pecah berdasarkan koma / kata hubung kontras Indonesia
  const clauseParts = clean
    .split(/(?:,\s+|\s+(?=(?:tapi|namun|padahal|karena|sehingga|akibatnya|lalu|kemudian|bahkan|sedangkan|sementara|makanya)\b))/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  if (clauseParts.length >= count) {
    const grouped: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const start = Math.floor((i * clauseParts.length) / count);
      const end = Math.floor(((i + 1) * clauseParts.length) / count);
      grouped.push(clauseParts.slice(start, Math.max(start + 1, end)).join(", "));
    }
    return grouped;
  }

  // 3) Fallback proporsional berbasis jumlah kata
  const words = clean.split(" ");
  if (words.length < count * 2) {
    return Array.from({ length: count }, () => clean);
  }
  const chunks: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const start = Math.floor((i * words.length) / count);
    const end = Math.floor(((i + 1) * words.length) / count);
    chunks.push(words.slice(start, Math.max(start + 1, end)).join(" "));
  }
  return chunks;
}

export interface SceneVisualBeatSpec {
  sceneNumber: number;
  beatIndex: number;
  beatCount: number;
  beatNarration: string;
  beatVisualCue: string;
  shotDirective: string;
}

export function buildSceneVisualBeats(
  scene: Pick<
    ScriptScene,
    "sceneNumber" | "label" | "durationSeconds" | "narration" | "onScreenText" | "visualCue" | "voiceEmotion"
  >,
  options: {
    topic?: string;
    density?: AiImageDensityMode;
    targetCount?: number;
  } = {},
): SceneVisualBeatSpec[] {
  const targetCount = Math.max(
    1,
    Math.min(
      4,
      options.targetCount ??
        resolveTargetBeatsForScene(scene, options.density ?? "dynamic"),
    ),
  );
  const beatNarrations = splitNarrationIntoVisualBeats(
    scene.narration,
    targetCount,
  );
  const baseCue = compactPromptSegment(scene.visualCue, 130);

  return beatNarrations.map((beatNarration, beatIndex) => {
    const matchedForBeat: string[] = [];
    const lowerBeat = beatNarration.toLowerCase();
    for (const [pattern, visualDesc] of VISUAL_NARRATIVE_PATTERNS) {
      if (pattern.test(lowerBeat)) {
        matchedForBeat.push(visualDesc);
        if (matchedForBeat.length >= 2) break;
      }
    }
    const shotDirective =
      BEAT_SHOT_PROGRESSION[
        (beatIndex + Math.max(0, scene.sceneNumber - 1)) %
          BEAT_SHOT_PROGRESSION.length
      ];
    const beatVisualCue = (() => {
      const cleanBaseCue =
        baseCue && !isIndonesianOrAbstractVisualCue(baseCue) ? baseCue : "";
      if (beatIndex === 0) {
        return cleanBaseCue || matchedForBeat.join(", ") || extractTopicVisualContext(options.topic) || "expressive storytelling moment";
      }
      if (matchedForBeat.length > 0) {
        return matchedForBeat.join(", paired with ");
      }
      const glossaryForBeat: string[] = [];
      for (const [pattern, enTerm] of ID_EN_VISUAL_GLOSSARY) {
        if (pattern.test(lowerBeat) && !glossaryForBeat.includes(enTerm)) {
          glossaryForBeat.push(enTerm);
          if (glossaryForBeat.length >= 2) break;
        }
      }
      if (glossaryForBeat.length > 0) {
        return glossaryForBeat.join(" and ");
      }
      const topicEn = extractTopicVisualContext(options.topic);
      if (cleanBaseCue) {
        return `${cleanBaseCue}, continuing the story beat with clear expressive detail`;
      }
      return topicEn || "expressive character reacting clearly to the unfolding topic moment";
    })();

    return {
      sceneNumber: scene.sceneNumber,
      beatIndex,
      beatCount: beatNarrations.length,
      beatNarration,
      beatVisualCue,
      shotDirective,
    };
  });
}

const EMOTION_VISUAL_MOOD_MAP: Record<string, string> = {
  curious: "inquisitive wide-eyed expression, dramatic spotlight on central clue, intriguing atmosphere",
  empathetic: "somber moody overcast lighting, emotional slumped posture, deep blue-grey shadows with warm rim light",
  authoritative: "bold dramatic low-angle perspective, strong high-contrast shadows, assertive commanding composition",
  enthusiastic: "dynamic energetic diagonal framing, bright warm golden key light, uplifting expressive posture",
  conversational: "natural eye-level medium shot, warm balanced editorial lighting, clear readable storytelling",
};

const PANEL_SHOT_CYCLE: readonly string[] = [
  "wide establishing editorial shot showing one unified atmospheric environment",
  "medium storytelling shot focusing on a single main subject and key prop",
  "focused medium shot highlighting one core symbolic object",
  "balanced single-scene depth composition with one clear foreground subject and calm background",
  "over-the-shoulder medium perspective drawing the viewer into the scene",
  "wide atmospheric low-angle shot with strong cinematic depth",
] as const;

/**
 * Menyusun 1 Visual Bible terkunci untuk seluruh video agar Scene 1..N
 * memakai garis tinta, palet warna, pencahayaan, dan tokoh utama yang SERAGAM
 * tanpa kata pemicu multi-panel/komik grid.
 */
export function buildProjectVisualBible(input: {
  topic?: string;
  styleId?: AiImageStyleId;
  scenes?: readonly Pick<ScriptScene, "narration" | "visualCue" | "label">[];
}): ProjectVisualBible {
  if (isCustomAiImageStyleId(input.styleId)) {
    const customStyle = getCustomAiImageStyleById(input.styleId);
    if (customStyle) {
      return {
        styleLock: `${sanitizeSingleFrameVisualText(customStyle.promptDirective)}, consistent single-scene rendering style, brushwork, and line weight`,
        protagonistAnchor: sanitizeSingleFrameVisualText(customStyle.protagonistAnchor),
        colorPaletteLock: sanitizeSingleFrameVisualText(customStyle.colorPaletteLock),
      };
    }
  }

  const style = getAiImageStylePreset(input.styleId);
  const fullContext = [
    input.topic ?? "",
    ...(input.scenes ?? []).map((s) => `${s.label} ${s.narration} ${s.visualCue}`),
  ]
    .join(" ")
    .toLowerCase();

  const topicArchetype = resolveTopicCharacterArchetype(fullContext);

  let protagonistAnchor = `single cohesive visual subject: ${topicArchetype} with natural expressive posture`;
  if (style.id === "comic_opinion_2d") {
    protagonistAnchor =
      "minimalist 2D stickman-hoodie character: big pure-white blank circular head (no hair, no nose) with simple black dot eyes, subtle curved eyebrows, minimal line mouth, wearing a relaxed muted grey pullover hoodie with thin black stick-figure legs";
  } else if (style.id === "stickman_moody_glow") {
    protagonistAnchor =
      "minimalist 2D stickman character: round cream-shaded blank head with simple expressive eyebrows and dot eyes, slim dark-outlined stick figure illuminated softly by a warm glowing amber lightbulb on the floor in a dark smoky charcoal room";
  } else if (style.id === "stickman_spotlight") {
    protagonistAnchor =
      "minimalist 2D dark-editorial stickman: clean matte cream circular head with dot eyes and bold black outline, slim solid charcoal-black stick figure seated under a sharp conical warm beige overhead spotlight beam with faint silhouetted figures in the distance";
  } else if (style.id === "stickman") {
    protagonistAnchor =
      "expressive minimalist hand-drawn black-ink stickman character with clear emotional posture and simple topic-relevant props on clean off-white paper";
  } else if (style.id === "chalkboard_sketch") {
    protagonistAnchor =
      "expressive white-chalk stick figure and clean topic-relevant chalk props drawn on a dusty dark green classroom chalkboard with subtle yellow chalk highlights";
  } else if (style.id === "pixel_art_cozy") {
    protagonistAnchor = `crisp 16-bit pixel art character (${topicArchetype}) with expressive pixel eyes and cozy blue pullover hoodie, rendered with razor-sharp pixel clusters`;
  } else if (style.id === "anime_ghibli") {
    protagonistAnchor = `warm Studio Ghibli 2D anime character (${topicArchetype}) with expressive eyes, natural windswept dark hair, and gentle hand-painted cel shading`;
  } else if (style.id === "cartoon_2d") {
    protagonistAnchor = `friendly 2D storybook cartoon character (${topicArchetype}) with expressive face, clean rounded outlines, and warm cel-shaded colors`;
  } else if (style.id === "isometric_3d") {
    protagonistAnchor = `cute stylized 3D clay miniature character (${topicArchetype}) with smooth matte clay textures and expressive eyes on a miniature isometric diorama`;
  } else if (style.id === "noir_comic") {
    protagonistAnchor = `dramatic noir 2D observer (${topicArchetype}) with stark chiaroscuro ink shadows and sharp crimson-amber rim lighting`;
  } else if (style.id === "watercolor_book") {
    protagonistAnchor = `gentle illustrated watercolor storybook character (${topicArchetype}) with fine ink contour lines and soft translucent pastel washes`;
  } else if (style.id === "paper_cutout_craft") {
    protagonistAnchor = `handcrafted layered paper-cutout character (${topicArchetype}) made of colored matte cardstock with crisp cut edges and soft drop shadow`;
  } else if (style.id === "cyberpunk_neon") {
    protagonistAnchor = `stylized futuristic cyberpunk character (${topicArchetype}) in sleek dark techwear with glowing cyan-magenta rim lighting`;
  } else if (style.id === "editorial_kurzgesagt") {
    protagonistAnchor = `clean flat-vector geometric character and symbolic props representing ${topicArchetype} in crisp Kurzgesagt educational style`;
  } else if (style.id === "cinematic") {
    protagonistAnchor = `photorealistic cinematic subject (${topicArchetype}) captured on 35mm film lens with natural human expression`;
  }

  let colorPaletteLock =
    "unified matte warm-amber, deep slate-blue, and muted cream color palette";
  if (style.id === "comic_opinion_2d") {
    colorPaletteLock =
      "cozy muted pastel palette: warm cream-beige walls (#E8DFC8), soft taupe wood (#A68C72), muted dusty slate-blue (#708FAD), grey hoodie (#9CA3AF), warm beige lamp glow (#E6C387), crisp uniform hand-drawn black ink outlines, flat soft cel-shading";
  } else if (style.id === "stickman_moody_glow") {
    colorPaletteLock =
      "moody dark smoky charcoal palette: deep dusty charcoal (#14191F), smoky dark slate (#222A33), warm glowing amber-gold lightbulb light (#F5B863), soft warm cream-brown rim highlights (#C9A87C), subtle grainy chalk shading";
  } else if (style.id === "stickman_spotlight") {
    colorPaletteLock =
      "dark-editorial spotlight palette: muted dark blue-slate background (#1E2D3B), silhouette slate (#15202B), sharp warm beige-cream conical spotlight (#C7C0A8), cream stickman head (#ECE3C8), solid charcoal ink lines (#18212A)";
  } else if (style.id === "pixel_art_cozy") {
    colorPaletteLock =
      "ultra-sharp 16-bit retro pixel art palette: deep night navy (#1E294A), warm oak wood (#9B6743), cozy cobalt-blue (#3B82C4), soft cream highlight (#E2E8F0), warm amber lamp accents (#E5A95C), razor-sharp crisp pixel clusters, zero blur";
  } else if (style.id === "stickman") {
    colorPaletteLock =
      "warm off-white sketchbook paper background, uniform bold black ink strokes, and subtle yellow-cyan highlighter accents";
  } else if (style.id === "editorial_kurzgesagt") {
    colorPaletteLock =
      "deep navy slate background with clean geometric flat-vector cyan, violet, and warm amber accents";
  } else if (style.id === "cartoon_2d") {
    colorPaletteLock =
      "warm storybook cel-shaded palette with soft rounded ink outlines and cheerful pastel-warm lighting";
  } else if (style.id === "cinematic") {
    colorPaletteLock =
      "cinematic teal-and-amber film color grading, consistent 35mm lens depth of field, and atmospheric volumetric lighting";
  } else if (style.id === "anime_ghibli") {
    colorPaletteLock =
      "Studio Ghibli golden-hour palette: warm cerulean sky (#7CC3E8), sunlit cream clouds (#FFF6DF), lush sage-emerald tones (#5EA36B), and warm golden amber rim light (#F5B863)";
  } else if (style.id === "isometric_3d") {
    colorPaletteLock =
      "soft pastel 3D clay studio palette: clean warm off-white cyclorama (#F4F1EA), mint teal (#6FD4C1), coral peach (#F59684), soft lavender (#A79BF2), and plush ambient occlusion shadows";
  } else if (style.id === "noir_comic") {
    colorPaletteLock =
      "high-contrast noir palette: deep ink charcoal (#0D1117), cold midnight slate (#1E293B), stark chalk white highlights (#F8FAFC), and selective crimson-amber rim accents (#E11D48 / #F59E0B)";
  } else if (style.id === "watercolor_book") {
    colorPaletteLock =
      "warm storybook watercolor palette: cold-press cream paper (#FDF8EF), soft sage green (#8BB08F), muted terracotta (#D98A6C), dusty sky blue (#8FB2CC), and delicate sepia-ink outlines";
  } else if (style.id === "chalkboard_sketch") {
    colorPaletteLock =
      "classroom chalkboard palette: dusty dark slate-green board (#182924), powdery chalk white (#F4F1E8), warm chalk yellow accents (#FACC15), and muted chalk coral (#FCA5A5)";
  } else if (style.id === "paper_cutout_craft") {
    colorPaletteLock =
      "tactile layered paper-craft palette: warm textured kraft cream (#E9DEC9), terracotta coral (#D97757), deep editorial navy (#2B4C7E), and mustard ochre (#E5B84B) with realistic paper drop shadows";
  } else if (style.id === "cyberpunk_neon") {
    colorPaletteLock =
      "neon cyberpunk palette: deep midnight indigo (#0B0F29), electric cyan glow (#06B6D4), vibrant neon magenta (#EC4899), and sleek dark chrome reflections";
  }

  return {
    styleLock: `${style.promptDirective}, cohesive single-frame rendering style, consistent brushwork and line weight`,
    protagonistAnchor,
    colorPaletteLock,
  };
}

/**
 * Menerjemahkan topik utama + narasi Bahasa Indonesia & visualCue menjadi deskripsi adegan visual konkret
 * Bahasa Inggris yang langsung dipahami model FLUX / Pollinations / Gemini Image dan sinkron 100% dengan topik.
 */
export function extractNarrativeVisualDirectives(
  scene: Pick<ScriptScene, "sceneNumber" | "label" | "narration" | "visualCue" | "voiceEmotion"> & {
    onScreenText?: string;
  },
  topic?: string,
): { concreteScene: string; moodLighting: string; shotType: string } {
  const sanitizedCue = sanitizeSingleFrameVisualText(scene.visualCue);
  const cueIsCleanEnglish =
    sanitizedCue.length >= 4 && !isIndonesianOrAbstractVisualCue(sanitizedCue);
  const sceneCombined = `${scene.label} ${scene.onScreenText ?? ""} ${scene.narration} ${sanitizedCue}`.toLowerCase();
  const topicVisualContext = extractTopicVisualContext(topic);
  const matchedSceneVisuals: string[] = [];

  for (const [pattern, visualDesc] of VISUAL_NARRATIVE_PATTERNS) {
    if (pattern.test(sceneCombined)) {
      matchedSceneVisuals.push(visualDesc);
      // Maksimal 1 fokus utama per scene agar AI tidak bingung menggabungkan 2 adegan berbeda
      break;
    }
  }

  // Terjemahkan kata benda kunci Bahasa Indonesia di narasi scene jika pola utama belum menangkapnya
  if (matchedSceneVisuals.length === 0) {
    for (const [pattern, enTerm] of ID_EN_VISUAL_GLOSSARY) {
      if (pattern.test(sceneCombined) && !matchedSceneVisuals.includes(enTerm)) {
        matchedSceneVisuals.push(enTerm);
        break;
      }
    }
  }

  const cue = cueIsCleanEnglish ? compactPromptSegment(sanitizedCue, 140) : "";
  const momentCue = resolveSceneMomentVisualCue(scene);
  const concreteParts: string[] = [];

  if (cue) {
    concreteParts.push(cue);
  }
  if (matchedSceneVisuals.length > 0) {
    // Hindari bentrok 2 lokasi berbeda: jika cue bahasa Inggris sudah detail, ambil 1 visual narasi paling cocok saja
    const primaryMatch = cue ? matchedSceneVisuals.slice(0, 1) : matchedSceneVisuals;
    const filteredMatch = primaryMatch.filter(
      (desc) => !cue || !cue.toLowerCase().includes(desc.slice(0, 22).toLowerCase()),
    );
    if (filteredMatch.length > 0) {
      concreteParts.push(filteredMatch.join(", combined with "));
    }
  }
  if (
    topicVisualContext &&
    !concreteParts.some((part) =>
      part.toLowerCase().includes(topicVisualContext.slice(0, 24).toLowerCase()),
    )
  ) {
    concreteParts.push(`grounded in the visual world of ${topicVisualContext}`);
  }
  if (momentCue && concreteParts.length <= 2) {
    concreteParts.push(momentCue);
  }
  if (concreteParts.length === 0) {
    const cleanTopicEn = compactPromptSegment(sanitizeSingleFrameVisualText(topic), 80);
    if (cleanTopicEn && !containsIndonesianWords(cleanTopicEn)) {
      concreteParts.push(`expressive visual storytelling scene depicting ${cleanTopicEn}`);
    } else {
      concreteParts.push(
        "a tidy sunlit indoor room with a focused everyday prop on a wooden table, warm natural window light, expressive storytelling atmosphere",
      );
    }
  }

  const moodLighting =
    (scene.voiceEmotion && EMOTION_VISUAL_MOOD_MAP[scene.voiceEmotion]) ||
    EMOTION_VISUAL_MOOD_MAP.conversational;

  const shotIdx = Math.max(0, scene.sceneNumber - 1) % PANEL_SHOT_CYCLE.length;
  const shotType = PANEL_SHOT_CYCLE[shotIdx];

  return {
    concreteScene: concreteParts.join(" — "),
    moodLighting,
    shotType,
  };
}

const PHOTO_CONFLICT_PATTERN =
  /\b(?:photorealistic|photo-realistic|hyperrealistic|realistic\s+photo(?:graph)?|photograph(?:y)?|35mm\s+film(?:\s+still)?|film\s+still|dslr|live\s+action|cinematic\s+photo(?:graphy)?|cinematic\s+atmosphere|cinematic|editorial\s+shot|depth\s+of\s+field|bokeh\s+blur)\b/gi;

const DARK_MOOD_CONFLICT_PATTERN =
  /\b(?:dim\s+moody\s+evening\s+lighting|moody\s+deep\s+indigo\s+evening\s+lighting|moody\s+night\s+studio|dark\s+smoky\s+charcoal|somber\s+moody\s+overcast\s+lighting|deep\s+nocturnal\s+shadows|tense\s+moody\s+nocturnal\s+lighting|gloomy|dimly\s+lit|shadowy\s+quiet)\b/gi;

function cleanPromptClause(text: string, maxChars: number): string {
  let clean = text
    .replace(/\(\s*#[0-9a-fA-F]{6}(?:\s*\/\s*#[0-9a-fA-F]{6})*\s*\)/g, "")
    .replace(/#[0-9a-fA-F]{6}\b/g, "")
    .replace(/\s*—\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();

  if (clean.length > maxChars) {
    const sliced = clean.slice(0, maxChars);
    const lastComma = sliced.lastIndexOf(", ");
    if (lastComma >= Math.floor(maxChars * 0.55)) {
      clean = sliced.slice(0, lastComma);
    } else {
      clean = sliced.replace(/\s+\S*$/, "");
    }
  }

  // Hapus tanda kurung tidak berpasangan (di FLUX/SDXL tanda `(` tak tertutup merusak bobot perhatian seluruh prompt!)
  let balance = 0;
  let balanced = "";
  for (const ch of clean) {
    if (ch === "(") {
      balance += 1;
      balanced += ch;
    } else if (ch === ")") {
      if (balance > 0) {
        balance -= 1;
        balanced += ch;
      }
    } else {
      balanced += ch;
    }
  }
  if (balance > 0) {
    // Buang fragmen dalam `(` yang terpotong agar kalimat tetap utuh & gramatikal
    const lastOpen = balanced.lastIndexOf("(");
    if (lastOpen > 12) {
      balanced = balanced.slice(0, lastOpen);
    } else {
      balanced = balanced.replace(/[()]/g, "");
    }
  }

  // Bersihkan kata sambung/preposisi menggantung di ujung clause
  return balanced
    .replace(/\b(?:in|on|of|with|and|or|to|for|at|by|from|the|a|an)\s*$/i, "")
    .replace(/[\s,;:\-–—]+$/g, "")
    .trim();
}

function stripConflictingStyleWords(
  text: string,
  styleId: AiImageStyleId,
): string {
  let clean = text.replace(/\(\s*#[0-9a-fA-F]{6}(?:\s*\/\s*#[0-9a-fA-F]{6})*\s*\)/g, "");
  clean = clean.replace(/#[0-9a-fA-F]{6}\b/g, "");
  const isPhotoStyle = styleId === "cinematic";
  if (!isPhotoStyle) {
    clean = clean.replace(PHOTO_CONFLICT_PATTERN, "illustrated");
  }
  if (isBrightAiImageStyle(styleId)) {
    clean = clean.replace(DARK_MOOD_CONFLICT_PATTERN, "warm sunlit lighting");
  }
  return clean
    .replace(/\s*,\s*,+\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

function getClosingStyleReinforcement(styleId: AiImageStyleId): string {
  if (styleId === "cinematic") {
    return "cinematic 35mm film still";
  }
  if (styleId === "anime_ghibli") {
    return "2D hand-drawn Studio Ghibli anime cel-shaded illustration, not a photograph";
  }
  if (
    styleId === "comic_opinion_2d" ||
    styleId === "stickman_moody_glow" ||
    styleId === "stickman_spotlight" ||
    styleId === "stickman"
  ) {
    return "flat 2D minimalist black-ink stickman explainer illustration, not realistic, not a photograph";
  }
  if (styleId === "chalkboard_sketch") {
    return "hand-drawn white chalk illustration on dark green chalkboard, not a photograph";
  }
  if (styleId === "pixel_art_cozy") {
    return "crisp 16-bit retro pixel art sprite illustration, hard pixel edges, not photorealistic";
  }
  if (styleId === "cartoon_2d") {
    return "vibrant flat 2D cartoon animation illustration, cel-shaded, not photorealistic";
  }
  if (styleId === "watercolor_book") {
    return "soft hand-painted watercolor book illustration on cream paper, not a photograph";
  }
  if (styleId === "paper_cutout_craft") {
    return "handcrafted layered paper-cutout diorama illustration, not a photograph";
  }
  if (styleId === "editorial_kurzgesagt") {
    return "clean flat vector geometric Kurzgesagt illustration, not photorealistic";
  }
  if (styleId === "isometric_3d") {
    return "cute stylized 3D clay isometric miniature diorama render";
  }
  if (styleId === "noir_comic") {
    return "high-contrast 2D noir dramatic ink illustration, not a photograph";
  }
  if (styleId === "cyberpunk_neon") {
    return "stylized 2D anime cyberpunk neon illustration, not a photograph";
  }
  return "stylized 2D illustration strictly matching the specified art style, not photorealistic";
}

export function buildAiImagePrompt(input: {
  scene: Pick<
    ScriptScene,
    "sceneNumber" | "label" | "narration" | "visualCue" | "voiceEmotion"
  > & { onScreenText?: string; visualConcept?: string; imagePrompt?: string };
  topic?: string;
  styleId?: AiImageStyleId;
  aspectRatio?: VideoAspectRatio;
  visualBible?: ProjectVisualBible;
  previousVisualCue?: string;
  totalScenes?: number;
  beatIndex?: number;
  beatCount?: number;
  shotDirectiveOverride?: string;
}): string {
  const style = getAiImageStylePreset(input.styleId);
  const aspectRatio: VideoAspectRatio =
    input.aspectRatio === "16:9" ? "16:9" : "9:16";
  const dims = resolveAiImageDimensions(aspectRatio);
  const framing =
    aspectRatio === "16:9"
      ? `16:9 widescreen (${dims.width}x${dims.height})`
      : `9:16 vertical portrait (${dims.width}x${dims.height})`;

  const bible =
    input.visualBible ??
    buildProjectVisualBible({
      topic: input.topic,
      styleId: style.id,
      scenes: [input.scene],
    });
  const narrativeVisual = extractNarrativeVisualDirectives(input.scene, input.topic);

  // Prioritaskan scene.imagePrompt dari LLM Scene Director jika sudah bersih Bahasa Inggris; jika tidak, pakai terjemahan konkret
  const directedEn = input.scene.imagePrompt?.trim();
  const hasCleanDirectedEn =
    Boolean(directedEn && directedEn.length >= 24 && !containsIndonesianWords(directedEn));
  const rawConcreteAction = hasCleanDirectedEn
    ? directedEn!
    : narrativeVisual.concreteScene;
  const styleCleanedAction = stripConflictingStyleWords(
    sanitizeSingleFrameVisualText(rawConcreteAction),
    style.id,
  );
  const concreteAction = ensureEnglishImagePrompt(
    compactPromptSegment(styleCleanedAction, 155),
    "a warm sunlit room with a clear central storytelling object on a wooden table",
  );

  // Gunakan shot ringkas agar tidak memakan jendela 77 token CLIP & tidak memicu gaya foto dokumenter
  const rawShot = input.shotDirectiveOverride?.trim() || narrativeVisual.shotType;
  const compactShot = /\bover-the-shoulder\b/i.test(rawShot)
    ? "over-the-shoulder shot"
    : /\bwide\b/i.test(rawShot)
      ? "wide shot"
      : "medium shot";

  // Letakkan gaya pilihan user di BAGIAN PALING AWAL prompt (token 1..30) tanpa terpotong di tengah kalimat / kurung terbuka!
  const leadingStyle = cleanPromptClause(
    stripConflictingStyleWords(sanitizeSingleFrameVisualText(style.promptDirective), style.id),
    190,
  );
  const compactProtagonist = cleanPromptClause(
    stripConflictingStyleWords(
      sanitizeSingleFrameVisualText(bible.protagonistAnchor)
        .replace(/\(\s*no\s+([^)]+)\)/gi, "with no $1")
        .replace(/\(([^)]+)\)/g, "depicting $1"),
      style.id,
    ),
    120,
  );
  const cleanConcreteAction = cleanPromptClause(concreteAction, 145);
  const compactPalette = cleanPromptClause(
    stripConflictingStyleWords(sanitizeSingleFrameVisualText(bible.colorPaletteLock), style.id),
    82,
  );
  const closingStyleLock = getClosingStyleReinforcement(style.id);

  // Urutan wajib utuh, gramatikal, bebas tanda kurung rusak (muat penuh di Pollinations / FLUX / SDXL):
  // [Selected Style] + [Shot + Framing] + [Protagonist + Concrete Scene] + [Palette] + [Safe Zone] + [Closing Style Lock + No Text]
  const rawAssembled = [
    `${leadingStyle},`,
    `${compactShot} in ${framing},`,
    `${compactProtagonist}, ${cleanConcreteAction},`,
    `${compactPalette},`,
    "off-center composition with clean bottom-right corner,",
    `${closingStyleLock}, clean single full-bleed standalone composition, no multi-panel layout, no comic grid, no split screen, no text, no watermark`,
  ]
    .filter(Boolean)
    .join(" ");

  const sanitized = sanitizeImagePrompt(rawAssembled, {
    appendStyleSuffix: false,
    ensureSafeZone: false,
    maxBodyChars: 900,
  });

  const finalPrompt = ensureEnglishImagePrompt(
    sanitized,
    `${leadingStyle}, ${compactProtagonist}, ${cleanConcreteAction}, ${closingStyleLock}, clean single full-bleed standalone composition, no multi-panel layout, no comic grid, no split screen, no text, no watermark`,
  );
  return /\bno\s+text\b/i.test(finalPrompt)
    ? finalPrompt
    : `${finalPrompt}, clean single full-bleed standalone composition, no multi-panel layout, no comic grid, no split screen, no text, no watermark`;
}

export function buildPollinationsImageUrl(
  prompt: string,
  options: {
    width: number;
    height: number;
    seed: number;
    model?: string;
    nologo?: boolean;
    negativePrompt?: string;
  },
): string {
  // Jangan tempel GLOBAL_STYLE_SUFFIX hardcoded (manhwa/dark moody); jaga urutan [Selected Style] di awal!
  const englishOnly = ensureEnglishImagePrompt(
    prompt.trim() || "minimalist visual scene, clean composition, no text",
    "warm sunlit visual storytelling scene, clean composition, no text, no watermark",
  );
  let sanitized = sanitizeImagePrompt(englishOnly, {
    appendStyleSuffix: false,
    ensureSafeZone: false,
    maxBodyChars: 880,
  });
  if (!/\bno\s+text\b/i.test(sanitized)) {
    sanitized = `${sanitized}, clean composition, no text, no watermark`;
  }
  const encodedPrompt = encodeURIComponent(sanitized);
  const params = new URLSearchParams({
    width: String(options.width),
    height: String(options.height),
    seed: String(options.seed),
    nologo: options.nologo === false ? "false" : "true",
    enhance: "false",
    model: options.model?.trim() || DEFAULT_POLLINATIONS_MODEL,
    negative_prompt: (options.negativePrompt || GLOBAL_NEGATIVE_PROMPT).trim(),
  });
  return `${POLLINATIONS_IMAGE_BASE_URL}/${encodedPrompt}?${params.toString()}`;
}

export class AiImageClientError extends Error {
  readonly taskError: TaskError;

  constructor(taskError: TaskError) {
    super(taskError.message);
    this.name = "AiImageClientError";
    this.taskError = taskError;
  }
}

const SENSITIVE_KEY_PATTERN =
  /\b(AIza[0-9A-Za-z_-]{10,}|(?:sk|pk|hf)[-_][a-zA-Z0-9_-]{8,}|Bearer\s+[a-zA-Z0-9._-]+)\b/g;

function sanitizeErrorText(text: string, apiKey?: string): string {
  let clean = text.replace(SENSITIVE_KEY_PATTERN, "[REDACTED]");
  if (apiKey && apiKey.length >= 6) {
    clean = clean.split(apiKey).join("[REDACTED]");
  }
  return clean;
}

export function toAiImageTaskError(error: unknown, apiKey?: string): TaskError {
  if (error instanceof AiImageClientError) {
    return {
      ...error.taskError,
      message: sanitizeErrorText(error.taskError.message, apiKey),
    };
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return {
        code: "AI_IMAGE_TIMEOUT",
        message:
          "Permintaan pembuatan ilustrasi AI melebihi batas waktu. Coba ulangi beberapa saat lagi.",
        retryable: true,
      };
    }
    return {
      code: "AI_IMAGE_NETWORK_ERROR",
      message: sanitizeErrorText(
        `Gagal terhubung ke layanan ilustrasi AI: ${error.message || "gangguan jaringan"}.`,
        apiKey,
      ),
      retryable: true,
    };
  }
  return {
    code: "AI_IMAGE_UNKNOWN_ERROR",
    message: "Terjadi kesalahan tidak terduga saat membuat ilustrasi AI.",
    retryable: true,
  };
}

export type AiImageProviderUsed =
  | "custom"
  | "cloudflare"
  | "pollinations"
  | "huggingface"
  | "aihorde"
  | "gemini"
  | "local_studio";

export interface GeneratedSceneAiImageAsset {
  cacheKey: string;
  projectId: string;
  sceneNumber: number;
  styleId: AiImageStyleId;
  aspectRatio: VideoAspectRatio;
  width: number;
  height: number;
  seed: number;
  variantOffset: number;
  provider: AiImageProviderUsed;
  modelUsed: string;
  prompt: string;
  sourceUrl?: string;
  blob: Blob;
  objectUrl: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export function buildSceneAiImageCacheKey(input: {
  sceneNumber: number;
  visualCue: string;
  narration: string;
  topic?: string;
  styleId: AiImageStyleId;
  aspectRatio: VideoAspectRatio;
  variantOffset?: number;
}): string {
  const topicSig = (input.topic ?? "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 64);
  return `single_v2|${input.sceneNumber}|${input.styleId}|${input.aspectRatio}|v:${input.variantOffset ?? 0}|${topicSig}|${input.visualCue.trim()}|${input.narration.trim()}`;
}

function buildSlotKey(projectId: string, sceneNumber: number): string {
  return `${projectId}::scene_${sceneNumber}`;
}

export class SceneAiImageCacheStore {
  private readonly entries = new Map<string, GeneratedSceneAiImageAsset>();
  private readonly variantCounters = new Map<string, number>();

  getForScene(
    projectId: string,
    sceneNumber: number,
  ): GeneratedSceneAiImageAsset | undefined {
    return this.entries.get(buildSlotKey(projectId, sceneNumber));
  }

  getNextVariantOffset(projectId: string, sceneNumber: number): number {
    const slotKey = buildSlotKey(projectId, sceneNumber);
    const next = (this.variantCounters.get(slotKey) ?? 0) + 1;
    this.variantCounters.set(slotKey, next);
    return next;
  }

  getCurrentVariantOffset(projectId: string, sceneNumber: number): number {
    return this.variantCounters.get(buildSlotKey(projectId, sceneNumber)) ?? 0;
  }

  getMatchingForScene(
    projectId: string,
    sceneNumber: number,
    cacheKey: string,
  ): GeneratedSceneAiImageAsset | undefined {
    const existing = this.getForScene(projectId, sceneNumber);
    return existing && existing.cacheKey === cacheKey ? existing : undefined;
  }

  hasLiveObjectUrl(objectUrl: string): boolean {
    if (!objectUrl) return false;
    for (const asset of this.entries.values()) {
      if (asset.objectUrl === objectUrl) {
        return true;
      }
    }
    return false;
  }

  setForScene(asset: GeneratedSceneAiImageAsset): GeneratedSceneAiImageAsset {
    const slotKey = buildSlotKey(asset.projectId, asset.sceneNumber);
    const previous = this.entries.get(slotKey);
    if (
      previous?.objectUrl &&
      previous.objectUrl !== asset.objectUrl &&
      previous.objectUrl.startsWith("blob:") &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(previous.objectUrl);
    }
    this.entries.set(slotKey, asset);
    return asset;
  }

  clearProject(projectId: string): void {
    const prefix = `${projectId}::`;
    for (const [key, asset] of this.entries.entries()) {
      if (key.startsWith(prefix)) {
        if (
          asset.objectUrl &&
          asset.objectUrl.startsWith("blob:") &&
          typeof URL !== "undefined" &&
          typeof URL.revokeObjectURL === "function"
        ) {
          URL.revokeObjectURL(asset.objectUrl);
        }
        this.entries.delete(key);
        this.variantCounters.delete(key);
      }
    }
  }

  clearAll(): void {
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      for (const asset of this.entries.values()) {
        if (asset.objectUrl && asset.objectUrl.startsWith("blob:")) {
          URL.revokeObjectURL(asset.objectUrl);
        }
      }
    }
    this.entries.clear();
    this.variantCounters.clear();
  }
}

export const sceneAiImageCacheStore = new SceneAiImageCacheStore();

export function aiImageAssetToSceneVisual(
  asset: GeneratedSceneAiImageAsset,
): SceneVisualMedia {
  const stylePreset = getAiImageStylePreset(asset.styleId);
  const providerLabel =
    asset.provider === "custom"
      ? "Custom / Local AI"
      : asset.provider === "cloudflare"
        ? "Cloudflare FLUX"
        : asset.provider === "gemini"
          ? "Gemini AI"
          : asset.provider === "huggingface"
            ? "Hugging Face FLUX"
            : asset.provider === "aihorde"
              ? "AI Horde (Gratis)"
              : asset.provider === "local_studio"
                ? "Studio Lokal"
                : "Pollinations AI";
  return {
    kind: "image",
    source: "ai_generated",
    url: asset.objectUrl,
    previewImageUrl: asset.objectUrl,
    orientation: asset.aspectRatio === "16:9" ? "landscape" : "portrait",
    photographer: `${providerLabel} · ${stylePreset.shortLabel}`,
    query: asset.prompt.slice(0, 140),
    aiStyle: asset.styleId,
    aiModel: asset.modelUsed,
    aiPrompt: asset.prompt,
    aiSeed: asset.seed,
  };
}

function createTimedAbortController(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    controller,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}

export function isValidImageBytesSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 8) {
    return false;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return true;
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return true;
  }
  // WebP: RIFF....WEBP
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  // GIF: GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return true;
  }
  // SVG text signature (reject HTML error pages like <!DOCTYPE html> or <html>)
  const head = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.subarray(0, Math.min(200, bytes.byteLength)))
    .trimStart()
    .toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) {
    return true;
  }
  return false;
}

async function fetchProxiedAiImage(input: {
  provider: "pollinations" | "huggingface" | "cloudflare" | "aihorde" | "custom";
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  model?: string;
  apiKey: string;
  accountId?: string;
  endpointUrl?: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string; modelUsed: string }> {
  const { controller, cleanup } = createTimedAbortController(
    input.timeoutMs,
    input.signal,
  );
  try {
    const response = await input.fetchImpl(AI_IMAGE_PROXY_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "image/*,application/json",
      },
      body: JSON.stringify({
        provider: input.provider,
        prompt: input.prompt,
        ...(input.negativePrompt ? { negativePrompt: input.negativePrompt } : {}),
        width: input.width,
        height: input.height,
        seed: input.seed,
        ...(input.model ? { model: input.model } : {}),
        ...(input.accountId ? { accountId: input.accountId } : {}),
        ...(input.endpointUrl ? { endpointUrl: input.endpointUrl } : {}),
        apiKey: input.apiKey,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      let errCode = `${input.provider.toUpperCase()}_HTTP_ERROR`;
      let errMessage = `Proxy gambar AI (${input.provider}) mengembalikan HTTP ${response.status}.`;
      try {
        const errJson: unknown = await response.json();
        if (isPlainRecord(errJson)) {
          if (typeof errJson.code === "string" && errJson.code.trim()) {
            errCode = errJson.code.trim();
          }
          if (typeof errJson.error === "string" && errJson.error.trim()) {
            errMessage = sanitizeErrorText(errJson.error.trim(), input.apiKey);
          }
        }
      } catch {
        // Gunakan pesan default.
      }
      throw new AiImageClientError({
        code: errCode,
        message: errMessage,
        retryable: response.status >= 500 || response.status === 429,
      });
    }

    const rawContentType = response.headers.get("content-type")?.trim() ?? "";
    if (
      rawContentType &&
      !rawContentType.toLowerCase().startsWith("image/") &&
      !rawContentType.toLowerCase().includes("octet-stream")
    ) {
      throw new AiImageClientError({
        code: `${input.provider.toUpperCase()}_NON_IMAGE_RESPONSE`,
        message: `Layanan ${input.provider} tidak mengembalikan gambar (${rawContentType}).`,
        retryable: true,
      });
    }

    const rawBlob = await response.blob();
    if (!rawBlob || rawBlob.size === 0) {
      throw new AiImageClientError({
        code: `${input.provider.toUpperCase()}_EMPTY_IMAGE`,
        message: `Layanan ${input.provider} mengembalikan gambar kosong (0 byte).`,
        retryable: true,
      });
    }

    const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
    if (!isValidImageBytesSignature(rawBytes)) {
      throw new AiImageClientError({
        code: `${input.provider.toUpperCase()}_CORRUPT_IMAGE`,
        message: `Layanan ${input.provider} mengembalikan berkas gambar tidak valid/rusak. Sistem otomatis mencoba jalur cadangan.`,
        retryable: true,
      });
    }

    const mimeType =
      rawBlob.type && rawBlob.type.toLowerCase().startsWith("image/")
        ? rawBlob.type
        : rawContentType.toLowerCase().startsWith("image/")
          ? rawContentType.split(";")[0].trim()
          : "image/jpeg";

    const blob = new Blob([rawBytes], { type: mimeType });

    const modelHeader = response.headers.get("x-albet-image-model")?.trim();
    const modelUsed =
      modelHeader ||
      (input.provider === "huggingface"
        ? `hf/${input.model || DEFAULT_HUGGINGFACE_IMAGE_MODEL}`
        : input.provider === "aihorde"
          ? "aihorde/community-sd"
          : input.provider === "custom"
            ? `custom/${input.model || DEFAULT_CUSTOM_IMAGE_MODEL}`
            : `pollinations/${input.model || DEFAULT_POLLINATIONS_MODEL}`);

    return { blob, mimeType, modelUsed };
  } catch (error) {
    if (error instanceof AiImageClientError) {
      throw error;
    }
    throw new AiImageClientError(toAiImageTaskError(error, input.apiKey));
  } finally {
    cleanup();
  }
}

function isLocalhostEndpointUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      (host === "localhost" || host === "127.0.0.1" || host === "::1")
    );
  } catch {
    return false;
  }
}

/**
 * Memanggil server GPU lokal pengguna langsung dari browser (Automatic1111/Forge `/sdapi/v1/txt2img`
 * atau OpenAI-compatible lokal `/v1/images/generations`) — 100% Rp 0 & Tanpa Batas Limit!
 */
async function fetchLocalDirectAiImage(input: {
  endpointUrl: string;
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  model: string;
  apiKey: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string; modelUsed: string }> {
  const { controller, cleanup } = createTimedAbortController(
    input.timeoutMs,
    input.signal,
  );
  try {
    const isA1111 = /\/sdapi\/v1\/txt2img/i.test(input.endpointUrl);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json,image/*;q=0.8",
    };
    if (input.apiKey) {
      headers.Authorization = `Bearer ${input.apiKey}`;
    }
    const a1111Scale = Math.min(
      1,
      1024 / Math.max(1, input.width, input.height),
    );
    const body = isA1111
      ? {
          prompt: input.prompt,
          negative_prompt: input.negativePrompt || AI_IMAGE_NEGATIVE_PROMPT,
          width: Math.max(256, Math.round((input.width * a1111Scale) / 8) * 8),
          height: Math.max(256, Math.round((input.height * a1111Scale) / 8) * 8),
          steps: 24,
          cfg_scale: 7,
          seed: input.seed,
        }
      : {
          model: input.model || DEFAULT_CUSTOM_IMAGE_MODEL,
          prompt: input.prompt,
          width: input.width,
          height: input.height,
          size: `${input.width}x${input.height}`,
          n: 1,
          response_format: "b64_json",
          seed: input.seed,
        };
    const response = await input.fetchImpl(input.endpointUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new AiImageClientError({
        code: "CUSTOM_LOCAL_HTTP",
        message: `Server GPU lokal mengembalikan HTTP ${response.status}. Pastikan CORS aktif (--cors-allow-origins=*).`,
        retryable: response.status >= 500 || response.status === 429,
      });
    }
    const parsed = (await response.json().catch(() => null)) as
      | {
          images?: string[];
          data?: Array<{ b64_json?: string }>;
          image?: string;
        }
      | null;
    const rawB64 =
      parsed?.images?.[0] ?? parsed?.data?.[0]?.b64_json ?? parsed?.image ?? "";
    if (!rawB64) {
      throw new AiImageClientError({
        code: "CUSTOM_LOCAL_EMPTY",
        message: "Server GPU lokal tidak mengembalikan gambar base64.",
        retryable: true,
      });
    }
    const cleanB64 = rawB64.includes(",") ? rawB64.split(",").pop() ?? "" : rawB64;
    const binStr = atob(cleanB64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i += 1) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return {
      blob: new Blob([bytes], { type: "image/png" }),
      mimeType: "image/png",
      modelUsed: isA1111 ? "local-sd/txt2img" : `local/${input.model || "gpu"}`,
    };
  } catch (error) {
    if (error instanceof AiImageClientError) throw error;
    throw new AiImageClientError(toAiImageTaskError(error, input.apiKey));
  } finally {
    cleanup();
  }
}

const PERSISTENT_IMAGE_DB_NAME = "albet_ai_image_cache_v1";
const PERSISTENT_IMAGE_STORE_NAME = "images";
const PERSISTENT_IMAGE_MAX_ENTRIES = 140;

interface PersistentCachedImageRecord {
  cacheKey: string;
  blob: Blob;
  mimeType: string;
  provider: AiImageProviderUsed;
  modelUsed: string;
  savedAt: number;
}

interface MinimalIdbRequest<T = unknown> {
  result: T;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
}

interface MinimalIdbObjectStore {
  get(key: string): MinimalIdbRequest<unknown>;
  put(value: unknown): MinimalIdbRequest<unknown>;
  delete(key: string): MinimalIdbRequest<unknown>;
  count(): MinimalIdbRequest<number>;
  getAll(): MinimalIdbRequest<unknown[]>;
}

interface MinimalIdbTransaction {
  objectStore(name: string): MinimalIdbObjectStore;
  oncomplete: (() => void) | null;
  onerror: (() => void) | null;
}

interface MinimalIdbDatabase {
  objectStoreNames: { contains(name: string): boolean };
  createObjectStore(name: string, options: { keyPath: string }): void;
  transaction(
    storeName: string,
    mode: "readonly" | "readwrite",
  ): MinimalIdbTransaction;
}

interface MinimalIdbOpenRequest extends MinimalIdbRequest<MinimalIdbDatabase> {
  onupgradeneeded: (() => void) | null;
}

interface MinimalIdbFactory {
  open(name: string, version: number): MinimalIdbOpenRequest;
}

function getBrowserIndexedDb(): MinimalIdbFactory | null {
  const maybeIdb = (
    globalThis as unknown as { indexedDB?: MinimalIdbFactory }
  ).indexedDB;
  return maybeIdb && typeof maybeIdb.open === "function" ? maybeIdb : null;
}

function openPersistentImageDb(): Promise<MinimalIdbDatabase | null> {
  const idb = getBrowserIndexedDb();
  if (!idb) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = idb.open(PERSISTENT_IMAGE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PERSISTENT_IMAGE_STORE_NAME)) {
          db.createObjectStore(PERSISTENT_IMAGE_STORE_NAME, {
            keyPath: "cacheKey",
          });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readPersistentCachedAiImage(
  cacheKey: string,
): Promise<PersistentCachedImageRecord | null> {
  const db = await openPersistentImageDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PERSISTENT_IMAGE_STORE_NAME, "readonly");
      const store = tx.objectStore(PERSISTENT_IMAGE_STORE_NAME);
      const req = store.get(cacheKey);
      req.onsuccess = () => {
        const val = req.result as PersistentCachedImageRecord | undefined;
        resolve(val && val.blob && val.blob.size > 0 ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writePersistentCachedAiImage(
  record: PersistentCachedImageRecord,
): Promise<void> {
  if (record.provider === "local_studio" || record.blob.size === 0) {
    return;
  }
  const db = await openPersistentImageDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(PERSISTENT_IMAGE_STORE_NAME, "readwrite");
      const store = tx.objectStore(PERSISTENT_IMAGE_STORE_NAME);
      store.put(record);
      const countReq = store.count();
      countReq.onsuccess = () => {
        if (countReq.result > PERSISTENT_IMAGE_MAX_ENTRIES) {
          const allReq = store.getAll();
          allReq.onsuccess = () => {
            const all = (allReq.result as PersistentCachedImageRecord[]).sort(
              (a, b) => a.savedAt - b.savedAt,
            );
            const excess = all.length - PERSISTENT_IMAGE_MAX_ENTRIES;
            for (let i = 0; i < excess; i += 1) {
              store.delete(all[i].cacheKey);
            }
          };
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function fetchPollinationsImage(input: {
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  model: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string; url: string; modelUsed: string }> {
  const url = buildPollinationsImageUrl(input.prompt, {
    width: input.width,
    height: input.height,
    seed: input.seed,
    model: input.model,
    nologo: true,
    negativePrompt: input.negativePrompt,
  });

  const { controller, cleanup } = createTimedAbortController(
    input.timeoutMs,
    input.signal,
  );

  try {
    const response = await input.fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "image/*,*/*;q=0.8",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      const code =
        response.status === 401 || response.status === 403
          ? "POLLINATIONS_AUTH"
          : response.status === 402
            ? "POLLINATIONS_QUOTA"
            : response.status === 429
              ? "POLLINATIONS_RATE_LIMIT"
              : "POLLINATIONS_HTTP_ERROR";
      throw new AiImageClientError({
        code,
        message: `Pollinations.ai mengembalikan status HTTP ${response.status}.`,
        retryable: response.status >= 500 || response.status === 429,
      });
    }

    const rawContentType = response.headers.get("content-type")?.trim() ?? "";
    if (
      rawContentType &&
      !rawContentType.toLowerCase().startsWith("image/") &&
      !rawContentType.toLowerCase().includes("octet-stream")
    ) {
      throw new AiImageClientError({
        code: "POLLINATIONS_NON_IMAGE_RESPONSE",
        message: `Pollinations.ai tidak mengembalikan berkas gambar (${rawContentType}).`,
        retryable: true,
      });
    }

    const rawBlob = await response.blob();
    if (!rawBlob || rawBlob.size === 0) {
      throw new AiImageClientError({
        code: "POLLINATIONS_EMPTY_IMAGE",
        message: "Pollinations.ai mengembalikan gambar kosong (0 byte).",
        retryable: true,
      });
    }

    const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
    if (!isValidImageBytesSignature(rawBytes)) {
      throw new AiImageClientError({
        code: "POLLINATIONS_CORRUPT_IMAGE",
        message:
          "Pollinations.ai mengembalikan respons bukan gambar yang valid. Sistem otomatis mencoba jalur cadangan.",
        retryable: true,
      });
    }

    const mimeType =
      rawBlob.type && rawBlob.type.toLowerCase().startsWith("image/")
        ? rawBlob.type
        : rawContentType.toLowerCase().startsWith("image/")
          ? rawContentType.split(";")[0].trim()
          : "image/jpeg";

    const blob = new Blob([rawBytes], { type: mimeType });

    return {
      blob,
      mimeType,
      url,
      modelUsed: `pollinations/${input.model}`,
    };
  } catch (error) {
    if (error instanceof AiImageClientError) {
      throw error;
    }
    throw new AiImageClientError(toAiImageTaskError(error));
  } finally {
    cleanup();
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, "");
  if (!cleaned) {
    return new Uint8Array(0);
  }
  if (typeof atob === "function") {
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  const maybeBuffer = (
    globalThis as unknown as {
      Buffer?: { from(input: string, encoding: string): Uint8Array };
    }
  ).Buffer;
  if (maybeBuffer) {
    const buf = maybeBuffer.from(cleaned, "base64");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  throw new AiImageClientError({
    code: "GEMINI_IMAGE_DECODE_ERROR",
    message: "Runtime tidak mendukung dekode base64 untuk gambar AI.",
    retryable: false,
  });
}

function extractGeminiImageErrorDetail(bodyText: string): {
  status?: string;
  message?: string;
  retryDelayMs?: number;
} {
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (isPlainRecord(parsed) && isPlainRecord(parsed.error)) {
      const status =
        typeof parsed.error.status === "string"
          ? parsed.error.status.trim()
          : undefined;
      const message =
        typeof parsed.error.message === "string"
          ? parsed.error.message.trim()
          : undefined;
      let retryDelayMs: number | undefined;
      if (Array.isArray(parsed.error.details)) {
        for (const item of parsed.error.details) {
          if (isPlainRecord(item) && typeof item.retryDelay === "string") {
            const match = item.retryDelay.match(/([\d.]+)\s*s/i);
            if (match) {
              const sec = Number.parseFloat(match[1]);
              if (Number.isFinite(sec) && sec > 0) {
                retryDelayMs = Math.round(sec * 1000);
              }
            }
          }
        }
      }
      return { status, message, retryDelayMs };
    }
  } catch {
    // Abaikan jika body bukan JSON valid.
  }
  return {};
}

export function isGeminiQuotaExhaustedError(error: unknown): boolean {
  if (error instanceof AiImageClientError) {
    return error.taskError.code === "GEMINI_IMAGE_QUOTA_EXCEEDED";
  }
  return false;
}

export function parseGeminiImageHttpError(
  httpStatus: number,
  bodyText: string,
  apiKey: string,
  model: string,
): {
  error: AiImageClientError;
  isQuotaExhausted: boolean;
  retryDelayMs?: number;
} {
  const detail = extractGeminiImageErrorDetail(bodyText);
  const combined = `${detail.status ?? ""} ${detail.message ?? ""} ${bodyText}`;
  const looksLikeInvalidKey =
    /API_KEY_INVALID|API key not valid|invalid api key|PERMISSION_DENIED|UNAUTHENTICATED/i.test(
      combined,
    );
  const looksLikeHardQuota =
    httpStatus === 429 &&
    (/exceeded your current quota|check your plan and billing|billing details|limit:\s*0|quota.*exhausted/i.test(
      combined,
    ) ||
      (detail.status === "RESOURCE_EXHAUSTED" &&
        detail.retryDelayMs === undefined));

  const cleanDetailSource = detail.message
    ? detail.message.split(/\.\s+For more information/i)[0].trim()
    : bodyText.trim().startsWith("{")
      ? ""
      : bodyText.trim();
  const safeDetail = sanitizeErrorText(cleanDetailSource, apiKey)
    .replace(/\s+/g, " ")
    .slice(0, 160);
  const suffix = safeDetail ? ` (${safeDetail})` : "";

  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    (httpStatus === 400 && looksLikeInvalidKey)
  ) {
    return {
      isQuotaExhausted: false,
      error: new AiImageClientError({
        code: "GEMINI_IMAGE_INVALID_API_KEY",
        message: `Gemini API Key tidak valid atau belum memiliki izin gambar${suffix}. Periksa key di Pengaturan.`,
        retryable: false,
      }),
    };
  }

  if (looksLikeHardQuota) {
    return {
      isQuotaExhausted: true,
      retryDelayMs: detail.retryDelayMs,
      error: new AiImageClientError({
        code: "GEMINI_IMAGE_QUOTA_EXCEEDED",
        message: `Kuota Gemini Image (${model}) habis (HTTP 429). Cek paket/billing Google AI Studio atau gunakan Ilustrasi Studio Lokal gratis.`,
        retryable: false,
      }),
    };
  }

  if (httpStatus === 429) {
    return {
      isQuotaExhausted: false,
      retryDelayMs: detail.retryDelayMs,
      error: new AiImageClientError({
        code: "GEMINI_IMAGE_RATE_LIMIT",
        message: `Batas permintaan Gemini Image (${model}) sementara tercapai (HTTP 429)${suffix}. Coba lagi beberapa saat lagi.`,
        retryable: true,
      }),
    };
  }

  if (httpStatus === 404) {
    return {
      isQuotaExhausted: false,
      error: new AiImageClientError({
        code: "GEMINI_IMAGE_MODEL_NOT_FOUND",
        message: `Model gambar Gemini (${model}) tidak tersedia pada akun ini (HTTP 404).`,
        retryable: true,
      }),
    };
  }

  if (httpStatus === 408 || httpStatus >= 500) {
    return {
      isQuotaExhausted: false,
      error: new AiImageClientError({
        code: "GEMINI_IMAGE_SERVER_ERROR",
        message: `Layanan Gemini Image (${model}) sedang sibuk (HTTP ${httpStatus}).`,
        retryable: true,
      }),
    };
  }

  return {
    isQuotaExhausted: false,
    error: new AiImageClientError({
      code: "GEMINI_IMAGE_HTTP_ERROR",
      message: `Gemini Image gagal (HTTP ${httpStatus})${suffix}.`,
      retryable: httpStatus >= 500,
    }),
  };
}

async function fetchGeminiImageSingleModel(input: {
  prompt: string;
  negativePrompt?: string;
  aspectRatio: VideoAspectRatio;
  apiKey: string;
  model: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string; modelUsed: string }> {
  const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(input.model)}:generateContent`;
  const { controller, cleanup } = createTimedAbortController(
    input.timeoutMs,
    input.signal,
  );
  const isLegacyExpModel = input.model.includes("2.0-flash-exp");
  const generationConfig: Record<string, unknown> = isLegacyExpModel
    ? { responseModalities: ["TEXT", "IMAGE"] }
    : {
        responseModalities: ["IMAGE"],
        imageConfig: {
          aspectRatio: input.aspectRatio,
        },
      };
  const safeNeg = (input.negativePrompt || GLOBAL_NEGATIVE_PROMPT).trim();
  const promptWithNeg = `${input.prompt}. Strictly avoid: ${safeNeg}.`;

  try {
    const response = await input.fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": input.apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptWithNeg }] }],
        generationConfig,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      const parsed = parseGeminiImageHttpError(
        response.status,
        errBody,
        input.apiKey,
        input.model,
      );
      throw parsed.error;
    }

    const payload: unknown = await response.json().catch(() => null);
    if (!isPlainRecord(payload) || !Array.isArray(payload.candidates)) {
      throw new AiImageClientError({
        code: "GEMINI_IMAGE_INVALID_RESPONSE",
        message: "Respons Gemini Image API tidak memuat kandidat gambar.",
        retryable: true,
      });
    }

    for (const candidate of payload.candidates) {
      if (!isPlainRecord(candidate) || !isPlainRecord(candidate.content)) {
        continue;
      }
      const parts = candidate.content.parts;
      if (!Array.isArray(parts)) {
        continue;
      }
      for (const part of parts) {
        if (!isPlainRecord(part)) {
          continue;
        }
        const inline = isPlainRecord(part.inlineData)
          ? part.inlineData
          : isPlainRecord(part.inline_data)
            ? part.inline_data
            : null;
        if (!inline) {
          continue;
        }
        const data = typeof inline.data === "string" ? inline.data.trim() : "";
        const mimeType =
          typeof inline.mimeType === "string"
            ? inline.mimeType.trim()
            : typeof inline.mime_type === "string"
              ? inline.mime_type.trim()
              : "image/png";
        if (data && mimeType.toLowerCase().startsWith("image/")) {
          const bytes = decodeBase64ToBytes(data);
          if (bytes.byteLength === 0) {
            continue;
          }
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          return {
            blob: new Blob([copy.buffer], { type: mimeType }),
            mimeType,
            modelUsed: input.model,
          };
        }
      }
    }

    throw new AiImageClientError({
      code: "GEMINI_IMAGE_EMPTY",
      message: "Model Gemini tidak mengembalikan gambar inline.",
      retryable: true,
    });
  } catch (error) {
    if (error instanceof AiImageClientError) {
      throw error;
    }
    throw new AiImageClientError(toAiImageTaskError(error, input.apiKey));
  } finally {
    cleanup();
  }
}

async function fetchGeminiFallbackImage(input: {
  prompt: string;
  negativePrompt?: string;
  aspectRatio: VideoAspectRatio;
  apiKey: string;
  model?: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string; modelUsed: string }> {
  const explicitModel = input.model?.trim();
  const candidates = explicitModel
    ? [explicitModel]
    : [
        DEFAULT_GEMINI_IMAGE_MODEL,
        ...PREFERRED_GEMINI_IMAGE_MODELS.filter(
          (item) => item !== DEFAULT_GEMINI_IMAGE_MODEL,
        ),
      ];

  let lastError: AiImageClientError | null = null;
  for (const model of candidates) {
    try {
      return await fetchGeminiImageSingleModel({
        prompt: input.prompt,
        negativePrompt: input.negativePrompt,
        aspectRatio: input.aspectRatio,
        apiKey: input.apiKey,
        model,
        fetchImpl: input.fetchImpl,
        timeoutMs: input.timeoutMs,
        signal: input.signal,
      });
    } catch (error) {
      const clientError =
        error instanceof AiImageClientError
          ? error
          : new AiImageClientError(toAiImageTaskError(error, input.apiKey));
      lastError = clientError;
      if (
        input.signal?.aborted ||
        clientError.taskError.code === "GEMINI_IMAGE_INVALID_API_KEY" ||
        clientError.taskError.code === "GEMINI_IMAGE_QUOTA_EXCEEDED"
      ) {
        throw clientError;
      }
    }
  }

  throw (
    lastError ??
    new AiImageClientError({
      code: "GEMINI_IMAGE_HTTP_ERROR",
      message: "Seluruh model kandidat Gemini Image tidak merespons.",
      retryable: true,
    })
  );
}

type LocalIllustrationMotif =
  | "diploma_graduate"
  | "paycheck_money"
  | "balance_scale"
  | "classroom_teacher"
  | "office_desk"
  | "phone_social"
  | "coding_bug"
  | "warning_alert"
  | "lightbulb_focus"
  | "growth_chart"
  | "workflow_steps"
  | "rocket_cta";

function detectLocalIllustrationMotif(
  scene: Pick<ScriptScene, "label" | "narration" | "visualCue">,
  topic?: string,
): LocalIllustrationMotif {
  // Prioritaskan kecocokan langsung pada kalimat narasi & visualCue scene ini agar tiap panel punya adegan berbeda!
  const sceneText = `${scene.label} ${scene.visualCue} ${scene.narration}`.toLowerCase();
  const combined = `${sceneText} ${(topic ?? "").toLowerCase()}`;

  const matchIn = (re: RegExp) => re.test(sceneText) || re.test(combined);
  if (/(gaji|slip|uang|rupiah|juta|biaya|mahal|murah|amplop|kantong|utang|habis|miskin|dompet)/i.test(sceneText)) {
    return "paycheck_money";
  }
  if (/(timbangan|banding|kalah|ketimpangan|adil|harga diri|lebih rendah|kontras)/i.test(sceneText)) {
    return "balance_scale";
  }
  if (/(guru|s\.pd|pendidik|mengajar|kelas|papan tulis|murid|sekolah|honorer)/i.test(sceneText)) {
    return "classroom_teacher";
  }
  if (/(sarjana|ijazah|gelar|wisuda|kuliah|kampus|skripsi|pengangguran|lulusan|toga)/i.test(sceneText)) {
    return "diploma_graduate";
  }
  if (/(kerja|kantor|lamaran|cv|interview|hrd|perusahaan|pejabat|menteri|birokrasi|karir)/i.test(sceneText)) {
    return "office_desk";
  }
  if (/(hp|ponsel|scroll|tiktok|instagram|medsos|media sosial|notifikasi|algoritma)/i.test(sceneText)) {
    return "phone_social";
  }
  if (
    /(coding|koding|code|kode|laptop|komputer|error|bug|syntax|program|developer|script|vscode|terminal)/i.test(
      sceneText,
    )
  ) {
    return "coding_bug";
  }
  if (
    /(salah|kesalahan|jangan|bahaya|stop|gagal|jebakan|masalah|risiko|hindari)/i.test(
      sceneText,
    )
  ) {
    return "warning_alert";
  }
  if (
    /(cta|mulai|subscribe|simpan|bagikan|komentar|terapkan|sekarang|aksi|penutup)/i.test(
      sceneText,
    )
  ) {
    return "rocket_cta";
  }
  if (/(grafik|naik|profit|bisnis|viral|views|hasil|sukses|tumbuh|investasi|saham)/i.test(sceneText)) {
    return "growth_chart";
  }
  if (/(langkah|tahap|alur|proses|sistem|tips|cara|checklist|pilar|solusi)/i.test(sceneText)) {
    return "workflow_steps";
  }
  if (matchIn(/(sarjana|ijazah|kuliah|kampus|pengangguran|lulusan)/i)) {
    return "diploma_graduate";
  }
  if (matchIn(/(guru|sekolah|kelas|pendidikan)/i)) {
    return "classroom_teacher";
  }
  if (matchIn(/(gaji|uang|rupiah|juta|biaya|ekonomi)/i)) {
    return "paycheck_money";
  }
  if (matchIn(/(coding|koding|laptop|developer)/i)) {
    return "coding_bug";
  }
  return "lightbulb_focus";
}

function renderLocalPropSvg(
  motif: LocalIllustrationMotif,
  cx: number,
  cy: number,
  scale: number,
  palette: { primary: string; secondary: string; accent: string; stroke: string; surface: string },
): string {
  const s = scale;
  switch (motif) {
    case "diploma_graduate":
      return `
        <g transform="translate(${cx}, ${cy}) scale(${s})">
          <!-- Tumpukan buku kuliah -->
          <rect x="-142" y="34" width="118" height="24" rx="5" fill="#2563eb" stroke="${palette.stroke}" stroke-width="5"/>
          <rect x="-134" y="12" width="112" height="22" rx="5" fill="#ef4444" stroke="${palette.stroke}" stroke-width="5"/>
          <rect x="-126" y="-8" width="104" height="20" rx="5" fill="#f59e0b" stroke="${palette.stroke}" stroke-width="5"/>
          <!-- Bingkai Ijazah Sarjana -->
          <rect x="-26" y="-92" width="166" height="122" rx="10" fill="#fffbeb" stroke="${palette.stroke}" stroke-width="6"/>
          <rect x="-14" y="-80" width="142" height="98" rx="4" fill="none" stroke="#d97706" stroke-width="4" stroke-dasharray="8 4"/>
          <rect x="8" y="-62" width="98" height="12" rx="4" fill="${palette.stroke}" opacity="0.82"/>
          <rect x="22" y="-40" width="70" height="8" rx="4" fill="#64748b"/>
          <rect x="14" y="-22" width="86" height="8" rx="4" fill="#64748b"/>
          <circle cx="106" cy="2" r="16" fill="#dc2626" stroke="${palette.stroke}" stroke-width="4"/>
          <path d="M98 16 L92 38 L106 30 L120 38 L114 16" fill="#dc2626" stroke="${palette.stroke}" stroke-width="4" stroke-linejoin="round"/>
          <!-- Topi Toga Wisuda -->
          <polygon points="-74,-92 2,-120 78,-92 2,-64" fill="#1e293b" stroke="${palette.stroke}" stroke-width="5" stroke-linejoin="round"/>
          <rect x="-34" y="-76" width="72" height="24" rx="6" fill="#334155" stroke="${palette.stroke}" stroke-width="5"/>
          <path d="M62 -86 L76 -46" stroke="#facc15" stroke-width="5" stroke-linecap="round"/>
          <circle cx="76" cy="-42" r="7" fill="#facc15" stroke="${palette.stroke}" stroke-width="3"/>
        </g>`;
    case "paycheck_money":
      return `
        <g transform="translate(${cx}, ${cy}) scale(${s})">
          <!-- Amplop slip gaji cokelat -->
          <rect x="-134" y="-58" width="236" height="142" rx="14" fill="#fde68a" stroke="${palette.stroke}" stroke-width="6"/>
          <path d="M-134 -50 L-16 26 L102 -50" fill="#fcd34d" stroke="${palette.stroke}" stroke-width="6" stroke-linejoin="round"/>
          <!-- Lembar uang keluar tipis -->
          <rect x="-92" y="-98" width="152" height="62" rx="8" fill="#86efac" stroke="${palette.stroke}" stroke-width="5"/>
          <circle cx="-16" cy="-67" r="18" fill="#22c55e" stroke="${palette.stroke}" stroke-width="4"/>
          <!-- Tumpukan koin kecil -->
          <ellipse cx="116" cy="68" rx="34" ry="12" fill="#f59e0b" stroke="${palette.stroke}" stroke-width="5"/>
          <ellipse cx="116" cy="54" rx="34" ry="12" fill="#fbbf24" stroke="${palette.stroke}" stroke-width="5"/>
          <ellipse cx="116" cy="40" rx="34" ry="12" fill="#fde047" stroke="${palette.stroke}" stroke-width="5"/>
          <!-- Tanda panah turun merah -->
          <path d="M-112 42 L-62 42 L-24 68 L28 68" fill="none" stroke="#dc2626" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
          <polygon points="44,74 22,56 20,82" fill="#dc2626"/>
        </g>`;
    case "balance_scale":
      return `
        <g transform="translate(${cx}, ${cy}) scale(${s})">
          <!-- Tiang timbangan klasik -->
          <rect x="-56" y="72" width="112" height="20" rx="8" fill="#78350f" stroke="${palette.stroke}" stroke-width="5"/>
          <rect x="-10" y="-96" width="20" height="170" rx="6" fill="#d97706" stroke="${palette.stroke}" stroke-width="5"/>
          <circle cx="0" cy="-102" r="16" fill="#fbbf24" stroke="${palette.stroke}" stroke-width="5"/>
          <!-- Palang miring ketimpangan -->
          <line x1="-126" y1="-88" x2="126" y2="-36" stroke="${palette.stroke}" stroke-width="10" stroke-linecap="round"/>
          <!-- Piring kiri (naik/ringan) -->
          <line x1="-116" y1="-84" x2="-142" y2="-16" stroke="${palette.stroke}" stroke-width="4"/>
          <line x1="-116" y1="-84" x2="-90" y2="-16" stroke="${palette.stroke}" stroke-width="4"/>
          <path d="M-154 -16 Q-116 14 -78 -16 Z" fill="#f59e0b" stroke="${palette.stroke}" stroke-width="5"/>
          <rect x="-134" y="-44" width="36" height="26" rx="4" fill="#fef3c7" stroke="${palette.stroke}" stroke-width="4"/>
          <!-- Piring kanan (turun/berat) -->
          <line x1="116" y1="-38" x2="88" y2="34" stroke="${palette.stroke}" stroke-width="4"/>
          <line x1="116" y1="-38" x2="144" y2="34" stroke="${palette.stroke}" stroke-width="4"/>
          <path d="M74 34 Q116 66 158 34 Z" fill="#f59e0b" stroke="${palette.stroke}" stroke-width="5"/>
          <rect x="88" y="-12" width="56" height="44" rx="6" fill="#ef4444" stroke="${palette.stroke}" stroke-width="5"/>
        </g>`;
    case "classroom_teacher":
      return `
        <g transform="translate(${cx}, ${cy}) scale(${s})">
          <!-- Papan tulis hijau kelas -->
          <rect x="-148" y="-98" width="296" height="176" rx="12" fill="#92400e" stroke="${palette.stroke}" stroke-width="6"/>
          <rect x="-132" y="-82" width="264" height="144" rx="4" fill="#14532d" stroke="${palette.stroke}" stroke-width="4"/>
          <line x1="-106" y1="-44" x2="48" y2="-44" stroke="#f8fafc" stroke-width="6" stroke-linecap="round" opacity="0.85"/>
          <line x1="-106" y1="-18" x2="94" y2="-18" stroke="#fde047" stroke-width="6" stroke-linecap="round" opacity="0.85"/>
          <line x1="-106" y1="8" x2="26" y2="8" stroke="#f8fafc" stroke-width="6" stroke-linecap="round" opacity="0.7"/>
          <circle cx="88" cy="18" r="26" fill="none" stroke="#38bdf8" stroke-width="5"/>
          <path d="M76 18 L86 28 L104 8" fill="none" stroke="#38bdf8" stroke-width="5" stroke-linecap="round"/>
          <!-- Kapur & penghapus -->
          <rect x="-112" y="64" width="46" height="12" rx="3" fill="#fef3c7" stroke="${palette.stroke}" stroke-width="3"/>
          <rect x="52" y="60" width="58" height="16" rx="4" fill="#f97316" stroke="${palette.stroke}" stroke-width="3"/>
        </g>`;
    case "office_desk":
      return `
        <g transform="translate(${cx}, ${cy}) scale(${s})">
          <!-- Tumpukan map lamaran & berkas kantor -->
          <rect x="-138" y="42" width="276" height="28" rx="6" fill="#b45309" stroke="${palette.stroke}" stroke-width="5"/>
          <rect x="-120" y="-44" width="112" height="86" rx="8" fill="#f8fafc" stroke="${palette.stroke}" stroke-width="5"/>
          <rect x="-102" y="-26" width="76" height="10" rx="4" fill="#3b82f6"/>
          <rect x="-102" y="-8" width="60" height="8" rx="4" fill="#94a3b8"/>
          <rect x="-102" y="8" width="72" height="8" rx="4" fill="#94a3b8"/>
          <!-- Stempel merah REJECT / URGENT -->
          <rect x="10" y="-76" width="116" height="118" rx="8" fill="#fef3c7" stroke="${palette.stroke}" stroke-width="5"/>
          <circle cx="68" cy="-18" r="32" fill="#ef4444" stroke="${palette.stroke}" stroke-width="5"/>
          <path d="M54 -32 L82 -4 M82 -32 L54 -4" stroke="#ffffff" stroke-width="7" stroke-linecap="round"/>
        </g>`;
    case "phone_social":
      return `
        <g transform="translate(${cx}, ${cy}) scale(${s})">
          <rect x="-66" y="-108" width="132" height="216" rx="22" fill="#1e293b" stroke="${palette.stroke}" stroke-width="6"/>
          <rect x="-52" y="-84" width="104" height="166" rx="10" fill="#e0f2fe" stroke="${palette.stroke}" stroke-width="4"/>
          <rect x="-38" y="-66" width="76" height="58" rx="8" fill="#38bdf8" stroke="${palette.stroke}" stroke-width="4"/>
          <polygon points="-8,-48 16,-37 -8,-26" fill="#ffffff"/>
          <rect x="-38" y="6" width="76" height="14" rx="4" fill="#94a3b8"/>
          <rect x="-38" y="28" width="52" height="12" rx="4" fill="#cbd5e1"/>
          <!-- Bubble notifikasi merah -->
          <circle cx="72" cy="-76" r="24" fill="#ef4444" stroke="${palette.stroke}" stroke-width="5"/>
          <path d="M72 -88 L72 -72 M72 -64 L72 -62" stroke="#ffffff" stroke-width="6" stroke-linecap="round"/>
          <circle cx="-84" cy="-34" r="18" fill="#facc15" stroke="${palette.stroke}" stroke-width="4"/>
        </g>`;
    case "coding_bug":
      return `
        <g transform="translate(${cx}, ${cy}) scale(${s})">
          <rect x="-120" y="-76" width="240" height="148" rx="18" fill="${palette.surface}" stroke="${palette.stroke}" stroke-width="6"/>
          <rect x="-104" y="-58" width="208" height="112" rx="10" fill="#0f172a"/>
          <circle cx="-86" cy="-42" r="5" fill="#fb7185"/>
          <circle cx="-68" cy="-42" r="5" fill="#fbbf24"/>
          <circle cx="-50" cy="-42" r="5" fill="#34d399"/>
          <rect x="-86" y="-20" width="94" height="10" rx="5" fill="${palette.primary}"/>
          <rect x="-86" y="-2" width="136" height="10" rx="5" fill="${palette.secondary}" opacity="0.85"/>
          <rect x="-66" y="16" width="88" height="10" rx="5" fill="${palette.accent}"/>
          <rect x="-86" y="34" width="112" height="10" rx="5" fill="#94a3b8" opacity="0.7"/>
          <path d="M-150 74 L150 74 L132 94 L-132 94 Z" fill="${palette.surface}" stroke="${palette.stroke}" stroke-width="5" stroke-linejoin="round"/>
          <circle cx="88" cy="-64" r="28" fill="#fb7185" stroke="${palette.stroke}" stroke-width="5"/>
          <path d="M88 -77 L88 -59 M88 -50 L88 -48" stroke="#ffffff" stroke-width="6" stroke-linecap="round"/>
        </g>`;
    case "warning_alert":
      return `
        <g transform="translate(${cx}, ${cy}) scale(${s})">
          <path d="M0 -106 L112 88 L-112 88 Z" fill="${palette.accent}" stroke="${palette.stroke}" stroke-width="7" stroke-linejoin="round"/>
          <path d="M0 -42 L0 26" stroke="${palette.stroke}" stroke-width="14" stroke-linecap="round"/>
          <circle cx="0" cy="56" r="9" fill="${palette.stroke}"/>
          <circle cx="-96" cy="-54" r="14" fill="${palette.primary}" opacity="0.8"/>
          <circle cx="98" cy="-34" r="18" fill="${palette.secondary}" opacity="0.75"/>
        </g>`;
    case "growth_chart":
      return `
        <g transform="translate(${cx}, ${cy}) scale(${s})">
          <rect x="-126" y="-86" width="252" height="172" rx="20" fill="${palette.surface}" stroke="${palette.stroke}" stroke-width="6"/>
          <rect x="-88" y="18" width="34" height="44" rx="6" fill="${palette.secondary}"/>
          <rect x="-38" y="-12" width="34" height="74" rx="6" fill="${palette.primary}"/>
          <rect x="12" y="-36" width="34" height="98" rx="6" fill="${palette.accent}"/>
          <rect x="62" y="-62" width="34" height="124" rx="6" fill="#34d399"/>
          <path d="M-82 6 L-22 -24 L30 -44 L86 -72" fill="none" stroke="${palette.stroke}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
          <polygon points="94,-78 72,-78 86,-56" fill="${palette.stroke}"/>
        </g>`;
    case "workflow_steps":
      return `
        <g transform="translate(${cx}, ${cy}) scale(${s})">
          <rect x="-124" y="-76" width="84" height="62" rx="14" fill="${palette.primary}" stroke="${palette.stroke}" stroke-width="5"/>
          <rect x="-20" y="-18" width="84" height="62" rx="14" fill="${palette.secondary}" stroke="${palette.stroke}" stroke-width="5"/>
          <rect x="44" y="-88" width="84" height="62" rx="14" fill="${palette.accent}" stroke="${palette.stroke}" stroke-width="5"/>
          <path d="M-40 -45 C-8 -45, -28 12, -20 12" fill="none" stroke="${palette.stroke}" stroke-width="6" stroke-linecap="round"/>
          <path d="M64 12 C96 12, 86 -26, 86 -26" fill="none" stroke="${palette.stroke}" stroke-width="6" stroke-linecap="round"/>
          <circle cx="-82" cy="-45" r="11" fill="#ffffff"/>
          <circle cx="22" cy="13" r="11" fill="#ffffff"/>
          <circle cx="86" cy="-57" r="11" fill="#ffffff"/>
        </g>`;
    case "rocket_cta":
      return `
        <g transform="translate(${cx}, ${cy}) scale(${s})">
          <path d="M0 -114 C44 -72, 52 -16, 42 44 L-42 44 C-52 -16, -44 -72, 0 -114 Z" fill="${palette.surface}" stroke="${palette.stroke}" stroke-width="6"/>
          <path d="M-42 6 L-76 52 L-38 46 Z" fill="${palette.primary}" stroke="${palette.stroke}" stroke-width="5" stroke-linejoin="round"/>
          <path d="M42 6 L76 52 L38 46 Z" fill="${palette.primary}" stroke="${palette.stroke}" stroke-width="5" stroke-linejoin="round"/>
          <circle cx="0" cy="-34" r="22" fill="${palette.secondary}" stroke="${palette.stroke}" stroke-width="5"/>
          <path d="M-20 46 Q0 104 20 46 Z" fill="${palette.accent}"/>
          <circle cx="-88" cy="-70" r="9" fill="${palette.accent}"/>
          <circle cx="92" cy="-56" r="12" fill="${palette.secondary}"/>
        </g>`;
    default:
      return `
        <g transform="translate(${cx}, ${cy}) scale(${s})">
          <circle cx="0" cy="-26" r="64" fill="${palette.accent}" stroke="${palette.stroke}" stroke-width="6"/>
          <path d="M-26 32 L26 32 L20 68 L-20 68 Z" fill="${palette.surface}" stroke="${palette.stroke}" stroke-width="5" stroke-linejoin="round"/>
          <line x1="-18" y1="78" x2="18" y2="78" stroke="${palette.stroke}" stroke-width="6" stroke-linecap="round"/>
          <path d="M-16 -24 Q0 -44 16 -24" fill="none" stroke="${palette.stroke}" stroke-width="5" stroke-linecap="round"/>
          <line x1="0" y1="-112" x2="0" y2="-98" stroke="${palette.accent}" stroke-width="7" stroke-linecap="round"/>
          <line x1="-88" y1="-64" x2="-74" y2="-56" stroke="${palette.primary}" stroke-width="7" stroke-linecap="round"/>
          <line x1="88" y1="-64" x2="74" y2="-56" stroke="${palette.secondary}" stroke-width="7" stroke-linecap="round"/>
        </g>`;
  }
}

export function renderLocalStudioIllustrationSvg(input: {
  scene: Pick<
    ScriptScene,
    "sceneNumber" | "label" | "narration" | "visualCue" | "voiceEmotion"
  >;
  topic?: string;
  styleId: AiImageStyleId;
  aspectRatio: VideoAspectRatio;
  seed: number;
}): string {
  const { width, height } = resolveAiImageDimensions(input.aspectRatio);
  const isLandscape = input.aspectRatio === "16:9";
  const motif = detectLocalIllustrationMotif(input.scene, input.topic);
  const variant = Math.abs(input.seed) % 4;
  const emotion = input.scene.voiceEmotion ?? "conversational";
  const mouthPath =
    emotion === "enthusiastic"
      ? "M-16 14 Q0 30 16 14"
      : emotion === "empathetic"
        ? "M-13 20 Q0 12 13 20"
        : emotion === "curious"
          ? "M-9 18 Q0 23 9 16"
          : emotion === "authoritative"
            ? "M-14 18 L14 18"
            : "M-14 16 Q0 24 14 16";

  const charX = isLandscape ? width * 0.3 : width * 0.34;
  const charY = isLandscape ? height * 0.44 : height * 0.44;
  const propX = isLandscape ? width * 0.67 : width * 0.66;
  const propY = isLandscape ? height * 0.43 : height * 0.39;
  const propScale = isLandscape ? 1.05 : 0.72;
  const charScale = isLandscape ? 1.08 : 0.84;

  if (input.styleId === "comic_opinion_2d") {
    // Gaya Komik Stickman Hoodie 2D Cozy Webcomic (dinding krem hangat, jam dinding bulat, lukisan pot tanaman,
    // kasur/meja kayu taupe + lampu meja hangat + buku + gelas kopi, karakter kepala bulat putih + hoodie abu-abu + kaki stickman!)
    const ink = "#18181b";
    const wallLeft = "#dfd5bd";
    const wallRight = "#ece3cd";
    const floorTone = "#d2c6ad";
    const cornerX = Math.round(width * (isLandscape ? 0.56 : 0.62));
    const floorY = Math.round(height * 0.72);

    // Jam dinding bulat klasik + lukisan pot tanaman di dinding kiri (persis DNA gaya referensi!)
    const clockX = Math.round(width * (isLandscape ? 0.12 : 0.17));
    const clockY = Math.round(height * (isLandscape ? 0.16 : 0.13));
    const clockR = isLandscape ? 58 : 44;
    const frameX = Math.round(width * (isLandscape ? 0.23 : 0.34));
    const frameY = Math.round(height * (isLandscape ? 0.08 : 0.07));
    const frameW = isLandscape ? 82 : 66;
    const frameH = isLandscape ? 104 : 84;

    const wallDecorSvg = `
      <!-- Jam dinding bulat klasik -->
      <g transform="translate(${clockX}, ${clockY})">
        <circle cx="0" cy="0" r="${clockR}" fill="#9ca3af" stroke="${ink}" stroke-width="4.5"/>
        <circle cx="0" cy="0" r="${Math.round(clockR * 0.85)}" fill="#f3efe4" stroke="${ink}" stroke-width="3.2"/>
        <line x1="0" y1="${-Math.round(clockR * 0.72)}" x2="0" y2="${-Math.round(clockR * 0.58)}" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>
        <line x1="${Math.round(clockR * 0.72)}" y1="0" x2="${Math.round(clockR * 0.58)}" y2="0" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>
        <line x1="0" y1="${Math.round(clockR * 0.72)}" x2="0" y2="${Math.round(clockR * 0.58)}" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>
        <line x1="${-Math.round(clockR * 0.72)}" y1="0" x2="${-Math.round(clockR * 0.58)}" y2="0" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>
        <!-- Jarum jam (berubah lembut per scene) -->
        <line x1="0" y1="0" x2="0" y2="${-Math.round(clockR * 0.54)}" stroke="${ink}" stroke-width="3.8" stroke-linecap="round"/>
        <line x1="0" y1="0" x2="${Math.round(Math.cos((variant + 1) * 1.1) * clockR * 0.42)}" y2="${Math.round(Math.sin((variant + 1) * 1.1) * clockR * 0.42)}" stroke="${ink}" stroke-width="4.2" stroke-linecap="round"/>
        <circle cx="0" cy="0" r="4.5" fill="${ink}"/>
      </g>
      <!-- Bingkai lukisan pot tanaman minimalis -->
      <g transform="translate(${frameX}, ${frameY})">
        <path d="M${Math.round(frameW * 0.36)} 0 L${Math.round(frameW * 0.5)} -14 L${Math.round(frameW * 0.64)} 0" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
        <rect x="0" y="0" width="${frameW}" height="${frameH}" rx="3" fill="#a88b6b" stroke="${ink}" stroke-width="4"/>
        <rect x="9" y="9" width="${frameW - 18}" height="${frameH - 18}" fill="#f5efe0" stroke="${ink}" stroke-width="2.5"/>
        <!-- Pot & daun hijau muted -->
        <polygon points="${Math.round(frameW * 0.34)},${Math.round(frameH * 0.62)} ${Math.round(frameW * 0.66)},${Math.round(frameH * 0.62)} ${Math.round(frameW * 0.6)},${Math.round(frameH * 0.84)} ${Math.round(frameW * 0.4)},${Math.round(frameH * 0.84)}" fill="#b67a56" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
        <line x1="${Math.round(frameW * 0.5)}" y1="${Math.round(frameH * 0.62)}" x2="${Math.round(frameW * 0.5)}" y2="${Math.round(frameH * 0.28)}" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>
        <ellipse cx="${Math.round(frameW * 0.4)}" cy="${Math.round(frameH * 0.45)}" rx="10" ry="6" transform="rotate(-25 ${Math.round(frameW * 0.4)} ${Math.round(frameH * 0.45)})" fill="#7aa66e" stroke="${ink}" stroke-width="2.4"/>
        <ellipse cx="${Math.round(frameW * 0.61)}" cy="${Math.round(frameH * 0.42)}" rx="10" ry="6" transform="rotate(24 ${Math.round(frameW * 0.61)} ${Math.round(frameH * 0.42)})" fill="#7aa66e" stroke="${ink}" stroke-width="2.4"/>
        <ellipse cx="${Math.round(frameW * 0.5)}" cy="${Math.round(frameH * 0.28)}" rx="7" ry="10" fill="#8bb87e" stroke="${ink}" stroke-width="2.4"/>
      </g>
    `;

    // Ekspresi wajah minimalis bulat putih (dot eyes + alis tipis + garis mulut sederhana)
    const webcomicMouth =
      emotion === "enthusiastic"
        ? "M-13 18 Q0 30 13 18"
        : emotion === "empathetic"
          ? "M-12 24 Q0 16 12 24"
          : emotion === "curious"
            ? "M-7 21 A6 6 0 1 0 7 21 A6 6 0 1 0 -7 21"
            : "M-14 20 Q0 22 14 19";
    const leftBrow =
      emotion === "empathetic"
        ? "M-22 -18 Q-14 -23 -6 -16"
        : "M-22 -20 Q-14 -25 -6 -20";
    const rightBrow =
      emotion === "empathetic"
        ? "M6 -16 Q14 -23 22 -18"
        : "M6 -20 Q14 -25 22 -20";

    // Pilih komposisi ruang cozy sesuai motif narasi (Bedroom / Study Desk / Cozy Board)
    const isBedroomLayout =
      motif === "phone_social" ||
      (motif === "lightbulb_focus" && variant % 2 === 0);
    const isStudyDeskLayout =
      motif === "diploma_graduate" ||
      motif === "paycheck_money" ||
      motif === "coding_bug" ||
      motif === "office_desk" ||
      motif === "growth_chart" ||
      motif === "workflow_steps";

    // Lampu meja hangat di sisi kanan (signature cozy ambient light!)
    const lampBaseX = Math.round(width * (isLandscape ? 0.91 : 0.85));
    const lampTableY = Math.round(height * 0.72);
    const cozyLampSvg = `
      <g>
        <!-- Cahaya lembut lampu meja -->
        <radialGradient id="lampglow" cx="50%" cy="40%" r="55%">
          <stop offset="0%" stop-color="#fde68a" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#fde68a" stop-opacity="0"/>
        </radialGradient>
        <circle cx="${lampBaseX}" cy="${lampTableY - 120}" r="${isLandscape ? 190 : 140}" fill="url(#lampglow)"/>
        <!-- Nakas / meja kecil kanan -->
        <rect x="${lampBaseX - 150}" y="${lampTableY}" width="240" height="${height - lampTableY + 10}" rx="4" fill="#9c8064" stroke="${ink}" stroke-width="4.5"/>
        <rect x="${lampBaseX - 160}" y="${lampTableY - 12}" width="256" height="22" rx="4" fill="#b19476" stroke="${ink}" stroke-width="4.5"/>
        <rect x="${lampBaseX - 126}" y="${lampTableY + 34}" width="188" height="62" rx="3" fill="#8f7459" stroke="${ink}" stroke-width="3.5"/>
        <circle cx="${lampBaseX - 32}" cy="${lampTableY + 65}" r="7" fill="#c7ae91" stroke="${ink}" stroke-width="3"/>
        <!-- Buku terbuka + gelas kopi -->
        <path d="M${lampBaseX - 140} ${lampTableY - 10} Q${lampBaseX - 104} ${lampTableY - 26} ${lampBaseX - 72} ${lampTableY - 10} Q${lampBaseX - 42} ${lampTableY - 26} ${lampBaseX - 16} ${lampTableY - 10} L${lampBaseX - 24} ${lampTableY + 6} L${lampBaseX - 134} ${lampTableY + 6} Z" fill="#f7f2e7" stroke="${ink}" stroke-width="3.5" stroke-linejoin="round"/>
        <rect x="${lampBaseX - 44}" y="${lampTableY - 52}" width="36" height="42" rx="5" fill="#d8cfc0" stroke="${ink}" stroke-width="3.5"/>
        <path d="M${lampBaseX - 8} ${lampTableY - 44} C${lampBaseX + 6} ${lampTableY - 44}, ${lampBaseX + 6} ${lampTableY - 20}, ${lampBaseX - 8} ${lampTableY - 20}" fill="none" stroke="${ink}" stroke-width="3.5"/>
        <!-- Tiang & kap lampu krem hangat -->
        <ellipse cx="${lampBaseX + 26}" cy="${lampTableY - 12}" rx="30" ry="9" fill="#8b735b" stroke="${ink}" stroke-width="4"/>
        <rect x="${lampBaseX + 19}" y="${lampTableY - 96}" width="14" height="84" fill="#a89078" stroke="${ink}" stroke-width="4"/>
        <polygon points="${lampBaseX - 16},${lampTableY - 190} ${lampBaseX + 68},${lampTableY - 190} ${lampBaseX + 86},${lampTableY - 92} ${lampBaseX - 34},${lampTableY - 92}" fill="#e6c687" stroke="${ink}" stroke-width="4.5" stroke-linejoin="round"/>
      </g>
    `;

    let mainSceneSvg = "";

    if (isBedroomLayout) {
      // Komposisi 1: Kamar Cozy di atas kasur dengan selimut taupe, sprei biru muted, bantal, karakter stickman-hoodie + HP & ikon pastel!
      const charCx = Math.round(width * (isLandscape ? 0.65 : 0.56));
      const charCy = Math.round(height * (isLandscape ? 0.43 : 0.45));
      const cScale = isLandscape ? 1.0 : 0.82;
      mainSceneSvg = `
        <!-- Headboard & Kasur Cozy -->
        <rect x="${Math.round(width * 0.53)}" y="${Math.round(height * 0.34)}" width="${Math.round(width * 0.32)}" height="${Math.round(height * 0.34)}" rx="8" fill="#a88c6f" stroke="${ink}" stroke-width="4.5"/>
        <!-- Sprei biru muted -->
        <polygon points="${Math.round(width * 0.04)},${Math.round(height * 0.64)} ${Math.round(width * 0.85)},${Math.round(height * 0.57)} ${Math.round(width * 0.85)},${Math.round(height * 0.88)} ${Math.round(width * 0.04)},${Math.round(height * 0.96)}" fill="#708fad" stroke="${ink}" stroke-width="4.5" stroke-linejoin="round"/>
        <!-- Bantal sandaran -->
        <ellipse cx="${charCx + 28}" cy="${charCy + 68}" rx="${Math.round(138 * cScale)}" ry="${Math.round(74 * cScale)}" fill="#d1c9ba" stroke="${ink}" stroke-width="4.5"/>
        <!-- Kaki stickman santai rapi di kasur (menjulur ke bawah selimut) -->
        <path d="M${charCx - 96} ${charCy + 162} L${charCx - 216} ${charCy + 112} L${charCx - 284} ${charCy + 206}" fill="none" stroke="${ink}" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M${charCx - 86} ${charCy + 186} L${charCx - 252} ${charCy + 216}" fill="none" stroke="${ink}" stroke-width="7.5" stroke-linecap="round"/>
        <!-- Selimut cokelat taupe lembut menutupi ujung kaki di sisi kiri -->
        <path d="M-10 ${Math.round(height * 0.63)} Q${Math.round(width * 0.16)} ${Math.round(height * 0.55)} ${Math.round(width * 0.31)} ${Math.round(height * 0.64)} Q${Math.round(width * 0.42)} ${Math.round(height * 0.72)} ${Math.round(width * 0.50)} ${height + 10} L-10 ${height + 10} Z" fill="#8b7a68" stroke="${ink}" stroke-width="4.5" stroke-linejoin="round"/>
        <path d="M${Math.round(width * 0.08)} ${Math.round(height * 0.72)} Q${Math.round(width * 0.22)} ${Math.round(height * 0.68)} ${Math.round(width * 0.34)} ${Math.round(height * 0.79)}" fill="none" stroke="${ink}" stroke-width="3" opacity="0.4" stroke-linecap="round"/>
        <!-- Karakter Stickman-Hoodie Abu-Abu -->
        <g transform="translate(${charCx}, ${charCy}) scale(${cScale})">
          <!-- Badan Hoodie Abu-Abu tersandar santai -->
          <path d="M-98 118 C-90 52, -36 16, 26 22 C74 26, 92 68, 76 128 C58 176, -18 192, -88 174 C-104 166, -104 140, -98 118 Z" fill="#9ca3af" stroke="${ink}" stroke-width="4.8" stroke-linejoin="round"/>
          <!-- Kerah hood santai -->
          <path d="M-42 26 Q14 58 64 38" fill="none" stroke="${ink}" stroke-width="4.2" stroke-linecap="round"/>
          <!-- Lengan hoodie memegang ponsel -->
          <path d="M10 56 C-16 102, -62 114, -106 86" fill="none" stroke="${ink}" stroke-width="32" stroke-linecap="round"/>
          <path d="M12 52 C-16 98, -68 118, -112 88" fill="none" stroke="#9ca3af" stroke-width="24" stroke-linecap="round"/>
          <path d="M-98 86 L-114 78" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/>
          <!-- Ponsel gelap -->
          <rect x="-152" y="18" width="44" height="74" rx="8" transform="rotate(-14 -130 55)" fill="#374151" stroke="${ink}" stroke-width="4.5"/>
          <circle cx="-112" cy="84" r="14" fill="#ffffff" stroke="${ink}" stroke-width="4"/>
          <!-- Kepala bulat putih murni -->
          <circle cx="8" cy="-48" r="82" fill="#ffffff" stroke="${ink}" stroke-width="5"/>
          <path d="${leftBrow}" transform="translate(-14, -56)" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
          <path d="${rightBrow}" transform="translate(10, -54)" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
          <circle cx="-26" cy="-48" r="6" fill="${ink}"/>
          <circle cx="14" cy="-44" r="6" fill="${ink}"/>
          <path d="${webcomicMouth}" transform="translate(-8, -38)" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/>
        </g>
        <!-- Ikon sosial media pastel mengambang di atas ponsel -->
        <g transform="translate(${charCx - 178}, ${charCy - 108})">
          <rect x="-22" y="-20" width="44" height="36" rx="8" fill="#d97373" stroke="${ink}" stroke-width="3.6"/>
          <path d="M0 6 C-12 -2, -10 -12, -2 -10 C0 -9, 0 -7, 0 -7 C0 -7, 0 -9, 2 -10 C10 -12, 12 -2, 0 6 Z" fill="none" stroke="${ink}" stroke-width="3"/>
          <rect x="18" y="34" width="44" height="34" rx="8" fill="#7096bf" stroke="${ink}" stroke-width="3.6"/>
          <circle cx="31" cy="51" r="2.8" fill="${ink}"/><circle cx="40" cy="51" r="2.8" fill="${ink}"/><circle cx="49" cy="51" r="2.8" fill="${ink}"/>
          <rect x="-24" y="76" width="46" height="34" rx="8" fill="#8ab87a" stroke="${ink}" stroke-width="3.6"/>
          <polygon points="-6,85 10,93 -6,101" fill="none" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
          <circle cx="42" cy="108" r="14" fill="#e0c068" stroke="${ink}" stroke-width="3.4"/>
        </g>
        ${cozyLampSvg}
      `;
    } else if (isStudyDeskLayout) {
      // Komposisi 2: Meja Kerja / Belajar Cozy dengan karakter Stickman-Hoodie + Properti Topik (Ijazah, Amplop Gaji, Laptop, Grafik, Berkas)!
      const deskY = Math.round(height * 0.64);
      const charCx = Math.round(width * (isLandscape ? 0.34 : 0.36));
      const charCy = Math.round(deskY - 122);
      const propCx = Math.round(width * (isLandscape ? 0.62 : 0.66));
      const propCy = Math.round(deskY - 96);
      const cScale = isLandscape ? 0.96 : 0.78;
      const propSvg = renderLocalPropSvg(motif, propCx, propCy, propScale * 0.94, {
        primary: "#708fad",
        secondary: "#8ab87a",
        accent: "#e0c068",
        stroke: ink,
        surface: "#f5efe0",
      });
      mainSceneSvg = `
        <!-- Karakter Stickman-Hoodie duduk di belakang meja kayu cozy -->
        <g transform="translate(${charCx}, ${charCy}) scale(${cScale})">
          <!-- Sandaran kursi -->
          <rect x="-62" y="-12" width="124" height="142" rx="14" fill="#708fad" stroke="${ink}" stroke-width="4.5"/>
          <!-- Badan Hoodie Abu-Abu -->
          <path d="M-74 134 C-78 48, -42 18, 0 18 C42 18, 78 48, 74 134 Z" fill="#9ca3af" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/>
          <path d="M-36 26 Q0 54 36 26" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
          <!-- Kepala bulat putih murni -->
          <circle cx="0" cy="-54" r="76" fill="#ffffff" stroke="${ink}" stroke-width="5"/>
          <path d="${leftBrow}" transform="translate(-8, -60)" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
          <path d="${rightBrow}" transform="translate(8, -60)" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
          <circle cx="-18" cy="-52" r="5.8" fill="${ink}"/>
          <circle cx="20" cy="-52" r="5.8" fill="${ink}"/>
          <path d="${webcomicMouth}" transform="translate(2, -44)" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/>
          <!-- Lengan hoodie menunjuk/mengamati prop di meja -->
          <path d="M56 76 Q104 94 128 84" fill="none" stroke="${ink}" stroke-width="28" stroke-linecap="round"/>
          <path d="M56 76 Q104 94 128 84" fill="none" stroke="#9ca3af" stroke-width="19" stroke-linecap="round"/>
          <circle cx="136" cy="82" r="13" fill="#ffffff" stroke="${ink}" stroke-width="4"/>
        </g>
        <!-- Meja kayu hangat penuh -->
        <rect x="${Math.round(width * 0.06)}" y="${deskY}" width="${Math.round(width * 0.72)}" height="28" rx="6" fill="#b19476" stroke="${ink}" stroke-width="4.8"/>
        <rect x="${Math.round(width * 0.1)}" y="${deskY + 28}" width="24" height="${height - deskY}" fill="#8f7459" stroke="${ink}" stroke-width="4.5"/>
        <rect x="${Math.round(width * 0.68)}" y="${deskY + 28}" width="24" height="${height - deskY}" fill="#8f7459" stroke="${ink}" stroke-width="4.5"/>
        <!-- Kaki stickman tipis di bawah meja -->
        <path d="M${charCx - 20} ${deskY + 28} L${charCx - 38} ${deskY + 130} M${charCx + 20} ${deskY + 28} L${charCx + 36} ${deskY + 130}" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>
        <!-- Properti pastel sesuai topik di atas meja -->
        ${propSvg}
        ${cozyLampSvg}
      `;
    } else {
      // Komposisi 3: Ruang Presentasi / Papan Cozy (Guru/Kelas, Timbangan, Peringatan, Solusi/Roket)
      const charCx = Math.round(width * (isLandscape ? 0.26 : 0.28));
      const charCy = Math.round(floorY - 122);
      const propCx = Math.round(width * (isLandscape ? 0.62 : 0.64));
      const propCy = Math.round(height * 0.45);
      const cScale = isLandscape ? 0.94 : 0.78;
      const propSvg = renderLocalPropSvg(motif, propCx, propCy, propScale * 1.0, {
        primary: "#708fad",
        secondary: "#8ab87a",
        accent: "#e0c068",
        stroke: ink,
        surface: "#f5efe0",
      });
      mainSceneSvg = `
        <ellipse cx="${charCx}" cy="${floorY + 10}" rx="${Math.round(62 * cScale)}" ry="12" fill="${ink}" opacity="0.16"/>
        <ellipse cx="${propCx}" cy="${floorY + 12}" rx="${Math.round(126 * propScale)}" ry="14" fill="${ink}" opacity="0.16"/>
        ${propSvg}
        <!-- Karakter Stickman-Hoodie berdiri menunjuk papan/prop -->
        <g transform="translate(${charCx}, ${charCy}) scale(${cScale})">
          <!-- Kaki stickman tipis + sepatu oval -->
          <line x1="-18" y1="68" x2="-34" y2="140" stroke="${ink}" stroke-width="7.5" stroke-linecap="round"/>
          <line x1="18" y1="68" x2="36" y2="140" stroke="${ink}" stroke-width="7.5" stroke-linecap="round"/>
          <ellipse cx="-42" cy="144" rx="18" ry="8" fill="#ffffff" stroke="${ink}" stroke-width="4.5"/>
          <ellipse cx="46" cy="144" rx="18" ry="8" fill="#ffffff" stroke="${ink}" stroke-width="4.5"/>
          <!-- Badan Hoodie Abu-Abu -->
          <path d="M-46 -18 L46 -18 L54 72 L-54 72 Z" fill="#9ca3af" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/>
          <path d="M-26 -16 Q0 8 26 -16" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
          <!-- Saku depan hoodie -->
          <path d="M-26 34 L26 34 L32 62 L-32 62 Z" fill="#8b929e" stroke="${ink}" stroke-width="3.5" stroke-linejoin="round"/>
          <!-- Lengan hoodie -->
          <path d="M44 4 L96 -22" stroke="${ink}" stroke-width="24" stroke-linecap="round"/>
          <path d="M44 4 L96 -22" stroke="#9ca3af" stroke-width="15" stroke-linecap="round"/>
          <circle cx="104" cy="-26" r="12" fill="#ffffff" stroke="${ink}" stroke-width="4"/>
          <path d="M-44 6 L-64 46" stroke="${ink}" stroke-width="24" stroke-linecap="round"/>
          <path d="M-44 6 L-64 46" stroke="#9ca3af" stroke-width="15" stroke-linecap="round"/>
          <circle cx="-68" cy="52" r="11" fill="#ffffff" stroke="${ink}" stroke-width="4"/>
          <!-- Kepala bulat putih murni -->
          <circle cx="0" cy="-76" r="64" fill="#ffffff" stroke="${ink}" stroke-width="5"/>
          <path d="${leftBrow}" transform="translate(-4, -80) scale(0.86)" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
          <path d="${rightBrow}" transform="translate(8, -80) scale(0.86)" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
          <circle cx="-14" cy="-74" r="5.5" fill="${ink}"/>
          <circle cx="20" cy="-74" r="5.5" fill="${ink}"/>
          <path d="${webcomicMouth}" transform="translate(4, -68) scale(0.88)" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/>
        </g>
      `;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <!-- Dinding kamar krem-beige hangat 2 sisi (gaya cozy webcomic) -->
      <rect x="0" y="0" width="${cornerX}" height="${floorY}" fill="${wallLeft}"/>
      <rect x="${cornerX}" y="0" width="${width - cornerX}" height="${floorY}" fill="${wallRight}"/>
      <line x1="${cornerX}" y1="0" x2="${cornerX}" y2="${floorY}" stroke="${ink}" stroke-width="3.5" opacity="0.72"/>
      <!-- Lantai kayu / karpet hangat -->
      <rect x="0" y="${floorY}" width="${width}" height="${height - floorY}" fill="${floorTone}"/>
      <line x1="0" y1="${floorY}" x2="${width}" y2="${floorY}" stroke="${ink}" stroke-width="4"/>
      ${wallDecorSvg}
      ${mainSceneSvg}
    </svg>`;
  }

  if (input.styleId === "stickman") {
    const accents = ["#facc15", "#22d3ee", "#f472b6", "#34d399"];
    const accent = accents[variant];
    const propSvg = renderLocalPropSvg(motif, propX, propY, propScale, {
      primary: accent,
      secondary: "#38bdf8",
      accent: "#fde047",
      stroke: "#111827",
      surface: "#ffffff",
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <pattern id="grid" width="36" height="36" patternUnits="userSpaceOnUse">
          <circle cx="18" cy="18" r="1.4" fill="#cbd5e1"/>
        </pattern>
      </defs>
      <rect width="${width}" height="${height}" fill="#faf8f2"/>
      <rect width="${width}" height="${height}" fill="url(#grid)" opacity="0.65"/>
      <ellipse cx="${charX}" cy="${charY + 135 * charScale}" rx="${92 * charScale}" ry="16" fill="#e2e8f0"/>
      <ellipse cx="${propX}" cy="${propY + 120 * propScale}" rx="${110 * propScale}" ry="18" fill="#e2e8f0"/>
      <rect x="${charX - 74}" y="${charY - 122}" width="148" height="26" rx="13" fill="${accent}" opacity="0.45"/>
      ${propSvg}
      <g transform="translate(${charX}, ${charY}) scale(${charScale})" stroke="#111827" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" fill="none">
        <circle cx="0" cy="-68" r="42" fill="#ffffff"/>
        <circle cx="-13" cy="-74" r="4" fill="#111827"/>
        <circle cx="13" cy="-74" r="4" fill="#111827"/>
        <path d="${mouthPath}" transform="translate(0, -68)" stroke-width="5"/>
        <line x1="0" y1="-26" x2="0" y2="66"/>
        <path d="M0 -8 L-54 24 M0 -8 L64 -26"/>
        <path d="M0 66 L-40 132 M0 66 L42 132"/>
      </g>
      <rect x="0" y="${Math.round(height * 0.74)}" width="${width}" height="${Math.round(height * 0.26)}" fill="#faf8f2" opacity="0.82"/>
    </svg>`;
  }

  if (input.styleId === "cartoon_2d") {
    const skyPalettes = [
      { top: "#38bdf8", mid: "#818cf8", floor: "#1e1b4b", shirt: "#f97316", primary: "#f59e0b", secondary: "#22d3ee", accent: "#fde047" },
      { top: "#34d399", mid: "#3b82f6", floor: "#0f172a", shirt: "#ec4899", primary: "#fb7185", secondary: "#38bdf8", accent: "#facc15" },
      { top: "#fb923c", mid: "#a855f7", floor: "#1e1b4b", shirt: "#06b6d4", primary: "#34d399", secondary: "#f472b6", accent: "#fde047" },
      { top: "#60a5fa", mid: "#c084fc", floor: "#172554", shirt: "#10b981", primary: "#fbbf24", secondary: "#38bdf8", accent: "#fb7185" },
    ];
    const pal = skyPalettes[variant];
    const propSvg = renderLocalPropSvg(motif, propX, propY, propScale, {
      primary: pal.primary,
      secondary: pal.secondary,
      accent: pal.accent,
      stroke: "#1e293b",
      surface: "#fffbeb",
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${pal.top}"/>
          <stop offset="68%" stop-color="${pal.mid}"/>
          <stop offset="100%" stop-color="${pal.floor}"/>
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#bg)"/>
      <circle cx="${Math.round(width * 0.16)}" cy="${Math.round(height * 0.14)}" r="74" fill="#ffffff" opacity="0.16"/>
      <circle cx="${Math.round(width * 0.84)}" cy="${Math.round(height * 0.18)}" r="96" fill="#ffffff" opacity="0.12"/>
      <ellipse cx="${width / 2}" cy="${Math.round(height * 0.68)}" rx="${Math.round(width * 0.56)}" ry="${Math.round(height * 0.14)}" fill="${pal.floor}" opacity="0.58"/>
      ${propSvg}
      <g transform="translate(${charX}, ${charY}) scale(${charScale})">
        <ellipse cx="0" cy="132" rx="68" ry="15" fill="#0f172a" opacity="0.35"/>
        <rect x="-46" y="-8" width="92" height="104" rx="34" fill="${pal.shirt}" stroke="#1e293b" stroke-width="6"/>
        <path d="M-42 22 L-82 54" stroke="${pal.shirt}" stroke-width="22" stroke-linecap="round"/>
        <path d="M42 18 L86 -14" stroke="${pal.shirt}" stroke-width="22" stroke-linecap="round"/>
        <circle cx="-84" cy="56" r="14" fill="#fed7aa" stroke="#1e293b" stroke-width="5"/>
        <circle cx="88" cy="-16" r="14" fill="#fed7aa" stroke="#1e293b" stroke-width="5"/>
        <circle cx="0" cy="-64" r="52" fill="#fed7aa" stroke="#1e293b" stroke-width="6"/>
        <path d="M-50 -74 C-44 -126, 46 -126, 52 -72 C34 -90, -24 -94, -50 -74 Z" fill="#1e293b"/>
        <circle cx="-17" cy="-68" r="7" fill="#1e293b"/>
        <circle cx="17" cy="-68" r="7" fill="#1e293b"/>
        <circle cx="-15" cy="-70" r="2.4" fill="#ffffff"/>
        <circle cx="19" cy="-70" r="2.4" fill="#ffffff"/>
        <circle cx="-28" cy="-54" r="7" fill="#fb7185" opacity="0.45"/>
        <circle cx="28" cy="-54" r="7" fill="#fb7185" opacity="0.45"/>
        <path d="${mouthPath}" transform="translate(0, -64)" fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>
        <rect x="-32" y="90" width="24" height="40" rx="10" fill="#1e293b"/>
        <rect x="8" y="90" width="24" height="40" rx="10" fill="#1e293b"/>
      </g>
      <rect x="0" y="${Math.round(height * 0.74)}" width="${width}" height="${Math.round(height * 0.26)}" fill="${pal.floor}" opacity="0.72"/>
    </svg>`;
  }

  if (input.styleId === "cinematic") {
    const tones = [
      { bg1: "#090d1a", bg2: "#1e1b4b", beam: "#38bdf8", accent: "#f59e0b" },
      { bg1: "#0c0a14", bg2: "#3b0764", beam: "#e879f9", accent: "#22d3ee" },
      { bg1: "#08121a", bg2: "#134e4a", beam: "#34d399", accent: "#fbbf24" },
      { bg1: "#140a10", bg2: "#4c0519", beam: "#fb7185", accent: "#38bdf8" },
    ];
    const tone = tones[variant];
    const propSvg = renderLocalPropSvg(motif, propX, propY, propScale, {
      primary: tone.beam,
      secondary: "#818cf8",
      accent: tone.accent,
      stroke: "#e2e8f0",
      surface: "#1e293b",
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="cbg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${tone.bg1}"/>
          <stop offset="100%" stop-color="${tone.bg2}"/>
        </linearGradient>
        <radialGradient id="spot" cx="50%" cy="35%" r="55%">
          <stop offset="0%" stop-color="${tone.beam}" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="${tone.bg1}" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#cbg)"/>
      <rect width="${width}" height="${height}" fill="url(#spot)"/>
      <polygon points="${width * 0.2},0 ${width * 0.55},0 ${width * 0.85},${height * 0.72} ${width * 0.05},${height * 0.72}" fill="${tone.beam}" opacity="0.08"/>
      ${propSvg}
      <g transform="translate(${charX}, ${charY}) scale(${charScale})" opacity="0.92">
        <circle cx="0" cy="-64" r="44" fill="#0f172a" stroke="${tone.beam}" stroke-width="3.5"/>
        <path d="M-56 112 C-54 12, -34 -16, 0 -16 C34 -16, 54 12, 56 112 Z" fill="#0f172a" stroke="${tone.beam}" stroke-width="3.5"/>
      </g>
      <rect x="0" y="${Math.round(height * 0.74)}" width="${width}" height="${Math.round(height * 0.26)}" fill="#050814" opacity="0.84"/>
    </svg>`;
  }

  if (input.styleId === "anime_ghibli") {
    const skies = [
      { top: "#4f9fd8", mid: "#9bd3ee", horizon: "#fbe4b4", hillBack: "#5c9e78", hillFront: "#3f7d59", jacket: "#4f6d9a" },
      { top: "#5b86c5", mid: "#c7a9d4", horizon: "#f9cda3", hillBack: "#5a8c7b", hillFront: "#3a6b5c", jacket: "#9a5a4f" },
      { top: "#3d8cc4", mid: "#88c9e8", horizon: "#fff1c9", hillBack: "#68ab6c", hillFront: "#488552", jacket: "#5f7d52" },
      { top: "#4c78a8", mid: "#f0a988", horizon: "#fde2a8", hillBack: "#6d7d62", hillFront: "#495944", jacket: "#4a5d7a" },
    ];
    const pal = skies[variant];
    const propSvg = renderLocalPropSvg(motif, propX, propY, propScale, {
      primary: "#f59e0b",
      secondary: "#4f9fd8",
      accent: "#fef3c7",
      stroke: "#2d3b4e",
      surface: "#fffaf0",
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="ghibliSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${pal.top}"/>
          <stop offset="56%" stop-color="${pal.mid}"/>
          <stop offset="100%" stop-color="${pal.horizon}"/>
        </linearGradient>
        <radialGradient id="ghibliSun" cx="76%" cy="22%" r="36%">
          <stop offset="0%" stop-color="#fffbeb" stop-opacity="0.92"/>
          <stop offset="45%" stop-color="#fde68a" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="#fde68a" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#ghibliSky)"/>
      <rect width="${width}" height="${height}" fill="url(#ghibliSun)"/>
      <!-- Awan Ghibli berlapis lembut -->
      <g fill="#fffdf7" opacity="0.9">
        <circle cx="${Math.round(width * 0.18)}" cy="${Math.round(height * 0.22)}" r="56"/>
        <circle cx="${Math.round(width * 0.23)}" cy="${Math.round(height * 0.20)}" r="72"/>
        <circle cx="${Math.round(width * 0.29)}" cy="${Math.round(height * 0.23)}" r="50"/>
        <circle cx="${Math.round(width * 0.72)}" cy="${Math.round(height * 0.27)}" r="48"/>
        <circle cx="${Math.round(width * 0.78)}" cy="${Math.round(height * 0.24)}" r="66"/>
        <circle cx="${Math.round(width * 0.84)}" cy="${Math.round(height * 0.27)}" r="44"/>
      </g>
      <!-- Perbukitan lukis tangan -->
      <path d="M0 ${Math.round(height * 0.66)} Q${Math.round(width * 0.26)} ${Math.round(height * 0.50)} ${Math.round(width * 0.56)} ${Math.round(height * 0.64)} T${width} ${Math.round(height * 0.58)} L${width} ${height} L0 ${height} Z" fill="${pal.hillBack}"/>
      <path d="M0 ${Math.round(height * 0.74)} Q${Math.round(width * 0.34)} ${Math.round(height * 0.62)} ${Math.round(width * 0.68)} ${Math.round(height * 0.74)} T${width} ${Math.round(height * 0.70)} L${width} ${height} L0 ${height} Z" fill="${pal.hillFront}"/>
      ${propSvg}
      <!-- Protagonis Anime 2D hangat -->
      <g transform="translate(${charX}, ${charY}) scale(${charScale})">
        <ellipse cx="0" cy="134" rx="66" ry="14" fill="#1e3a2f" opacity="0.34"/>
        <path d="M-46 112 L-38 -2 C-34 -22, 34 -22, 38 -2 L46 112 Z" fill="${pal.jacket}" stroke="#2d3b4e" stroke-width="4.5" stroke-linejoin="round"/>
        <path d="M-16 -6 L0 26 L16 -6 Z" fill="#fef3c7" stroke="#2d3b4e" stroke-width="3.2"/>
        <circle cx="0" cy="-58" r="46" fill="#fde3c8" stroke="#2d3b4e" stroke-width="4.2"/>
        <path d="M-48 -64 C-46 -116, 48 -116, 50 -62 C38 -84, 16 -86, 4 -74 C-8 -88, -32 -86, -48 -64 Z" fill="#2c3445" stroke="#1f2937" stroke-width="3.5"/>
        <ellipse cx="-16" cy="-56" rx="5.5" ry="7.5" fill="#1f2937"/>
        <ellipse cx="16" cy="-56" rx="5.5" ry="7.5" fill="#1f2937"/>
        <circle cx="-14" cy="-59" r="2.2" fill="#ffffff"/>
        <circle cx="18" cy="-59" r="2.2" fill="#ffffff"/>
        <ellipse cx="-26" cy="-45" rx="7" ry="4" fill="#f472b6" opacity="0.32"/>
        <ellipse cx="26" cy="-45" rx="7" ry="4" fill="#f472b6" opacity="0.32"/>
        <path d="${mouthPath}" transform="translate(0, -56)" fill="none" stroke="#2d3b4e" stroke-width="4" stroke-linecap="round"/>
      </g>
    </svg>`;
  }

  if (input.styleId === "isometric_3d") {
    const studioTones = [
      { bgTop: "#f5f3ff", bgBot: "#e0f2fe", deckTop: "#ffffff", deckLeft: "#cbd5e1", deckRight: "#94a3b8", accent: "#6366f1", sweater: "#f472b6", mint: "#34d399" },
      { bgTop: "#fff7ed", bgBot: "#fef3c7", deckTop: "#ffffff", deckLeft: "#e2e8f0", deckRight: "#cbd5e1", accent: "#f97316", sweater: "#38bdf8", mint: "#a78bfa" },
      { bgTop: "#ecfdf5", bgBot: "#e0f2fe", deckTop: "#ffffff", deckLeft: "#cbd5e1", deckRight: "#94a3b8", accent: "#10b981", sweater: "#818cf8", mint: "#fb923c" },
      { bgTop: "#fdf2f8", bgBot: "#ede9fe", deckTop: "#ffffff", deckLeft: "#d8b4fe", deckRight: "#a78bfa", accent: "#ec4899", sweater: "#2dd4bf", mint: "#fbbf24" },
    ];
    const st = studioTones[variant];
    const isoCx = Math.round(width * 0.5);
    const isoCy = Math.round(height * 0.62);
    const isoRx = Math.round(width * 0.36);
    const isoRy = Math.round(height * 0.14);
    const propSvg = renderLocalPropSvg(motif, propX, propY, propScale * 0.96, {
      primary: st.accent,
      secondary: st.mint,
      accent: "#fbbf24",
      stroke: "#334155",
      surface: "#ffffff",
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="isoBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${st.bgTop}"/>
          <stop offset="100%" stop-color="${st.bgBot}"/>
        </linearGradient>
        <radialGradient id="clayHead" cx="35%" cy="30%" r="68%">
          <stop offset="0%" stop-color="#fff1e6"/>
          <stop offset="70%" stop-color="#fed7aa"/>
          <stop offset="100%" stop-color="#f3b683"/>
        </radialGradient>
        <radialGradient id="clayBody" cx="32%" cy="28%" r="72%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#0f172a" stop-opacity="0.16"/>
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#isoBg)"/>
      <!-- Ornamen clay pastel mengambang -->
      <circle cx="${Math.round(width * 0.14)}" cy="${Math.round(height * 0.2)}" r="54" fill="${st.mint}" opacity="0.28"/>
      <circle cx="${Math.round(width * 0.86)}" cy="${Math.round(height * 0.22)}" r="68" fill="${st.accent}" opacity="0.2"/>
      <!-- Bayangan lembut diorama isometrik -->
      <ellipse cx="${isoCx}" cy="${isoCy + 78}" rx="${Math.round(isoRx * 0.92)}" ry="${Math.round(isoRy * 0.72)}" fill="#475569" opacity="0.14"/>
      <!-- Platform Isometrik 3D Clay -->
      <polygon points="${isoCx},${isoCy - isoRy} ${isoCx + isoRx},${isoCy} ${isoCx},${isoCy + isoRy} ${isoCx - isoRx},${isoCy}" fill="${st.deckTop}" stroke="#e2e8f0" stroke-width="3"/>
      <polygon points="${isoCx - isoRx},${isoCy} ${isoCx},${isoCy + isoRy} ${isoCx},${isoCy + isoRy + 42} ${isoCx - isoRx},${isoCy + 42}" fill="${st.deckLeft}"/>
      <polygon points="${isoCx + isoRx},${isoCy} ${isoCx},${isoCy + isoRy} ${isoCx},${isoCy + isoRy + 42} ${isoCx + isoRx},${isoCy + 42}" fill="${st.deckRight}"/>
      ${propSvg}
      <!-- Karakter 3D Clay Cute -->
      <g transform="translate(${charX}, ${charY}) scale(${charScale})">
        <ellipse cx="0" cy="128" rx="62" ry="15" fill="#334155" opacity="0.22"/>
        <rect x="-46" y="-8" width="92" height="106" rx="42" fill="${st.sweater}"/>
        <rect x="-46" y="-8" width="92" height="106" rx="42" fill="url(#clayBody)"/>
        <circle cx="-56" cy="40" r="18" fill="${st.sweater}"/>
        <circle cx="56" cy="34" r="18" fill="${st.sweater}"/>
        <circle cx="0" cy="-64" r="54" fill="url(#clayHead)"/>
        <ellipse cx="-18" cy="-64" rx="8" ry="10" fill="#1e293b"/>
        <ellipse cx="18" cy="-64" rx="8" ry="10" fill="#1e293b"/>
        <circle cx="-15" cy="-68" r="3" fill="#ffffff"/>
        <circle cx="21" cy="-68" r="3" fill="#ffffff"/>
        <circle cx="-32" cy="-50" r="8" fill="#fb7185" opacity="0.34"/>
        <circle cx="32" cy="-50" r="8" fill="#fb7185" opacity="0.34"/>
        <path d="${mouthPath}" transform="translate(0, -60)" fill="none" stroke="#334155" stroke-width="5" stroke-linecap="round"/>
        <rect x="-32" y="90" width="24" height="36" rx="12" fill="#475569"/>
        <rect x="8" y="90" width="24" height="36" rx="12" fill="#475569"/>
      </g>
    </svg>`;
  }

  if (input.styleId === "noir_comic") {
    const noirAccents = ["#e11d48", "#f59e0b", "#ef4444", "#fb923c"];
    const accent = noirAccents[variant];
    const propSvg = renderLocalPropSvg(motif, propX, propY, propScale, {
      primary: accent,
      secondary: "#94a3b8",
      accent: "#f8fafc",
      stroke: "#f8fafc",
      surface: "#111827",
    });
    const slats: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      const y = Math.round(height * (0.08 + i * 0.085));
      slats.push(
        `<polygon points="0,${y} ${Math.round(width * 0.68)},${y + 42} ${Math.round(width * 0.68)},${y + 62} 0,${y + 20}" fill="#f8fafc" opacity="0.06"/>`,
      );
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="noirBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#090b10"/>
          <stop offset="55%" stop-color="#141824"/>
          <stop offset="100%" stop-color="#05070b"/>
        </linearGradient>
        <radialGradient id="noirRim" cx="62%" cy="34%" r="48%">
          <stop offset="0%" stop-color="${accent}" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#090b10" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#noirBg)"/>
      <rect width="${width}" height="${height}" fill="url(#noirRim)"/>
      <!-- Bayangan tirai Venetian blind khas komik noir -->
      ${slats.join("")}
      <!-- Garis hujan diagonal tajam -->
      <g stroke="#cbd5e1" stroke-width="1.5" opacity="0.16">
        <line x1="${Math.round(width * 0.14)}" y1="20" x2="${Math.round(width * 0.08)}" y2="210"/>
        <line x1="${Math.round(width * 0.34)}" y1="60" x2="${Math.round(width * 0.27)}" y2="290"/>
        <line x1="${Math.round(width * 0.62)}" y1="30" x2="${Math.round(width * 0.55)}" y2="260"/>
        <line x1="${Math.round(width * 0.84)}" y1="50" x2="${Math.round(width * 0.76)}" y2="300"/>
      </g>
      ${propSvg}
      <!-- Detektif / Pengamat Siluet Noir ber-trench-coat dengan rim-light tajam -->
      <g transform="translate(${charX}, ${charY}) scale(${charScale})">
        <path d="M-66 128 L-48 -10 L-18 -24 L18 -24 L48 -10 L66 128 Z" fill="#0b0f17" stroke="${accent}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M-24 -22 L0 18 L24 -22" fill="none" stroke="#f8fafc" stroke-width="3.5"/>
        <circle cx="0" cy="-60" r="40" fill="#0b0f17" stroke="#f8fafc" stroke-width="3.5"/>
        <!-- Topi fedora noir -->
        <ellipse cx="0" cy="-88" rx="64" ry="12" fill="#0b0f17" stroke="#f8fafc" stroke-width="3.5"/>
        <path d="M-36 -88 L-26 -124 Q0 -132 26 -124 L36 -88 Z" fill="#0b0f17" stroke="#f8fafc" stroke-width="3.5"/>
        <line x1="-30" y1="-96" x2="30" y2="-96" stroke="${accent}" stroke-width="4.5"/>
        <!-- Sorot mata tajam -->
        <polygon points="-20,-62 -6,-60 -10,-54" fill="#f8fafc"/>
        <polygon points="20,-62 6,-60 10,-54" fill="#f8fafc"/>
      </g>
      <rect x="0" y="${Math.round(height * 0.76)}" width="${width}" height="${Math.round(height * 0.24)}" fill="#04060a" opacity="0.88"/>
    </svg>`;
  }

  if (input.styleId === "watercolor_book") {
    const washes = [
      { wash1: "#93c5fd", wash2: "#86efac", wash3: "#fdba74", coat: "#7c9ab0" },
      { wash1: "#fbcfe8", wash2: "#fde68a", wash3: "#a5f3fc", coat: "#c98574" },
      { wash1: "#bbf7d0", wash2: "#bae6fd", wash3: "#fed7aa", coat: "#7a9e7e" },
      { wash1: "#ddd6fe", wash2: "#fecdd3", wash3: "#fef08a", coat: "#8c7aa9" },
    ];
    const wc = washes[variant];
    const ink = "#473b33";
    const propSvg = renderLocalPropSvg(motif, propX, propY, propScale * 0.96, {
      primary: wc.coat,
      secondary: "#8bb08f",
      accent: "#e2a76f",
      stroke: ink,
      surface: "#fffdf8",
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="${width}" height="${height}" fill="#fdf8ef"/>
      <!-- Sapuan cat air pastel transparan bertumpuk -->
      <ellipse cx="${Math.round(width * 0.22)}" cy="${Math.round(height * 0.26)}" rx="240" ry="150" fill="${wc.wash1}" opacity="0.34"/>
      <ellipse cx="${Math.round(width * 0.74)}" cy="${Math.round(height * 0.28)}" rx="260" ry="165" fill="${wc.wash2}" opacity="0.32"/>
      <ellipse cx="${Math.round(width * 0.52)}" cy="${Math.round(height * 0.64)}" rx="340" ry="130" fill="${wc.wash3}" opacity="0.3"/>
      <!-- Garis horizon buku cerita lembut -->
      <path d="M0 ${Math.round(height * 0.73)} Q${Math.round(width * 0.35)} ${Math.round(height * 0.69)} ${Math.round(width * 0.7)} ${Math.round(height * 0.74)} T${width} ${Math.round(height * 0.71)} L${width} ${height} L0 ${height} Z" fill="#efe4cf" opacity="0.88"/>
      <path d="M0 ${Math.round(height * 0.73)} Q${Math.round(width * 0.35)} ${Math.round(height * 0.69)} ${Math.round(width * 0.7)} ${Math.round(height * 0.74)} T${width} ${Math.round(height * 0.71)}" fill="none" stroke="${ink}" stroke-width="2.2" opacity="0.45"/>
      ${propSvg}
      <!-- Tokoh buku cerita tinta halus + sapuan cat air -->
      <g transform="translate(${charX}, ${charY}) scale(${charScale})">
        <ellipse cx="0" cy="130" rx="58" ry="12" fill="#8b7355" opacity="0.22"/>
        <path d="M-44 106 C-46 28, -32 -8, 0 -8 C32 -8, 46 28, 44 106 Z" fill="${wc.coat}" opacity="0.88" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
        <path d="M-24 -6 Q0 16 24 -6" fill="none" stroke="#fffdf8" stroke-width="5" stroke-linecap="round"/>
        <circle cx="0" cy="-58" r="44" fill="#fbe8d3" stroke="${ink}" stroke-width="3.2"/>
        <path d="M-42 -68 C-34 -110, 38 -110, 44 -66 C26 -82, -18 -84, -42 -68 Z" fill="#6b5344" opacity="0.9" stroke="${ink}" stroke-width="2.8"/>
        <circle cx="-14" cy="-58" r="4.5" fill="${ink}"/>
        <circle cx="14" cy="-58" r="4.5" fill="${ink}"/>
        <circle cx="-24" cy="-47" r="7" fill="#e5989b" opacity="0.45"/>
        <circle cx="24" cy="-47" r="7" fill="#e5989b" opacity="0.45"/>
        <path d="${mouthPath}" transform="translate(0, -56)" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M-16 106 L-18 128 M16 106 L18 128" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/>
      </g>
    </svg>`;
  }

  if (input.styleId === "stickman_moody_glow") {
    // Referensi Gambar 3: Stickman reflektif di ruangan gelap smoky dengan bohlam amber hangat di lantai
    const bulbX = Math.round(width * 0.52);
    const bulbY = Math.round(height * 0.72);
    const figX = Math.round(width * (isLandscape ? 0.34 : 0.36));
    const figY = Math.round(height * 0.56);
    const figScale = isLandscape ? 1.04 : 0.84;
    const propSvg = renderLocalPropSvg(
      motif,
      Math.round(width * 0.76),
      Math.round(height * 0.42),
      propScale * 0.82,
      {
        primary: "#c99b5b",
        secondary: "#4b5563",
        accent: "#fbbf24",
        stroke: "#262c34",
        surface: "#1f252d",
      },
    );
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <radialGradient id="moodyRoom" cx="52%" cy="72%" r="68%">
          <stop offset="0%" stop-color="#6b4e2a" stop-opacity="0.72"/>
          <stop offset="32%" stop-color="#2c2924" stop-opacity="0.92"/>
          <stop offset="100%" stop-color="#0f1419" stop-opacity="1"/>
        </radialGradient>
        <radialGradient id="bulbAura" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#fef08a" stop-opacity="0.96"/>
          <stop offset="35%" stop-color="#f59e0b" stop-opacity="0.48"/>
          <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="moodyHead" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#3c4248"/>
          <stop offset="55%" stop-color="#8b775b"/>
          <stop offset="100%" stop-color="#e5c592"/>
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="#0f1419"/>
      <rect width="${width}" height="${height}" fill="url(#moodyRoom)"/>
      <!-- Siluet samar tas belanja / beban latar -->
      <g fill="#1a1f25" opacity="0.58">
        <rect x="${Math.round(width * 0.78)}" y="${Math.round(height * 0.62)}" width="74" height="92" rx="6"/>
        <path d="M${Math.round(width * 0.78) + 18} ${Math.round(height * 0.62)} Q${Math.round(width * 0.78) + 37} ${Math.round(height * 0.57)} ${Math.round(width * 0.78) + 56} ${Math.round(height * 0.62)}" fill="none" stroke="#1a1f25" stroke-width="8"/>
        <rect x="${Math.round(width * 0.68)}" y="${Math.round(height * 0.72)}" width="68" height="84" rx="6"/>
        <rect x="${Math.round(width * 0.08)}" y="${Math.round(height * 0.66)}" width="66" height="86" rx="6"/>
      </g>
      ${propSvg}
      <!-- Pendaran cahaya bohlam hangat -->
      <circle cx="${bulbX}" cy="${bulbY}" r="${Math.round(width * 0.24)}" fill="url(#bulbAura)"/>
      <!-- Bohlam menyala di lantai -->
      <g transform="translate(${bulbX}, ${bulbY})">
        <rect x="-15" y="34" width="30" height="22" rx="5" fill="#2d333b" stroke="#11161c" stroke-width="3"/>
        <path d="M-24 22 C-34 4, -34 -34, 0 -38 C34 -34, 34 4, 24 22 L16 34 L-16 34 Z" fill="#fcd37c" stroke="#d99a45" stroke-width="3"/>
        <path d="M-8 16 L-10 -4 Q0 -14 10 -4 L8 16" fill="none" stroke="#fffbeb" stroke-width="3.5" stroke-linecap="round"/>
      </g>
      <!-- Stickman reflektif duduk merenung -->
      <g transform="translate(${figX}, ${figY}) scale(${figScale})">
        <!-- Kotak tempat duduk gelap -->
        <rect x="-92" y="102" width="136" height="96" rx="6" fill="#171b20" stroke="#0b0e12" stroke-width="5"/>
        <!-- Tubuh stickman membungkuk merenung -->
        <path d="M-54 102 C-66 44, -44 -2, -6 -2 C22 -2, 34 32, 22 98 Z" fill="url(#moodyHead)" stroke="#0d1117" stroke-width="7" stroke-linejoin="round"/>
        <!-- Kaki ditekuk -->
        <path d="M-8 98 L58 98 L42 182" fill="none" stroke="#0d1117" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Lengan menopang dagu -->
        <path d="M10 34 L46 66 L58 6" fill="none" stroke="#0d1117" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Kepala bulat menghadap bohlam -->
        <circle cx="8" cy="-58" r="64" fill="url(#moodyHead)" stroke="#0d1117" stroke-width="7"/>
        <path d="M-14 -78 L2 -86 M22 -84 L38 -74" fill="none" stroke="#0d1117" stroke-width="5" stroke-linecap="round"/>
        <ellipse cx="4" cy="-60" rx="5.5" ry="7.5" fill="#0d1117"/>
        <ellipse cx="26" cy="-58" rx="5.5" ry="7.5" fill="#0d1117"/>
        <path d="M-2 -34 Q14 -44 30 -32" fill="none" stroke="#0d1117" stroke-width="5" stroke-linecap="round"/>
      </g>
    </svg>`;
  }

  if (input.styleId === "stickman_spotlight") {
    // Referensi Gambar 5: Stickman di meja di bawah sorotan lampu kerucut krem + latar siluet keramaian
    const cx = Math.round(width * 0.5);
    const deskY = Math.round(height * 0.64);
    const deskW = Math.round(width * (isLandscape ? 0.28 : 0.44));
    const beamTopHalf = Math.round(width * 0.11);
    const beamBotHalf = Math.round(width * (isLandscape ? 0.25 : 0.38));
    const propSvg = renderLocalPropSvg(
      motif,
      Math.round(width * 0.78),
      Math.round(height * 0.36),
      propScale * 0.72,
      {
        primary: "#ece3c8",
        secondary: "#526575",
        accent: "#d9c99e",
        stroke: "#18212a",
        surface: "#243544",
      },
    );
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="slateBg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#192632"/>
          <stop offset="100%" stop-color="#223240"/>
        </linearGradient>
        <linearGradient id="coneBeam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#c9c3aa" stop-opacity="0.46"/>
          <stop offset="100%" stop-color="#dcd5bc" stop-opacity="0.82"/>
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#slateBg)"/>
      <!-- Siluet keramaian berjalan di belakang -->
      <g fill="#121c25" opacity="0.52">
        <circle cx="${Math.round(width * 0.14)}" cy="${Math.round(height * 0.18)}" r="22"/>
        <path d="M${Math.round(width * 0.14)} ${Math.round(height * 0.22)} L${Math.round(width * 0.14)} ${Math.round(height * 0.44)} M${Math.round(width * 0.14)} ${Math.round(height * 0.44)} L${Math.round(width * 0.11)} ${Math.round(height * 0.62)} M${Math.round(width * 0.14)} ${Math.round(height * 0.44)} L${Math.round(width * 0.18)} ${Math.round(height * 0.62)}" stroke="#121c25" stroke-width="18" stroke-linecap="round"/>
        <circle cx="${Math.round(width * 0.82)}" cy="${Math.round(height * 0.18)}" r="22"/>
        <path d="M${Math.round(width * 0.82)} ${Math.round(height * 0.22)} L${Math.round(width * 0.82)} ${Math.round(height * 0.44)} M${Math.round(width * 0.82)} ${Math.round(height * 0.44)} L${Math.round(width * 0.78)} ${Math.round(height * 0.62)} M${Math.round(width * 0.82)} ${Math.round(height * 0.44)} L${Math.round(width * 0.86)} ${Math.round(height * 0.62)}" stroke="#121c25" stroke-width="18" stroke-linecap="round"/>
      </g>
      ${propSvg}
      <!-- Sorotan lampu kerucut krem -->
      <polygon points="${cx - beamTopHalf},0 ${cx + beamTopHalf},0 ${cx + beamBotHalf},${Math.round(height * 0.90)} ${cx - beamBotHalf},${Math.round(height * 0.90)}" fill="url(#coneBeam)"/>
      <ellipse cx="${cx}" cy="${Math.round(height * 0.89)}" rx="${beamBotHalf}" ry="34" fill="#dcd5bc" opacity="0.72"/>
      <!-- Kertas tagihan / catatan melayang di dalam spotlight -->
      <g fill="#f5efe0" stroke="#18212a" stroke-width="3">
        <rect x="${cx - 175}" y="${Math.round(height * 0.22)}" width="54" height="70" rx="4" transform="rotate(-14 ${cx - 148} ${Math.round(height * 0.26)})"/>
        <rect x="${cx + 92}" y="${Math.round(height * 0.20)}" width="54" height="70" rx="4" transform="rotate(11 ${cx + 119} ${Math.round(height * 0.24)})"/>
        <rect x="${cx - 210}" y="${Math.round(height * 0.44)}" width="52" height="66" rx="4" transform="rotate(-8 ${cx - 184} ${Math.round(height * 0.47)})"/>
      </g>
      <!-- Stickman duduk di meja di tengah spotlight -->
      <g transform="translate(${cx}, ${deskY - 12})">
        <!-- Tubuh & tangan menggaruk kepala -->
        <path d="M0 -88 L-6 18" stroke="#18212a" stroke-width="18" stroke-linecap="round"/>
        <path d="M-8 -58 L-54 -4 L-12 2" fill="none" stroke="#18212a" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M4 -58 L64 -68 L36 -112" fill="none" stroke="#18212a" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Kepala bulat krem -->
        <circle cx="-18" cy="-118" r="54" fill="#ece3c8" stroke="#18212a" stroke-width="7"/>
        <ellipse cx="-30" cy="-118" rx="5.5" ry="9" fill="#18212a"/>
        <ellipse cx="-8" cy="-118" rx="5.5" ry="9" fill="#18212a"/>
        <path d="M-30 -92 Q-18 -102 -6 -92" fill="none" stroke="#18212a" stroke-width="5" stroke-linecap="round"/>
        <!-- Meja minimalis -->
        <rect x="${-Math.round(deskW / 2)}" y="2" width="${deskW}" height="18" rx="4" fill="#465766" stroke="#18212a" stroke-width="5"/>
        <line x1="${-Math.round(deskW / 2) + 22}" y1="20" x2="${-Math.round(deskW / 2) + 22}" y2="128" stroke="#18212a" stroke-width="10" stroke-linecap="round"/>
        <line x1="${Math.round(deskW / 2) - 22}" y1="20" x2="${Math.round(deskW / 2) - 22}" y2="128" stroke="#18212a" stroke-width="10" stroke-linecap="round"/>
        <!-- Tas belanja di kiri & kanan meja -->
        <rect x="${-Math.round(deskW / 2) - 72}" y="58" width="56" height="72" rx="4" fill="#3a4a58" stroke="#18212a" stroke-width="5"/>
        <rect x="${Math.round(deskW / 2) + 18}" y="58" width="56" height="72" rx="4" fill="#3a4a58" stroke="#18212a" stroke-width="5"/>
      </g>
    </svg>`;
  }

  if (input.styleId === "pixel_art_cozy") {
    // Referensi Gambar 4: Pixel Art Cozy 16-Bit (Lofi Desk malam hari)
    const deskY = Math.round(height * 0.72);
    const monX = Math.round(width * 0.14);
    const monY = Math.round(height * 0.24);
    const monW = Math.round(width * 0.32);
    const monH = Math.round(height * 0.34);
    const pxCharX = Math.round(width * 0.64);
    const pxCharY = Math.round(height * 0.52);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges">
      <!-- Dinding kamar malam 16-bit -->
      <rect width="${width}" height="${height}" fill="#232c45"/>
      <rect x="0" y="0" width="${width}" height="${Math.round(height * 0.16)}" fill="#1b2338"/>
      <!-- Jendela kota malam di kanan -->
      <rect x="${Math.round(width * 0.82)}" y="${Math.round(height * 0.06)}" width="${Math.round(width * 0.15)}" height="${Math.round(height * 0.44)}" fill="#162447" stroke="#111827" stroke-width="8"/>
      <rect x="${Math.round(width * 0.84)}" y="${Math.round(height * 0.26)}" width="24" height="${Math.round(height * 0.22)}" fill="#0f172a"/>
      <rect x="${Math.round(width * 0.89)}" y="${Math.round(height * 0.20)}" width="28" height="${Math.round(height * 0.28)}" fill="#1e293b"/>
      <rect x="${Math.round(width * 0.90)}" y="${Math.round(height * 0.24)}" width="8" height="8" fill="#fbbf24"/>
      <rect x="${Math.round(width * 0.90)}" y="${Math.round(height * 0.30)}" width="8" height="8" fill="#fbbf24"/>
      <rect x="${Math.round(width * 0.85)}" y="${Math.round(height * 0.32)}" width="8" height="8" fill="#38bdf8"/>
      <!-- Jam dinding pixel -->
      <rect x="${Math.round(width * 0.36)}" y="${Math.round(height * 0.05)}" width="92" height="92" fill="#e2e8f0" stroke="#1e293b" stroke-width="8"/>
      <rect x="${Math.round(width * 0.36) + 42}" y="${Math.round(height * 0.05) + 18}" width="8" height="32" fill="#1e293b"/>
      <rect x="${Math.round(width * 0.36) + 42}" y="${Math.round(height * 0.05) + 44}" width="26" height="8" fill="#ef4444"/>
      <!-- Meja kayu hangat pixel -->
      <rect x="0" y="${deskY}" width="${width}" height="${height - deskY}" fill="#8c5a3c"/>
      <rect x="0" y="${deskY}" width="${width}" height="14" fill="#b37852"/>
      <rect x="0" y="${deskY}" width="${width}" height="4" fill="#111827"/>
      <!-- Monitor komputer retro pixel -->
      <rect x="${monX}" y="${monY}" width="${monW}" height="${monH}" fill="#1f2937" stroke="#0f172a" stroke-width="8"/>
      <rect x="${monX + 16}" y="${monY + 16}" width="${monW - 32}" height="${monH - 40}" fill="#dbeafe"/>
      <!-- Bar judul aplikasi retro -->
      <rect x="${monX + 16}" y="${monY + 16}" width="${monW - 32}" height="24" fill="#2563eb"/>
      <!-- Ilustrasi gunung pixel di dalam layar monitor -->
      <rect x="${monX + 56}" y="${monY + 52}" width="${monW - 112}" height="${monH - 110}" fill="#93c5fd" stroke="#1e293b" stroke-width="4"/>
      <polygon points="${monX + 64},${monY + monH - 62} ${monX + 122},${monY + 94} ${monX + 184},${monY + monH - 62}" fill="#64748b"/>
      <polygon points="${monX + 132},${monY + monH - 62} ${monX + 196},${monY + 82} ${monX + monW - 64},${monY + monH - 62}" fill="#475569"/>
      <rect x="${monX + 56}" y="${monY + monH - 80}" width="${monW - 112}" height="22" fill="#4ade80"/>
      <!-- Kaki monitor + keyboard + cangkir kopi -->
      <rect x="${monX + Math.round(monW * 0.42)}" y="${monY + monH}" width="${Math.round(monW * 0.16)}" height="36" fill="#1e293b"/>
      <rect x="${monX + Math.round(monW * 0.25)}" y="${deskY - 12}" width="${Math.round(monW * 0.5)}" height="14" fill="#334155"/>
      <rect x="${monX + 20}" y="${deskY + 18}" width="44" height="48" fill="#f1f5f9" stroke="#1e293b" stroke-width="4"/>
      <rect x="${monX + 110}" y="${deskY + 26}" width="180" height="34" fill="#334155" stroke="#0f172a" stroke-width="4"/>
      <!-- Karakter Hoodie Biru Pixel Art 16-bit -->
      <g transform="translate(${pxCharX}, ${pxCharY})">
        <!-- Rambut coklat pixel -->
        <rect x="-72" y="-138" width="144" height="128" fill="#5c3621" stroke="#111827" stroke-width="6"/>
        <!-- Wajah pixel -->
        <rect x="-52" y="-110" width="104" height="92" fill="#f9cba5" stroke="#111827" stroke-width="5"/>
        <!-- Poni rambut -->
        <rect x="-56" y="-128" width="112" height="32" fill="#7c4728"/>
        <!-- Mata besar ekspresif pixel -->
        <rect x="-36" y="-76" width="22" height="24" fill="#ffffff"/>
        <rect x="-32" y="-72" width="14" height="16" fill="#1e293b"/>
        <rect x="-30" y="-70" width="6" height="6" fill="#ffffff"/>
        <rect x="8" y="-76" width="22" height="24" fill="#ffffff"/>
        <rect x="12" y="-72" width="14" height="16" fill="#1e293b"/>
        <rect x="14" y="-70" width="6" height="6" fill="#ffffff"/>
        <!-- Mulut ekspresif -->
        <rect x="-12" y="-36" width="24" height="8" fill="#7c2d12"/>
        <!-- Hoodie biru cozy pixel -->
        <rect x="-86" y="-16" width="172" height="164" fill="#2563eb" stroke="#111827" stroke-width="6"/>
        <rect x="-66" y="-16" width="132" height="34" fill="#3b82f6"/>
        <rect x="-20" y="12" width="8" height="44" fill="#e2e8f0"/>
        <rect x="12" y="12" width="8" height="44" fill="#e2e8f0"/>
      </g>
    </svg>`;
  }

  if (input.styleId === "chalkboard_sketch") {
    const propSvg = renderLocalPropSvg(motif, propX, propY, propScale * 0.94, {
      primary: "#facc15",
      secondary: "#93c5fd",
      accent: "#fca5a5",
      stroke: "#f4f1e8",
      surface: "#1f342d",
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="${width}" height="${height}" fill="#172822"/>
      <rect x="18" y="18" width="${width - 36}" height="${height - 36}" rx="12" fill="none" stroke="#8b5e3c" stroke-width="24"/>
      <ellipse cx="${Math.round(width * 0.5)}" cy="${Math.round(height * 0.44)}" rx="${Math.round(width * 0.42)}" ry="${Math.round(height * 0.34)}" fill="#ffffff" opacity="0.04"/>
      ${propSvg}
      <g transform="translate(${charX}, ${charY}) scale(${charScale})" fill="none" stroke="#f4f1e8" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="0" cy="-68" r="44"/>
        <circle cx="-14" cy="-72" r="4" fill="#f4f1e8"/>
        <circle cx="14" cy="-72" r="4" fill="#f4f1e8"/>
        <path d="${mouthPath}" transform="translate(0, -68)"/>
        <line x1="0" y1="-24" x2="0" y2="66"/>
        <path d="M-54 14 L0 -6 L62 -24"/>
        <path d="M-38 128 L0 66 L40 128"/>
      </g>
    </svg>`;
  }

  if (input.styleId === "paper_cutout_craft") {
    const propSvg = renderLocalPropSvg(motif, propX, propY, propScale * 0.96, {
      primary: "#d97757",
      secondary: "#2b4c7e",
      accent: "#e5b84b",
      stroke: "#f8f4ec",
      surface: "#fdfaf3",
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="${width}" height="${height}" fill="#e9dec9"/>
      <path d="M0 ${Math.round(height * 0.62)} L${Math.round(width * 0.25)} ${Math.round(height * 0.56)} L${Math.round(width * 0.55)} ${Math.round(height * 0.65)} L${Math.round(width * 0.85)} ${Math.round(height * 0.58)} L${width} ${Math.round(height * 0.64)} L${width} ${height} L0 ${height} Z" fill="#d9cbb1"/>
      <circle cx="${Math.round(width * 0.16)}" cy="${Math.round(height * 0.2)}" r="62" fill="#e5b84b" stroke="#fdfaf3" stroke-width="6"/>
      <polygon points="${Math.round(width * 0.82)},${Math.round(height * 0.14)} ${Math.round(width * 0.92)},${Math.round(height * 0.28)} ${Math.round(width * 0.76)},${Math.round(height * 0.30)}" fill="#d97757" stroke="#fdfaf3" stroke-width="6"/>
      ${propSvg}
      <g transform="translate(${charX}, ${charY}) scale(${charScale})">
        <rect x="-50" y="-12" width="100" height="114" rx="22" fill="#2b4c7e" stroke="#fdfaf3" stroke-width="7"/>
        <circle cx="0" cy="-64" r="48" fill="#f5d0a9" stroke="#fdfaf3" stroke-width="7"/>
        <circle cx="-15" cy="-66" r="6" fill="#1f2937"/>
        <circle cx="15" cy="-66" r="6" fill="#1f2937"/>
        <path d="${mouthPath}" transform="translate(0, -64)" fill="none" stroke="#1f2937" stroke-width="4.5" stroke-linecap="round"/>
      </g>
    </svg>`;
  }

  if (input.styleId === "cyberpunk_neon") {
    const propSvg = renderLocalPropSvg(motif, propX, propY, propScale * 0.96, {
      primary: "#06b6d4",
      secondary: "#ec4899",
      accent: "#facc15",
      stroke: "#e0f2fe",
      surface: "#111836",
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="cyberBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#070a1c"/>
          <stop offset="55%" stop-color="#141136"/>
          <stop offset="100%" stop-color="#1f0c2e"/>
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#cyberBg)"/>
      <g stroke="#06b6d4" stroke-width="1.5" opacity="0.22">
        <line x1="0" y1="${Math.round(height * 0.76)}" x2="${width}" y2="${Math.round(height * 0.76)}"/>
        <line x1="0" y1="${Math.round(height * 0.84)}" x2="${width}" y2="${Math.round(height * 0.84)}"/>
        <line x1="0" y1="${Math.round(height * 0.92)}" x2="${width}" y2="${Math.round(height * 0.92)}"/>
      </g>
      <circle cx="${Math.round(width * 0.22)}" cy="${Math.round(height * 0.22)}" r="120" fill="#ec4899" opacity="0.16"/>
      <circle cx="${Math.round(width * 0.78)}" cy="${Math.round(height * 0.28)}" r="140" fill="#06b6d4" opacity="0.18"/>
      ${propSvg}
      <g transform="translate(${charX}, ${charY}) scale(${charScale})">
        <path d="M-56 120 L-44 -14 L44 -14 L56 120 Z" fill="#0f172a" stroke="#06b6d4" stroke-width="4.5"/>
        <path d="M-24 -12 L0 18 L24 -12" fill="none" stroke="#ec4899" stroke-width="4.5"/>
        <circle cx="0" cy="-62" r="44" fill="#1e293b" stroke="#06b6d4" stroke-width="4"/>
        <rect x="-32" y="-72" width="64" height="16" rx="6" fill="#06b6d4" opacity="0.88"/>
      </g>
    </svg>`;
  }

  if (isCustomAiImageStyleId(input.styleId)) {
    const custom = getCustomAiImageStyleById(input.styleId);
    const [cBg, cMid, cAcc] = custom?.swatches ?? ["#181e2c", "#6366f1", "#facc15"];
    const strokeCol = custom?.isBrightStyle ? "#1e293b" : "#f8fafc";
    const propSvg = renderLocalPropSvg(motif, propX, propY, propScale * 0.96, {
      primary: cMid,
      secondary: cAcc,
      accent: cAcc,
      stroke: strokeCol,
      surface: custom?.isBrightStyle ? "#ffffff" : "#111827",
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="customBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${cBg}"/>
          <stop offset="100%" stop-color="${cMid}"/>
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#customBg)"/>
      <circle cx="${Math.round(width * 0.2)}" cy="${Math.round(height * 0.24)}" r="150" fill="${cAcc}" opacity="0.18"/>
      <circle cx="${Math.round(width * 0.8)}" cy="${Math.round(height * 0.26)}" r="165" fill="${cMid}" opacity="0.22"/>
      ${propSvg}
      <g transform="translate(${charX}, ${charY}) scale(${charScale})">
        <rect x="-44" y="-12" width="88" height="106" rx="30" fill="${cMid}" stroke="${strokeCol}" stroke-width="5"/>
        <circle cx="0" cy="-64" r="48" fill="${custom?.isBrightStyle ? "#ffffff" : "#f5ebe0"}" stroke="${strokeCol}" stroke-width="5"/>
        <circle cx="-15" cy="-66" r="6" fill="#111827"/>
        <circle cx="15" cy="-66" r="6" fill="#111827"/>
        <path d="${mouthPath}" transform="translate(0, -64)" fill="none" stroke="#111827" stroke-width="4.5" stroke-linecap="round"/>
      </g>
    </svg>`;
  }

  // editorial_kurzgesagt
  const kPalettes = [
    { bg1: "#0b1126", bg2: "#1e1b4b", primary: "#22d3ee", secondary: "#a855f7", accent: "#fbbf24" },
    { bg1: "#071a26", bg2: "#172554", primary: "#34d399", secondary: "#38bdf8", accent: "#f472b6" },
    { bg1: "#140d29", bg2: "#1e293b", primary: "#818cf8", secondary: "#22d3ee", accent: "#fb923c" },
    { bg1: "#0c1222", bg2: "#312e81", primary: "#f472b6", secondary: "#38bdf8", accent: "#facc15" },
  ];
  const kp = kPalettes[variant];
  const propSvg = renderLocalPropSvg(motif, propX, propY, propScale, {
    primary: kp.primary,
    secondary: kp.secondary,
    accent: kp.accent,
    stroke: "#f8fafc",
    surface: "#1e293b",
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="kbg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${kp.bg1}"/>
        <stop offset="100%" stop-color="${kp.bg2}"/>
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#kbg)"/>
    <circle cx="${Math.round(width * 0.2)}" cy="${Math.round(height * 0.2)}" r="120" fill="${kp.primary}" opacity="0.14"/>
    <circle cx="${Math.round(width * 0.8)}" cy="${Math.round(height * 0.24)}" r="145" fill="${kp.secondary}" opacity="0.14"/>
    <circle cx="${Math.round(width * 0.5)}" cy="${Math.round(height * 0.42)}" r="185" fill="none" stroke="${kp.primary}" stroke-width="2" stroke-dasharray="10 10" opacity="0.3"/>
    ${propSvg}
    <g transform="translate(${charX}, ${charY}) scale(${charScale})">
      <circle cx="0" cy="0" r="88" fill="${kp.secondary}" opacity="0.22"/>
      <rect x="-42" y="-12" width="84" height="98" rx="30" fill="${kp.primary}"/>
      <circle cx="0" cy="-64" r="46" fill="#fef3c7"/>
      <circle cx="-15" cy="-68" r="6" fill="#0f172a"/>
      <circle cx="15" cy="-68" r="6" fill="#0f172a"/>
      <path d="${mouthPath}" transform="translate(0, -64)" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>
      <circle cx="56" cy="-78" r="14" fill="${kp.accent}"/>
    </g>
    <rect x="0" y="${Math.round(height * 0.74)}" width="${width}" height="${Math.round(height * 0.26)}" fill="#070b14" opacity="0.72"/>
  </svg>`;
}

async function createLocalStudioIllustrationBlob(input: {
  scene: Pick<
    ScriptScene,
    "sceneNumber" | "label" | "narration" | "visualCue" | "voiceEmotion"
  >;
  topic?: string;
  styleId: AiImageStyleId;
  aspectRatio: VideoAspectRatio;
  seed: number;
}): Promise<{ blob: Blob; mimeType: string; modelUsed: string }> {
  const svgMarkup = renderLocalStudioIllustrationSvg(input);
  const svgBlob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });

  // Di browser, rasterisasi ke PNG agar 100% aman untuk HTML5 Canvas & ekspor MediaRecorder .webm.
  const browserRuntime = globalThis as unknown as {
    document?: {
      createElement(tag: "canvas"): {
        width: number;
        height: number;
        getContext(type: "2d"): {
          drawImage(image: unknown, x: number, y: number, w: number, h: number): void;
        } | null;
        toBlob(callback: (blob: Blob | null) => void, type?: string): void;
      };
    };
    Image?: new () => {
      onload: (() => void) | null;
      onerror: (() => void) | null;
      src: string;
    };
  };

  if (
    browserRuntime.document &&
    browserRuntime.Image &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  ) {
    const doc = browserRuntime.document;
    const ImageCtor = browserRuntime.Image;
    const dims = resolveAiImageDimensions(input.aspectRatio);
    const svgUrl = URL.createObjectURL(svgBlob);
    try {
      const pngBlob = await new Promise<Blob | null>((resolve) => {
        const img = new ImageCtor();
        const timer = setTimeout(() => resolve(null), 4_000);
        img.onload = () => {
          clearTimeout(timer);
          try {
            const canvas = doc.createElement("canvas");
            canvas.width = dims.width;
            canvas.height = dims.height;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              resolve(null);
              return;
            }
            ctx.drawImage(img, 0, 0, dims.width, dims.height);
            canvas.toBlob((blob: Blob | null) => resolve(blob), "image/png");
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => {
          clearTimeout(timer);
          resolve(null);
        };
        img.src = svgUrl;
      });
      if (pngBlob && pngBlob.size > 0) {
        return {
          blob: pngBlob,
          mimeType: "image/png",
          modelUsed: "albet-vector-studio/v1",
        };
      }
    } finally {
      URL.revokeObjectURL(svgUrl);
    }
  }

  return {
    blob: svgBlob,
    mimeType: "image/svg+xml",
    modelUsed: "albet-vector-studio/v1",
  };
}

export interface GenerateSceneAiImageOptions {
  projectId: string;
  topic?: string;
  styleId?: AiImageStyleId;
  aspectRatio?: VideoAspectRatio;
  pollinationsModel?: string;
  pollinationsApiKey?: string;
  cloudflareAccountId?: string;
  cloudflareApiToken?: string;
  cloudflareModel?: string;
  huggingFaceToken?: string;
  huggingFaceModel?: string;
  aiHordeApiKey?: string;
  enableAiHorde?: boolean;
  customEndpointUrl?: string;
  customApiKey?: string;
  customModel?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  providerPreference?: "pollinations_first" | "gemini_first" | "pollinations_only";
  /**
   * Jika true, saat seluruh provider eksternal gagal (mis. HTTP 429 kuota habis atau offline),
   * otomatis menghasilkan Ilustrasi Vektor Studio Lokal (Rp 0) yang dilabeli jujur sebagai Studio Lokal.
   */
  allowLocalFallback?: boolean;
  skipCustom?: boolean;
  skipCloudflare?: boolean;
  skipPollinations?: boolean;
  skipHuggingFace?: boolean;
  skipAiHorde?: boolean;
  skipGemini?: boolean;
  visualBible?: ProjectVisualBible;
  previousVisualCue?: string;
  totalScenes?: number;
  beatIndex?: number;
  beatCount?: number;
  shotDirectiveOverride?: string;
  beatCaption?: string;
  /** Override exact prompt Bahasa Inggris langsung (mis. untuk background thumbnail tanpa karakter/wajah manusia) */
  promptOverride?: string;
  /** Override negative prompt khusus (mis. larangan keras wajah/orang/karakter di background thumbnail) */
  negativePromptOverride?: string;
  variantOffset?: number;
  forceRegenerate?: boolean;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  storage?: GeminiStorageLike | null;
  cache?: SceneAiImageCacheStore;
}

export async function generateSceneAiImage(
  scene: Pick<
    ScriptScene,
    "sceneNumber" | "label" | "narration" | "onScreenText" | "visualCue" | "voiceEmotion"
  >,
  options: GenerateSceneAiImageOptions,
): Promise<{
  asset: GeneratedSceneAiImageAsset;
  visual: SceneVisualMedia;
  cached: boolean;
  fallbackReason?: string;
  externalError?: TaskError;
  providerErrorCodes?: string[];
}> {
  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl && !options.allowLocalFallback) {
    throw new AiImageClientError({
      code: "AI_IMAGE_NO_FETCH",
      message: "API fetch tidak tersedia pada lingkungan ini.",
      retryable: false,
    });
  }

  const styleId: AiImageStyleId = isValidAiImageStyleId(options.styleId)
    ? options.styleId
    : DEFAULT_AI_IMAGE_STYLE;
  const aspectRatio: VideoAspectRatio =
    options.aspectRatio === "16:9" ? "16:9" : "9:16";
  const dimensions = resolveAiImageDimensions(aspectRatio);
  const cache = options.cache ?? sceneAiImageCacheStore;
  const beatIndex = Math.max(0, Math.round(options.beatIndex ?? 0));
  const cacheSlotNumber =
    beatIndex > 0 ? scene.sceneNumber * 100 + beatIndex : scene.sceneNumber;
  const variantOffset =
    options.variantOffset !== undefined
      ? options.variantOffset
      : options.forceRegenerate
        ? cache.getNextVariantOffset(options.projectId, cacheSlotNumber)
        : cache.getCurrentVariantOffset(options.projectId, cacheSlotNumber);

  const cacheKey = buildSceneAiImageCacheKey({
    sceneNumber: cacheSlotNumber,
    visualCue: scene.visualCue,
    narration: scene.narration,
    topic: options.topic,
    styleId,
    aspectRatio,
    variantOffset,
  });

  if (!options.forceRegenerate) {
    const cachedAsset = cache.getMatchingForScene(
      options.projectId,
      cacheSlotNumber,
      cacheKey,
    );
    // Jangan kunci hasil placeholder Studio Lokal di cache bila provider AI eksternal masih bisa dicoba
    const canReuseCached =
      Boolean(cachedAsset) &&
      (cachedAsset!.provider !== "local_studio" ||
        Boolean(options.skipCloudflare && options.skipPollinations && options.skipAiHorde && options.skipHuggingFace));
    if (cachedAsset && canReuseCached) {
      const cachedVisual = aiImageAssetToSceneVisual(cachedAsset);
      return {
        asset: cachedAsset,
        visual: options.beatCaption
          ? { ...cachedVisual, beatCaption: options.beatCaption }
          : cachedVisual,
        cached: true,
      };
    }

    // Cek Persistent IndexedDB Cache di browser agar tidak boros kuota setelah refresh halaman
    if (!options.fetchImpl) {
      const persisted = await readPersistentCachedAiImage(cacheKey);
      if (persisted) {
        const persistedUrl =
          typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
            ? URL.createObjectURL(persisted.blob)
            : `data:${persisted.mimeType};base64,`;
        const restoredAsset = cache.setForScene({
          cacheKey,
          projectId: options.projectId,
          sceneNumber: cacheSlotNumber,
          styleId,
          aspectRatio,
          width: dimensions.width,
          height: dimensions.height,
          seed: computeStableSceneSeed({
            projectId: options.projectId,
            sceneNumber: cacheSlotNumber,
            styleId,
            aspectRatio,
            variantOffset,
          }),
          variantOffset,
          provider: persisted.provider,
          modelUsed: persisted.modelUsed,
          prompt: `${scene.visualCue} | ${scene.narration}`,
          blob: persisted.blob,
          objectUrl: persistedUrl,
          mimeType: persisted.mimeType,
          sizeBytes: persisted.blob.size,
          createdAt: new Date(persisted.savedAt).toISOString(),
        });
        const restoredVisual = aiImageAssetToSceneVisual(restoredAsset);
        return {
          asset: restoredAsset,
          visual: options.beatCaption
            ? { ...restoredVisual, beatCaption: options.beatCaption }
            : restoredVisual,
          cached: true,
        };
      }
    }
  }

  const seed = computeStableSceneSeed({
    projectId: options.projectId,
    sceneNumber: cacheSlotNumber,
    styleId,
    aspectRatio,
    variantOffset,
  });

  // Terjemahkan narasi Indonesia + topik menjadi 1 adegan fisik konkret Bahasa Inggris via LLM Scene Director bila Gemini key tersedia
  const geminiKeyForDirector =
    options.geminiApiKey?.trim() || getGeminiApiKey(options.storage) || "";
  let enrichedScene: Pick<
    ScriptScene,
    "sceneNumber" | "label" | "narration" | "onScreenText" | "visualCue" | "voiceEmotion"
  > & { imagePrompt?: string; visualConcept?: string } = scene;
  const stylePreset = getAiImageStylePreset(styleId);
  const existingDirected =
    "imagePrompt" in scene && typeof (scene as { imagePrompt?: string }).imagePrompt === "string"
      ? (scene as { imagePrompt?: string }).imagePrompt?.trim()
      : "";
  const hasPromptOverride =
    typeof options.promptOverride === "string" && options.promptOverride.trim().length >= 16;
  const previousAppliedStyle =
    "media" in scene && scene.media && typeof scene.media === "object"
      ? (scene.media as { aiStyle?: string }).aiStyle
      : undefined;
  const styleChangedSinceLastDirection =
    Boolean(previousAppliedStyle) && previousAppliedStyle !== styleId;
  const shouldRunLlmDirector =
    !hasPromptOverride &&
    Boolean(geminiKeyForDirector) &&
    !options.fetchImpl &&
    (!existingDirected ||
      containsIndonesianWords(existingDirected) ||
      styleChangedSinceLastDirection ||
      Boolean(options.forceRegenerate));

  if (shouldRunLlmDirector) {
    try {
      const directed = await directScenePromptWithGemini({
        sceneId: `scene-${String(scene.sceneNumber).padStart(2, "0")}`,
        narration: scene.narration,
        topic: options.topic,
        aspectRatio,
        emotion: scene.voiceEmotion,
        styleLabel: stylePreset.label,
        styleDirective: stylePreset.promptDirective,
        existingVisualPrompt: scene.visualCue,
        previousScene: options.previousVisualCue
          ? {
              scene_id: `scene-${String(Math.max(1, scene.sceneNumber - 1)).padStart(2, "0")}`,
              visual_concept: options.previousVisualCue,
            }
          : null,
        apiKey: geminiKeyForDirector,
        signal: options.signal,
        storage: options.storage,
      });
      if (directed.image_prompt && !containsIndonesianWords(directed.image_prompt)) {
        enrichedScene = {
          ...scene,
          visualConcept: directed.visual_concept,
          imagePrompt: directed.image_prompt,
        };
      }
    } catch {
      // Fallback deterministik tetap jalan di buildAiImagePrompt
    }
  }

  const prompt = hasPromptOverride
    ? ensureEnglishImagePrompt(
        options.promptOverride!.trim(),
        "dramatic atmospheric dark studio table with a glowing symbolic object under a focused spotlight, modern Korean manhwa webtoon background art style, cinematic moody lighting, no people, no human face, no characters, no text, no watermark",
      )
    : buildAiImagePrompt({
        scene: enrichedScene,
        topic: options.topic,
        styleId,
        aspectRatio,
        visualBible: options.visualBible,
        previousVisualCue: options.previousVisualCue,
        totalScenes: options.totalScenes,
        beatIndex,
        beatCount: options.beatCount,
        shotDirectiveOverride: options.shotDirectiveOverride,
      });
  const negativePrompt =
    typeof options.negativePromptOverride === "string" &&
    options.negativePromptOverride.trim().length > 0
      ? options.negativePromptOverride.trim()
      : buildAiImageNegativePrompt(styleId);

  // Debug transparansi prompt agar user bisa langsung memverifikasi style & topik di DevTools Console
  if (typeof console !== "undefined" && typeof console.log === "function" && !options.fetchImpl) {
    console.log(
      `[Albet AI Image Prompt] Scene #${scene.sceneNumber}${beatIndex > 0 ? `.${beatIndex + 1}` : ""} | Style: ${stylePreset.label} (${styleId}) | Seed: ${seed}`,
      {
        topic: options.topic,
        styleId,
        styleLabel: stylePreset.label,
        seed,
        exactPrompt: prompt,
        negativePrompt,
      },
    );
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_IMAGE_TIMEOUT_MS;
  const pollinationsModel =
    options.pollinationsModel?.trim() || DEFAULT_POLLINATIONS_MODEL;
  const cloudflareAccountId =
    options.cloudflareAccountId?.trim() ||
    getCloudflareAccountId(options.storage) ||
    "";
  const cloudflareApiToken =
    options.cloudflareApiToken?.trim() ||
    getCloudflareApiToken(options.storage) ||
    "";
  const pollinationsKey =
    options.pollinationsApiKey?.trim() ||
    getPollinationsApiKey(options.storage) ||
    "";
  const huggingFaceToken =
    options.huggingFaceToken?.trim() ||
    getHuggingFaceToken(options.storage) ||
    "";
  const aiHordeApiKey =
    options.aiHordeApiKey?.trim() ||
    getAiHordeApiKey(options.storage) ||
    "";
  const savedCustomCfg = getCustomAiImageConfig(options.storage);
  const customEndpointUrl =
    options.customEndpointUrl?.trim() || savedCustomCfg?.endpointUrl || "";
  const customApiKey =
    options.customApiKey?.trim() || savedCustomCfg?.apiKey || "";
  const customModel =
    options.customModel?.trim() ||
    savedCustomCfg?.model ||
    DEFAULT_CUSTOM_IMAGE_MODEL;
  const geminiKey =
    options.geminiApiKey?.trim() || getGeminiApiKey(options.storage) || "";
  const preference = options.providerPreference ?? "pollinations_first";
  // Deteksi env server Vercel (/api/ai-image) saat berjalan di browser nyata agar Cloudflare/HF/Custom server otomatis dipakai!
  const serverProviders =
    !options.fetchImpl && fetchImpl
      ? await probeServerAiImageProviders(fetchImpl)
      : null;
  const allowAiHordeFallback =
    !options.skipAiHorde &&
    preference !== "pollinations_only" &&
    (options.enableAiHorde === true ||
      Boolean(options.aiHordeApiKey?.trim()) ||
      (!options.fetchImpl && isAiHordeEnabled(options.storage)));

  let generated: {
    blob: Blob;
    mimeType: string;
    modelUsed: string;
    provider: AiImageProviderUsed;
    sourceUrl?: string;
  } | null = null;
  let lastError: AiImageClientError | null = null;
  let primaryDedicatedError: AiImageClientError | null = null;
  const providerErrorCodes: string[] = [];
  const recordProviderError = (err: AiImageClientError) => {
    const code = err.taskError.code;
    if (code && !providerErrorCodes.includes(code)) {
      providerErrorCodes.push(code);
    }
  };

  // -1) Prioritas Unlimited Tertinggi: Endpoint Custom (Together AI FLUX Free / SiliconFlow / Local GPU Automatic1111)
  if (
    !generated &&
    fetchImpl &&
    !options.skipCustom &&
    (customEndpointUrl || serverProviders?.custom)
  ) {
    try {
      const customRes =
        customEndpointUrl && isLocalhostEndpointUrl(customEndpointUrl)
          ? await fetchLocalDirectAiImage({
              endpointUrl: customEndpointUrl,
              prompt,
              negativePrompt,
              width: dimensions.width,
              height: dimensions.height,
              seed,
              model: customModel,
              apiKey: customApiKey,
              fetchImpl,
              timeoutMs: Math.max(timeoutMs, 45_000),
              signal: options.signal,
            })
          : await fetchProxiedAiImage({
              provider: "custom",
              endpointUrl: customEndpointUrl,
              prompt,
              negativePrompt,
              width: dimensions.width,
              height: dimensions.height,
              seed,
              model: customModel,
              apiKey: customApiKey,
              fetchImpl,
              timeoutMs,
              signal: options.signal,
            });
      generated = {
        blob: customRes.blob,
        mimeType: customRes.mimeType,
        modelUsed: customRes.modelUsed,
        provider: "custom",
      };
    } catch (error) {
      lastError =
        error instanceof AiImageClientError
          ? error
          : new AiImageClientError(toAiImageTaskError(error, customApiKey));
      recordProviderError(lastError);
      primaryDedicatedError = lastError;
      if (options.signal?.aborted) {
        throw lastError;
      }
    }
  }

  // 0) Jalur gratis 10.000 neurons/hari/akun: Cloudflare Workers AI Pool (FLUX.2 / Lucid / FLUX.1) via /api/ai-image
  const hasCfInlinePair = splitAiImageKeyPool(cloudflareApiToken).some((entry) =>
    entry.includes(":"),
  );
  const canUseCloudflare =
    (Boolean(cloudflareApiToken) && (Boolean(cloudflareAccountId) || hasCfInlinePair)) ||
    Boolean(serverProviders?.cloudflare);
  if (
    !generated &&
    fetchImpl &&
    !options.skipCloudflare &&
    canUseCloudflare
  ) {
    try {
      const cfRes = await fetchProxiedAiImage({
        provider: "cloudflare",
        prompt,
        negativePrompt,
        width: dimensions.width,
        height: dimensions.height,
        seed,
        model: options.cloudflareModel || DEFAULT_CLOUDFLARE_IMAGE_MODEL,
        apiKey: cloudflareApiToken,
        accountId: cloudflareAccountId,
        fetchImpl,
        timeoutMs,
        signal: options.signal,
      });
      generated = {
        blob: cfRes.blob,
        mimeType: cfRes.mimeType,
        modelUsed: cfRes.modelUsed,
        provider: "cloudflare",
      };
    } catch (error) {
      lastError =
        error instanceof AiImageClientError
          ? error
          : new AiImageClientError(toAiImageTaskError(error, cloudflareApiToken));
      recordProviderError(lastError);
      primaryDedicatedError = lastError;
      if (options.signal?.aborted) {
        throw lastError;
      }
    }
  }

  // 1) Jalur utama gratis & stabil: Pollinations gen.pollinations.ai via proxy /api/ai-image (bila API key diisi)
  if (
    !generated &&
    fetchImpl &&
    !options.skipPollinations &&
    pollinationsKey
  ) {
    try {
      const pollProxyRes = await fetchProxiedAiImage({
        provider: "pollinations",
        prompt,
        negativePrompt,
        width: dimensions.width,
        height: dimensions.height,
        seed,
        model: pollinationsModel,
        apiKey: pollinationsKey,
        fetchImpl,
        timeoutMs,
        signal: options.signal,
      });
      generated = {
        blob: pollProxyRes.blob,
        mimeType: pollProxyRes.mimeType,
        modelUsed: pollProxyRes.modelUsed,
        provider: "pollinations",
      };
    } catch (error) {
      lastError =
        error instanceof AiImageClientError
          ? error
          : new AiImageClientError(toAiImageTaskError(error, pollinationsKey));
      recordProviderError(lastError);
      primaryDedicatedError = lastError;
      if (options.signal?.aborted) {
        throw lastError;
      }
    }
  }

  // 2) Jalur gratis FLUX.1-schnell: Hugging Face Router via proxy /api/ai-image (token lokal atau env server)
  if (
    !generated &&
    fetchImpl &&
    !options.skipHuggingFace &&
    (huggingFaceToken || serverProviders?.huggingface)
  ) {
    try {
      const hfRes = await fetchProxiedAiImage({
        provider: "huggingface",
        prompt,
        negativePrompt,
        width: dimensions.width,
        height: dimensions.height,
        seed,
        model: options.huggingFaceModel || DEFAULT_HUGGINGFACE_IMAGE_MODEL,
        apiKey: huggingFaceToken,
        fetchImpl,
        timeoutMs,
        signal: options.signal,
      });
      generated = {
        blob: hfRes.blob,
        mimeType: hfRes.mimeType,
        modelUsed: hfRes.modelUsed,
        provider: "huggingface",
      };
    } catch (error) {
      lastError =
        error instanceof AiImageClientError
          ? error
          : new AiImageClientError(toAiImageTaskError(error, huggingFaceToken));
      recordProviderError(lastError);
      if (!primaryDedicatedError) {
        primaryDedicatedError = lastError;
      }
      if (options.signal?.aborted) {
        throw lastError;
      }
    }
  }

  // 3) Gemini Image langsung (jika preferensi gemini_first & billing Gemini aktif)
  if (
    !generated &&
    fetchImpl &&
    !options.skipGemini &&
    preference === "gemini_first" &&
    geminiKey
  ) {
    try {
      const gemRes = await fetchGeminiFallbackImage({
        prompt,
        negativePrompt,
        aspectRatio,
        apiKey: geminiKey,
        model: options.geminiModel,
        fetchImpl,
        timeoutMs,
        signal: options.signal,
      });
      generated = { ...gemRes, provider: "gemini" };
    } catch (error) {
      lastError =
        error instanceof AiImageClientError
          ? error
          : new AiImageClientError(toAiImageTaskError(error, geminiKey));
      recordProviderError(lastError);
      if (options.signal?.aborted) {
        throw lastError;
      }
    }
  }

  // 4) Percobaan Pollinations gratis (lewat proxy /api/ai-image di produksi agar multi-model flux->turbo & baca env server,
  //    atau langsung ke image.pollinations.ai bila proxy gagal / dalam unit test)
  if (
    !generated &&
    fetchImpl &&
    !options.skipPollinations &&
    !pollinationsKey
  ) {
    if (!options.fetchImpl) {
      try {
        const pollProxyFree = await fetchProxiedAiImage({
          provider: "pollinations",
          prompt,
          negativePrompt,
          width: dimensions.width,
          height: dimensions.height,
          seed,
          model: pollinationsModel,
          apiKey: "",
          fetchImpl,
          timeoutMs,
          signal: options.signal,
        });
        generated = {
          blob: pollProxyFree.blob,
          mimeType: pollProxyFree.mimeType,
          modelUsed: pollProxyFree.modelUsed,
          provider: "pollinations",
        };
      } catch (error) {
        lastError =
          error instanceof AiImageClientError
            ? error
            : new AiImageClientError(toAiImageTaskError(error));
        recordProviderError(lastError);
        if (options.signal?.aborted) {
          throw lastError;
        }
      }
    }

    if (!generated && !options.signal?.aborted) {
      try {
        const pollRes = await fetchPollinationsImage({
          prompt,
          negativePrompt,
          width: dimensions.width,
          height: dimensions.height,
          seed,
          model: pollinationsModel,
          fetchImpl,
          timeoutMs,
          signal: options.signal,
        });
        generated = {
          blob: pollRes.blob,
          mimeType: pollRes.mimeType,
          modelUsed: pollRes.modelUsed,
          provider: "pollinations",
          sourceUrl: pollRes.url,
        };
      } catch (error) {
        lastError =
          error instanceof AiImageClientError
            ? error
            : new AiImageClientError(toAiImageTaskError(error));
        recordProviderError(lastError);
        if (options.signal?.aborted) {
          throw lastError;
        }
      }
    }
  }

  // 5) Fallback otomatis ke Gemini Image jika Pollinations gagal & user punya Gemini API Key
  if (
    !generated &&
    fetchImpl &&
    !options.skipGemini &&
    preference === "pollinations_first" &&
    geminiKey
  ) {
    try {
      const gemRes = await fetchGeminiFallbackImage({
        prompt,
        negativePrompt,
        aspectRatio,
        apiKey: geminiKey,
        model: options.geminiModel,
        fetchImpl,
        timeoutMs,
        signal: options.signal,
      });
      generated = { ...gemRes, provider: "gemini" };
    } catch (error) {
      lastError =
        error instanceof AiImageClientError
          ? error
          : new AiImageClientError(toAiImageTaskError(error, geminiKey));
      recordProviderError(lastError);
    }
  }

  // 6) Jaring Pengaman Gambar AI Nyata Tanpa Batas Harian: AI Horde Community GPU (aihorde.net, Rp 0)
  if (!generated && fetchImpl && allowAiHordeFallback && !options.signal?.aborted) {
    try {
      const hordeRes = await fetchProxiedAiImage({
        provider: "aihorde",
        prompt,
        negativePrompt,
        width: dimensions.width,
        height: dimensions.height,
        seed,
        apiKey: aiHordeApiKey,
        fetchImpl,
        timeoutMs: Math.max(timeoutMs, AI_HORDE_TIMEOUT_MS),
        signal: options.signal,
      });
      generated = {
        blob: hordeRes.blob,
        mimeType: hordeRes.mimeType,
        modelUsed: hordeRes.modelUsed,
        provider: "aihorde",
      };
    } catch (error) {
      lastError =
        error instanceof AiImageClientError
          ? error
          : new AiImageClientError(toAiImageTaskError(error, aiHordeApiKey));
      recordProviderError(lastError);
      if (options.signal?.aborted) {
        throw lastError;
      }
    }
  }

  // 6b) Cadangan Ilustrasi Vektor HD Pixabay (GRATIS & INSTAN <1 dtk) sebelum turun ke Studio Lokal SVG kotak-kotak!
  if (
    !generated &&
    !options.fetchImpl &&
    fetchImpl &&
    options.allowLocalFallback &&
    hasPixabayApiKey() &&
    !options.signal?.aborted
  ) {
    try {
      const q = buildPixabaySearchQuery(
        scene.visualCue || scene.onScreenText || options.topic || "illustration",
        options.topic,
      );
      const pixItems = await searchPixabayIllustrations(q, {
        orientation: aspectRatio === "9:16" ? "portrait" : "landscape",
        perPage: 6,
        signal: options.signal,
      });
      const pickedPix = pixItems[Math.abs(seed) % Math.max(1, pixItems.length)];
      if (pickedPix?.url) {
        const imgResp = await fetchImpl(pickedPix.url, {
          signal: options.signal,
        });
        if (imgResp.ok) {
          const pixBlob = await imgResp.blob();
          if (pixBlob.size > 1024) {
            generated = {
              blob: pixBlob,
              mimeType: pixBlob.type || "image/jpeg",
              modelUsed: "pixabay-illustration-hd",
              provider: "pollinations",
              sourceUrl: pickedPix.url,
            };
          }
        }
      }
    } catch {
      // Lanjut ke Studio Lokal SVG hanya jika Pixabay juga gagal
    }
  }

  let fallbackReason: string | undefined;
  let externalError: TaskError | undefined;

  if (!generated && options.allowLocalFallback && !options.signal?.aborted) {
    const localArt = await createLocalStudioIllustrationBlob({
      scene,
      topic: options.topic,
      styleId,
      aspectRatio,
      seed,
    });
    generated = {
      ...localArt,
      provider: "local_studio",
    };
    const reportedError = primaryDedicatedError ?? lastError;
    if (reportedError) {
      const secretForMask =
        geminiKey || pollinationsKey || huggingFaceToken || customApiKey || aiHordeApiKey;
      externalError = toAiImageTaskError(reportedError, secretForMask);
      const hintSuffix =
        !cloudflareApiToken && !huggingFaceToken && !customEndpointUrl
          ? " — Tips Cepat & Tanpa Limit: pasang Cloudflare Workers AI (gratis 10.000 neurons/hari, 2 dtk/gambar) atau Hugging Face Token di Pengaturan."
          : "";
      fallbackReason = `${externalError.message}${hintSuffix}`;
    }
  }

  if (!generated) {
    throw (
      lastError ??
      new AiImageClientError({
        code: "AI_IMAGE_GENERATION_FAILED",
        message: "Gagal membuat ilustrasi AI untuk scene ini.",
        retryable: true,
      })
    );
  }

  const objectUrl =
    typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
      ? URL.createObjectURL(generated.blob)
      : generated.sourceUrl ?? `data:${generated.mimeType};base64,`;

  const asset: GeneratedSceneAiImageAsset = cache.setForScene({
    cacheKey,
    projectId: options.projectId,
    sceneNumber: cacheSlotNumber,
    styleId,
    aspectRatio,
    width: dimensions.width,
    height: dimensions.height,
    seed,
    variantOffset,
    provider: generated.provider,
    modelUsed: generated.modelUsed,
    prompt,
    ...(generated.sourceUrl ? { sourceUrl: generated.sourceUrl } : {}),
    blob: generated.blob,
    objectUrl,
    mimeType: generated.mimeType,
    sizeBytes: generated.blob.size,
    createdAt: new Date().toISOString(),
  });

  if (!options.fetchImpl && generated.provider !== "local_studio") {
    void writePersistentCachedAiImage({
      cacheKey,
      blob: generated.blob,
      mimeType: generated.mimeType,
      provider: generated.provider,
      modelUsed: generated.modelUsed,
      savedAt: Date.now(),
    });
  }

  const baseVisual = aiImageAssetToSceneVisual(asset);
  const visual: SceneVisualMedia = options.beatCaption
    ? { ...baseVisual, beatCaption: options.beatCaption }
    : baseVisual;

  return {
    asset,
    visual,
    cached: false,
    ...(fallbackReason ? { fallbackReason } : {}),
    ...(externalError ? { externalError } : {}),
    ...(providerErrorCodes.length > 0 ? { providerErrorCodes } : {}),
  };
}

export interface BatchSceneAiImageProgressEvent {
  sceneIndex: number;
  totalScenes: number;
  sceneNumber: number;
  panelIndex?: number;
  totalPanels?: number;
  beatIndex?: number;
  beatCount?: number;
  stage: "generating" | "cached" | "throttle_wait" | "local_fallback";
}

export interface GenerateBatchSceneAiImagesResult {
  totalScenes: number;
  totalPanels: number;
  generatedCount: number;
  cachedCount: number;
  localFallbackCount: number;
  failedCount: number;
  externalFallbackReason?: string;
  assetsByScene: Record<number, GeneratedSceneAiImageAsset>;
  /** Urutan panel visual multi-shot per scene (diisi untuk setiap scene yang berhasil) */
  mediaSequenceByScene: Record<number, SceneVisualMedia[]>;
  failedScenes: Array<{ sceneNumber: number; error: TaskError }>;
}

function delayMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function generateBatchSceneAiImages(
  scenes: readonly ScriptScene[],
  options: GenerateSceneAiImageOptions & {
    density?: AiImageDensityMode;
    batchDelayMs?: number;
    sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>;
    onProgress?: (event: BatchSceneAiImageProgressEvent) => void;
    onSceneReady?: (event: {
      sceneNumber: number;
      asset: GeneratedSceneAiImageAsset;
      visual: SceneVisualMedia;
      mediaSequence: SceneVisualMedia[];
    }) => void;
  },
): Promise<GenerateBatchSceneAiImagesResult> {
  const sleep = options.sleepImpl ?? delayMs;
  const density: AiImageDensityMode = options.density ?? "standard";
  const batchDelay = Math.max(
    0,
    options.batchDelayMs ?? AI_IMAGE_BATCH_DELAY_MS,
  );
  const assetsByScene: Record<number, GeneratedSceneAiImageAsset> = {};
  const mediaSequenceByScene: Record<number, SceneVisualMedia[]> = {};
  const failedScenes: Array<{ sceneNumber: number; error: TaskError }> = [];
  let generatedCount = 0;
  let cachedCount = 0;
  let localFallbackCount = 0;
  let liveRequestsSent = 0;
  let externalFallbackReason: string | undefined;

  // Buat 1 Visual Series Bible terkunci untuk seluruh batch agar gaya, warna, garis, & karakter konsisten Scene 1..N!
  const sharedVisualBible =
    options.visualBible ??
    buildProjectVisualBible({
      topic: options.topic,
      styleId: options.styleId,
      scenes,
    });

  interface PlannedBatchPanel {
    sceneIndex: number;
    scene: ScriptScene;
    beat: SceneVisualBeatSpec;
  }

  const plannedPanels: PlannedBatchPanel[] = [];
  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i];
    const beats = buildSceneVisualBeats(scene, {
      topic: options.topic,
      density,
    });
    for (const beat of beats) {
      plannedPanels.push({ sceneIndex: i, scene, beat });
    }
  }
  const totalPanels = plannedPanels.length;

  // Circuit breaker & smart cooldown per batch:
  // - Error AUTH (401/403) / QUOTA (402) memblokir provider itu permanen di sisa batch.
  // - Error RATE_LIMIT (429 sementara) HANYA memberi jeda cooldown 1-2 panel, lalu dicoba lagi otomatis!
  let customBlocked = Boolean(options.skipCustom);
  let cfBlocked = Boolean(options.skipCloudflare);
  let pollinationsBlocked = Boolean(options.skipPollinations);
  let hfBlocked = Boolean(options.skipHuggingFace);
  let hordeBlocked = Boolean(options.skipAiHorde);
  let geminiBlocked = Boolean(options.skipGemini);
  let cfCooldownUntilPanel = -1;
  let pollinationsCooldownUntilPanel = -1;
  let hfCooldownUntilPanel = -1;
  let customCooldownUntilPanel = -1;
  let hordeCooldownUntilPanel = -1;
  let lastProviderUsed: AiImageProviderUsed | null = null;
  let consecutiveFallbackCount = 0;
  let previousCueChain: string | undefined;

  for (let p = 0; p < plannedPanels.length; p += 1) {
    if (options.signal?.aborted) {
      break;
    }
    const { sceneIndex, scene, beat } = plannedPanels[p];
    const allExternalBlocked =
      customBlocked &&
      cfBlocked &&
      pollinationsBlocked &&
      hfBlocked &&
      hordeBlocked &&
      geminiBlocked;
    const shouldThrottle =
      liveRequestsSent > 0 && batchDelay > 0 && !allExternalBlocked;

    if (shouldThrottle) {
      // Jeda adaptif: Cloudflare & Custom/Local cepat (~500ms); Pollinations/Gemini diberi jeda aman (~2.2 detik) agar bebas 429!
      const defaultAdaptiveDelay =
        lastProviderUsed === "custom" || lastProviderUsed === "cloudflare"
          ? Math.max(batchDelay, 550)
          : lastProviderUsed === "aihorde"
            ? Math.max(batchDelay, 800)
            : Math.max(batchDelay, 2_200);
      const effectiveDelay =
        options.batchDelayMs !== undefined
          ? lastProviderUsed === "gemini"
            ? Math.max(batchDelay, 1_500)
            : batchDelay
          : defaultAdaptiveDelay;
      options.onProgress?.({
        sceneIndex,
        totalScenes: scenes.length,
        sceneNumber: scene.sceneNumber,
        panelIndex: p,
        totalPanels,
        beatIndex: beat.beatIndex,
        beatCount: beat.beatCount,
        stage: "throttle_wait",
      });
      await sleep(effectiveDelay, options.signal);
    }

    options.onProgress?.({
      sceneIndex,
      totalScenes: scenes.length,
      sceneNumber: scene.sceneNumber,
      panelIndex: p,
      totalPanels,
      beatIndex: beat.beatIndex,
      beatCount: beat.beatCount,
      stage:
        allExternalBlocked && options.allowLocalFallback
          ? "local_fallback"
          : "generating",
    });

    const beatSceneInput =
      beat.beatCount > 1
        ? {
            ...scene,
            narration: beat.beatNarration,
            visualCue: beat.beatVisualCue,
          }
        : scene;

    try {
      const skipCfNow = cfBlocked || p < cfCooldownUntilPanel;
      const skipPollNow = pollinationsBlocked || p < pollinationsCooldownUntilPanel;
      const skipHfNow = hfBlocked || p < hfCooldownUntilPanel;
      const skipCustomNow = customBlocked || p < customCooldownUntilPanel;
      const skipHordeNow = hordeBlocked || p < hordeCooldownUntilPanel;

      const callOptions: GenerateSceneAiImageOptions = {
        ...options,
        visualBible: sharedVisualBible,
        previousVisualCue: previousCueChain,
        totalScenes: scenes.length,
        beatIndex: beat.beatIndex,
        beatCount: beat.beatCount,
        shotDirectiveOverride: beat.beatCount > 1 ? beat.shotDirective : undefined,
        beatCaption:
          beat.beatCount > 1
            ? compactPromptSegment(beat.beatNarration, 85)
            : undefined,
        skipCustom: skipCustomNow,
        skipCloudflare: skipCfNow,
        skipPollinations: skipPollNow,
        skipHuggingFace: skipHfNow,
        skipAiHorde: skipHordeNow,
        skipGemini: geminiBlocked,
      };
      let res = await generateSceneAiImage(beatSceneInput, callOptions);

      // Auto-retry 1x HANYA jika kena 429 burst sementara (jangan ulang seluruh waterfall 40 dtk saat provider kuota mati!)
      const errCodeInitial = res.externalError?.code;
      const isTemporaryRateLimit =
        errCodeInitial === "POLLINATIONS_RATE_LIMIT" ||
        errCodeInitial === "CF_RATE_LIMIT" ||
        errCodeInitial === "HF_RATE_LIMIT" ||
        errCodeInitial === "CUSTOM_RATE_LIMIT" ||
        errCodeInitial === "AIHORDE_RATE_LIMIT";

      if (
        res.asset.provider === "local_studio" &&
        isTemporaryRateLimit &&
        !allExternalBlocked &&
        !options.signal?.aborted
      ) {
        options.onProgress?.({
          sceneIndex,
          totalScenes: scenes.length,
          sceneNumber: scene.sceneNumber,
          panelIndex: p,
          totalPanels,
          beatIndex: beat.beatIndex,
          beatCount: beat.beatCount,
          stage: "throttle_wait",
        });
        await sleep(Math.max(batchDelay, 1_800), options.signal);
        if (!options.signal?.aborted) {
          res = await generateSceneAiImage(beatSceneInput, {
            ...callOptions,
            forceRegenerate: true,
          });
        }
      }

      if (!assetsByScene[scene.sceneNumber]) {
        assetsByScene[scene.sceneNumber] = res.asset;
      }
      if (!mediaSequenceByScene[scene.sceneNumber]) {
        mediaSequenceByScene[scene.sceneNumber] = [];
      }
      mediaSequenceByScene[scene.sceneNumber].push(res.visual);
      options.onSceneReady?.({
        sceneNumber: scene.sceneNumber,
        asset: assetsByScene[scene.sceneNumber],
        visual: mediaSequenceByScene[scene.sceneNumber][0],
        mediaSequence: [...mediaSequenceByScene[scene.sceneNumber]],
      });
      previousCueChain = beat.beatVisualCue || scene.visualCue || scene.onScreenText;
      lastProviderUsed = res.asset.provider;

      if (
        res.asset.provider === "gemini" &&
        (options.providerPreference ?? "pollinations_first") === "pollinations_first"
      ) {
        // Pollinations gagal pada panel ini sehingga jatuh ke Gemini — cooldown Pollinations sementara.
        pollinationsCooldownUntilPanel = p + 2;
      }

      // Perbarui circuit-breaker per provider dari SEMUA error yang tercatat pada panel ini
      // (termasuk bila panel akhirnya berhasil lewat fallback lebih bawah seperti AI Horde / Pixabay)
      const panelErrCodes = new Set<string>(res.providerErrorCodes ?? []);
      if (res.externalError?.code) {
        panelErrCodes.add(res.externalError.code);
      }
      if (panelErrCodes.has("CUSTOM_AUTH") || panelErrCodes.has("CUSTOM_QUOTA")) {
        customBlocked = true;
      } else if (panelErrCodes.has("CUSTOM_RATE_LIMIT")) {
        customCooldownUntilPanel = p + 2;
      }
      if (panelErrCodes.has("CF_AUTH") || panelErrCodes.has("CF_QUOTA")) {
        cfBlocked = true;
      } else if (panelErrCodes.has("CF_RATE_LIMIT")) {
        cfCooldownUntilPanel = p + 2;
      }
      if (panelErrCodes.has("POLLINATIONS_AUTH") || panelErrCodes.has("POLLINATIONS_QUOTA")) {
        pollinationsBlocked = true;
      } else if (panelErrCodes.has("POLLINATIONS_RATE_LIMIT")) {
        // JANGAN blokir permanen saat 429 burst limit — cukup jeda 1 panel!
        pollinationsCooldownUntilPanel = p + 2;
      }
      if (panelErrCodes.has("HF_AUTH") || panelErrCodes.has("HF_QUOTA")) {
        hfBlocked = true;
      } else if (panelErrCodes.has("HF_RATE_LIMIT")) {
        hfCooldownUntilPanel = p + 2;
      }
      if (panelErrCodes.has("AIHORDE_AUTH")) {
        hordeBlocked = true;
      } else if (panelErrCodes.has("AIHORDE_BUSY") || panelErrCodes.has("AIHORDE_RATE_LIMIT")) {
        // Jangan matikan AI Horde permanen saat antrean sibuk sesaat — cooldown 2 panel saja
        hordeCooldownUntilPanel = p + 2;
      }
      if (
        panelErrCodes.has("GEMINI_IMAGE_QUOTA_EXCEEDED") ||
        panelErrCodes.has("GEMINI_IMAGE_INVALID_API_KEY") ||
        panelErrCodes.has("GEMINI_IMAGE_RATE_LIMIT")
      ) {
        // Hanya blokir Gemini Image — JANGAN pernah mematikan Cloudflare, HF, Pollinations, atau AI Horde!
        geminiBlocked = true;
      }

      if (res.asset.provider === "local_studio") {
        localFallbackCount += 1;
        consecutiveFallbackCount += 1;
        // Circuit breaker global hanya bila 3 panel berturut-turut gagal di SEMUA layer sekaligus
        if (consecutiveFallbackCount >= 3) {
          cfBlocked = true;
          pollinationsBlocked = true;
          hfBlocked = true;
          customBlocked = true;
          hordeBlocked = true;
        }
        if (!externalFallbackReason && res.fallbackReason) {
          externalFallbackReason = res.fallbackReason;
        }
      } else {
        consecutiveFallbackCount = 0;
      }

      if (res.cached) {
        cachedCount += 1;
        options.onProgress?.({
          sceneIndex,
          totalScenes: scenes.length,
          sceneNumber: scene.sceneNumber,
          panelIndex: p,
          totalPanels,
          beatIndex: beat.beatIndex,
          beatCount: beat.beatCount,
          stage: "cached",
        });
      } else {
        generatedCount += 1;
        if (res.asset.provider !== "local_studio") {
          liveRequestsSent += 1;
        }
      }
    } catch (error) {
      const taskError = toAiImageTaskError(error, options.geminiApiKey);
      failedScenes.push({ sceneNumber: scene.sceneNumber, error: taskError });
      liveRequestsSent += 1;
      if (
        taskError.code === "GEMINI_IMAGE_QUOTA_EXCEEDED" ||
        taskError.code === "GEMINI_IMAGE_INVALID_API_KEY"
      ) {
        geminiBlocked = true;
        pollinationsBlocked = true;
        // Jika allowLocalFallback tidak aktif & kuota/key benar-benar mati, catat error singkat tanpa menembak API lagi.
        for (let j = p + 1; j < plannedPanels.length; j += 1) {
          failedScenes.push({
            sceneNumber: plannedPanels[j].scene.sceneNumber,
            error: taskError,
          });
        }
        break;
      }
    }
  }

  return {
    totalScenes: scenes.length,
    totalPanels,
    generatedCount,
    cachedCount,
    localFallbackCount,
    failedCount: failedScenes.length,
    ...(externalFallbackReason ? { externalFallbackReason } : {}),
    assetsByScene,
    mediaSequenceByScene,
    failedScenes,
  };
}
