import type {
  TaskError,
  TaskProgress,
  TaskStatus,
  WorkTask,
} from "./agent-types.ts";

export const VALID_TRANSITIONS: Readonly<Record<TaskStatus, readonly TaskStatus[]>> = {
  queued: ["ready", "cancelled"],
  ready: ["running", "blocked", "cancelled"],
  running: ["waiting_user", "completed", "failed", "cancelled"],
  waiting_user: ["ready", "cancelled"],
  blocked: ["ready", "cancelled"],
  failed: ["ready"],
  cancelled: [],
  completed: [],
};

export type TransitionValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

export class InvalidTransitionError extends Error {
  readonly taskId: string;
  readonly fromStatus: TaskStatus;
  readonly toStatus: TaskStatus;
  readonly reason: string;

  constructor(
    taskId: string,
    fromStatus: TaskStatus,
    toStatus: TaskStatus,
    reason: string,
  ) {
    super(
      `Transisi ilegal pada task "${taskId}": ${fromStatus} -> ${toStatus}. ${reason}`,
    );
    this.name = "InvalidTransitionError";
    this.taskId = taskId;
    this.fromStatus = fromStatus;
    this.toStatus = toStatus;
    this.reason = reason;
  }
}

export interface TransitionPatch {
  currentStep?: string;
  progress?: TaskProgress;
  error?: TaskError;
  outputRefs?: string[];
  now?: string;
}

export function validateTransition(
  task: Pick<WorkTask, "id" | "status" | "error">,
  nextStatus: TaskStatus,
): TransitionValidationResult {
  const allowedTargets = VALID_TRANSITIONS[task.status];

  if (!allowedTargets.includes(nextStatus)) {
    const allowedText =
      allowedTargets.length > 0 ? allowedTargets.join(", ") : "tidak ada (status terminal)";
    return {
      valid: false,
      reason: `Status "${task.status}" hanya boleh berpindah ke: ${allowedText}.`,
    };
  }

  if (task.status === "failed" && nextStatus === "ready") {
    if (!task.error || task.error.retryable !== true) {
      return {
        valid: false,
        reason: 'Transisi failed -> ready hanya diizinkan jika error.retryable === true.',
      };
    }
  }

  return { valid: true };
}

export function canTransition(
  task: Pick<WorkTask, "id" | "status" | "error">,
  nextStatus: TaskStatus,
): boolean {
  return validateTransition(task, nextStatus).valid;
}

export function assertValidTransition(
  task: Pick<WorkTask, "id" | "status" | "error">,
  nextStatus: TaskStatus,
): void {
  const result = validateTransition(task, nextStatus);
  if (!result.valid) {
    throw new InvalidTransitionError(
      task.id,
      task.status,
      nextStatus,
      result.reason,
    );
  }
}

export function applyTaskTransition(
  task: WorkTask,
  nextStatus: TaskStatus,
  patch: TransitionPatch = {},
): WorkTask {
  assertValidTransition(task, nextStatus);

  const timestamp = patch.now ?? new Date().toISOString();

  const nextTask: WorkTask = {
    ...task,
    status: nextStatus,
    dependsOn: [...task.dependsOn],
    outputRefs: patch.outputRefs ? [...patch.outputRefs] : [...task.outputRefs],
  };

  if (patch.currentStep !== undefined) {
    nextTask.currentStep = patch.currentStep;
  }

  if (patch.progress !== undefined) {
    nextTask.progress = { ...patch.progress };
  }

  if (nextStatus === "running") {
    nextTask.startedAt = timestamp;
    delete nextTask.finishedAt;
    delete nextTask.error;
    nextTask.attempt = task.attempt + 1;
  } else if (nextStatus === "failed") {
    nextTask.finishedAt = timestamp;
    nextTask.error = patch.error
      ? { ...patch.error }
      : task.error
        ? { ...task.error }
        : {
            code: "UNKNOWN_ERROR",
            message: "Task gagal tanpa detail error.",
            retryable: false,
          };
  } else if (nextStatus === "completed" || nextStatus === "cancelled") {
    nextTask.finishedAt = timestamp;
    if (nextStatus === "completed") {
      delete nextTask.error;
    }
  } else if (task.status === "failed" && nextStatus === "ready") {
    delete nextTask.finishedAt;
    delete nextTask.error;
  } else if (patch.error !== undefined) {
    nextTask.error = { ...patch.error };
  }

  return nextTask;
}
