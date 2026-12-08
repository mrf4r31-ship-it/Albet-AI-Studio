import type { TaskError, WorkTask } from "../agent-types.ts";
import type { FoleySfxType } from "../cinematic-types.ts";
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
import {
  ENERGY_LEVEL_VALUES,
  SCENE_MOOD_META,
  SCENE_MOOD_OPTIONS,
  SCENE_MOOD_VALUES,
  buildMoodMotionGraphicsSpec,
  classifySceneMood,
  getEnergyLevelLabel,
  getSceneMoodMeta,
  getTransitionDurationForPreset,
  isValidEnergyLevel,
  isValidSceneMood,
  resolveMoodDirectedMotion,
  type EnergyLevel,
  type MoodMotionGraphicsSpec,
  type SceneMood,
} from "../mood-director.ts";
import { resolveSceneVoiceEmotion } from "../voice-emotion.ts";
import type {
  ScriptArtifactMode,
  ScriptDraftArtifact,
  ScriptScene,
  WorkerBriefInput,
  WorkerBriefTone,
} from "./scriptwriter.worker.ts";

export {
  ENERGY_LEVEL_VALUES,
  SCENE_MOOD_META,
  SCENE_MOOD_OPTIONS,
  SCENE_MOOD_VALUES,
  buildMoodMotionGraphicsSpec,
  classifySceneMood,
  getEnergyLevelLabel,
  getSceneMoodMeta,
  getTransitionDurationForPreset,
  isValidEnergyLevel,
  isValidSceneMood,
  resolveMoodDirectedMotion,
  type EnergyLevel,
  type MoodMotionGraphicsSpec,
  type SceneMood,
};

export const CAMERA_MOTION_VALUES = [
  "ken-burns-in",
  "ken-burns-out",
  "slow-ken-burns",
  "fast-zoom-shake",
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
  "zoom_punch",
  "micro_glitch",
  "whip_pan",
  "whip_pan_right",
  "diagonal_wipe",
  "light_flash",
  "slide_up",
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
      id: "slow-ken-burns",
      label: "Slow Ken Burns (Drift Tenang)",
      shortLabel: "Slow Drift",
      description: "Drift lambat dan tenang untuk cerita, analogi, dan refleksi emosional.",
    },
    {
      id: "fast-zoom-shake",
      label: "Fast Zoom + Shake (Hook Shock)",
      shortLabel: "Zoom Shake",
      description: "Zoom-in cepat dengan getaran halus untuk pembuka mengejutkan dan peringatan.",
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
      id: "zoom_punch",
      label: "Zoom Punch (0.2d · Hook Shock)",
      shortLabel: "Zoom Punch",
      description: "Hentakan zoom-in super cepat 0.2 detik untuk energi tinggi & pembuka tajam.",
    },
    {
      id: "micro_glitch",
      label: "Micro Glitch (0.2d · Hook Shock)",
      shortLabel: "Micro Glitch",
      description: "Distorsi RGB singkat 0.2 detik untuk fakta mengejutkan & kontras masalah.",
    },
    {
      id: "whip_pan",
      label: "Whip Pan Kiri (0.35d · Insight Data)",
      shortLabel: "Whip Pan ←",
      description: "Sapuan cepat ke kiri 0.35 detik dengan kurva ease-out halus untuk data & tips.",
    },
    {
      id: "whip_pan_right",
      label: "Whip Pan Kanan (0.35d · Anti-Repetisi)",
      shortLabel: "Whip Pan →",
      description: "Sapuan cepat ke kanan 0.35 detik sebagai variasi arah anti-monoton.",
    },
    {
      id: "diagonal_wipe",
      label: "Diagonal Wipe (0.35d · Insight / Solusi)",
      shortLabel: "Diagonal Wipe",
      description: "Sapuan diagonal bersih dengan garis aksen bercahaya untuk langkah & solusi.",
    },
    {
      id: "slide_up",
      label: "Slide Up Energetik (0.32d · Solution Action)",
      shortLabel: "Slide Up",
      description: "Geser naik energik untuk solusi jitu, pencapaian, dan ajakan CTA.",
    },
    {
      id: "light_flash",
      label: "Light Flash Lembut (0.6d · Story Emosional)",
      shortLabel: "Light Flash",
      description: "Kilau cahaya lembut 0.6 detik untuk cerita, analogi, dan refleksi emosional.",
    },
    {
      id: "crossfade",
      label: "Crossfade Halus (0.6d · Elegan)",
      shortLabel: "Crossfade",
      description: "Peralihan pudar mulus 0.6 detik untuk cerita tenang dan penutup tuntas.",
    },
    {
      id: "slide-left",
      label: "Slide Left (Geser Bab Klasik)",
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
  scene_mood: SceneMood;
  energy_level: EnergyLevel;
  cameraMotion: CameraMotionPreset;
  textAnimation: TextAnimationPreset;
  transitionOut: TransitionOutPreset;
  transitionDurationSec: number;
  motionOverlay: MotionOverlayPreset;
  moodGraphics: MoodMotionGraphicsSpec;
  recommendedSfx?: FoleySfxType;
  rationale?: string;
}

export interface SceneAnimationOverride {
  scene_mood?: SceneMood;
  energy_level?: EnergyLevel;
  cameraMotion?: CameraMotionPreset;
  textAnimation?: TextAnimationPreset;
  transitionOut?: TransitionOutPreset;
  motionOverlay?: MotionOverlayPreset;
}

export const MOOD_DIRECTOR_PLAN_VERSION = 2;

export interface AnimationPlanArtifact {
  mode: ScriptArtifactMode;
  modelUsed?: string;
  projectId: string;
  sourceScriptRef: string;
  scenes: readonly SceneAnimationPlan[];
  outputRef: string;
  fallbackReason?: string;
  /** Versi Context-Aware Mood Director (v2+). Plan lama tanpa versi ini otomatis di-upgrade saat render/preview. */
  moodDirectorVersion?: number;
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

  if (isValidSceneMood(record.scene_mood)) {
    normalized.scene_mood = record.scene_mood;
  }
  if (isValidEnergyLevel(record.energy_level)) {
    normalized.energy_level = record.energy_level;
  }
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
    | "sceneNumber"
    | "label"
    | "narration"
    | "onScreenText"
    | "visualCue"
    | "voiceEmotion"
    | "scene_mood"
    | "energy_level"
  >,
  sceneIndex: number,
  totalScenes: number,
  options: {
    tone?: WorkerBriefTone;
    format?: WorkerBriefInput["format"];
    contentPresetId?: ContentPresetId;
    previous?: {
      scene_mood?: SceneMood;
      transitionOut?: TransitionOutPreset;
      cameraMotion?: CameraMotionPreset;
    };
    overrideMood?: SceneMood;
    overrideEnergy?: EnergyLevel;
  } = {},
): SceneAnimationPlan {
  const directed = resolveMoodDirectedMotion({
    scene,
    sceneIndex,
    totalScenes,
    tone: options.tone,
    format: options.format,
    previous: options.previous,
    overrideMood: options.overrideMood,
    overrideEnergy: options.overrideEnergy,
  });

  const preset = getContentPresetById(options.contentPresetId);
  const motionOverlay =
    preset && sceneIndex === 0
      ? preset.animatorDefaults.motionOverlay
      : directed.motionOverlay;

  return {
    sceneNumber: scene.sceneNumber,
    scene_mood: directed.scene_mood,
    energy_level: directed.energy_level,
    cameraMotion: directed.cameraMotion,
    textAnimation: directed.textAnimation,
    transitionOut: directed.transitionOut,
    transitionDurationSec: directed.transitionDurationSec,
    motionOverlay,
    moodGraphics: directed.moodGraphics,
    recommendedSfx: directed.recommendedSfx,
    rationale: preset
      ? `${directed.rationale} · Preset "${preset.shortLabel}"`
      : directed.rationale,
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
  const plans: SceneAnimationPlan[] = [];
  for (let index = 0; index < scenes.length; index += 1) {
    const prev = index > 0 ? plans[index - 1] : undefined;
    const plan = deriveDeterministicSceneAnimation(
      scenes[index],
      index,
      scenes.length,
      {
        ...options,
        previous: prev
          ? {
              scene_mood: prev.scene_mood,
              transitionOut: prev.transitionOut,
              cameraMotion: prev.cameraMotion,
            }
          : undefined,
      },
    );
    plans.push(plan);
  }
  return plans;
}

export function resolveSceneAnimation(
  scene: ScriptScene,
  sceneIndex: number,
  totalScenes: number,
  options: {
    animationPlan?: AnimationPlanArtifact;
    tone?: WorkerBriefTone;
    format?: WorkerBriefInput["format"];
    previousPlan?: Pick<
      SceneAnimationPlan,
      "scene_mood" | "transitionOut" | "cameraMotion"
    >;
  } = {},
): SceneAnimationPlan {
  const fromPlan =
    options.animationPlan?.scenes.find(
      (item) => item.sceneNumber === scene.sceneNumber,
    ) ?? options.animationPlan?.scenes[sceneIndex];
  const override = scene.animation;

  // Jika user meng-override scene_mood / energy_level di UI (baik di scene maupun override),
  // hitung ulang pemetaan Context-Aware Mood Director agar kamera, transisi, & motion graphics langsung selaras!
  const explicitMood = isValidSceneMood(override?.scene_mood)
    ? override.scene_mood
    : isValidSceneMood(scene.scene_mood)
      ? scene.scene_mood
      : undefined;
  const explicitEnergy = isValidEnergyLevel(override?.energy_level)
    ? override.energy_level
    : isValidEnergyLevel(scene.energy_level)
      ? scene.energy_level
      : undefined;

  const moodChangedFromPlan =
    Boolean(fromPlan) &&
    ((explicitMood !== undefined && explicitMood !== fromPlan!.scene_mood) ||
      (explicitEnergy !== undefined &&
        explicitEnergy !== fromPlan!.energy_level));

  const deterministicBase = deriveDeterministicSceneAnimation(
    scene,
    sceneIndex,
    totalScenes,
    {
      tone: options.tone,
      format: options.format,
      previous: options.previousPlan,
      overrideMood: explicitMood,
      overrideEnergy: explicitEnergy,
    },
  );

  const isLegacyPreMoodPlan =
    Boolean(options.animationPlan) &&
    (options.animationPlan!.moodDirectorVersion ?? 1) <
      MOOD_DIRECTOR_PLAN_VERSION;

  const base: SceneAnimationPlan =
    fromPlan && !moodChangedFromPlan && !isLegacyPreMoodPlan
      ? {
          ...deterministicBase,
          ...fromPlan,
          scene_mood: isValidSceneMood(fromPlan.scene_mood)
            ? fromPlan.scene_mood
            : deterministicBase.scene_mood,
          energy_level: isValidEnergyLevel(fromPlan.energy_level)
            ? fromPlan.energy_level
            : deterministicBase.energy_level,
          transitionDurationSec:
            typeof fromPlan.transitionDurationSec === "number" &&
            Number.isFinite(fromPlan.transitionDurationSec) &&
            fromPlan.transitionDurationSec > 0
              ? fromPlan.transitionDurationSec
              : getTransitionDurationForPreset(
                  fromPlan.transitionOut,
                  isValidSceneMood(fromPlan.scene_mood)
                    ? fromPlan.scene_mood
                    : deterministicBase.scene_mood,
                ),
          moodGraphics:
            fromPlan.moodGraphics ??
            buildMoodMotionGraphicsSpec(
              scene,
              isValidSceneMood(fromPlan.scene_mood)
                ? fromPlan.scene_mood
                : deterministicBase.scene_mood,
              isValidEnergyLevel(fromPlan.energy_level)
                ? fromPlan.energy_level
                : deterministicBase.energy_level,
            ),
        }
      : deterministicBase;

  if (!override) {
    return base;
  }

  const finalTransition = isValidTransitionOut(override.transitionOut)
    ? override.transitionOut
    : base.transitionOut;

  return {
    sceneNumber: scene.sceneNumber,
    scene_mood: base.scene_mood,
    energy_level: base.energy_level,
    cameraMotion: isValidCameraMotion(override.cameraMotion)
      ? override.cameraMotion
      : base.cameraMotion,
    textAnimation: isValidTextAnimation(override.textAnimation)
      ? override.textAnimation
      : base.textAnimation,
    transitionOut: finalTransition,
    transitionDurationSec: isValidTransitionOut(override.transitionOut)
      ? getTransitionDurationForPreset(finalTransition, base.scene_mood)
      : base.transitionDurationSec,
    motionOverlay: isValidMotionOverlay(override.motionOverlay)
      ? override.motionOverlay
      : base.motionOverlay,
    moodGraphics: base.moodGraphics,
    ...(base.recommendedSfx ? { recommendedSfx: base.recommendedSfx } : {}),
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
    narration: scene.narration.slice(0, 180),
    onScreenText: scene.onScreenText,
    visualCue: scene.visualCue,
    voiceEmotion: resolveSceneVoiceEmotion(scene, brief.tone),
    scene_mood: scene.scene_mood,
    energy_level: scene.energy_level,
  }));

  return [
    "Anda adalah Context-Aware Mood Director & Animator AI profesional di Albet AI Studio.",
    "Analisis emosi, tema, dan dinamika narasi setiap scene — JANGAN memilih animasi secara acak!",
    `Topik: ${brief.topic}`,
    `Gaya Bahasa: ${brief.tone} · Format: ${brief.format} · Durasi: ${brief.durationSeconds}d`,
    "",
    "Aturan Wajib Pemetaan Mood -> Animasi:",
    "1. `hook_shock` (energy_level: high): pembuka/fakta mengejutkan/bahaya/masalah krusial -> transitionOut `zoom_punch` atau `micro_glitch` (0.2s), cameraMotion `fast-zoom-shake` atau `pulse`.",
    "2. `insight_data` (energy_level: medium): penjelasan logis/tips/angka/perbandingan/langkah -> transitionOut `whip_pan`, `diagonal_wipe`, atau `whip_pan_right` (0.35s), cameraMotion `pan-right`, `pan-left`, atau `ken-burns-in`.",
    "3. `story_emotional` (energy_level: low): cerita/analogi/refleksi/penutup mendalam -> transitionOut `light_flash` atau `crossfade` (0.6s), cameraMotion `slow-ken-burns` atau `ken-burns-out`.",
    "4. `solution_action` (energy_level: medium/high): solusi/trik jitu/pencapaian/CTA -> transitionOut `diagonal_wipe` atau `slide_up` (0.32s), cameraMotion `ken-burns-in`, `pan-right`, atau `ken-burns-out`.",
    "5. ATURAN ANTI-REPETISI & KURVA DINAMIKA: Scene 1 WAJIB energy_level `high`; jika 2 scene berurutan bermood sama, WAJIB ganti jenis/arah transitionOut; scene terakhir ditutup elegan (`crossfade` atau `light_flash`).",
    "",
    "Daftar nilai preset yang DIIZINKAN (gunakan persis string ini):",
    `- scene_mood: ${SCENE_MOOD_VALUES.join(" | ")}`,
    `- energy_level: ${ENERGY_LEVEL_VALUES.join(" | ")}`,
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
    '    { "sceneNumber": 1, "scene_mood": "hook_shock", "energy_level": "high", "cameraMotion": "fast-zoom-shake", "textAnimation": "pop-bounce", "transitionOut": "zoom_punch", "motionOverlay": "spotlight-glow", "rationale": "Alasan kontekstual Bahasa Indonesia" }',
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
    contentPresetId: brief.contentPresetId ?? script.contentPresetId,
  });

  const resolvedList: SceneAnimationPlan[] = [];
  for (let index = 0; index < script.scenes.length; index += 1) {
    const scene = script.scenes[index];
    const fallback = fallbackPlans[index];
    const prev = index > 0 ? resolvedList[index - 1] : undefined;
    const candidate =
      bySceneNumber.get(scene.sceneNumber) ??
      (isPlainRecord(rawList[index])
        ? (rawList[index] as Record<string, unknown>)
        : undefined);

    if (!candidate) {
      resolvedList.push(fallback);
      continue;
    }

    const rawMood = candidate.scene_mood ?? candidate.sceneMood ?? candidate.mood;
    const rawEnergy =
      candidate.energy_level ?? candidate.energyLevel ?? candidate.energy;
    const resolvedMood: SceneMood = isValidSceneMood(rawMood)
      ? rawMood
      : fallback.scene_mood;
    const resolvedEnergy: EnergyLevel =
      index === 0
        ? "high"
        : isValidEnergyLevel(rawEnergy)
          ? rawEnergy
          : fallback.energy_level;

    let transitionOut: TransitionOutPreset = isValidTransitionOut(
      candidate.transitionOut,
    )
      ? candidate.transitionOut
      : fallback.transitionOut;

    // Pacing Engine Anti-Repetisi untuk output Gemini:
    // jika dua scene berurutan memakai transisi yang sama, pilih alternatif kontekstual.
    if (prev && prev.transitionOut === transitionOut) {
      const antiRepeatPool: Record<SceneMood, readonly TransitionOutPreset[]> = {
        hook_shock: ["zoom_punch", "micro_glitch"],
        insight_data: ["whip_pan", "diagonal_wipe", "whip_pan_right"],
        story_emotional: ["light_flash", "crossfade"],
        solution_action: ["diagonal_wipe", "slide_up"],
      };
      const alt = antiRepeatPool[resolvedMood].find(
        (item) => item !== prev.transitionOut,
      );
      if (alt) {
        transitionOut = alt;
      }
    }

    const rationale =
      typeof candidate.rationale === "string" && candidate.rationale.trim()
        ? candidate.rationale.trim().slice(0, 140)
        : fallback.rationale;

    resolvedList.push({
      sceneNumber: scene.sceneNumber,
      scene_mood: resolvedMood,
      energy_level: resolvedEnergy,
      cameraMotion: isValidCameraMotion(candidate.cameraMotion)
        ? candidate.cameraMotion
        : fallback.cameraMotion,
      textAnimation: isValidTextAnimation(candidate.textAnimation)
        ? candidate.textAnimation
        : fallback.textAnimation,
      transitionOut,
      transitionDurationSec: getTransitionDurationForPreset(
        transitionOut,
        resolvedMood,
      ),
      motionOverlay: isValidMotionOverlay(candidate.motionOverlay)
        ? candidate.motionOverlay
        : fallback.motionOverlay,
      moodGraphics: buildMoodMotionGraphicsSpec(
        scene,
        resolvedMood,
        resolvedEnergy,
      ),
      recommendedSfx: fallback.recommendedSfx,
      ...(rationale ? { rationale } : {}),
    });
  }

  return resolvedList;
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
    const safeMood: SceneMood = isValidSceneMood(item.scene_mood)
      ? item.scene_mood
      : scenes.length === 0
        ? "hook_shock"
        : "insight_data";
    const safeEnergy: EnergyLevel = isValidEnergyLevel(item.energy_level)
      ? item.energy_level
      : SCENE_MOOD_META[safeMood].defaultEnergy;
    const safeDuration =
      typeof item.transitionDurationSec === "number" &&
      Number.isFinite(item.transitionDurationSec) &&
      item.transitionDurationSec > 0
        ? Math.max(0.15, Math.min(1.0, item.transitionDurationSec))
        : getTransitionDurationForPreset(item.transitionOut, safeMood);
    const safeGraphics: MoodMotionGraphicsSpec =
      isPlainRecord(item.moodGraphics) &&
      isValidSceneMood(item.moodGraphics.mood) &&
      isValidEnergyLevel(item.moodGraphics.energy)
        ? (item.moodGraphics as unknown as MoodMotionGraphicsSpec)
        : buildMoodMotionGraphicsSpec(
            {
              narration: "",
              onScreenText: "",
              label: "",
            },
            safeMood,
            safeEnergy,
          );
    scenes.push({
      sceneNumber: Math.max(1, Math.round(item.sceneNumber)),
      scene_mood: safeMood,
      energy_level: safeEnergy,
      cameraMotion: item.cameraMotion,
      textAnimation: item.textAnimation,
      transitionOut: item.transitionOut,
      transitionDurationSec: safeDuration,
      motionOverlay: item.motionOverlay,
      moodGraphics: safeGraphics,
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
    ...(typeof value.moodDirectorVersion === "number" &&
    Number.isFinite(value.moodDirectorVersion)
      ? { moodDirectorVersion: value.moodDirectorVersion }
      : {}),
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
        moodDirectorVersion: MOOD_DIRECTOR_PLAN_VERSION,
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
        moodDirectorVersion: MOOD_DIRECTOR_PLAN_VERSION,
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
    moodDirectorVersion: MOOD_DIRECTOR_PLAN_VERSION,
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
