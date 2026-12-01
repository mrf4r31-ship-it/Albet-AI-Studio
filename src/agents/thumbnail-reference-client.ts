import {
  generateSceneAiImage,
  type AiImageStyleId,
} from "./ai-image-client.ts";
import {
  GEMINI_API_BASE_URL,
  getGeminiApiKey,
  type GeminiStorageLike,
} from "./gemini-client.ts";
import { PREFERRED_GEMINI_IMAGE_MODELS } from "./gemini-image-client.ts";
import type { ReferenceStyleDna } from "./reference-style-dna.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import {
  buildAntiAiThumbnailSpecFromTopic,
  type ThumbnailArchetype,
  type ThumbnailAspect,
  type ThumbnailSpec,
} from "../features/office/thumbnail-engine.ts";

export type ThumbnailBrightnessMood =
  | "dark_dramatic"
  | "vibrant_pop"
  | "bright_editorial";

export interface ReferenceThumbnailAnalysis {
  fileName: string;
  width: number;
  height: number;
  aspectRatio: ThumbnailAspect;
  dominantBgColor: string;
  secondaryBgColor: string;
  accentColor: string;
  headlineColor: string;
  brightnessMood: ThumbnailBrightnessMood;
  splitContrastDetected: boolean;
  suggestedArchetype: ThumbnailArchetype;
  promptDirective: string;
  previewUrl?: string;
  referenceDataUrl?: string;
}

export interface BuildThumbnailFromReferenceInput {
  topic: string;
  hookText?: string;
  videoRefDna?: ReferenceStyleDna | null;
  imageRefAnalysis?: ReferenceThumbnailAnalysis | null;
  fallbackAspect?: ThumbnailAspect;
}

export interface GenerateRefThumbnailBgResult {
  imageUrl: string;
  providerUsed: "gemini_reference_multimodal" | "gemini_image" | "local_vector_studio";
  modelUsed: string;
  isFallback: boolean;
  notice?: string;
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

interface BrowserRuntimeForThumb {
  document?: {
    createElement: (tag: string) => BrowserCanvasLike;
  };
  Image?: new () => BrowserImageLike;
  URL?: {
    createObjectURL: (blob: Blob) => string;
  };
}

function getBrowserRuntime(): BrowserRuntimeForThumb {
  return globalThis as unknown as BrowserRuntimeForThumb;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${clampByte(r).toString(16).padStart(2, "0")}${clampByte(g)
    .toString(16)
    .padStart(2, "0")}${clampByte(b).toString(16).padStart(2, "0")}`;
}

function getSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  if (max === 0) return 0;
  return (max - min) / max;
}

function getLuminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Menganalisis array piksel RGBA (lebar x tinggi) secara deterministik untuk mengekstrak
 * warna latar dominan, warna sekunder, warna aksen paling kontras, mood kecerahan, dan deteksi Split VS.
 */
export function analyzeReferenceThumbnailPixels(params: {
  fileName: string;
  naturalWidth: number;
  naturalHeight: number;
  sampleWidth: number;
  sampleHeight: number;
  pixels: ArrayLike<number>;
}): ReferenceThumbnailAnalysis {
  const { fileName, naturalWidth, naturalHeight, sampleWidth, sampleHeight, pixels } =
    params;

  let totalLum = 0;
  let totalSat = 0;
  let pixelCount = 0;

  let leftR = 0;
  let leftG = 0;
  let leftB = 0;
  let leftCount = 0;
  let rightR = 0;
  let rightG = 0;
  let rightB = 0;
  let rightCount = 0;

  let darkR = 0;
  let darkG = 0;
  let darkB = 0;
  let darkCount = 0;

  let bestAccentScore = -1;
  let accentR = 250;
  let accentG = 204;
  let accentB = 21;

  const halfX = Math.floor(sampleWidth / 2);

  for (let y = 0; y < sampleHeight; y += 1) {
    for (let x = 0; x < sampleWidth; x += 1) {
      const idx = (y * sampleWidth + x) * 4;
      const a = pixels[idx + 3] ?? 255;
      if (a < 80) continue;

      const r = pixels[idx] ?? 0;
      const g = pixels[idx + 1] ?? 0;
      const b = pixels[idx + 2] ?? 0;
      const lum = getLuminance(r, g, b);
      const sat = getSaturation(r, g, b);

      totalLum += lum;
      totalSat += sat;
      pixelCount += 1;

      if (x < halfX) {
        leftR += r;
        leftG += g;
        leftB += b;
        leftCount += 1;
      } else {
        rightR += r;
        rightG += g;
        rightB += b;
        rightCount += 1;
      }

      if (lum < 120) {
        darkR += r;
        darkG += g;
        darkB += b;
        darkCount += 1;
      }

      // Cari warna aksen yang cerah dan jenuh (ideal untuk stabilo/panah/badge)
      const lumScore = lum >= 90 && lum <= 235 ? 1 : 0.45;
      const accentScore = sat * 1.45 * lumScore + (lum / 255) * 0.25;
      if (sat > 0.35 && accentScore > bestAccentScore) {
        bestAccentScore = accentScore;
        accentR = r;
        accentG = g;
        accentB = b;
      }
    }
  }

  const safeCount = Math.max(1, pixelCount);
  const avgLum = totalLum / safeCount;
  const avgSat = totalSat / safeCount;

  const lAvgR = leftR / Math.max(1, leftCount);
  const lAvgG = leftG / Math.max(1, leftCount);
  const lAvgB = leftB / Math.max(1, leftCount);
  const rAvgR = rightR / Math.max(1, rightCount);
  const rAvgG = rightG / Math.max(1, rightCount);
  const rAvgB = rightB / Math.max(1, rightCount);

  const leftRightColorDiff = Math.hypot(
    lAvgR - rAvgR,
    lAvgG - rAvgG,
    lAvgB - rAvgB,
  );
  const splitContrastDetected = leftRightColorDiff >= 58;

  const brightnessMood: ThumbnailBrightnessMood =
    avgLum >= 158
      ? "bright_editorial"
      : avgSat >= 0.36
        ? "vibrant_pop"
        : "dark_dramatic";

  const dominantBgColor =
    darkCount > safeCount * 0.25
      ? rgbToHex(
          darkR / darkCount,
          darkG / darkCount,
          darkB / darkCount,
        )
      : rgbToHex(lAvgR * 0.52, lAvgG * 0.52, lAvgB * 0.52);

  const secondaryBgColor = rgbToHex(
    rAvgR * 0.48,
    rAvgG * 0.48,
    rAvgB * 0.48,
  );

  const accentColor = rgbToHex(accentR, accentG, accentB);
  const headlineColor = "#ffffff";

  const aspectRatio: ThumbnailAspect =
    naturalHeight > naturalWidth * 1.05 ? "9:16" : "16:9";

  const suggestedArchetype: ThumbnailArchetype = splitContrastDetected
    ? "split_vs"
    : brightnessMood === "bright_editorial"
      ? "proof_magnifier"
      : brightnessMood === "vibrant_pop"
        ? "depth_text_behind"
        : "editorial_cutout";

  const moodLabel =
    brightnessMood === "bright_editorial"
      ? "terang bersih bergaya editorial"
      : brightnessMood === "vibrant_pop"
        ? "vibrant kontras tinggi & energik"
        : "gelap dramatis dengan sorotan aksen kuat";

  const promptDirective = `Kloning atmosfer visual dari thumbnail referensi "${fileName}": palet utama ${dominantBgColor} & ${secondaryBgColor}, warna sorotan ${accentColor}, mood ${moodLabel}, rasio ${aspectRatio}.`;

  return {
    fileName,
    width: Math.max(1, Math.round(naturalWidth)),
    height: Math.max(1, Math.round(naturalHeight)),
    aspectRatio,
    dominantBgColor,
    secondaryBgColor,
    accentColor,
    headlineColor,
    brightnessMood,
    splitContrastDetected,
    suggestedArchetype,
    promptDirective,
  };
}

/**
 * Membaca file gambar thumbnail referensi di browser menggunakan HTML5 Canvas
 * untuk mengekstrak palet warna, mood, rasio, dan data URL kompresi untuk multimodal AI.
 */
export async function analyzeReferenceThumbnailImage(
  file: File,
): Promise<ReferenceThumbnailAnalysis> {
  const runtime = getBrowserRuntime();
  if (!runtime.document || !runtime.Image || !runtime.URL) {
    return analyzeReferenceThumbnailPixels({
      fileName: file.name,
      naturalWidth: 1280,
      naturalHeight: 720,
      sampleWidth: 2,
      sampleHeight: 2,
      pixels: new Uint8ClampedArray([
        15, 23, 42, 255, 30, 27, 75, 255, 250, 204, 21, 255, 15, 23, 42, 255,
      ]),
    });
  }

  const previewUrl = runtime.URL.createObjectURL(file);
  const ImageCtor = runtime.Image;

  const img = await new Promise<BrowserImageLike>((resolve, reject) => {
    const el = new ImageCtor();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Gagal membaca file gambar referensi thumbnail."));
    el.src = previewUrl;
  });

  // 1. Sample 48x27 piksel untuk analisis warna cepat
  const sampleCanvas = runtime.document.createElement("canvas");
  sampleCanvas.width = 48;
  sampleCanvas.height = 27;
  const sampleCtx = sampleCanvas.getContext("2d");
  let pixels: ArrayLike<number> = new Uint8ClampedArray(48 * 27 * 4);
  if (sampleCtx) {
    sampleCtx.drawImage(img, 0, 0, 48, 27);
    pixels = sampleCtx.getImageData(0, 0, 48, 27).data;
  }

  // 2. Buat versi ringan 512px untuk dikirim ke Gemini multimodal jika pengguna klik Generate AI
  const maxDim = 512;
  const scale = Math.min(
    1,
    maxDim / Math.max(1, img.naturalWidth, img.naturalHeight),
  );
  const refCanvas = runtime.document.createElement("canvas");
  refCanvas.width = Math.max(64, Math.round(img.naturalWidth * scale));
  refCanvas.height = Math.max(64, Math.round(img.naturalHeight * scale));
  const refCtx = refCanvas.getContext("2d");
  let referenceDataUrl: string | undefined;
  if (refCtx) {
    refCtx.drawImage(img, 0, 0, refCanvas.width, refCanvas.height);
    try {
      referenceDataUrl = refCanvas.toDataURL("image/jpeg", 0.8);
    } catch {
      referenceDataUrl = undefined;
    }
  }

  const analysis = analyzeReferenceThumbnailPixels({
    fileName: file.name,
    naturalWidth: img.naturalWidth,
    naturalHeight: img.naturalHeight,
    sampleWidth: 48,
    sampleHeight: 27,
    pixels,
  });

  return {
    ...analysis,
    previewUrl,
    referenceDataUrl,
  };
}

function mapVideoStyleToThumbnailLook(dna: ReferenceStyleDna): {
  archetype: ThumbnailArchetype;
  accentColor: string;
  bgPrimary: string;
  bgSecondary: string;
  badgeText: string;
} {
  switch (dna.recommendedStyleCategory) {
    case "cartoon_2d":
      return {
        archetype: "depth_text_behind",
        accentColor: "#facc15",
        bgPrimary: "#1e1b4b",
        bgSecondary: "#312e81",
        badgeText: "KARTUN VIRAL",
      };
    case "illustration_3d":
      return {
        archetype: "depth_text_behind",
        accentColor: "#38bdf8",
        bgPrimary: "#0f172a",
        bgSecondary: "#1e3a8a",
        badgeText: "3D CINEMA",
      };
    case "motion_graph":
      return {
        archetype: "proof_magnifier",
        accentColor: "#22d3ee",
        bgPrimary: "#081226",
        bgSecondary: "#0f2942",
        badgeText: "DATA FAKTA",
      };
    case "whiteboard_doodle":
      return {
        archetype: "editorial_cutout",
        accentColor: "#f59e0b",
        bgPrimary: "#1c1917",
        bgSecondary: "#292524",
        badgeText: "BEDAH CEPAT",
      };
    case "hybrid_talking":
      return {
        archetype: "split_vs",
        accentColor: "#34d399",
        bgPrimary: "#091717",
        bgSecondary: "#132a2e",
        badgeText: "WAJIB CEK",
      };
    default:
      return {
        archetype: "editorial_cutout",
        accentColor: "#fbbf24",
        bgPrimary: "#0b1120",
        bgSecondary: "#1e293b",
        badgeText: "KLONING DNA",
      };
  }
}

/**
 * Menyusun ThumbnailSpec ber-CTR tinggi yang otomatis mengikuti:
 * 1) Gambar Thumbnail Referensi yang diunggah (prioritas tertinggi untuk palet & arketipe), dan/atau
 * 2) Video Referensi DNA di sidebar Studio.
 */
export function buildThumbnailSpecFromReference(
  input: BuildThumbnailFromReferenceInput,
): ThumbnailSpec {
  const aspect: ThumbnailAspect =
    input.imageRefAnalysis?.aspectRatio ??
    input.videoRefDna?.aspectRatio ??
    input.fallbackAspect ??
    "16:9";

  const sourceHeadlineText =
    input.hookText && input.hookText.trim().length >= 4
      ? input.hookText.trim()
      : input.topic;

  const base = buildAntiAiThumbnailSpecFromTopic(sourceHeadlineText, aspect);

  if (input.imageRefAnalysis) {
    const imgRef = input.imageRefAnalysis;
    return {
      ...base,
      aspect: imgRef.aspectRatio,
      archetype: imgRef.suggestedArchetype,
      accentColor: imgRef.accentColor,
      customBgPrimary: imgRef.dominantBgColor,
      customBgSecondary: imgRef.secondaryBgColor,
      headlineColor: imgRef.headlineColor,
      badgeText: imgRef.splitContrastDetected ? "PERBANDINGAN" : "GAYA REFERENSI",
      referenceLabel: `Kloning Gambar: ${imgRef.fileName}`,
    };
  }

  if (input.videoRefDna) {
    const mapped = mapVideoStyleToThumbnailLook(input.videoRefDna);
    return {
      ...base,
      aspect: input.videoRefDna.aspectRatio,
      archetype: mapped.archetype,
      accentColor: mapped.accentColor,
      customBgPrimary: mapped.bgPrimary,
      customBgSecondary: mapped.bgSecondary,
      headlineColor: "#ffffff",
      badgeText: mapped.badgeText,
      referenceLabel: `DNA Video: ${input.videoRefDna.label}`,
    };
  }

  return base;
}

function mapStyleToAiImageStyle(
  videoRefDna?: ReferenceStyleDna | null,
): AiImageStyleId {
  switch (videoRefDna?.recommendedStyleCategory) {
    case "cartoon_2d":
      return "cartoon_2d";
    case "whiteboard_doodle":
      return "stickman";
    case "motion_graph":
    case "illustration_3d":
      return "editorial_kurzgesagt";
    default:
      return "cinematic";
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/**
 * Menghasilkan latar belakang visual thumbnail AI yang meniru atmosfer/komposisi referensi.
 * - Jika ada Gemini API Key & data URL referensi: kirim multimodal image-to-image ke Gemini Image.
 * - Jika terkena kuota 429 atau tanpa API Key: fallback mulus ke Studio Vector Illustration lokal Rp 0.
 */
export async function generateAiThumbnailBackgroundFromReference(params: {
  topic: string;
  spec: ThumbnailSpec;
  imageRefAnalysis?: ReferenceThumbnailAnalysis | null;
  videoRefDna?: ReferenceStyleDna | null;
  geminiApiKey?: string;
  storage?: GeminiStorageLike | null;
  fetchImpl?: typeof fetch;
}): Promise<GenerateRefThumbnailBgResult> {
  const apiKey = params.geminiApiKey?.trim() || getGeminiApiKey(params.storage) || "";
  const fetchImpl = resolveSafeFetch(params.fetchImpl);

  const colorDirective = params.imageRefAnalysis
    ? `Replicate the exact lighting atmosphere, camera angle, color grading (${params.imageRefAnalysis.dominantBgColor}, ${params.imageRefAnalysis.secondaryBgColor}, highlight ${params.imageRefAnalysis.accentColor}), and visual energy of the attached reference thumbnail.`
    : params.videoRefDna
      ? `Match the visual DNA of "${params.videoRefDna.label}": ${params.videoRefDna.promptDirective}`
      : `Use dramatic high-contrast YouTube thumbnail lighting with accent color ${params.spec.accentColor}.`;

  const multimodalPrompt = [
    `Create a high-CTR YouTube/Reels thumbnail BACKGROUND illustration for the topic: "${params.topic}".`,
    colorDirective,
    `Aspect ratio: ${params.spec.aspect === "9:16" ? "9:16 vertical portrait" : "16:9 widescreen landscape"}.`,
    "CRITICAL RULE: Leave clean negative space on the left/upper side for headline typography. ABSOLUTELY ZERO text, ZERO letters, ZERO words, ZERO numbers, ZERO watermarks inside the image.",
  ].join(" ");

  if (apiKey && fetchImpl && params.imageRefAnalysis?.referenceDataUrl) {
    const match = params.imageRefAnalysis.referenceDataUrl.match(
      /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/,
    );
    if (match) {
      const mimeType = match[1];
      const base64Data = match[2];

      for (const modelName of PREFERRED_GEMINI_IMAGE_MODELS) {
        try {
          const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const response = await fetchImpl(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  role: "user",
                  parts: [
                    { inlineData: { mimeType, data: base64Data } },
                    { text: multimodalPrompt },
                  ],
                },
              ],
              generationConfig: {
                responseModalities: ["TEXT", "IMAGE"],
              },
            }),
          });

          if (!response.ok) {
            if (response.status === 429 || response.status === 404) {
              continue;
            }
            break;
          }

          const json: unknown = await response.json();
          if (isRecord(json) && Array.isArray(json.candidates)) {
            for (const cand of json.candidates) {
              if (!isRecord(cand) || !isRecord(cand.content) || !Array.isArray(cand.content.parts)) {
                continue;
              }
              for (const part of cand.content.parts) {
                if (
                  isRecord(part) &&
                  isRecord(part.inlineData) &&
                  typeof part.inlineData.data === "string"
                ) {
                  const outMime =
                    typeof part.inlineData.mimeType === "string"
                      ? part.inlineData.mimeType
                      : "image/png";
                  return {
                    imageUrl: `data:${outMime};base64,${part.inlineData.data}`,
                    providerUsed: "gemini_reference_multimodal",
                    modelUsed: modelName,
                    isFallback: false,
                    notice: `Visual latar thumbnail dikloning langsung dari referensi oleh ${modelName}.`,
                  };
                }
              }
            }
          }
        } catch {
          // Lanjut ke model berikutnya / fallback aman
        }
      }
    }
  }

  // Fallback ke mesin generateSceneAiImage (mendukung Gemini Image + Local Vector Illustration Rp 0)
  const fallbackRes = await generateSceneAiImage(
    {
      sceneNumber: 99,
      label: "Thumbnail Referensi",
      visualCue: `${params.topic}. ${colorDirective}`,
      narration: params.topic,
      onScreenText: params.spec.headlineTop,
    },
    {
      projectId: "thumbnail_reference_lab",
      topic: params.topic,
      aspectRatio: params.spec.aspect,
      styleId: mapStyleToAiImageStyle(params.videoRefDna),
      geminiApiKey: apiKey || undefined,
      storage: params.storage,
      fetchImpl: fetchImpl ?? undefined,
      forceRegenerate: true,
      allowLocalFallback: true,
    },
  );

  const isLocal = fallbackRes.asset.provider === "local_studio";
  return {
    imageUrl: fallbackRes.asset.objectUrl,
    providerUsed: isLocal ? "local_vector_studio" : "gemini_image",
    modelUsed: fallbackRes.asset.modelUsed,
    isFallback: isLocal,
    notice: isLocal
      ? "Kuota Gemini Image tidak tersedia — latar thumbnail dibuat instan via Ilustrasi Vektor Lokal Rp 0 dengan palet warna referensi."
      : `Latar thumbnail visual dibuat via ${fallbackRes.asset.modelUsed} mengikuti arahan referensi.`,
  };
}
