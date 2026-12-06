import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_API_BASE_URL,
  getGeminiApiKey,
  type GeminiStorageLike,
} from "./gemini-client.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";

export type CustomAiImageStyleId = `custom:${string}`;

export interface CustomAiImageStyle {
  id: CustomAiImageStyleId;
  label: string;
  shortLabel: string;
  description: string;
  promptDirective: string;
  protagonistAnchor: string;
  colorPaletteLock: string;
  swatches: readonly [string, string, string];
  isBrightStyle: boolean;
  sourceType: "reference_image" | "text_prompt";
  analysisMode: "gemini_vision" | "local_analyzer" | "manual_prompt";
  referenceThumbDataUrl?: string;
  referenceFileName?: string;
  createdAt: string;
}

export const CUSTOM_AI_IMAGE_STYLES_STORAGE_KEY =
  "albet_ai_studio_custom_image_styles";
const MAX_CUSTOM_STYLES = 24;

type CustomStyleListener = () => void;
const listeners = new Set<CustomStyleListener>();
let cachedSnapshot: readonly CustomAiImageStyle[] | null = null;

function emitChange(): void {
  cachedSnapshot = null;
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeCustomAiImageStyles(
  listener: CustomStyleListener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isCustomAiImageStyleId(
  value: unknown,
): value is CustomAiImageStyleId {
  return (
    typeof value === "string" &&
    value.startsWith("custom:") &&
    /^custom:[a-zA-Z0-9_-]{3,64}$/.test(value)
  );
}

function resolveStorage(
  storage?: GeminiStorageLike | null,
): GeminiStorageLike | null {
  if (storage !== undefined) return storage;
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

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${clampByte(r).toString(16).padStart(2, "0")}${clampByte(g)
    .toString(16)
    .padStart(2, "0")}${clampByte(b).toString(16).padStart(2, "0")}`;
}

function sanitizeHex(value: unknown, fallback: string): string {
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return value.trim().toLowerCase();
  }
  return fallback;
}

function normalizeCustomStyle(raw: unknown): CustomAiImageStyle | null {
  if (!isPlainRecord(raw) || !isCustomAiImageStyleId(raw.id)) {
    return null;
  }
  const label =
    typeof raw.label === "string" && raw.label.trim()
      ? raw.label.trim().slice(0, 64)
      : "Style Referensi";
  const shortLabel =
    typeof raw.shortLabel === "string" && raw.shortLabel.trim()
      ? raw.shortLabel.trim().slice(0, 26)
      : label.slice(0, 24);
  const promptDirective =
    typeof raw.promptDirective === "string" && raw.promptDirective.trim()
      ? raw.promptDirective.trim().slice(0, 480)
      : "Clean stylized 2D YouTube explainer illustration matching custom reference palette and lighting";
  const protagonistAnchor =
    typeof raw.protagonistAnchor === "string" && raw.protagonistAnchor.trim()
      ? raw.protagonistAnchor.trim().slice(0, 320)
      : "consistent recurring character design matching the custom reference art style in one unified scene";
  const colorPaletteLock =
    typeof raw.colorPaletteLock === "string" && raw.colorPaletteLock.trim()
      ? raw.colorPaletteLock.trim().slice(0, 320)
      : "consistent unified color palette matching the custom reference style";
  const rawSwatches = Array.isArray(raw.swatches) ? raw.swatches : [];
  const swatches: readonly [string, string, string] = [
    sanitizeHex(rawSwatches[0], "#1e293b"),
    sanitizeHex(rawSwatches[1], "#6366f1"),
    sanitizeHex(rawSwatches[2], "#facc15"),
  ];
  return {
    id: raw.id,
    label,
    shortLabel,
    description:
      typeof raw.description === "string" && raw.description.trim()
        ? raw.description.trim().slice(0, 200)
        : "Gaya visual kustom hasil kloning referensi Anda.",
    promptDirective,
    protagonistAnchor,
    colorPaletteLock,
    swatches,
    isBrightStyle: Boolean(raw.isBrightStyle),
    sourceType:
      raw.sourceType === "text_prompt" ? "text_prompt" : "reference_image",
    analysisMode:
      raw.analysisMode === "gemini_vision" ||
      raw.analysisMode === "manual_prompt"
        ? raw.analysisMode
        : "local_analyzer",
    referenceThumbDataUrl:
      typeof raw.referenceThumbDataUrl === "string" &&
      raw.referenceThumbDataUrl.startsWith("data:image/")
        ? raw.referenceThumbDataUrl
        : undefined,
    referenceFileName:
      typeof raw.referenceFileName === "string"
        ? raw.referenceFileName.slice(0, 80)
        : undefined,
    createdAt:
      typeof raw.createdAt === "string"
        ? raw.createdAt
        : new Date().toISOString(),
  };
}

function readAllFromStorage(
  storage?: GeminiStorageLike | null,
): CustomAiImageStyle[] {
  const target = resolveStorage(storage);
  if (!target) return [];
  try {
    const raw = target.getItem(CUSTOM_AI_IMAGE_STYLES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const list: CustomAiImageStyle[] = [];
    for (const item of parsed) {
      const norm = normalizeCustomStyle(item);
      if (norm) list.push(norm);
    }
    return list;
  } catch {
    return [];
  }
}

function writeAllToStorage(
  styles: readonly CustomAiImageStyle[],
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    target.setItem(
      CUSTOM_AI_IMAGE_STYLES_STORAGE_KEY,
      JSON.stringify(styles.slice(0, MAX_CUSTOM_STYLES)),
    );
    emitChange();
    return true;
  } catch {
    // Jika quota localStorage penuh karena thumbnail data URL, coba simpan ulang tanpa thumbnail
    try {
      const slim = styles.slice(0, MAX_CUSTOM_STYLES).map((item) => ({
        ...item,
        referenceThumbDataUrl: undefined,
      }));
      target.setItem(CUSTOM_AI_IMAGE_STYLES_STORAGE_KEY, JSON.stringify(slim));
      emitChange();
      return true;
    } catch {
      return false;
    }
  }
}

export function getCustomAiImageStylesSnapshot(
  storage?: GeminiStorageLike | null,
): readonly CustomAiImageStyle[] {
  if (storage !== undefined) {
    return readAllFromStorage(storage);
  }
  if (!cachedSnapshot) {
    cachedSnapshot = readAllFromStorage();
  }
  return cachedSnapshot;
}

export function getCustomAiImageStyleById(
  id: string | null | undefined,
  storage?: GeminiStorageLike | null,
): CustomAiImageStyle | null {
  if (!isCustomAiImageStyleId(id)) return null;
  const list = getCustomAiImageStylesSnapshot(storage);
  return list.find((item) => item.id === id) ?? null;
}

export function saveCustomAiImageStyle(
  style: CustomAiImageStyle,
  storage?: GeminiStorageLike | null,
): CustomAiImageStyle {
  const existing = readAllFromStorage(storage);
  const filtered = existing.filter((item) => item.id !== style.id);
  const next = [style, ...filtered].slice(0, MAX_CUSTOM_STYLES);
  writeAllToStorage(next, storage);
  return style;
}

export function updateCustomAiImageStyle(
  id: CustomAiImageStyleId,
  patch: Partial<Omit<CustomAiImageStyle, "id" | "createdAt">>,
  storage?: GeminiStorageLike | null,
): CustomAiImageStyle | null {
  const existing = readAllFromStorage(storage);
  let updated: CustomAiImageStyle | null = null;
  const next = existing.map((item) => {
    if (item.id !== id) return item;
    updated = { ...item, ...patch };
    return updated;
  });
  if (updated) {
    writeAllToStorage(next, storage);
  }
  return updated;
}

export function deleteCustomAiImageStyle(
  id: CustomAiImageStyleId,
  storage?: GeminiStorageLike | null,
): boolean {
  const existing = readAllFromStorage(storage);
  const next = existing.filter((item) => item.id !== id);
  if (next.length === existing.length) return false;
  return writeAllToStorage(next, storage);
}

function buildCustomStyleId(seedName: string): CustomAiImageStyleId {
  const slug = seedName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 22);
  const rand = Math.random().toString(36).slice(2, 7);
  return `custom:${slug || "ref"}_${rand}`;
}

export interface LocalStylePixelAnalysis {
  bgHex: string;
  secondaryHex: string;
  accentHex: string;
  avgLuminance: number;
  avgSaturation: number;
  isBrightStyle: boolean;
  moodDescriptor: string;
  mediumDescriptor: string;
}

/**
 * Menganalisis piksel RGBA gambar referensi secara deterministik (100% lokal Rp 0)
 * untuk mengekstrak palet 3 warna, kecerahan, saturasi, dan mood pencahayaan.
 */
export function analyzeStyleReferencePixels(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
): LocalStylePixelAnalysis {
  let sumLum = 0;
  let sumSat = 0;
  let edgeSum = 0;
  let count = 0;

  let borderR = 0;
  let borderG = 0;
  let borderB = 0;
  let borderCount = 0;

  let midR = 0;
  let midG = 0;
  let midB = 0;
  let midCount = 0;

  let bestAccentScore = -1;
  let accR = 250;
  let accG = 204;
  let accB = 21;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const a = pixels[idx + 3] ?? 255;
      if (a < 80) continue;
      const r = pixels[idx] ?? 0;
      const g = pixels[idx + 1] ?? 0;
      const b = pixels[idx + 2] ?? 0;

      const max = Math.max(r, g, b) / 255;
      const min = Math.min(r, g, b) / 255;
      const sat = max === 0 ? 0 : (max - min) / max;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

      sumLum += lum;
      sumSat += sat;
      count += 1;

      const isBorder =
        x < Math.max(2, Math.floor(width * 0.14)) ||
        x >= width - Math.max(2, Math.floor(width * 0.14)) ||
        y < Math.max(2, Math.floor(height * 0.16));

      if (isBorder) {
        borderR += r;
        borderG += g;
        borderB += b;
        borderCount += 1;
      } else {
        midR += r;
        midG += g;
        midB += b;
        midCount += 1;
      }

      if (x + 1 < width) {
        const nIdx = (y * width + x + 1) * 4;
        const diff =
          Math.abs(r - (pixels[nIdx] ?? r)) +
          Math.abs(g - (pixels[nIdx + 1] ?? g)) +
          Math.abs(b - (pixels[nIdx + 2] ?? b));
        edgeSum += diff / 3;
      }

      const accentScore = sat * 1.6 + (lum >= 65 && lum <= 230 ? 0.35 : 0.1);
      if (sat > 0.22 && accentScore > bestAccentScore) {
        bestAccentScore = accentScore;
        accR = r;
        accG = g;
        accB = b;
      }
    }
  }

  const safeCount = Math.max(1, count);
  const avgLuminance = sumLum / safeCount;
  const avgSaturation = sumSat / safeCount;
  const avgEdge = edgeSum / safeCount;
  const isBrightStyle = avgLuminance >= 135;

  const bgHex = rgbToHex(
    borderR / Math.max(1, borderCount),
    borderG / Math.max(1, borderCount),
    borderB / Math.max(1, borderCount),
  );
  const secondaryHex = rgbToHex(
    midR / Math.max(1, midCount),
    midG / Math.max(1, midCount),
    midB / Math.max(1, midCount),
  );
  const accentHex = rgbToHex(accR, accG, accB);

  const moodDescriptor =
    avgLuminance >= 175
      ? "bright airy pastel daylight with soft clean shading"
      : avgLuminance >= 120
        ? "warm balanced editorial illustration lighting"
        : avgSaturation >= 0.42
          ? "moody high-contrast dark scene with vivid neon/dramatic rim highlights"
          : "atmospheric dark muted shadows with soft focal spotlight glow";

  const mediumDescriptor =
    avgEdge >= 28
      ? "crisp bold ink outlines, sharp graphic-novel / stylized 2D illustration"
      : avgSaturation >= 0.38
        ? "rich stylized 2D digital illustration with clean cel-shaded surfaces"
        : "soft matte editorial storybook illustration with gentle textured shading";

  return {
    bgHex,
    secondaryHex,
    accentHex,
    avgLuminance,
    avgSaturation,
    isBrightStyle,
    moodDescriptor,
    mediumDescriptor,
  };
}

interface BrowserCanvasLike {
  width: number;
  height: number;
  getContext: (id: "2d") => {
    drawImage: (
      img: unknown,
      dx: number,
      dy: number,
      dw: number,
      dh: number,
    ) => void;
    getImageData: (
      sx: number,
      sy: number,
      sw: number,
      sh: number,
    ) => { data: Uint8ClampedArray };
  } | null;
  toDataURL: (type?: string, quality?: number) => string;
}

interface BrowserImageLike {
  onload: (() => void) | null;
  onerror: (() => void) | null;
  naturalWidth: number;
  naturalHeight: number;
  src: string;
}

interface BrowserRuntimeLike {
  document?: { createElement: (tag: string) => BrowserCanvasLike };
  Image?: new () => BrowserImageLike;
  URL?: {
    createObjectURL: (blob: Blob) => string;
    revokeObjectURL: (url: string) => void;
  };
}

async function sampleImageFileInBrowser(file: File): Promise<{
  pixels: ArrayLike<number>;
  sampleW: number;
  sampleH: number;
  thumbDataUrl?: string;
  visionDataUrl?: string;
}> {
  const runtime = globalThis as unknown as BrowserRuntimeLike;
  if (!runtime.document || !runtime.Image || !runtime.URL) {
    return {
      pixels: new Uint8ClampedArray([
        232, 223, 200, 255, 112, 143, 173, 255, 245, 184, 99, 255, 232, 223, 200,
        255,
      ]),
      sampleW: 2,
      sampleH: 2,
    };
  }

  const objectUrl = runtime.URL.createObjectURL(file);
  const ImageCtor = runtime.Image;
  try {
    const img = await new Promise<BrowserImageLike>((resolve, reject) => {
      const el = new ImageCtor();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error("Gagal membaca file gambar referensi style."));
      el.src = objectUrl;
    });

    const sampleW = 48;
    const sampleH = 27;
    const sampleCanvas = runtime.document.createElement("canvas");
    sampleCanvas.width = sampleW;
    sampleCanvas.height = sampleH;
    const sampleCtx = sampleCanvas.getContext("2d");
    let pixels: ArrayLike<number> = new Uint8ClampedArray(sampleW * sampleH * 4);
    if (sampleCtx) {
      sampleCtx.drawImage(img, 0, 0, sampleW, sampleH);
      pixels = sampleCtx.getImageData(0, 0, sampleW, sampleH).data;
    }

    const renderScaledDataUrl = (maxDim: number, quality: number): string | undefined => {
      const scale = Math.min(
        1,
        maxDim / Math.max(1, img.naturalWidth, img.naturalHeight),
      );
      const c = runtime.document!.createElement("canvas");
      c.width = Math.max(48, Math.round(img.naturalWidth * scale));
      c.height = Math.max(48, Math.round(img.naturalHeight * scale));
      const cCtx = c.getContext("2d");
      if (!cCtx) return undefined;
      cCtx.drawImage(img, 0, 0, c.width, c.height);
      try {
        return c.toDataURL("image/jpeg", quality);
      } catch {
        return undefined;
      }
    };

    const thumbDataUrl = renderScaledDataUrl(180, 0.72);
    const visionDataUrl = renderScaledDataUrl(512, 0.8);

    return { pixels, sampleW, sampleH, thumbDataUrl, visionDataUrl };
  } finally {
    try {
      runtime.URL.revokeObjectURL(objectUrl);
    } catch {
      // Abaikan jika gagal revoke
    }
  }
}

function parseGeminiStyleDnaJson(rawText: string): {
  suggestedName?: string;
  description?: string;
  promptDirective?: string;
  protagonistAnchor?: string;
  colorPaletteLock?: string;
  swatches?: readonly [string, string, string];
  isBrightStyle?: boolean;
} | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;

  try {
    const parsed: unknown = JSON.parse(cleaned.slice(start, end + 1));
    if (!isPlainRecord(parsed)) return null;
    const rawSwatches = Array.isArray(parsed.swatches) ? parsed.swatches : null;
    const swatches: readonly [string, string, string] | undefined =
      rawSwatches && rawSwatches.length >= 3
        ? [
            sanitizeHex(rawSwatches[0], "#1e293b"),
            sanitizeHex(rawSwatches[1], "#64748b"),
            sanitizeHex(rawSwatches[2], "#facc15"),
          ]
        : undefined;
    return {
      suggestedName:
        typeof parsed.suggestedName === "string"
          ? parsed.suggestedName.trim()
          : undefined,
      description:
        typeof parsed.description === "string"
          ? parsed.description.trim()
          : undefined,
      promptDirective:
        typeof parsed.promptDirective === "string"
          ? parsed.promptDirective.trim()
          : undefined,
      protagonistAnchor:
        typeof parsed.protagonistAnchor === "string"
          ? parsed.protagonistAnchor.trim()
          : undefined,
      colorPaletteLock:
        typeof parsed.colorPaletteLock === "string"
          ? parsed.colorPaletteLock.trim()
          : undefined,
      swatches,
      isBrightStyle:
        typeof parsed.isBrightStyle === "boolean"
          ? parsed.isBrightStyle
          : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Menganalisis gambar referensi (PNG/JPG/WebP) dan mengekstrak Style Visual DNA kustom
 * menggunakan Gemini Vision (jika API key tersedia) atau Pixel Analyzer deterministik lokal Rp 0.
 */
export async function analyzeCustomStyleFromReferenceImage(params: {
  file: File;
  customName?: string;
  styleNote?: string;
  geminiApiKey?: string;
  storage?: GeminiStorageLike | null;
  fetchImpl?: typeof fetch;
}): Promise<CustomAiImageStyle> {
  const sampled = await sampleImageFileInBrowser(params.file);
  const local = analyzeStyleReferencePixels(
    sampled.pixels,
    sampled.sampleW,
    sampled.sampleH,
  );

  const apiKey =
    params.geminiApiKey?.trim() || getGeminiApiKey(params.storage) || "";
  const fetchImpl = resolveSafeFetch(params.fetchImpl);

  let visionDna: ReturnType<typeof parseGeminiStyleDnaJson> = null;
  if (apiKey && fetchImpl && sampled.visionDataUrl) {
    const match = sampled.visionDataUrl.match(
      /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/,
    );
    if (match) {
      try {
        const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(DEFAULT_GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const response = await fetchImpl(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  { inlineData: { mimeType: match[1], data: match[2] } },
                  {
                    text: [
                      "Analyze the visual art style of this reference image so a FLUX/SDXL image generator can replicate this EXACT visual style consistently across every scene of a YouTube video.",
                      params.styleNote?.trim()
                        ? `User extra style note: "${params.styleNote.trim()}".`
                        : "",
                      "Return ONLY raw JSON (no markdown) with this exact shape:",
                      '{"suggestedName":"Short catchy Indonesian style name (2-4 words)","description":"1-sentence Indonesian summary of the art style","promptDirective":"Detailed English art style prompt (medium, outline weight, shading, texture, lighting, camera feel — ZERO text, ZERO letters, ZERO watermarks, do NOT describe specific text on screen)","protagonistAnchor":"Exact consistent character/subject design style matching the reference (face, proportions, clothing style, outline)","colorPaletteLock":"IDENTICAL locked color palette with 3-4 exact hex codes and shading style","swatches":["#hex1","#hex2","#hex3"],"isBrightStyle":true}',
                    ]
                      .filter(Boolean)
                      .join(" "),
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.25,
              maxOutputTokens: 700,
            },
          }),
        });

        if (response.ok) {
          const json: unknown = await response.json();
          if (isPlainRecord(json) && Array.isArray(json.candidates)) {
            const first = json.candidates[0];
            if (
              isPlainRecord(first) &&
              isPlainRecord(first.content) &&
              Array.isArray(first.content.parts)
            ) {
              const textPart = first.content.parts.find(
                (p) => isPlainRecord(p) && typeof p.text === "string",
              ) as { text: string } | undefined;
              if (textPart?.text) {
                visionDna = parseGeminiStyleDnaJson(textPart.text);
              }
            }
          }
        }
      } catch {
        // Fallback aman ke local pixel analyzer
      }
    }
  }

  const baseFileName = params.file.name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim();
  const finalLabel =
    params.customName?.trim() ||
    visionDna?.suggestedName ||
    (baseFileName ? `Style ${baseFileName.slice(0, 22)}` : "Style Referensi");
  const finalShort = finalLabel.slice(0, 24);
  const noteSuffix = params.styleNote?.trim()
    ? `, ${params.styleNote.trim()}`
    : "";

  const swatches: readonly [string, string, string] = visionDna?.swatches ?? [
    local.bgHex,
    local.secondaryHex,
    local.accentHex,
  ];
  const isBrightStyle = visionDna?.isBrightStyle ?? local.isBrightStyle;

  const style: CustomAiImageStyle = {
    id: buildCustomStyleId(finalLabel),
    label: finalLabel,
    shortLabel: finalShort,
    description:
      visionDna?.description ||
      `Kloning gaya visual dari "${params.file.name}" (${local.bgHex}, ${local.secondaryHex}, aksen ${local.accentHex}).`,
    promptDirective:
      visionDna?.promptDirective ||
      `${local.mediumDescriptor}, ${local.moodDescriptor}, strict palette harmony (${swatches[0]}, ${swatches[1]}, accent ${swatches[2]})${noteSuffix}, clean YouTube visual storytelling aesthetic`,
    protagonistAnchor:
      visionDna?.protagonistAnchor ||
      `consistent recurring stylized character matching the exact outline, proportions, and art finish of "${finalLabel}"${noteSuffix}`,
    colorPaletteLock:
      visionDna?.colorPaletteLock ||
      `locked single-scene reference palette: primary backdrop ${swatches[0]}, midtone ${swatches[1]}, focal accent ${swatches[2]}, ${local.moodDescriptor}`,
    swatches,
    isBrightStyle,
    sourceType: "reference_image",
    analysisMode: visionDna?.promptDirective ? "gemini_vision" : "local_analyzer",
    referenceThumbDataUrl: sampled.thumbDataUrl,
    referenceFileName: params.file.name,
    createdAt: new Date().toISOString(),
  };

  return style;
}

/**
 * Membuat Style Visual kustom langsung dari deskripsi teks bebas pengguna
 * (diperkaya ke arahan FLUX Bahasa Inggris oleh Gemini bila API key aktif, atau deterministik Rp 0).
 */
export async function createCustomStyleFromTextDescription(params: {
  name: string;
  descriptionPrompt: string;
  swatches?: readonly [string, string, string];
  isBrightStyle?: boolean;
  geminiApiKey?: string;
  storage?: GeminiStorageLike | null;
  fetchImpl?: typeof fetch;
}): Promise<CustomAiImageStyle> {
  const cleanName = params.name.trim() || "Style Kustom Baru";
  const cleanDesc = params.descriptionPrompt.trim();
  const apiKey =
    params.geminiApiKey?.trim() || getGeminiApiKey(params.storage) || "";
  const fetchImpl = resolveSafeFetch(params.fetchImpl);

  let aiExpanded: ReturnType<typeof parseGeminiStyleDnaJson> = null;
  if (apiKey && fetchImpl && cleanDesc.length >= 4) {
    try {
      const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(DEFAULT_GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: [
                    `Convert this user art style idea into a consistent single-frame FLUX/SDXL visual style specification (strictly 1 unified illustration per frame, never comic panels or grids).`,
                    `Style name: "${cleanName}". User description: "${cleanDesc}".`,
                    "Return ONLY raw JSON (no markdown):",
                    '{"description":"1-sentence Indonesian summary","promptDirective":"Rich English FLUX style directive (medium, outlines, lighting, texture, single full-bleed scene, ZERO text/watermarks/comic panels)","protagonistAnchor":"Consistent single-scene character design in this style","colorPaletteLock":"Locked color palette with 3 hex codes","swatches":["#hex1","#hex2","#hex3"],"isBrightStyle":false}',
                  ].join(" "),
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.3, maxOutputTokens: 550 },
        }),
      });
      if (response.ok) {
        const json: unknown = await response.json();
        if (isPlainRecord(json) && Array.isArray(json.candidates)) {
          const first = json.candidates[0];
          if (
            isPlainRecord(first) &&
            isPlainRecord(first.content) &&
            Array.isArray(first.content.parts)
          ) {
            const textPart = first.content.parts.find(
              (p) => isPlainRecord(p) && typeof p.text === "string",
            ) as { text: string } | undefined;
            if (textPart?.text) {
              aiExpanded = parseGeminiStyleDnaJson(textPart.text);
            }
          }
        }
      }
    } catch {
      // Fallback aman ke manual prompt
    }
  }

  const swatches: readonly [string, string, string] =
    params.swatches ?? aiExpanded?.swatches ?? ["#181e2c", "#6366f1", "#facc15"];
  const isBrightStyle =
    params.isBrightStyle ?? aiExpanded?.isBrightStyle ?? false;

  return {
    id: buildCustomStyleId(cleanName),
    label: cleanName.slice(0, 64),
    shortLabel: cleanName.slice(0, 24),
    description:
      aiExpanded?.description || cleanDesc.slice(0, 180) || "Gaya kustom pengguna.",
    promptDirective:
      aiExpanded?.promptDirective ||
      `${cleanDesc}, single full-bleed standalone illustration, consistent art medium, uniform linework and shading, expressive visual storytelling, no text`,
    protagonistAnchor:
      aiExpanded?.protagonistAnchor ||
      `consistent character design matching "${cleanName}" (${cleanDesc})`,
    colorPaletteLock:
      aiExpanded?.colorPaletteLock ||
      `locked color palette: ${swatches[0]}, ${swatches[1]}, and accent ${swatches[2]}`,
    swatches,
    isBrightStyle,
    sourceType: "text_prompt",
    analysisMode: aiExpanded?.promptDirective ? "gemini_vision" : "manual_prompt",
    createdAt: new Date().toISOString(),
  };
}
