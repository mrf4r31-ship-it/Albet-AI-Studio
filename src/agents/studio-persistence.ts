import {
  EMPLOYEE_ROLES,
  type EmployeeRole,
  type TaskError,
  type TaskEvent,
  type TaskEventType,
  type TaskProgress,
  type TaskStatus,
  type WorkTask,
} from "./agent-types.ts";
import {
  isValidFoleySfxType,
  isValidSceneLayoutType,
  normalizeCinematicConfig,
  type CinematicProductionConfig,
} from "./cinematic-types.ts";
import { isValidElevenLabsModelId } from "./elevenlabs-client.ts";
import { isValidGeminiTtsVoiceName } from "./gemini-tts-client.ts";
import { isValidNeuralVoiceId } from "./neural-tts-client.ts";
import {
  isValidVoiceEmotion,
  normalizeVoiceDirection,
} from "./voice-emotion.ts";
import { isValidVoiceEngineId } from "./voice-engine-store.ts";
import { TaskEventLog, taskEventLog } from "./task-event-log.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
  validateProductionBrief,
  type PersistedProjectContext,
  type ProjectArtifacts,
} from "./task-orchestrator.ts";
import {
  normalizeSceneAnimationOverride,
  sanitizeAnimationPlanArtifactForPersistence,
} from "./workers/animator.worker.ts";
import { isValidEnergyLevel, isValidSceneMood } from "./mood-director.ts";
import type {
  SceneVisualMedia,
  ScriptDraftArtifact,
  WorkspaceMediaConfig,
} from "./workers/scriptwriter.worker.ts";
import { TaskStore, taskStore } from "./task-store.ts";

export const STUDIO_STORAGE_KEY = "albet_ai_studio_state_v1";
export const STUDIO_SNAPSHOT_VERSION = 1 as const;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StudioPersistenceSnapshot {
  version: typeof STUDIO_SNAPSHOT_VERSION;
  savedAt: string;
  tasks: readonly WorkTask[];
  events: readonly TaskEvent[];
  projects: readonly PersistedProjectContext[];
}

export interface PersistenceTarget {
  store: TaskStore;
  eventLog: TaskEventLog;
  orchestrator: TaskOrchestrator;
}

export interface PersistenceOptions {
  storage?: StorageLike | null;
  storageKey?: string;
}

export interface RehydrationResult {
  restored: boolean;
  taskCount: number;
  eventCount: number;
  projectCount: number;
  recoveredRunningTaskIds: readonly string[];
}

export interface PersistenceBinding {
  rehydration: RehydrationResult;
  saveNow: () => boolean;
  unsubscribe: () => void;
}

const VALID_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set<TaskStatus>([
  "queued",
  "ready",
  "running",
  "waiting_user",
  "blocked",
  "failed",
  "cancelled",
  "completed",
]);

const VALID_EMPLOYEE_ROLES: ReadonlySet<EmployeeRole> = new Set<EmployeeRole>(
  EMPLOYEE_ROLES,
);

const VALID_EVENT_TYPES: ReadonlySet<TaskEventType> = new Set<TaskEventType>([
  "status",
  "progress",
  "output",
  "warning",
  "error",
  "approval",
]);

const SENSITIVE_KEY_PATTERN =
  /(api[_-]?key|secret|token|password|passwd|authorization|credential|private[_-]?key|access[_-]?key|session[_-]?id|cookie)/i;

const SENSITIVE_VALUE_PATTERN =
  /\b(sk[-_][a-zA-Z0-9_-]{8,}|Bearer\s+[a-zA-Z0-9._-]+|AIza[0-9A-Za-z_-]{10,}|ghp_[a-zA-Z0-9]{20,}|xox[baprs]-[a-zA-Z0-9-]+)\b/g;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function sanitizeRecursive(value: unknown, depth = 0): unknown {
  if (depth > 10) {
    return "[TRUNCATED]";
  }

  if (typeof value === "string") {
    return value.replace(SENSITIVE_VALUE_PATTERN, "[REDACTED]");
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeRecursive(item, depth + 1));
  }

  if (isPlainRecord(value)) {
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        clean[key] = "[REDACTED]";
      } else {
        clean[key] = sanitizeRecursive(entry, depth + 1);
      }
    }
    return clean;
  }

  return value;
}

export function sanitizeForStorage<T>(value: T): T {
  return sanitizeRecursive(value, 0) as T;
}

function parseTaskProgress(value: unknown): TaskProgress | undefined {
  if (!isPlainRecord(value)) {
    return undefined;
  }
  if (
    typeof value.completedSteps !== "number" ||
    !Number.isFinite(value.completedSteps) ||
    typeof value.totalSteps !== "number" ||
    !Number.isFinite(value.totalSteps) ||
    typeof value.label !== "string"
  ) {
    return undefined;
  }
  return {
    completedSteps: value.completedSteps,
    totalSteps: value.totalSteps,
    label: value.label,
  };
}

function parseTaskError(value: unknown): TaskError | undefined {
  if (!isPlainRecord(value)) {
    return undefined;
  }
  if (
    typeof value.code !== "string" ||
    typeof value.message !== "string" ||
    typeof value.retryable !== "boolean"
  ) {
    return undefined;
  }
  return {
    code: value.code,
    message: value.message,
    retryable: value.retryable,
  };
}

function parseWorkTask(value: unknown): WorkTask | null {
  if (!isPlainRecord(value)) {
    return null;
  }
  if (
    typeof value.id !== "string" ||
    value.id.length === 0 ||
    typeof value.projectId !== "string" ||
    value.projectId.length === 0 ||
    typeof value.role !== "string" ||
    !VALID_EMPLOYEE_ROLES.has(value.role as EmployeeRole) ||
    typeof value.title !== "string" ||
    typeof value.status !== "string" ||
    !VALID_TASK_STATUSES.has(value.status as TaskStatus) ||
    typeof value.createdAt !== "string" ||
    !isStringArray(value.dependsOn) ||
    !isStringArray(value.outputRefs) ||
    typeof value.attempt !== "number" ||
    !Number.isFinite(value.attempt) ||
    value.attempt < 0
  ) {
    return null;
  }

  const progress =
    value.progress !== undefined ? parseTaskProgress(value.progress) : undefined;
  const error =
    value.error !== undefined ? parseTaskError(value.error) : undefined;

  return {
    id: value.id,
    projectId: value.projectId,
    ...(typeof value.parentTaskId === "string"
      ? { parentTaskId: value.parentTaskId }
      : {}),
    role: value.role as EmployeeRole,
    title: value.title,
    status: value.status as TaskStatus,
    createdAt: value.createdAt,
    ...(typeof value.startedAt === "string" ? { startedAt: value.startedAt } : {}),
    ...(typeof value.finishedAt === "string"
      ? { finishedAt: value.finishedAt }
      : {}),
    dependsOn: [...value.dependsOn],
    ...(progress !== undefined ? { progress } : {}),
    ...(typeof value.currentStep === "string"
      ? { currentStep: value.currentStep }
      : {}),
    outputRefs: [...value.outputRefs],
    ...(error !== undefined ? { error } : {}),
    attempt: value.attempt,
  };
}

function parseTaskEvent(value: unknown): TaskEvent | null {
  if (!isPlainRecord(value)) {
    return null;
  }
  if (
    typeof value.id !== "string" ||
    value.id.length === 0 ||
    typeof value.taskId !== "string" ||
    value.taskId.length === 0 ||
    typeof value.timestamp !== "string" ||
    typeof value.type !== "string" ||
    !VALID_EVENT_TYPES.has(value.type as TaskEventType) ||
    typeof value.message !== "string"
  ) {
    return null;
  }

  const metadata = isPlainRecord(value.metadata) ? value.metadata : undefined;

  return {
    id: value.id,
    taskId: value.taskId,
    timestamp: value.timestamp,
    type: value.type as TaskEventType,
    message: value.message,
    ...(metadata !== undefined ? { metadata } : {}),
  };
}

const MAX_PERSISTED_DATA_URL_LENGTH = 256_000;

function sanitizeSceneMediaForPersistence(
  media: unknown,
): SceneVisualMedia | undefined {
  if (!isPlainRecord(media)) {
    return undefined;
  }
  const kind = media.kind;
  const source = media.source;
  if (
    (kind !== "video" && kind !== "image" && kind !== "gradient") ||
    (source !== "pexels" &&
      source !== "pixabay" &&
      source !== "upload" &&
      source !== "ai_generated" &&
      source !== "google_flow" &&
      source !== "gradient")
  ) {
    return undefined;
  }

  const rawUrl = typeof media.url === "string" ? media.url.trim() : undefined;
  // Jangan simpan blob: URL sesi atau data: URL terlalu besar ke localStorage.
  if (
    rawUrl &&
    (rawUrl.startsWith("blob:") ||
      (rawUrl.startsWith("data:") &&
        rawUrl.length > MAX_PERSISTED_DATA_URL_LENGTH))
  ) {
    return undefined;
  }

  const rawPreview =
    typeof media.previewImageUrl === "string"
      ? media.previewImageUrl.trim()
      : undefined;
  const safePreview =
    rawPreview &&
    !rawPreview.startsWith("blob:") &&
    (!rawPreview.startsWith("data:") ||
      rawPreview.length <= MAX_PERSISTED_DATA_URL_LENGTH)
      ? rawPreview
      : undefined;

  return {
    kind,
    source,
    ...(rawUrl ? { url: rawUrl } : {}),
    ...(safePreview ? { previewImageUrl: safePreview } : {}),
    ...(media.orientation === "portrait" || media.orientation === "landscape"
      ? { orientation: media.orientation }
      : {}),
    ...(typeof media.photographer === "string" && media.photographer.trim()
      ? { photographer: media.photographer.trim() }
      : {}),
    ...(typeof media.pexelsUrl === "string" && media.pexelsUrl.trim()
      ? { pexelsUrl: media.pexelsUrl.trim() }
      : {}),
    ...(typeof media.pixabayUrl === "string" && media.pixabayUrl.trim()
      ? { pixabayUrl: media.pixabayUrl.trim() }
      : {}),
    ...(typeof media.query === "string" && media.query.trim()
      ? { query: media.query.trim() }
      : {}),
    ...(typeof media.fileName === "string" && media.fileName.trim()
      ? { fileName: media.fileName.trim() }
      : {}),
    ...(typeof media.gradientPresetId === "string" &&
    media.gradientPresetId.trim()
      ? { gradientPresetId: media.gradientPresetId.trim() }
      : {}),
    ...(typeof media.aiStyle === "string" && media.aiStyle.trim()
      ? { aiStyle: media.aiStyle.trim() }
      : {}),
    ...(typeof media.aiModel === "string" && media.aiModel.trim()
      ? { aiModel: media.aiModel.trim() }
      : {}),
  };
}

function sanitizeScriptArtifactForPersistence(
  script: ScriptDraftArtifact,
): ScriptDraftArtifact {
  return {
    ...script,
    scenes: script.scenes.map((scene) => {
      const safeMedia = sanitizeSceneMediaForPersistence(scene.media);
      const safeEmotion = isValidVoiceEmotion(scene.voiceEmotion)
        ? scene.voiceEmotion
        : undefined;
      const safeDirection = normalizeVoiceDirection(scene.voiceDirection);
      const safeMood = isValidSceneMood(scene.scene_mood)
        ? scene.scene_mood
        : undefined;
      const safeEnergy = isValidEnergyLevel(scene.energy_level)
        ? scene.energy_level
        : undefined;
      const safeAnimation = normalizeSceneAnimationOverride(scene.animation);
      const safeLayout = isValidSceneLayoutType(scene.layoutType)
        ? scene.layoutType
        : undefined;
      const safeSfx = isValidFoleySfxType(scene.sfxTrigger)
        ? scene.sfxTrigger
        : undefined;
      const safeSlidePoints = Array.isArray(scene.slidePoints)
        ? scene.slidePoints
            .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
            .map((item) => item.trim())
            .slice(0, 4)
        : undefined;
      return {
        sceneNumber: scene.sceneNumber,
        label: scene.label,
        durationSeconds: scene.durationSeconds,
        narration: scene.narration,
        onScreenText: scene.onScreenText,
        visualCue: scene.visualCue,
        ...(safeMedia ? { media: safeMedia } : {}),
        ...(safeEmotion ? { voiceEmotion: safeEmotion } : {}),
        ...(safeDirection ? { voiceDirection: safeDirection } : {}),
        ...(safeMood ? { scene_mood: safeMood } : {}),
        ...(safeEnergy ? { energy_level: safeEnergy } : {}),
        ...(safeAnimation ? { animation: safeAnimation } : {}),
        ...(safeLayout ? { layoutType: safeLayout } : {}),
        ...(safeSlidePoints && safeSlidePoints.length > 0
          ? { slidePoints: safeSlidePoints }
          : {}),
        ...(safeSfx ? { sfxTrigger: safeSfx } : {}),
      };
    }),
  };
}

function parseWorkspaceMediaConfig(
  value: unknown,
): WorkspaceMediaConfig | undefined {
  if (!isPlainRecord(value)) {
    return undefined;
  }
  const aspectRatio = value.aspectRatio === "16:9" ? "16:9" : "9:16";
  const rawRate =
    typeof value.ttsRate === "number" && Number.isFinite(value.ttsRate)
      ? value.ttsRate
      : 1;
  const ttsRate = Math.max(0.8, Math.min(1.3, Number(rawRate.toFixed(2))));

  return {
    aspectRatio,
    ttsRate,
    ...(typeof value.ttsVoiceURI === "string" && value.ttsVoiceURI.trim()
      ? { ttsVoiceURI: value.ttsVoiceURI.trim() }
      : {}),
    ttsEnabled: typeof value.ttsEnabled === "boolean" ? value.ttsEnabled : true,
    showSubtitles:
      typeof value.showSubtitles === "boolean" ? value.showSubtitles : true,
    ...(isValidVoiceEngineId(value.voiceEngine)
      ? { voiceEngine: value.voiceEngine }
      : {}),
    ...(isValidGeminiTtsVoiceName(value.geminiVoiceName)
      ? { geminiVoiceName: value.geminiVoiceName }
      : {}),
    ...(isValidNeuralVoiceId(value.neuralVoiceId)
      ? { neuralVoiceId: value.neuralVoiceId }
      : {}),
    ...(typeof value.elevenLabsVoiceId === "string" &&
    value.elevenLabsVoiceId.trim()
      ? { elevenLabsVoiceId: value.elevenLabsVoiceId.trim() }
      : {}),
    ...(isValidElevenLabsModelId(value.elevenLabsModelId)
      ? { elevenLabsModelId: value.elevenLabsModelId }
      : {}),
    ...(isPlainRecord(value.cinematic)
      ? {
          cinematic: normalizeCinematicConfig(
            value.cinematic as Partial<CinematicProductionConfig>,
          ),
        }
      : {}),
  };
}

function parseProjectContext(value: unknown): PersistedProjectContext | null {
  if (!isPlainRecord(value)) {
    return null;
  }
  if (
    typeof value.projectId !== "string" ||
    value.projectId.length === 0 ||
    !isPlainRecord(value.brief) ||
    !isStringArray(value.approvedTaskIds) ||
    !isPlainRecord(value.artifacts)
  ) {
    return null;
  }

  const briefValidation = validateProductionBrief(value.brief);
  if (!briefValidation.valid) {
    return null;
  }

  const rawArtifacts = value.artifacts;
  const parsedScript = isPlainRecord(rawArtifacts.script)
    ? sanitizeScriptArtifactForPersistence(
        rawArtifacts.script as unknown as ScriptDraftArtifact,
      )
    : undefined;
  const parsedAnimationPlan = sanitizeAnimationPlanArtifactForPersistence(
    rawArtifacts.animationPlan,
  );
  const parsedMediaConfig = parseWorkspaceMediaConfig(rawArtifacts.mediaConfig);

  const artifacts: ProjectArtifacts = {
    ...(isPlainRecord(rawArtifacts.plan)
      ? { plan: rawArtifacts.plan as unknown as ProjectArtifacts["plan"] }
      : {}),
    ...(parsedScript ? { script: parsedScript } : {}),
    ...(parsedAnimationPlan ? { animationPlan: parsedAnimationPlan } : {}),
    ...(isPlainRecord(rawArtifacts.timeline)
      ? {
          timeline:
            rawArtifacts.timeline as unknown as ProjectArtifacts["timeline"],
        }
      : {}),
    ...(isPlainRecord(rawArtifacts.qcReport)
      ? {
          qcReport:
            rawArtifacts.qcReport as unknown as ProjectArtifacts["qcReport"],
        }
      : {}),
    ...(parsedMediaConfig ? { mediaConfig: parsedMediaConfig } : {}),
  };

  return {
    projectId: value.projectId,
    brief: briefValidation.normalized,
    approvedTaskIds: [...value.approvedTaskIds],
    artifacts,
  };
}

export function parseStudioSnapshot(raw: string): StudioPersistenceSnapshot | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isPlainRecord(parsed)) {
    return null;
  }

  if (
    parsed.version !== STUDIO_SNAPSHOT_VERSION ||
    typeof parsed.savedAt !== "string" ||
    !Array.isArray(parsed.tasks) ||
    !Array.isArray(parsed.events) ||
    !Array.isArray(parsed.projects)
  ) {
    return null;
  }

  const tasks: WorkTask[] = [];
  for (const item of parsed.tasks) {
    const validTask = parseWorkTask(item);
    if (validTask) {
      tasks.push(validTask);
    }
  }

  const events: TaskEvent[] = [];
  for (const item of parsed.events) {
    const validEvent = parseTaskEvent(item);
    if (validEvent) {
      events.push(validEvent);
    }
  }

  const projects: PersistedProjectContext[] = [];
  for (const item of parsed.projects) {
    const validProject = parseProjectContext(item);
    if (validProject) {
      projects.push(validProject);
    }
  }

  return sanitizeForStorage({
    version: STUDIO_SNAPSHOT_VERSION,
    savedAt: parsed.savedAt,
    tasks,
    events,
    projects,
  });
}

export function getDefaultStorage(): StorageLike | null {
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

function resolveStorage(options?: PersistenceOptions): StorageLike | null {
  if (options && "storage" in options) {
    return options.storage ?? null;
  }
  return getDefaultStorage();
}

export function buildStudioSnapshot(
  target: PersistenceTarget,
): StudioPersistenceSnapshot {
  const sanitizedProjects: PersistedProjectContext[] = target.orchestrator
    .getProjectsSnapshot()
    .map((project) => ({
      ...project,
      artifacts: {
        ...project.artifacts,
        ...(project.artifacts.script
          ? {
              script: sanitizeScriptArtifactForPersistence(
                project.artifacts.script,
              ),
            }
          : {}),
      },
    }));

  return sanitizeForStorage({
    version: STUDIO_SNAPSHOT_VERSION,
    savedAt: new Date().toISOString(),
    tasks: target.store.getAllTasks(),
    events: target.eventLog.getSnapshot(),
    projects: sanitizedProjects,
  });
}

export function saveStudioSnapshot(
  target: PersistenceTarget,
  options?: PersistenceOptions,
): boolean {
  const storage = resolveStorage(options);
  if (!storage) {
    return false;
  }

  const key = options?.storageKey ?? STUDIO_STORAGE_KEY;
  try {
    const snapshot = buildStudioSnapshot(target);
    storage.setItem(key, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function loadStudioSnapshot(
  options?: PersistenceOptions,
): StudioPersistenceSnapshot | null {
  const storage = resolveStorage(options);
  if (!storage) {
    return null;
  }

  const key = options?.storageKey ?? STUDIO_STORAGE_KEY;
  try {
    const raw = storage.getItem(key);
    if (!raw) {
      return null;
    }
    return parseStudioSnapshot(raw);
  } catch {
    return null;
  }
}

export function clearStudioSnapshot(options?: PersistenceOptions): void {
  const storage = resolveStorage(options);
  if (!storage) {
    return;
  }

  const key = options?.storageKey ?? STUDIO_STORAGE_KEY;
  try {
    storage.removeItem(key);
  } catch {
    // Abaikan jika storage tidak dapat diakses.
  }
}

export function rehydrateStudioState(
  target: PersistenceTarget,
  options?: PersistenceOptions,
): RehydrationResult {
  const snapshot = loadStudioSnapshot(options);
  if (!snapshot) {
    return {
      restored: false,
      taskCount: 0,
      eventCount: 0,
      projectCount: 0,
      recoveredRunningTaskIds: [],
    };
  }

  target.orchestrator.dispose();
  target.eventLog.hydrate(snapshot.events);
  target.store.hydrate(snapshot.tasks);
  target.orchestrator.hydrateProjects(snapshot.projects);

  const recoveredRunningTaskIds: string[] = [];
  for (const task of target.store.getAllTasks()) {
    if (task.status === "running") {
      target.store.transitionTask(task.id, "failed", {
        currentStep:
          "Terhenti saat halaman dimuat ulang — klik Ulangi untuk melanjutkan",
        error: {
          code: "INTERRUPTED_BY_RELOAD",
          message:
            "Eksekusi terhenti karena browser ditutup atau dimuat ulang sebelum tahap selesai.",
          retryable: true,
        },
        message: `Pemulihan otomatis: task "${task.title}" terhenti saat halaman dimuat ulang dan ditandai gagal (dapat diulang).`,
      });
      recoveredRunningTaskIds.push(task.id);
    }
  }

  if (recoveredRunningTaskIds.length > 0) {
    saveStudioSnapshot(target, options);
  }

  return {
    restored: true,
    taskCount: target.store.getAllTasks().length,
    eventCount: target.eventLog.getSnapshot().length,
    projectCount: target.orchestrator.getProjectsSnapshot().length,
    recoveredRunningTaskIds,
  };
}

let activeResetDepth = 0;

export function bindStudioPersistence(
  target: PersistenceTarget,
  options?: PersistenceOptions,
): PersistenceBinding {
  let isSuspended = true;
  const rehydration = rehydrateStudioState(target, options);
  isSuspended = false;

  const saveNow = (): boolean => {
    if (isSuspended || activeResetDepth > 0) {
      return false;
    }
    return saveStudioSnapshot(target, options);
  };

  const unsubStore = target.store.subscribe(() => {
    saveNow();
  });
  const unsubEvents = target.eventLog.subscribe(() => {
    saveNow();
  });
  const unsubOrchestrator = target.orchestrator.subscribe(() => {
    saveNow();
  });

  return {
    rehydration,
    saveNow,
    unsubscribe: () => {
      unsubStore();
      unsubEvents();
      unsubOrchestrator();
    },
  };
}

export function resetStudioState(
  target: PersistenceTarget = {
    store: taskStore,
    eventLog: taskEventLog,
    orchestrator: taskOrchestrator,
  },
  options?: PersistenceOptions,
): void {
  activeResetDepth += 1;
  try {
    target.orchestrator.reset();
    target.store.reset(true);
    clearStudioSnapshot(options);
  } finally {
    activeResetDepth -= 1;
  }
}

let defaultPersistenceBinding: PersistenceBinding | null = null;

export function initDefaultStudioPersistence(): PersistenceBinding | null {
  if (defaultPersistenceBinding) {
    return defaultPersistenceBinding;
  }

  const storage = getDefaultStorage();
  if (!storage) {
    return null;
  }

  defaultPersistenceBinding = bindStudioPersistence(
    {
      store: taskStore,
      eventLog: taskEventLog,
      orchestrator: taskOrchestrator,
    },
    { storage },
  );

  return defaultPersistenceBinding;
}
