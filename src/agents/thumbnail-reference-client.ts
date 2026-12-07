import {
  extractTopicVisualContext,
  generateSceneAiImage,
  getAiImageStylePreset,
  type AiImageStyleId,
} from "./ai-image-client.ts";
import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_API_BASE_URL,
  getGeminiApiKey,
  type GeminiStorageLike,
} from "./gemini-client.ts";
import { PREFERRED_GEMINI_IMAGE_MODELS } from "./gemini-image-client.ts";
import type { ReferenceStyleDna } from "./reference-style-dna.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import {
  buildAntiAiThumbnailSpecFromTopic,
  createNewShapeLayer,
  createNewTextLayer,
  createThumbnailDocumentFromSpec,
  type ThumbnailArchetype,
  type ThumbnailAspect,
  type ThumbnailDocument,
  type ThumbnailLayer,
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
  /** Headline utuh hasil LLM (sudah divalidasi) bila tersedia */
  headline?: { top_text: string; highlight_text: string } | null;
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

  // Teks TIDAK dipotong: pakai headline LLM bila ada, jika tidak pakai judul/hook yang utuh.
  const base = buildAntiAiThumbnailSpecFromTopic(
    input.topic,
    aspect,
    input.headline ?? null,
    [input.hookText],
  );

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
      badgeText: "",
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
      badgeText: "",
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
 * Menyusun prompt visual khusus Thumbnail YouTube High-CTR (penuh rasa penasaran,
 * ekspresi kuat, kontras rim-light dramatis, ruang negatif bersih untuk headline, bebas teks AI).
 */
export function buildCuriosityThumbnailVisualPrompt(params: {
  topic: string;
  narration?: string;
  spec: ThumbnailSpec;
  aiStyleId: AiImageStyleId;
  visualHookDirective?: string;
  scenePromptOverride?: string;
  imageRefAnalysis?: ReferenceThumbnailAnalysis | null;
  videoRefDna?: ReferenceStyleDna | null;
}): string {
  const stylePreset = getAiImageStylePreset(params.aiStyleId);
  const topicVisualEn =
    extractTopicVisualContext(`${params.topic} ${params.narration ?? ""}`) ||
    "dramatic storytelling hero scene with an intriguing glowing symbolic object";
  const isPortrait = params.spec.aspect === "9:16";

  const archetypeComposition = (() => {
    switch (params.spec.archetype) {
      case "split_vs":
        return "dramatic high-contrast dual-mood thumbnail composition: left side shrouded in tense crimson-red shadows showing chaos/mistake, right side glowing in vibrant emerald-and-gold clarity showing the breakthrough victory";
      case "proof_magnifier":
        return `high-suspense mystery reveal thumbnail composition: dramatic spotlight beam illuminating an intriguing glowing key detail of ${topicVisualEn} on the ${isPortrait ? "lower center" : "right third"}, sparking immediate curiosity about what is hidden inside`;
      case "depth_text_behind":
        return `iconic centered dramatic thumbnail composition: expressive protagonist in the lower center foreground with strong golden-cyan rim backlight against a clean open atmospheric backdrop at the top for giant billboard text behind the subject`;
      default:
        return `high-CTR YouTube thumbnail composition: expressive wide-eyed curious or amazed subject interacting with a vivid glowing focal prop of ${topicVisualEn} positioned cleanly on the ${isPortrait ? "lower half" : "right 45% of the frame"}, leaving clean dark uncluttered negative space on the ${isPortrait ? "upper half" : "left 45%"} for bold typography`;
    }
  })();

  const moodAndRef = params.scenePromptOverride?.trim()
    ? params.scenePromptOverride.trim()
    : params.imageRefAnalysis
      ? `replicate the exact lighting drama, camera framing, and color grading (${params.imageRefAnalysis.dominantBgColor}, ${params.imageRefAnalysis.secondaryBgColor}, pop accent ${params.imageRefAnalysis.accentColor})`
      : params.videoRefDna
        ? `match the visual DNA of "${params.videoRefDna.label}" with punchy thumbnail contrast`
        : `ultra-vibrant studio rim lighting with bold ${params.spec.accentColor} glow accents, deep cinematic contrast, and shallow depth of field`;

  return [
    archetypeComposition,
    params.visualHookDirective?.trim() || "",
    `Subject world directly illustrating: ${topicVisualEn}`,
    `Art style: ${stylePreset.promptDirective}`,
    moodAndRef,
    "sharp well-defined silhouette, clean well-proportioned anatomy and hands, vivid eye-catching thumbnail lighting readable even at tiny mobile size, strictly zero text, zero letters, zero words, zero numbers, zero logos, zero watermarks",
  ]
    .filter(Boolean)
    .join(". ");
}

/**
 * Menghasilkan latar belakang visual thumbnail AI yang memicu rasa penasaran (High-CTR)
 * sekaligus meniru atmosfer/komposisi referensi bila tersedia.
 * - Jika ada Gemini API Key & data URL referensi: kirim multimodal image-to-image ke Gemini Image.
 * - Jika terkena kuota 429 atau tanpa API Key: fallback mulus ke Pollinations / Cloudflare / HF / Studio Lokal Rp 0.
 */
export async function generateAiThumbnailBackgroundFromReference(params: {
  topic: string;
  narration?: string;
  spec: ThumbnailSpec;
  aiStyleId?: AiImageStyleId;
  visualHookDirective?: string;
  scenePromptOverride?: string;
  imageRefAnalysis?: ReferenceThumbnailAnalysis | null;
  videoRefDna?: ReferenceStyleDna | null;
  geminiApiKey?: string;
  storage?: GeminiStorageLike | null;
  fetchImpl?: typeof fetch;
}): Promise<GenerateRefThumbnailBgResult> {
  const apiKey = params.geminiApiKey?.trim() || getGeminiApiKey(params.storage) || "";
  const fetchImpl = resolveSafeFetch(params.fetchImpl);
  const chosenStyleId: AiImageStyleId =
    params.aiStyleId ?? mapStyleToAiImageStyle(params.videoRefDna);
  const stylePreset = getAiImageStylePreset(chosenStyleId);

  const curiosityCue = buildCuriosityThumbnailVisualPrompt({
    topic: params.topic,
    narration: params.narration,
    spec: params.spec,
    aiStyleId: chosenStyleId,
    visualHookDirective: params.visualHookDirective,
    scenePromptOverride: params.scenePromptOverride,
    imageRefAnalysis: params.imageRefAnalysis,
    videoRefDna: params.videoRefDna,
  });

  const multimodalPrompt = [
    `Create an irresistible, curiosity-sparking YouTube/Shorts thumbnail BACKGROUND illustration for the topic: "${params.topic}".`,
    curiosityCue,
    `Aspect ratio: ${params.spec.aspect === "9:16" ? "9:16 vertical portrait" : "16:9 widescreen landscape"}.`,
    "CRITICAL RULE: REMOVE all original text/logos/watermarks from the reference. Leave clean negative space for editable headline typography. ABSOLUTELY ZERO text, ZERO letters, ZERO words, ZERO numbers inside the generated image.",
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
                    notice: `Latar thumbnail bersih (tanpa teks lama) berhasil dikloning dari referensi oleh ${modelName}.`,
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

  // Fallback ke mesin generateSceneAiImage (Pollinations / Cloudflare / HuggingFace / Gemini / Studio Lokal Rp 0)
  const fallbackRes = await generateSceneAiImage(
    {
      sceneNumber: 99,
      label: "Thumbnail Curiosity High-CTR",
      visualCue: curiosityCue,
      narration: params.narration?.trim() || params.topic,
      onScreenText: params.spec.headlineTop,
      voiceEmotion: "curious",
    },
    {
      projectId: "thumbnail_reference_lab",
      topic: params.topic,
      aspectRatio: params.spec.aspect,
      styleId: chosenStyleId,
      geminiApiKey: apiKey || undefined,
      storage: params.storage,
      fetchImpl: fetchImpl ?? undefined,
      forceRegenerate: true,
      allowLocalFallback: true,
      shotDirectiveOverride:
        params.spec.archetype === "split_vs"
          ? "dramatic symmetrical split-contrast thumbnail framing"
          : "dramatic high-CTR YouTube thumbnail close-up framing with subject on right and clean negative space on left",
    },
  );

  const isLocal = fallbackRes.asset.provider === "local_studio";
  return {
    imageUrl: fallbackRes.asset.objectUrl,
    providerUsed: isLocal ? "local_vector_studio" : "gemini_image",
    modelUsed: fallbackRes.asset.modelUsed,
    isFallback: isLocal,
    notice: isLocal
      ? `Latar thumbnail dibuat instan via Studio Lokal (${stylePreset.shortLabel}, Rp 0) dengan palet warna referensi — siap dibongkar & diedit.`
      : `Latar thumbnail bersih dibuat via ${fallbackRes.asset.modelUsed} (${stylePreset.shortLabel}) mengikuti komposisi referensi.`,
  };
}

export interface DetectedReferenceTextBlock {
  text: string;
  role: "headline" | "highlight" | "badge";
  x: number;
  y: number;
  color: string;
  bgColor?: string;
  fontSize: number;
}

export interface DeconstructReferenceResult {
  analysis: ReferenceThumbnailAnalysis;
  document: ThumbnailDocument;
  detectedTextCount: number;
  analysisMode: "gemini_vision" | "local_analyzer";
  summaryNotice: string;
}

function clampNorm(value: unknown, fallback: number, min = 0.08, max = 0.92): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}

function sanitizeHex(value: unknown, fallback: string): string {
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return value.trim().toLowerCase();
  }
  return fallback;
}

function parseVisionDeconstructionJson(rawText: string): {
  visualScenePrompt?: string;
  scrimMode?: "none" | "left" | "bottom" | "radial";
  textBlocks: DetectedReferenceTextBlock[];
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
    if (!isRecord(parsed)) return null;

    const visualScenePrompt =
      typeof parsed.visualScenePrompt === "string" &&
      parsed.visualScenePrompt.trim().length > 6
        ? parsed.visualScenePrompt.trim()
        : undefined;

    const rawScrim = parsed.scrimMode;
    const scrimMode =
      rawScrim === "none" ||
      rawScrim === "left" ||
      rawScrim === "bottom" ||
      rawScrim === "radial"
        ? rawScrim
        : undefined;

    const textBlocks: DetectedReferenceTextBlock[] = [];
    if (Array.isArray(parsed.textBlocks)) {
      for (const item of parsed.textBlocks.slice(0, 5)) {
        if (!isRecord(item) || typeof item.text !== "string") continue;
        const text = item.text.trim();
        if (!text) continue;
        const role =
          item.role === "badge" || item.role === "highlight"
            ? item.role
            : "headline";
        textBlocks.push({
          text: text.slice(0, 38),
          role,
          x: clampNorm(item.x, 0.34),
          y: clampNorm(item.y, role === "badge" ? 0.16 : 0.42),
          color: sanitizeHex(item.color, role === "highlight" ? "#090c12" : "#ffffff"),
          bgColor:
            typeof item.bgColor === "string" &&
            /^#[0-9a-fA-F]{6}$/.test(item.bgColor.trim())
              ? item.bgColor.trim().toLowerCase()
              : undefined,
          fontSize:
            typeof item.fontSize === "number" && Number.isFinite(item.fontSize)
              ? Math.max(24, Math.min(130, Math.round(item.fontSize)))
              : role === "badge"
                ? 30
                : 86,
        });
      }
    }

    return { visualScenePrompt, scrimMode, textBlocks };
  } catch {
    return null;
  }
}

/**
 * Membongkar (deconstruct) gambar thumbnail referensi menjadi ThumbnailDocument berlapis:
 * - Ekstraksi warna & kontras lokal (selalu berhasil Rp 0)
 * - Jika Gemini API Key tersedia: Gemini Vision mendeteksi teks asli, posisi X/Y, warna,
 *   dan deskripsi latar visual tanpa teks agar bisa langsung di-edit / diganti!
 */
export async function deconstructReferenceThumbnailToDocument(params: {
  file: File;
  topic: string;
  hookText?: string;
  fallbackAspect?: ThumbnailAspect;
  videoRefDna?: ReferenceStyleDna | null;
  geminiApiKey?: string;
  storage?: GeminiStorageLike | null;
  fetchImpl?: typeof fetch;
}): Promise<DeconstructReferenceResult> {
  const analysis = await analyzeReferenceThumbnailImage(params.file);
  const spec = buildThumbnailSpecFromReference({
    topic: params.topic,
    hookText: params.hookText,
    imageRefAnalysis: analysis,
    videoRefDna: params.videoRefDna,
    fallbackAspect: params.fallbackAspect,
  });

  const apiKey = params.geminiApiKey?.trim() || getGeminiApiKey(params.storage) || "";
  const fetchImpl = resolveSafeFetch(params.fetchImpl);

  let visionData: ReturnType<typeof parseVisionDeconstructionJson> = null;
  if (apiKey && fetchImpl && analysis.referenceDataUrl) {
    const match = analysis.referenceDataUrl.match(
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
                      "Analyze this YouTube/Shorts thumbnail image and deconstruct it into editable JSON layers.",
                      "Return ONLY raw JSON (no markdown) with this exact shape:",
                      '{"visualScenePrompt":"English description of the visual background & subject WITHOUT any text or words","scrimMode":"left|bottom|radial|none","textBlocks":[{"text":"EXACT VISIBLE TEXT","role":"headline|highlight|badge","x":0.35,"y":0.40,"color":"#ffffff","bgColor":"#facc15 or null","fontSize":88}]}',
                      "Coordinates x and y MUST be normalized 0.1..0.9 center positions. Include up to 4 main text blocks if visible.",
                    ].join(" "),
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 600,
            },
          }),
        });

        if (response.ok) {
          const json: unknown = await response.json();
          if (isRecord(json) && Array.isArray(json.candidates)) {
            const first = json.candidates[0];
            if (isRecord(first) && isRecord(first.content) && Array.isArray(first.content.parts)) {
              const textPart = first.content.parts.find(
                (p) => isRecord(p) && typeof p.text === "string",
              ) as { text: string } | undefined;
              if (textPart?.text) {
                visionData = parseVisionDeconstructionJson(textPart.text);
              }
            }
          }
        }
      } catch {
        // Fallback aman ke analyzer lokal
      }
    }
  }

  if (visionData && visionData.textBlocks.length > 0) {
    // Filter badge kecil sudut kiri atas agar desain hasil kloning tetap bersih & modern
    const filteredBlocks = visionData.textBlocks.filter(
      (b) => !(b.role === "badge" && b.x < 0.35 && b.y < 0.25),
    );
    const activeBlocks = filteredBlocks.length > 0 ? filteredBlocks : visionData.textBlocks;
    const layers: ThumbnailLayer[] = activeBlocks.map((block, idx) =>
      createNewTextLayer({
        name:
          block.role === "highlight"
            ? `Highlight Text ${idx + 1}`
            : `Top Text ${idx + 1}`,
        text: block.text,
        x: block.x,
        y: block.y,
        fontSize: block.fontSize,
        fontStyle: "montserrat",
        color: block.color,
        strokeColor: "rgba(5, 8, 16, 0.55)",
        strokeWidth: block.bgColor ? 0 : 2,
        bgColor: block.bgColor,
        shadow: true,
        lineHeight: 1.0,
      }),
    );

    layers.push(
      createNewShapeLayer("arrow", {
        name: "Panah Aksen",
        x: 0.56,
        y: 0.72,
        color: analysis.accentColor,
        visible: false,
      }),
    );

    const doc: ThumbnailDocument = {
      aspect: analysis.aspectRatio,
      background: {
        imageUrl: analysis.previewUrl,
        primaryColor: analysis.dominantBgColor,
        secondaryColor: analysis.secondaryBgColor,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        brightness: 0.9,
        contrast: 1.05,
        blur: 0,
        scrimMode: visionData.scrimMode ?? "left",
        scrimOpacity: 0.45,
      },
      layers,
      showSafeZone: false,
      referenceLabel: `Kloning Referensi: ${analysis.fileName}`,
      referencePrompt: visionData.visualScenePrompt ?? analysis.promptDirective,
      referenceAnalysisMode: "gemini_vision",
    };

    return {
      analysis,
      document: doc,
      detectedTextCount: visionData.textBlocks.length,
      analysisMode: "gemini_vision",
      summaryNotice: `Referensi "${analysis.fileName}" berhasil dibongkar oleh AI Vision (${visionData.textBlocks.length} layer teks terdeteksi + palet warna). Klik layer di kanvas untuk geser/edit, atau klik "Clone Latar Bersih AI" untuk menghapus teks asli di background.`,
    };
  }

  // Fallback deterministik Rp 0 (tanpa API Key / offline): tetap bongkar palet + layout editable penuh!
  const doc = createThumbnailDocumentFromSpec(spec, {
    backgroundImageUrl: analysis.previewUrl,
    referencePrompt: analysis.promptDirective,
    referenceAnalysisMode: "local_analyzer",
  });
  doc.background.scrimOpacity = 0.55;

  return {
    analysis,
    document: doc,
    detectedTextCount: doc.layers.filter((l) => l.kind === "text").length,
    analysisMode: "local_analyzer",
    summaryNotice: `Referensi "${analysis.fileName}" dikloning ke layer editable (palet ${analysis.dominantBgColor} · aksen ${analysis.accentColor}). Anda bisa langsung geser/edit semua teks, tutup teks lama, atau klik "Clone Latar Bersih AI" agar teks asli pada gambar referensi hilang bersih!`,
  };
}
