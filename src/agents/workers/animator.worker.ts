import type { TaskError, WorkTask } from "../agent-types.ts";
import {
  getContentPresetById,
  type ContentPresetId,
} from "../content-presets.ts";
import { resolveSafeFetch } from "../safe-fetch.ts";
import {
  GEMINI_API_BASE_URL,
  GeminiClientError,
  discoverAvailableGeminiModels,
  getGeminiApiKey,
  toGeminiTaskError,
  type GeminiStorageLike,
} from "../gemini-client.ts";
import { resolveSceneVoiceEmotion } from "../voice-emotion.ts";
import type {
  ScriptArtifactMode,
  ScriptDraftArtifact,
  ScriptScene,
  WorkerBriefInput,
  WorkerBriefTone,
} from "./scriptwriter.worker.ts";

export const CAMERA_MOTION_VALUES = [
  "ken-burns-in",
  "ken-burns-out",
  "pan-left",
  "pan-right",
  "pulse",
] as const;
export type CameraMotionPreset = (typeof CAMERA_MOTION_VALUES)[number];

export const TEXT_ANIMATION_VALUES = [
  "pop-bounce",
  "slide-up",
  "typewriter",
  "glitch-in",
  "fade-scale",
] as const;
export type TextAnimationPreset = (typeof TEXT_ANIMATION_VALUES)[number];

export const TRANSITION_OUT_VALUES = [
  "crossfade",
  "slide-left",
  "zoom-blur",
  "flash-cut",
] as const;
export type TransitionOutPreset = (typeof TRANSITION_OUT_VALUES)[number];

export const MOTION_OVERLAY_VALUES = [
  "none",
  "floating-particles",
  "tech-grid",
  "audio-wave",
  "spotlight-glow",
] as const;
export type MotionOverlayPreset = (typeof MOTION_OVERLAY_VALUES)[number];

export interface AnimationPresetOption<T extends string> {
  id: T;
  label: string;
  shortLabel: string;
  description: string;
}

export const CAMERA_MOTION_PRESETS: readonly AnimationPresetOption<CameraMotionPreset>[] =
  [
    {
      id: "ken-burns-in",
      label: "Ken Burns In (Zoom Masuk)",
      shortLabel: "Zoom In",
      description: "Kamera mendekat perlahan untuk membangun fokus utama.",
    },
    {
      id: "ken-burns-out",
      label: "Ken Burns Out (Zoom Keluar)",
      shortLabel: "Zoom Out",
      description: "Kamera menjauh halus untuk menampilkan konteks luas atau penutup.",
    },
    {
      id: "pan-left",
      label: "Pan Left (Geser Kiri)",
      shortLabel: "Pan Kiri",
      description: "Pergerakan kamera horizontal ke kiri untuk ritme transisi cepat.",
    },
    {
      id: "pan-right",
      label: "Pan Right (Geser Kanan)",
      shortLabel: "Pan Kanan",
      description: "Pergerakan kamera horizontal ke kanan mengikuti alur progres.",
    },
    {
      id: "pulse",
      label: "Pulse (Denyut Ritmis)",
      shortLabel: "Pulse",
      description: "Zoom ritmis berdenyut untuk momen hook dan penekanan energik.",
    },
  ] as const;

export const TEXT_ANIMATION_PRESETS: readonly AnimationPresetOption<TextAnimationPreset>[] =
  [
    {
      id: "pop-bounce",
      label: "Pop Bounce (Memantul)",
      shortLabel: "Pop Bounce",
      description: "Teks muncul memantul energik, ideal untuk hook pembuka & CTA.",
    },
    {
      id: "slide-up",
      label: "Slide Up (Geser Naik)",
      shortLabel: "Slide Up",
      description: "Teks meluncur halus dari bawah ke posisi tengah secara bersih.",
    },
    {
      id: "typewriter",
      label: "Typewriter (Mesin Tik)",
      shortLabel: "Typewriter",
      description: "Teks muncul huruf demi huruf bergaya terminal/edukasi modern.",
    },
    {
      id: "glitch-in",
      label: "Glitch In (Distorsi Neon)",
      shortLabel: "Glitch In",
      description: "Masuk dengan kilatan RGB singkat untuk kontras masalah & tech.",
    },
    {
      id: "fade-scale",
      label: "Fade Scale (Halus Sinematik)",
      shortLabel: "Fade Scale",
      description: "Transisi teks elegan membesar halus, cocok untuk storytelling & penutup.",
    },
  ] as const;

export const TRANSITION_OUT_PRESETS: readonly AnimationPresetOption<TransitionOutPreset>[] =
  [
    {
      id: "crossfade",
      label: "Crossfade (Pudar Halus)",
      shortLabel: "Crossfade",
      description: "Peralihan mulus antar-scene tanpa patahan tajam.",
    },
    {
      id: "slide-left",
      label: "Slide Left (Geser Bab)",
      shortLabel: "Slide Left",
      description: "Scene berikutnya masuk menggeser dari kanan seperti pergantian bab.",
    },
    {
      id: "zoom-blur",
      label: "Zoom Blur (Dorong Cepat)",
      shortLabel: "Zoom Blur",
      description: "Dorongan zoom dinamis untuk menjaga retensi penonton.",
    },
    {
      id: "flash-cut",
      label: "Flash Cut (Kilat Cepat)",
      shortLabel: "Flash Cut",
      description: "Kilatan cahaya singkat untuk transisi penuh energi.",
    },
  ] as const;

export const MOTION_OVERLAY_PRESETS: readonly AnimationPresetOption<MotionOverlayPreset>[] =
  [
    {
      id: "none",
      label: "Tanpa Overlay",
      shortLabel: "None",
      description: "Visual bersih tanpa elemen grafis tambahan di atas latar.",
    },
    {
      id: "floating-particles",
      label: "Floating Particles (Partikel Neon)",
      shortLabel: "Partikel",
      description: "Butiran cahaya bokeh melayang halus untuk nuansa atmosferik.",
    },
    {
      id: "tech-grid",
      label: "Tech Grid (Grid & Scanner)",
      shortLabel: "Tech Grid",
      description: "Garis grid futuristik dengan sapuan pemindai halus untuk data/langkah.",
    },
    {
      id: "audio-wave",
      label: "Audio Wave (Gelombang Suara)",
      shortLabel: "Audio Wave",
      description: "Bar spektrum audio dinamis yang menyatu dengan ritme narasi.",
    },
    {
      id: "spotlight-glow",
      label: "Spotlight Glow (Sorotan Neon)",
      shortLabel: "Spotlight",
      description: "Sorotan cahaya neon bergerak lembut untuk penekanan hook & CTA.",
    },
  ] as const;

export interface SceneAnimationPlan {
  sceneNumber: number;
  cameraMotion: CameraMotionPreset;
  textAnimation: TextAnimationPreset;
  transitionOut: TransitionOutPreset;
  motionOverlay: MotionOverlayPreset;
  rationale?: string;
}

export interface SceneAnimationOverride {
  cameraMotion?: CameraMotionPreset;
  textAnimation?: TextAnimationPreset;
  transitionOut?: TransitionOutPreset;
  motionOverlay?: MotionOverlayPreset;
}

export interface AnimationPlanArtifact {
  mode: ScriptArtifactMode;
  modelUsed?: string;
  projectId: string;
  sourceScriptRef: string;
  scenes: readonly SceneAnimationPlan[];
  outputRef: string;
  fallbackReason?: string;
}

export interface AnimatorGeminiOptions {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  storage?: GeminiStorageLike | null;
}

export interface AnimatorWorkerInput {
  task: WorkTask;
  brief: WorkerBriefInput;
  script?: ScriptDraftArtifact;
  geminiOptions?: AnimatorGeminiOptions;
}

export interface AnimatorWorkerResult {
  nextStatus: "completed" | "failed";
  stepLabel: string;
  outputRef?: string;
  outputMessage?: string;
  transitionMessage: string;
  error?: TaskError;
  artifact?: AnimationPlanArtifact;
}

// TODO: connect to Albet AI Studio v5.0 (render/motion-engine.ts)
export interface AnimatorV5Adapter {
  designSceneAnimations(
    input: AnimatorWorkerInput,
  ): AnimationPlanArtifact | Promise<AnimationPlanArtifact>;
}

const CAMERA_SET = new Set<string>(CAMERA_MOTION_VALUES);
const TEXT_SET = new Set<string>(TEXT_ANIMATION_VALUES);
const TRANSITION_SET = new Set<string>(TRANSITION_OUT_VALUES);
const OVERLAY_SET = new Set<string>(MOTION_OVERLAY_VALUES);

export function isValidCameraMotion(value: unknown): value is CameraMotionPreset {
  return typeof value === "string" && CAMERA_SET.has(value);
}

export function isValidTextAnimation(value: unknown): value is TextAnimationPreset {
  return typeof value === "string" && TEXT_SET.has(value);
}

export function isValidTransitionOut(value: unknown): value is TransitionOutPreset {
  return typeof value === "string" && TRANSITION_SET.has(value);
}

export function isValidMotionOverlay(value: unknown): value is MotionOverlayPreset {
  return typeof value === "string" && OVERLAY_SET.has(value);
}

export function normalizeSceneAnimationOverride(
  value: unknown,
): SceneAnimationOverride | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const normalized: SceneAnimationOverride = {};

  if (isValidCameraMotion(record.cameraMotion)) {
    normalized.cameraMotion = record.cameraMotion;
  }
  if (isValidTextAnimation(record.textAnimation)) {
    normalized.textAnimation = record.textAnimation;
  }
  if (isValidTransitionOut(record.transitionOut)) {
    normalized.transitionOut = record.transitionOut;
  }
  if (isValidMotionOverlay(record.motionOverlay)) {
    normalized.motionOverlay = record.motionOverlay;
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

export function getCameraMotionLabel(preset: CameraMotionPreset): string {
  return (
    CAMERA_MOTION_PRESETS.find((item) => item.id === preset)?.shortLabel ?? preset
  );
}

export function getTextAnimationLabel(preset: TextAnimationPreset): string {
  return (
    TEXT_ANIMATION_PRESETS.find((item) => item.id === preset)?.shortLabel ?? preset
  );
}

export function getTransitionOutLabel(preset: TransitionOutPreset): string {
  return (
    TRANSITION_OUT_PRESETS.find((item) => item.id === preset)?.shortLabel ?? preset
  );
}

export function getMotionOverlayLabel(preset: MotionOverlayPreset): string {
  return (
    MOTION_OVERLAY_PRESETS.find((item) => item.id === preset)?.shortLabel ?? preset
  );
}

function slugifyTopic(topic: string): string {
  const slug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return slug || "produksi";
}

function buildOutputRef(
  mode: ScriptArtifactMode,
  projectId: string,
  slug: string,
): string {
  const scheme = mode === "AI" ? "ai" : "demo";
  return `${scheme}://animation/${projectId}/${slug}-motion-plan.json`;
}

export function deriveDeterministicSceneAnimation(
  scene: Pick<
    ScriptScene,
    "sceneNumber" | "label" | "narration" | "onScreenText" | "visualCue" | "voiceEmotion"
  >,
  sceneIndex: number,
  totalScenes: number,
  options: {
    tone?: WorkerBriefTone;
    format?: WorkerBriefInput["format"];
    contentPresetId?: ContentPresetId;
  } = {},
): SceneAnimationPlan {
  const preset = getContentPresetById(options.contentPresetId);
  if (preset) {
    const isLast = totalScenes > 1 && sceneIndex === totalScenes - 1;
    const altCameras: readonly CameraMotionPreset[] = [
      preset.animatorDefaults.cameraMotion,
      preset.animatorDefaults.cameraMotion === "ken-burns-in"
        ? "pan-right"
        : "ken-burns-in",
      preset.animatorDefaults.cameraMotion === "pan-left"
        ? "ken-burns-out"
        : "pan-left",
    ];
    return {
      sceneNumber: scene.sceneNumber,
      cameraMotion: isLast
        ? "ken-burns-out"
        : sceneIndex === 0
          ? preset.animatorDefaults.cameraMotion
          : altCameras[sceneIndex % altCameras.length],
      textAnimation: preset.animatorDefaults.textAnimation,
      transitionOut: isLast ? "crossfade" : preset.animatorDefaults.transitionOut,
      motionOverlay: preset.animatorDefaults.motionOverlay,
      rationale: `Mengikuti preset "${preset.label}": ${preset.visualSignature}`,
    };
  }

  const tone = options.tone ?? "edukatif";
  const format = options.format ?? "voice";
  const combinedText =
    `${scene.label} ${scene.onScreenText} ${scene.visualCue} ${scene.narration}`.toLowerCase();
  const emotion = resolveSceneVoiceEmotion(scene, tone);

  const isFirst = sceneIndex === 0;
  const isLast = totalScenes > 1 && sceneIndex === totalScenes - 1;

  const isTechOrData =
    /\b(data|metrik|diagram|grafik|sistem|kode|ai|teknologi|checklist|langkah|pilar|timeline|roadmap|storyboard|alur|angka|persen|studi kasus)\b/i.test(
      combinedText,
    );
  const isContrastOrWarning =
    /\b(masalah|kesalahan|gagal|hambatan|jebakan|jangan|peringatan|bahaya|salah|tersendat|kontras|vs)\b/i.test(
      combinedText,
    );
  const isCtaOrClosing =
    isLast ||
    /\b(cta|simpan|bagikan|subscribe|komentar|ikuti|terapkan|penutup|end-card|end-screen|ringkasan)\b/i.test(
      combinedText,
    );
  const isStoryOrCalm =
    tone === "storytelling" ||
    tone === "santai" ||
    emotion === "empathetic" ||
    emotion === "conversational" ||
    /\b(bayangkan|kisah|cerita|pengalaman|suasana)\b/i.test(combinedText);
  const isHighEnergy =
    tone === "energik" ||
    emotion === "enthusiastic" ||
    emotion === "authoritative" ||
    emotion === "curious" ||
    /\b(hook|cepat|sekarang|langsung|energi|dinamis|tajam)\b/i.test(combinedText);

  let cameraMotion: CameraMotionPreset;
  let textAnimation: TextAnimationPreset;
  let transitionOut: TransitionOutPreset;
  let motionOverlay: MotionOverlayPreset;
  let rationale: string;

  if (isFirst) {
    cameraMotion = isHighEnergy ? "pulse" : "ken-burns-in";
    textAnimation = isContrastOrWarning
      ? "glitch-in"
      : isHighEnergy || format === "text"
        ? "pop-bounce"
        : "slide-up";
    transitionOut = isHighEnergy ? "flash-cut" : "zoom-blur";
    motionOverlay = isTechOrData ? "tech-grid" : "spotlight-glow";
    rationale = "Hook pembuka butuh tarikan visual cepat di 3 detik pertama.";
  } else if (isCtaOrClosing) {
    cameraMotion = "ken-burns-out";
    textAnimation = isHighEnergy ? "pop-bounce" : "fade-scale";
    transitionOut = "crossfade";
    motionOverlay = "spotlight-glow";
    rationale = "Scene penutup memakai zoom-out & sorotan halus agar CTA menonjol.";
  } else if (isContrastOrWarning) {
    cameraMotion = sceneIndex % 2 === 0 ? "pulse" : "pan-left";
    textAnimation = "glitch-in";
    transitionOut = "flash-cut";
    motionOverlay = isTechOrData ? "tech-grid" : "spotlight-glow";
    rationale = "Kontras masalah diperkuat distorsi teks singkat dan cut tajam.";
  } else if (isTechOrData) {
    cameraMotion = sceneIndex % 2 === 0 ? "pan-right" : "ken-burns-in";
    textAnimation = format === "text" || sceneIndex % 2 === 1 ? "typewriter" : "slide-up";
    transitionOut = "slide-left";
    motionOverlay = "tech-grid";
    rationale = "Materi struktur/data dipadukan grid futuristik & teks terstruktur.";
  } else if (isStoryOrCalm) {
    cameraMotion = sceneIndex % 2 === 0 ? "ken-burns-in" : "ken-burns-out";
    textAnimation = "fade-scale";
    transitionOut = "crossfade";
    motionOverlay = format === "voice" ? "audio-wave" : "floating-particles";
    rationale = "Nuansa naratif lembut memakai pudar halus & atmosfer organik.";
  } else {
    const rotatingCameras: readonly CameraMotionPreset[] = [
      "ken-burns-in",
      "pan-right",
      "pan-left",
      "ken-burns-out",
    ];
    cameraMotion = rotatingCameras[sceneIndex % rotatingCameras.length];
    textAnimation = format === "text" ? "pop-bounce" : "slide-up";
    transitionOut = sceneIndex % 2 === 0 ? "slide-left" : "zoom-blur";
    motionOverlay =
      format === "voice" && sceneIndex % 2 === 1
        ? "audio-wave"
        : "floating-particles";
    rationale = "Menjaga variasi gerak kamera dan ritme visual antar-scene.";
  }

  return {
    sceneNumber: scene.sceneNumber,
    cameraMotion,
    textAnimation,
    transitionOut,
    motionOverlay,
    rationale,
  };
}

export function buildDeterministicAnimationPlans(
  scenes: readonly ScriptScene[],
  options: {
    tone?: WorkerBriefTone;
    format?: WorkerBriefInput["format"];
    contentPresetId?: ContentPresetId;
  } = {},
): SceneAnimationPlan[] {
  return scenes.map((scene, index) =>
    deriveDeterministicSceneAnimation(scene, index, scenes.length, options),
  );
}

export function resolveSceneAnimation(
  scene: ScriptScene,
  sceneIndex: number,
  totalScenes: number,
  options: {
    animationPlan?: AnimationPlanArtifact;
    tone?: WorkerBriefTone;
    format?: WorkerBriefInput["format"];
  } = {},
): SceneAnimationPlan {
  const fromPlan =
    options.animationPlan?.scenes.find(
      (item) => item.sceneNumber === scene.sceneNumber,
    ) ?? options.animationPlan?.scenes[sceneIndex];
  const base =
    fromPlan ??
    deriveDeterministicSceneAnimation(scene, sceneIndex, totalScenes, {
      tone: options.tone,
      format: options.format,
    });
  const override = scene.animation;

  if (!override) {
    return base;
  }

  return {
    sceneNumber: scene.sceneNumber,
    cameraMotion: isValidCameraMotion(override.cameraMotion)
      ? override.cameraMotion
      : base.cameraMotion,
    textAnimation: isValidTextAnimation(override.textAnimation)
      ? override.textAnimation
      : base.textAnimation,
    transitionOut: isValidTransitionOut(override.transitionOut)
      ? override.transitionOut
      : base.transitionOut,
    motionOverlay: isValidMotionOverlay(override.motionOverlay)
      ? override.motionOverlay
      : base.motionOverlay,
    ...(base.rationale ? { rationale: base.rationale } : {}),
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const unwrapped = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const firstBrace = unwrapped.indexOf("{");
  const lastBrace = unwrapped.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return unwrapped.slice(firstBrace, lastBrace + 1).trim();
  }
  return unwrapped;
}

function extractGeminiCandidateText(payload: unknown): string {
  if (!isPlainRecord(payload) || !Array.isArray(payload.candidates)) {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Respons Gemini API untuk Animator tidak memuat kandidat teks.",
      retryable: true,
    });
  }
  const first = payload.candidates[0];
  if (!isPlainRecord(first) || !isPlainRecord(first.content) || !Array.isArray(first.content.parts)) {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Bagian teks respons Gemini API untuk Animator kosong.",
      retryable: true,
    });
  }
  const validParts = first.content.parts.filter(isPlainRecord);
  const nonThought = validParts
    .filter((part) => part.thought !== true)
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
  const combined =
    nonThought ||
    validParts
      .map((part) => (typeof part.text === "string" ? part.text : ""))
      .join("")
      .trim();
  if (!combined) {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Teks keluaran Animator dari Gemini API kosong.",
      retryable: true,
    });
  }
  return combined;
}

function buildAnimatorPrompt(
  brief: WorkerBriefInput,
  script: ScriptDraftArtifact,
): string {
  const scenePayload = script.scenes.map((scene) => ({
    sceneNumber: scene.sceneNumber,
    label: scene.label,
    durationSeconds: scene.durationSeconds,
    onScreenText: scene.onScreenText,
    visualCue: scene.visualCue,
    voiceEmotion: resolveSceneVoiceEmotion(scene, brief.tone),
  }));

  return [
    "Anda adalah Animator AI (Motion Graphics Designer) profesional di Albet AI Studio.",
    "Tentukan paket animasi visual yang paling cocok dan variatif untuk setiap scene berikut berdasarkan konteks naskah, visualCue, onScreenText, dan voiceEmotion.",
    `Topik: ${brief.topic}`,
    `Gaya Bahasa: ${brief.tone} · Format: ${brief.format} · Durasi: ${brief.durationSeconds}d`,
    "",
    "Daftar nilai preset yang DIIZINKAN (gunakan persis string ini):",
    `- cameraMotion: ${CAMERA_MOTION_VALUES.join(" | ")}`,
    `- textAnimation: ${TEXT_ANIMATION_VALUES.join(" | ")}`,
    `- transitionOut: ${TRANSITION_OUT_VALUES.join(" | ")}`,
    `- motionOverlay: ${MOTION_OVERLAY_VALUES.join(" | ")}`,
    "",
    "Daftar Scene:",
    JSON.stringify(scenePayload, null, 2),
    "",
    "Kembalikan HANYA JSON valid tanpa markdown fence dalam format:",
    "{",
    '  "scenes": [',
    '    { "sceneNumber": 1, "cameraMotion": "ken-burns-in", "textAnimation": "pop-bounce", "transitionOut": "zoom-blur", "motionOverlay": "spotlight-glow", "rationale": "Alasan singkat Bahasa Indonesia" }',
    "  ]",
    "}",
  ].join("\n");
}

function parseAnimatorGeminiJson(
  rawText: string,
  script: ScriptDraftArtifact,
  brief: WorkerBriefInput,
): SceneAnimationPlan[] {
  const jsonText = extractJsonText(rawText);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Respons JSON Animator AI dari Gemini tidak valid.",
      retryable: true,
    });
  }

  if (!isPlainRecord(parsed)) {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Payload JSON Animator AI harus berupa objek.",
      retryable: true,
    });
  }

  const rawList = Array.isArray(parsed.scenes)
    ? parsed.scenes
    : Array.isArray(parsed.animations)
      ? parsed.animations
      : null;

  if (!rawList || rawList.length === 0) {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Respons Gemini API tidak memiliki daftar animasi scene.",
      retryable: true,
    });
  }

  const bySceneNumber = new Map<number, Record<string, unknown>>();
  rawList.forEach((entry, idx) => {
    if (!isPlainRecord(entry)) {
      return;
    }
    const rawNum =
      typeof entry.sceneNumber === "number" && Number.isFinite(entry.sceneNumber)
        ? Math.round(entry.sceneNumber)
        : idx + 1;
    bySceneNumber.set(rawNum, entry);
  });

  const fallbackPlans = buildDeterministicAnimationPlans(script.scenes, {
    tone: brief.tone,
    format: brief.format,
  });

  return script.scenes.map((scene, index) => {
    const fallback = fallbackPlans[index];
    const candidate =
      bySceneNumber.get(scene.sceneNumber) ??
      (isPlainRecord(rawList[index]) ? (rawList[index] as Record<string, unknown>) : undefined);

    if (!candidate) {
      return fallback;
    }

    const rationale =
      typeof candidate.rationale === "string" && candidate.rationale.trim()
        ? candidate.rationale.trim().slice(0, 140)
        : fallback.rationale;

    return {
      sceneNumber: scene.sceneNumber,
      cameraMotion: isValidCameraMotion(candidate.cameraMotion)
        ? candidate.cameraMotion
        : fallback.cameraMotion,
      textAnimation: isValidTextAnimation(candidate.textAnimation)
        ? candidate.textAnimation
        : fallback.textAnimation,
      transitionOut: isValidTransitionOut(candidate.transitionOut)
        ? candidate.transitionOut
        : fallback.transitionOut,
      motionOverlay: isValidMotionOverlay(candidate.motionOverlay)
        ? candidate.motionOverlay
        : fallback.motionOverlay,
      ...(rationale ? { rationale } : {}),
    };
  });
}

async function generateAnimationPlanWithGemini(
  brief: WorkerBriefInput,
  script: ScriptDraftArtifact,
  apiKey: string,
  options: AnimatorGeminiOptions,
): Promise<{ modelUsed: string; scenes: SceneAnimationPlan[] }> {
  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    throw new GeminiClientError({
      code: "GEMINI_FETCH_UNAVAILABLE",
      message: "Runtime tidak menyediakan API fetch.",
      retryable: false,
    });
  }

  const timeoutMs = options.timeoutMs ?? 20_000;
  const discoveredModels = await discoverAvailableGeminiModels(apiKey, {
    fetchImpl,
    signal: options.signal,
    timeoutMs: Math.min(timeoutMs, 10_000),
  });

  const explicitModel = options.model?.trim();
  const candidates = (
    explicitModel
      ? [explicitModel, ...discoveredModels.filter((m) => m !== explicitModel)]
      : [...discoveredModels]
  ).slice(0, 3);

  let lastError: unknown = null;
  for (const model of candidates) {
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (options.signal) {
      if (options.signal.aborted) {
        controller.abort();
      } else {
        options.signal.addEventListener("abort", onExternalAbort, { once: true });
      }
    }
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            controller.abort();
          }, timeoutMs)
        : undefined;

    try {
      const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: buildAnimatorPrompt(brief, script) }],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.4,
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new GeminiClientError({
          code: "GEMINI_HTTP_ERROR",
          message: `Gemini API (${model}) mengembalikan HTTP ${response.status}.`,
          retryable: response.status >= 500 || response.status === 429,
        });
      }

      const payload: unknown = await response.json();
      const rawText = extractGeminiCandidateText(payload);
      const scenes = parseAnimatorGeminiJson(rawText, script, brief);
      return { modelUsed: model, scenes };
    } catch (error) {
      lastError = error;
      if (options.signal?.aborted) {
        throw error;
      }
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      if (options.signal) {
        options.signal.removeEventListener("abort", onExternalAbort);
      }
    }
  }

  throw lastError ?? new Error("Gagal mendapatkan arahan animasi dari Gemini API.");
}

export function sanitizeAnimationPlanArtifactForPersistence(
  value: unknown,
): AnimationPlanArtifact | undefined {
  if (!isPlainRecord(value)) {
    return undefined;
  }
  if (
    (value.mode !== "AI" && value.mode !== "DEMO") ||
    typeof value.projectId !== "string" ||
    typeof value.sourceScriptRef !== "string" ||
    typeof value.outputRef !== "string" ||
    !Array.isArray(value.scenes)
  ) {
    return undefined;
  }

  const scenes: SceneAnimationPlan[] = [];
  for (const item of value.scenes) {
    if (!isPlainRecord(item)) {
      continue;
    }
    if (
      typeof item.sceneNumber !== "number" ||
      !Number.isFinite(item.sceneNumber) ||
      !isValidCameraMotion(item.cameraMotion) ||
      !isValidTextAnimation(item.textAnimation) ||
      !isValidTransitionOut(item.transitionOut) ||
      !isValidMotionOverlay(item.motionOverlay)
    ) {
      continue;
    }
    scenes.push({
      sceneNumber: Math.max(1, Math.round(item.sceneNumber)),
      cameraMotion: item.cameraMotion,
      textAnimation: item.textAnimation,
      transitionOut: item.transitionOut,
      motionOverlay: item.motionOverlay,
      ...(typeof item.rationale === "string" && item.rationale.trim()
        ? { rationale: item.rationale.trim() }
        : {}),
    });
  }

  if (scenes.length === 0) {
    return undefined;
  }

  return {
    mode: value.mode,
    ...(typeof value.modelUsed === "string" && value.modelUsed.trim()
      ? { modelUsed: value.modelUsed.trim() }
      : {}),
    projectId: value.projectId,
    sourceScriptRef: value.sourceScriptRef,
    scenes,
    outputRef: value.outputRef,
    ...(typeof value.fallbackReason === "string" && value.fallbackReason.trim()
      ? { fallbackReason: value.fallbackReason.trim() }
      : {}),
  };
}

export async function runAnimatorWorker(
  input: AnimatorWorkerInput,
): Promise<AnimatorWorkerResult> {
  const { task, brief, script, geminiOptions } = input;

  if (!script) {
    return {
      nextStatus: "failed",
      stepLabel: "DEMO: Gagal merancang animasi — naskah tidak ditemukan",
      transitionMessage:
        "DEMO: Animator AI gagal karena artefak naskah dari Penulis Naskah belum tersedia.",
      error: {
        code: "MISSING_SCRIPT_ARTIFACT",
        message: "Artefak naskah belum tersedia untuk dianalisis oleh Animator AI.",
        retryable: true,
      },
    };
  }

  if (!script.approved) {
    return {
      nextStatus: "failed",
      stepLabel: "DEMO: Gagal merancang animasi — naskah belum disetujui CEO",
      transitionMessage:
        "DEMO: Animator AI menunggu naskah berstatus disetujui CEO sebelum menyusun motion plan.",
      error: {
        code: "SCRIPT_NOT_APPROVED",
        message: "Naskah wajib disetujui CEO sebelum tahap Animator AI berjalan.",
        retryable: true,
      },
    };
  }

  if (script.scenes.length === 0) {
    return {
      nextStatus: "failed",
      stepLabel: "DEMO: Gagal merancang animasi — daftar scene kosong",
      transitionMessage:
        "DEMO: Animator AI tidak dapat menyusun animasi karena daftar scene kosong.",
      error: {
        code: "EMPTY_SCRIPT_SCENES",
        message: "Daftar scene naskah kosong.",
        retryable: true,
      },
    };
  }

  const slug = slugifyTopic(brief.topic);
  const resolvedApiKey =
    geminiOptions?.apiKey?.trim() || getGeminiApiKey(geminiOptions?.storage);

  if (resolvedApiKey) {
    try {
      const aiResult = await generateAnimationPlanWithGemini(
        brief,
        script,
        resolvedApiKey,
        geminiOptions ?? {},
      );
      const outputRef = buildOutputRef("AI", task.projectId, slug);
      const artifact: AnimationPlanArtifact = {
        mode: "AI",
        modelUsed: aiResult.modelUsed,
        projectId: task.projectId,
        sourceScriptRef: script.outputRef,
        scenes: aiResult.scenes,
        outputRef,
      };

      return {
        nextStatus: "completed",
        stepLabel: `AI: Paket animasi ${aiResult.scenes.length} scene (${aiResult.modelUsed}) siap`,
        outputRef,
        outputMessage: `AI (${aiResult.modelUsed}): Animator AI merancang kamera, animasi teks, transisi, dan overlay untuk ${aiResult.scenes.length} scene.`,
        transitionMessage: `AI (${aiResult.modelUsed}): Animator AI menyelesaikan desain motion graphics dan meneruskan ke Editor Video.`,
        artifact,
      };
    } catch (error) {
      // Fallback deterministik instan agar pipeline tidak pernah macet.
      const sanitizedError = toGeminiTaskError(error, resolvedApiKey);
      const fallbackScenes = buildDeterministicAnimationPlans(script.scenes, {
        tone: brief.tone,
        format: brief.format,
        contentPresetId: brief.contentPresetId ?? script.contentPresetId,
      });
      const outputRef = buildOutputRef("DEMO", task.projectId, slug);
      const artifact: AnimationPlanArtifact = {
        mode: "DEMO",
        projectId: task.projectId,
        sourceScriptRef: script.outputRef,
        scenes: fallbackScenes,
        outputRef,
        fallbackReason: `Fallback otomatis ke Mode DEMO (${sanitizedError.code}).`,
      };

      return {
        nextStatus: "completed",
        stepLabel: `DEMO (Fallback): Paket animasi ${fallbackScenes.length} scene siap`,
        outputRef,
        outputMessage: `DEMO (Fallback dari Gemini ${sanitizedError.code}): Animator AI menyusun motion graphics deterministik untuk ${fallbackScenes.length} scene.`,
        transitionMessage:
          "DEMO: Animator AI beralih ke analisis deterministik instan agar pipeline tetap lancar dan meneruskan ke Editor Video.",
        artifact,
      };
    }
  }

  const deterministicScenes = buildDeterministicAnimationPlans(script.scenes, {
    tone: brief.tone,
    format: brief.format,
    contentPresetId: brief.contentPresetId ?? script.contentPresetId,
  });
  const outputRef = buildOutputRef("DEMO", task.projectId, slug);
  const artifact: AnimationPlanArtifact = {
    mode: "DEMO",
    projectId: task.projectId,
    sourceScriptRef: script.outputRef,
    scenes: deterministicScenes,
    outputRef,
  };

  return {
    nextStatus: "completed",
    stepLabel: `DEMO: Paket animasi ${deterministicScenes.length} scene siap`,
    outputRef,
    outputMessage: `DEMO: Animator AI menyusun gerak kamera, animasi teks, transisi, dan overlay untuk ${deterministicScenes.length} scene.`,
    transitionMessage:
      "DEMO: Animator AI menyelesaikan desain motion graphics tiap scene dan meneruskan ke Editor Video.",
    artifact,
  };
}
