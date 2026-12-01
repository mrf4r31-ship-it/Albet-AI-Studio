import type {
  BgmPresetId,
  ColorGradePreset,
  EditingStylePreset,
  SubtitleStylePreset,
  VisualStyleMode,
} from "./cinematic-types.ts";
import type { ContentPresetId } from "./content-presets.ts";
import type { AiImageStyleId } from "./ai-image-client.ts";
import type { VideoAspectRatio } from "./workers/scriptwriter.worker.ts";

export type VideoStyleCategoryId =
  | "motion_graph"
  | "cartoon_2d"
  | "illustration_3d"
  | "hybrid_talking"
  | "cinematic_story"
  | "whiteboard_doodle";

export type StudioProductionMode = "hybrid" | "full_ai";

export interface VideoStyleCategoryMeta {
  id: VideoStyleCategoryId;
  label: string;
  shortLabel: string;
  engine: string;
  qualityPipeline: string;
  accentColor: string;
  contentPresetId: ContentPresetId;
  aiImageStyle: AiImageStyleId;
  visualStyle: VisualStyleMode;
  editingStyle: EditingStylePreset;
  colorGrade: ColorGradePreset;
  bgmPreset: BgmPresetId;
  subtitleStyle: SubtitleStylePreset;
  promptStyleDirective: string;
  sfxPack: {
    hook: string;
    data: string;
    transition: string;
  };
}

export const VIDEO_STYLE_CATEGORIES: readonly VideoStyleCategoryMeta[] = [
  {
    id: "motion_graph",
    label: "Motion Graph & Infografis",
    shortLabel: "Motion Graph",
    engine: "Canvas 60fps + Spring Physics",
    qualityPipeline: "60fps Vector Spring · Auto-Chart · Kinetic Typography",
    accentColor: "#A78BFA",
    contentPresetId: "animasi_edukasi",
    aiImageStyle: "editorial_kurzgesagt",
    visualStyle: "motion_editorial",
    editingStyle: "vox_editorial",
    colorGrade: "cyber_neon",
    bgmPreset: "tech_pulse",
    subtitleStyle: "kinetic_marker",
    promptStyleDirective:
      "Gaya Motion Graph & Infografis modern: pecah narasi menjadi angka perbandingan konkret, poin terstruktur, dan visualisasi data bersih bergaya Kurzgesagt/Vox.",
    sfxPack: {
      hook: "sub_drop",
      data: "soft_pop",
      transition: "whoosh",
    },
  },
  {
    id: "cartoon_2d",
    label: "Animasi Kartun 2D",
    shortLabel: "Kartun 2D",
    engine: "AI Cartoon + Puppet Lip-Sync",
    qualityPipeline: "Cel-Shaded Character · Puppet Lip-Sync · Expressive Beats",
    accentColor: "#F472B6",
    contentPresetId: "dongeng_anak",
    aiImageStyle: "cartoon_2d",
    visualStyle: "ai_illustration",
    editingStyle: "story_illustration",
    colorGrade: "vibrant_pop",
    bgmPreset: "playful_acoustic",
    subtitleStyle: "kinetic_marker",
    promptStyleDirective:
      "Gaya Animasi Kartun 2D ekspresif: tulis dialog percakapan hidup dengan analogi visual kartun lucu/hangat, pose karakter ekspresif di tiap scene, dan alur cerita menarik.",
    sfxPack: {
      hook: "soft_pop",
      data: "sparkle_chime",
      transition: "whoosh",
    },
  },
  {
    id: "illustration_3d",
    label: "Ilustrasi 3D & Isometric",
    shortLabel: "Ilustrasi 3D",
    engine: "Isometric Vector + Rim-Light",
    qualityPipeline: "Rim-Light Isometric · Orbit Camera · Spatial Diagram",
    accentColor: "#38BDF8",
    contentPresetId: "fakta_sains",
    aiImageStyle: "editorial_kurzgesagt",
    visualStyle: "motion_editorial",
    editingStyle: "vox_editorial",
    colorGrade: "cyber_neon",
    bgmPreset: "tech_pulse",
    subtitleStyle: "kinetic_glow",
    promptStyleDirective:
      "Gaya Ilustrasi 3D & Isometric futuristik: gunakan metafora ruang, arsitektur visual, dan objek 3D kontras tinggi dengan sudut kamera close-up dan wide overview.",
    sfxPack: {
      hook: "sub_drop",
      data: "sparkle_chime",
      transition: "whoosh",
    },
  },
  {
    id: "hybrid_talking",
    label: "Hybrid Talking-Head",
    shortLabel: "Talking-Head",
    engine: "Footage Pribadi + Motion Overlay",
    qualityPipeline: "Auto-Punch Zoom · PiP Overlay · Kinetic Caption",
    accentColor: "#22D3EE",
    contentPresetId: "listicle",
    aiImageStyle: "editorial_kurzgesagt",
    visualStyle: "pexels_broll",
    editingStyle: "clean_viral",
    colorGrade: "kodak_warm",
    bgmPreset: "lofi_vinyl",
    subtitleStyle: "kinetic_marker",
    promptStyleDirective:
      "Gaya Hybrid Talking-Head: tulis kalimat langsung ke kamera seperti kreator berpengalaman, ritme cepat anti-basa-basi dengan titik punchline untuk zoom 108% dan overlay kartu poin.",
    sfxPack: {
      hook: "sub_drop",
      data: "soft_pop",
      transition: "whoosh",
    },
  },
  {
    id: "cinematic_story",
    label: "Cinematic Storytelling",
    shortLabel: "Cinematic",
    engine: "Cinematic B-Roll + 35mm LUT",
    qualityPipeline: "Teal-Orange LUT · 35mm Grain · Dramatic Pacing",
    accentColor: "#F59E0B",
    contentPresetId: "motivasi_filosofi",
    aiImageStyle: "cinematic",
    visualStyle: "pexels_broll",
    editingStyle: "cinematic_doc",
    colorGrade: "golden_cinema",
    bgmPreset: "cinematic_ambient",
    subtitleStyle: "lower_third_clean",
    promptStyleDirective:
      "Gaya Cinematic Storytelling: narasi reflektif, atmosfer mendalam dengan struktur Setup -> Konflik -> Klimaks, jeda emosional terukur, dan visual realistis dramatis.",
    sfxPack: {
      hook: "heartbeat_thud",
      data: "sub_drop",
      transition: "tape_stop",
    },
  },
  {
    id: "whiteboard_doodle",
    label: "Whiteboard Doodle",
    shortLabel: "Whiteboard",
    engine: "Stickman Sketch + Marker SFX",
    qualityPipeline: "Hand-Drawn Stickman · Sketchbook Canvas · Marker SFX",
    accentColor: "#34D399",
    contentPresetId: "stickman_ai",
    aiImageStyle: "stickman",
    visualStyle: "ai_illustration",
    editingStyle: "story_illustration",
    colorGrade: "editorial_clean",
    bgmPreset: "playful_acoustic",
    subtitleStyle: "classic_pill",
    promptStyleDirective:
      "Gaya Whiteboard Doodle / Stickman: visualCue WAJIB diawali kata `stickman` dengan aksi konkret (misal `stickman typing laptop`, `stickman confused bug`), gaya penjelasan sederhana bergaya sketsa papan tulis.",
    sfxPack: {
      hook: "marker_scribble",
      data: "marker_scribble",
      transition: "whoosh",
    },
  },
] as const;

export function getVideoStyleCategoryById(
  id?: VideoStyleCategoryId | string | null,
): VideoStyleCategoryMeta {
  return (
    VIDEO_STYLE_CATEGORIES.find((item) => item.id === id) ??
    VIDEO_STYLE_CATEGORIES[0]
  );
}

export function isValidVideoStyleCategoryId(
  value: unknown,
): value is VideoStyleCategoryId {
  return VIDEO_STYLE_CATEGORIES.some((item) => item.id === value);
}

export interface ReferenceStyleDna {
  id: string;
  fileName: string;
  label: string;
  source: "preset" | "uploaded_video";
  aspectRatio: VideoAspectRatio;
  avgCutDurationSec: number;
  pacingLabel: "Cepat (Viral)" | "Sedang (Storytelling)" | "Tenang (Sinematik)";
  captionMaxWords: number;
  highlightColor: string;
  dominantMood: "dark_neon" | "bright_warm" | "high_contrast_paper" | "cinematic_moody";
  recommendedStyleCategory: VideoStyleCategoryId;
  colorGrade: ColorGradePreset;
  editingStyle: EditingStylePreset;
  bgmPreset: BgmPresetId;
  subtitleStyle: SubtitleStylePreset;
  durationSecondsDetected?: number;
  resolutionLabel?: string;
  promptDirective: string;
}

export const REFERENCE_STYLE_PRESETS: readonly ReferenceStyleDna[] = [
  {
    id: "kinetic_viral",
    fileName: "ref_edukasi_viral_fastcut.mp4",
    label: "Fast Kinetic & High-Contrast (Hormozi / Viral)",
    source: "preset",
    aspectRatio: "9:16",
    avgCutDurationSec: 2.2,
    pacingLabel: "Cepat (Viral)",
    captionMaxWords: 4,
    highlightColor: "#FACC15",
    dominantMood: "dark_neon",
    recommendedStyleCategory: "motion_graph",
    colorGrade: "cyber_neon",
    editingStyle: "clean_viral",
    bgmPreset: "lofi_vinyl",
    subtitleStyle: "kinetic_marker",
    promptDirective:
      "Ikuti ritme referensi Fast Kinetic Viral (potongan cepat ~2.2 detik, kalimat pendek punchy, hook kontras 3 detik pertama, teks layar maksimal 4 kata dengan highlight kuning).",
  },
  {
    id: "clean_story",
    fileName: "ref_infografis_modern_02.mp4",
    label: "Clean Data Storytelling (Vox / Dokumenter Modern)",
    source: "preset",
    aspectRatio: "16:9",
    avgCutDurationSec: 3.4,
    pacingLabel: "Sedang (Storytelling)",
    captionMaxWords: 5,
    highlightColor: "#38BDF8",
    dominantMood: "dark_neon",
    recommendedStyleCategory: "illustration_3d",
    colorGrade: "cyber_neon",
    editingStyle: "vox_editorial",
    bgmPreset: "tech_pulse",
    subtitleStyle: "classic_pill",
    promptDirective:
      "Ikuti gaya referensi Clean Data Storytelling (tempo terukur ~3.4 detik, sertakan perbandingan data/statistik konkret, kartu infografis bersih, dan transisi editorial).",
  },
  {
    id: "cartoon_explainer",
    fileName: "ref_kartun_explainer_03.mp4",
    label: "Kartun 2D & Stickman Explainer (Storytime)",
    source: "preset",
    aspectRatio: "9:16",
    avgCutDurationSec: 2.6,
    pacingLabel: "Cepat (Viral)",
    captionMaxWords: 4,
    highlightColor: "#F472B6",
    dominantMood: "bright_warm",
    recommendedStyleCategory: "cartoon_2d",
    colorGrade: "vibrant_pop",
    editingStyle: "story_illustration",
    bgmPreset: "playful_acoustic",
    subtitleStyle: "kinetic_marker",
    promptDirective:
      "Ikuti gaya referensi Kartun Explainer (karakter kartun ekspresif, analogi visual mudah dicerna, narasi akrab penuh energi, dan perpindahan adegan ilustratif tiap 2.6 detik).",
  },
  {
    id: "cinematic_doc",
    fileName: "ref_sinematik_film_04.mp4",
    label: "Cinematic Storytelling (Film 35mm / Reflektif)",
    source: "preset",
    aspectRatio: "16:9",
    avgCutDurationSec: 4.2,
    pacingLabel: "Tenang (Sinematik)",
    captionMaxWords: 5,
    highlightColor: "#F59E0B",
    dominantMood: "cinematic_moody",
    recommendedStyleCategory: "cinematic_story",
    colorGrade: "golden_cinema",
    editingStyle: "cinematic_doc",
    bgmPreset: "cinematic_ambient",
    subtitleStyle: "lower_third_clean",
    promptDirective:
      "Ikuti gaya referensi Cinematic Storytelling (tempo tenang ~4.2 detik, narasi atmosferik menyentuh emosi, jeda dramatis sebelum punchline, visual realistis sinematik).",
  },
  {
    id: "paper_cutout_gegara",
    fileName: "ref_paper_cutout_gegara.mp4",
    label: "Paper-Cutout Motion Explainer (Gaya Gegara / Psikologi)",
    source: "preset",
    aspectRatio: "9:16",
    avgCutDurationSec: 4.5,
    pacingLabel: "Sedang (Storytelling)",
    captionMaxWords: 4,
    highlightColor: "#F5C26B",
    dominantMood: "dark_neon",
    recommendedStyleCategory: "motion_graph",
    colorGrade: "editorial_clean",
    editingStyle: "paper_cutout_gegara",
    bgmPreset: "lofi_vinyl",
    subtitleStyle: "lower_third_clean",
    promptDirective:
      "Ikuti gaya referensi Paper-Cutout Explainer (Gegara): bahasa santai dekat keseharian ('Kenapa begitu ... langsung lupa?', 'biang keroknya...'), jelaskan analogi visual + bukti studi, tutup dengan CTA poling 2 kubu di komentar. Visual diorama kertas berlapis navy, pita ribbon, polaroid selotip, & sobekan kertas.",
  },
  {
    id: "stickman_lowpoly_sejarah",
    fileName: "ref_stickman_lowpoly_3d.mp4",
    label: "2D Stickman + 3D Low-Poly Diorama (Sejarah & Fakta)",
    source: "preset",
    aspectRatio: "9:16",
    avgCutDurationSec: 3.1,
    pacingLabel: "Cepat (Viral)",
    captionMaxWords: 2,
    highlightColor: "#FACC15",
    dominantMood: "bright_warm",
    recommendedStyleCategory: "cartoon_2d",
    colorGrade: "vibrant_pop",
    editingStyle: "stickman_pop_3d",
    bgmPreset: "playful_acoustic",
    subtitleStyle: "word_pop_outline",
    promptDirective:
      "Ikuti gaya referensi 2D Stickman + 3D Low-Poly Sejarah: buka dengan fakta mengejutkan sehari-hari, gunakan gaya obrolan renyah ('Serius', 'makanya', 'terus sebelum itu?'), tampilkan plot twist sejarah/sains, tutup dengan punchline ikonik. Subtitle 1 kata per ketukan tebal bergaris tepi hitam.",
  },
] as const;

export interface PersonalFootageSessionAsset {
  fileName: string;
  objectUrl: string;
  mimeType: string;
  durationSeconds?: number;
  orientation: "portrait" | "landscape";
  sizeBytes: number;
  uploadedAt: string;
}

export interface StudioReferenceState {
  activeReferenceDna: ReferenceStyleDna;
  selectedStyleCategoryId: VideoStyleCategoryId;
  aspectRatio: VideoAspectRatio;
  productionMode: StudioProductionMode;
  personalFootage: PersonalFootageSessionAsset | null;
  analyzingReference: boolean;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`.toUpperCase();
}

interface MinimalBrowserDocument {
  createElement(tag: "video"): {
    muted: boolean;
    playsInline: boolean;
    preload: string;
    src: string;
    videoWidth: number;
    videoHeight: number;
    duration: number;
    currentTime: number;
    onloadedmetadata: (() => void) | null;
    onseeked: (() => void) | null;
    onerror: (() => void) | null;
  };
  createElement(tag: "canvas"): {
    width: number;
    height: number;
    getContext(
      type: "2d",
      options?: { willReadFrequently?: boolean },
    ): {
      drawImage(img: unknown, x: number, y: number, w: number, h: number): void;
      getImageData(
        x: number,
        y: number,
        w: number,
        h: number,
      ): { data: Uint8ClampedArray };
    } | null;
  };
}

function getBrowserDocument(): MinimalBrowserDocument | null {
  const maybeDoc = (
    globalThis as unknown as { document?: MinimalBrowserDocument }
  ).document;
  return maybeDoc && typeof maybeDoc.createElement === "function"
    ? maybeDoc
    : null;
}

/**
 * Menganalisis file video referensi (.mp4/.webm/.mov) secara nyata di browser:
 * membaca resolusi, rasio aspek (9:16 vs 16:9), durasi, kecerahan dominan, warna aksen,
 * dan estimasi ritme cut dari perbedaan piksel antar-frame pada canvas offscreen.
 */
export async function analyzeReferenceVideoFile(
  file: File,
): Promise<ReferenceStyleDna> {
  const fallbackBase = REFERENCE_STYLE_PRESETS[0];
  const doc = getBrowserDocument();
  if (
    !doc ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return {
      ...fallbackBase,
      id: `custom_${Date.now().toString(36)}`,
      fileName: file.name,
      label: `Referensi Unggahan (${file.name})`,
      source: "uploaded_video",
      promptDirective: `Ikuti ritme dan gaya visual dari video referensi "${file.name}" secara konsisten di setiap scene.`,
    };
  }

  const objectUrl = URL.createObjectURL(file);
  const video = doc.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), 8_000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error("decode_error"));
      };
    });

    const width = video.videoWidth || 1080;
    const height = video.videoHeight || 1920;
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 30;
    const aspectRatio: VideoAspectRatio = width >= height ? "16:9" : "9:16";

    // Sampel 5 frame untuk ukur brightness, warna aksen, dan laju perubahan adegan (cut pacing).
    const canvas = doc.createElement("canvas");
    canvas.width = 48;
    canvas.height = 48;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    let avgLuma = 95;
    let avgDiff = 28;
    let accentHex = "#38BDF8";

    if (ctx) {
      const sampleRatios = [0.1, 0.28, 0.48, 0.68, 0.86];
      const frames: Uint8ClampedArray[] = [];
      let totalLuma = 0;
      let bestSat = -1;
      let bestRgb: [number, number, number] = [56, 189, 248];

      for (const ratio of sampleRatios) {
        const targetTime = Math.min(Math.max(0.1, duration * ratio), Math.max(0.1, duration - 0.1));
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 1_400);
          video.onseeked = () => {
            clearTimeout(timer);
            resolve();
          };
          try {
            video.currentTime = targetTime;
          } catch {
            clearTimeout(timer);
            resolve();
          }
        });

        try {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          frames.push(new Uint8ClampedArray(data));

          for (let i = 0; i < data.length; i += 16) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            totalLuma += 0.299 * r + 0.587 * g + 0.114 * b;
            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            const sat = maxC > 40 ? (maxC - minC) / maxC : 0;
            if (sat > bestSat && maxC > 95) {
              bestSat = sat;
              bestRgb = [r, g, b];
            }
          }
        } catch {
          // Lewati frame jika gagal draw.
        }
      }

      if (frames.length > 0) {
        const samplesPerFrame = Math.ceil((canvas.width * canvas.height) / 4);
        avgLuma = totalLuma / Math.max(1, frames.length * samplesPerFrame);
        accentHex = rgbToHex(bestRgb[0], bestRgb[1], bestRgb[2]);
      }

      if (frames.length >= 2) {
        let diffSum = 0;
        let pairs = 0;
        for (let f = 1; f < frames.length; f += 1) {
          const prev = frames[f - 1];
          const curr = frames[f];
          let frameDiff = 0;
          const step = 16;
          for (let i = 0; i < curr.length; i += step) {
            frameDiff +=
              (Math.abs(curr[i] - prev[i]) +
                Math.abs(curr[i + 1] - prev[i + 1]) +
                Math.abs(curr[i + 2] - prev[i + 2])) /
              3;
          }
          diffSum += frameDiff / Math.max(1, curr.length / step);
          pairs += 1;
        }
        avgDiff = diffSum / Math.max(1, pairs);
      }
    }

    const avgCutDurationSec =
      avgDiff >= 36 ? 1.9 : avgDiff >= 24 ? 2.8 : 4.0;
    const pacingLabel: ReferenceStyleDna["pacingLabel"] =
      avgCutDurationSec <= 2.3
        ? "Cepat (Viral)"
        : avgCutDurationSec <= 3.3
          ? "Sedang (Storytelling)"
          : "Tenang (Sinematik)";

    const dominantMood: ReferenceStyleDna["dominantMood"] =
      avgLuma >= 185
        ? "high_contrast_paper"
        : avgLuma >= 135
          ? "bright_warm"
          : avgLuma <= 72
            ? "cinematic_moody"
            : "dark_neon";

    const recommendedStyleCategory: VideoStyleCategoryId =
      dominantMood === "high_contrast_paper"
        ? "whiteboard_doodle"
        : dominantMood === "bright_warm"
          ? "cartoon_2d"
          : dominantMood === "cinematic_moody"
            ? "cinematic_story"
            : aspectRatio === "9:16"
              ? "motion_graph"
              : "illustration_3d";

    const styleMeta = getVideoStyleCategoryById(recommendedStyleCategory);

    return {
      id: `uploaded_${Date.now().toString(36)}`,
      fileName: file.name,
      label: `DNA Video Referensi (${file.name})`,
      source: "uploaded_video",
      aspectRatio,
      avgCutDurationSec,
      pacingLabel,
      captionMaxWords: aspectRatio === "9:16" ? 4 : 5,
      highlightColor: accentHex,
      dominantMood,
      recommendedStyleCategory,
      colorGrade: styleMeta.colorGrade,
      editingStyle: styleMeta.editingStyle,
      bgmPreset: styleMeta.bgmPreset,
      subtitleStyle: styleMeta.subtitleStyle,
      durationSecondsDetected: Math.round(duration * 10) / 10,
      resolutionLabel: `${width}x${height}`,
      promptDirective: `Adaptasi gaya video referensi "${file.name}" (${aspectRatio}, ${width}x${height}, ritme ${pacingLabel} ~${avgCutDurationSec}d/cut, suasana visual ${dominantMood}, gaya disarankan ${styleMeta.label}). Kunci maksimal ${aspectRatio === "9:16" ? 4 : 5} kata teks layar per scene agar selaras dengan pacing referensi.`,
    };
  } catch {
    return {
      ...fallbackBase,
      id: `uploaded_${Date.now().toString(36)}`,
      fileName: file.name,
      label: `DNA Video Referensi (${file.name})`,
      source: "uploaded_video",
      promptDirective: `Ikuti gaya visual dan tempo video referensi "${file.name}" secara konsisten di seluruh scene.`,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function createPersonalFootageSessionAsset(
  file: File,
): Promise<PersonalFootageSessionAsset> {
  const objectUrl =
    typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
      ? URL.createObjectURL(file)
      : "";
  let durationSeconds: number | undefined;
  let orientation: "portrait" | "landscape" = "portrait";

  const doc = getBrowserDocument();
  if (doc && objectUrl) {
    const video = doc.createElement("video");
    video.muted = true;
    video.preload = "metadata";
    video.src = objectUrl;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 4_000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        if (Number.isFinite(video.duration) && video.duration > 0) {
          durationSeconds = Math.round(video.duration * 10) / 10;
        }
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          orientation =
            video.videoWidth >= video.videoHeight ? "landscape" : "portrait";
        }
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }

  return {
    fileName: file.name,
    objectUrl,
    mimeType: file.type || "video/mp4",
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    orientation,
    sizeBytes: file.size,
    uploadedAt: new Date().toISOString(),
  };
}

type StudioReferenceListener = () => void;

class StudioReferenceStore {
  private state: StudioReferenceState = {
    activeReferenceDna: REFERENCE_STYLE_PRESETS[0],
    selectedStyleCategoryId: "motion_graph",
    aspectRatio: "9:16",
    productionMode: "full_ai",
    personalFootage: null,
    analyzingReference: false,
  };

  private readonly listeners = new Set<StudioReferenceListener>();

  subscribe(listener: StudioReferenceListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  getSnapshot(): StudioReferenceState {
    return this.state;
  }

  setReferencePreset(presetId: string): void {
    const found =
      REFERENCE_STYLE_PRESETS.find((item) => item.id === presetId) ??
      REFERENCE_STYLE_PRESETS[0];
    this.state = {
      ...this.state,
      activeReferenceDna: found,
      aspectRatio: found.aspectRatio,
      selectedStyleCategoryId: found.recommendedStyleCategory,
    };
    this.emit();
  }

  cycleReferencePreset(): void {
    const idx = REFERENCE_STYLE_PRESETS.findIndex(
      (item) => item.id === this.state.activeReferenceDna.id,
    );
    const next =
      REFERENCE_STYLE_PRESETS[(idx + 1) % REFERENCE_STYLE_PRESETS.length];
    this.setReferencePreset(next.id);
  }

  async uploadReferenceVideo(file: File): Promise<ReferenceStyleDna> {
    this.state = { ...this.state, analyzingReference: true };
    this.emit();
    try {
      const dna = await analyzeReferenceVideoFile(file);
      this.state = {
        ...this.state,
        activeReferenceDna: dna,
        aspectRatio: dna.aspectRatio,
        selectedStyleCategoryId: dna.recommendedStyleCategory,
        analyzingReference: false,
      };
      this.emit();
      return dna;
    } catch (error) {
      this.state = { ...this.state, analyzingReference: false };
      this.emit();
      throw error;
    }
  }

  setStyleCategory(categoryId: VideoStyleCategoryId): void {
    const nextMode: StudioProductionMode =
      categoryId === "hybrid_talking" ? "hybrid" : this.state.productionMode;
    this.state = {
      ...this.state,
      selectedStyleCategoryId: categoryId,
      productionMode: nextMode,
    };
    this.emit();
  }

  setAspectRatio(aspectRatio: VideoAspectRatio): void {
    this.state = { ...this.state, aspectRatio };
    this.emit();
  }

  setProductionMode(productionMode: StudioProductionMode): void {
    this.state = { ...this.state, productionMode };
    this.emit();
  }

  async uploadPersonalFootage(file: File): Promise<PersonalFootageSessionAsset> {
    const prev = this.state.personalFootage;
    if (
      prev?.objectUrl &&
      prev.objectUrl.startsWith("blob:") &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(prev.objectUrl);
    }
    const asset = await createPersonalFootageSessionAsset(file);
    this.state = {
      ...this.state,
      personalFootage: asset,
      productionMode: "hybrid",
      selectedStyleCategoryId: "hybrid_talking",
      aspectRatio: asset.orientation === "landscape" ? "16:9" : "9:16",
    };
    this.emit();
    return asset;
  }

  clearPersonalFootage(): void {
    const prev = this.state.personalFootage;
    if (
      prev?.objectUrl &&
      prev.objectUrl.startsWith("blob:") &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(prev.objectUrl);
    }
    this.state = {
      ...this.state,
      personalFootage: null,
      productionMode: "full_ai",
    };
    this.emit();
  }

  resetAll(): void {
    this.clearPersonalFootage();
    this.state = {
      activeReferenceDna: REFERENCE_STYLE_PRESETS[0],
      selectedStyleCategoryId: "motion_graph",
      aspectRatio: "9:16",
      productionMode: "full_ai",
      personalFootage: null,
      analyzingReference: false,
    };
    this.emit();
  }
}

export const studioReferenceStore = new StudioReferenceStore();
