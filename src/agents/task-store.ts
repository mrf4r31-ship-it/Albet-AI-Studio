import {
  EMPLOYEE_ROLES,
  type CreateTaskInput,
  type EmployeeRole,
  type RoleAggregateStatus,
  type RoleStatusSummary,
  type TaskEventType,
  type TaskProgress,
  type TaskStatus,
  type WorkTask,
} from "./agent-types.ts";
import { TaskEventLog, taskEventLog } from "./task-event-log.ts";
import {
  applyTaskTransition,
  type TransitionPatch,
} from "./task-state-machine.ts";

export interface TransitionTaskOptions extends TransitionPatch {
  message?: string;
  eventType?: TaskEventType;
  metadata?: Record<string, unknown>;
}

export interface TaskStoreSnapshot {
  tasks: readonly WorkTask[];
  tasksById: Readonly<Record<string, WorkTask>>;
}

export type TaskStoreListener = () => void;

function generateTaskId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `task_${crypto.randomUUID()}`;
  }
  return `task_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function createEmptyStatusCounts(): Record<TaskStatus, number> {
  return {
    queued: 0,
    ready: 0,
    running: 0,
    waiting_user: 0,
    blocked: 0,
    failed: 0,
    cancelled: 0,
    completed: 0,
  };
}

function resolveDefaultEventType(nextStatus: TaskStatus): TaskEventType {
  if (nextStatus === "failed") {
    return "error";
  }
  if (nextStatus === "waiting_user") {
    return "approval";
  }
  if (nextStatus === "blocked") {
    return "warning";
  }
  return "status";
}

function resolveRoleAggregateStatus(
  tasks: readonly WorkTask[],
): { status: RoleAggregateStatus; activeTask?: WorkTask } {
  const priorityOrder = [
    "running",
    "waiting_user",
    "blocked",
    "failed",
    "ready",
    "queued",
    "completed",
  ] as const;

  for (const status of priorityOrder) {
    const matched = tasks.find((task) => task.status === status);
    if (matched) {
      const aggregateStatus: RoleAggregateStatus =
        status === "ready" ? "queued" : status;
      return { status: aggregateStatus, activeTask: matched };
    }
  }

  return { status: "idle" };
}

export class TaskStore {
  private readonly eventLog: TaskEventLog;
  private tasksMap = new Map<string, WorkTask>();
  private snapshot: TaskStoreSnapshot = { tasks: [], tasksById: {} };
  private listeners = new Set<TaskStoreListener>();

  constructor(eventLog: TaskEventLog = taskEventLog) {
    this.eventLog = eventLog;
  }

  createTask(input: CreateTaskInput): WorkTask {
    const id = input.id ?? generateTaskId();
    if (this.tasksMap.has(id)) {
      throw new Error(`Task dengan id "${id}" sudah ada di TaskStore.`);
    }

    const createdAt = input.createdAt ?? new Date().toISOString();
    const initialStatus: TaskStatus = input.status ?? "queued";

    const task: WorkTask = {
      id,
      projectId: input.projectId,
      ...(input.parentTaskId !== undefined ? { parentTaskId: input.parentTaskId } : {}),
      role: input.role,
      title: input.title,
      status: initialStatus,
      createdAt,
      dependsOn: input.dependsOn ? [...input.dependsOn] : [],
      ...(input.currentStep !== undefined ? { currentStep: input.currentStep } : {}),
      outputRefs: input.outputRefs ? [...input.outputRefs] : [],
      attempt: 0,
    };

    this.tasksMap.set(task.id, task);
    this.rebuildSnapshot();

    this.eventLog.appendEvent({
      taskId: task.id,
      timestamp: createdAt,
      type: "status",
      message: `Task dibuat (${initialStatus}): ${task.title}`,
      metadata: {
        projectId: task.projectId,
        role: task.role,
        status: initialStatus,
      },
    });

    this.emit();
    return task;
  }

  transitionTask(
    taskId: string,
    nextStatus: TaskStatus,
    options: TransitionTaskOptions = {},
  ): WorkTask {
    const existing = this.requireTask(taskId);
    const updated = applyTaskTransition(existing, nextStatus, options);

    this.tasksMap.set(taskId, updated);
    this.rebuildSnapshot();

    const eventType = options.eventType ?? resolveDefaultEventType(nextStatus);
    const defaultMessage =
      nextStatus === "failed" && updated.error
        ? `Status berubah ${existing.status} -> failed (${updated.error.code}): ${updated.error.message}`
        : `Status berubah ${existing.status} -> ${nextStatus}`;

    this.eventLog.appendEvent({
      taskId: updated.id,
      timestamp: options.now,
      type: eventType,
      message: options.message ?? defaultMessage,
      metadata: {
        fromStatus: existing.status,
        toStatus: nextStatus,
        attempt: updated.attempt,
        ...(updated.error ? { errorCode: updated.error.code, retryable: updated.error.retryable } : {}),
        ...(options.metadata ?? {}),
      },
    });

    this.emit();
    return updated;
  }

  updateTaskProgress(
    taskId: string,
    progress: TaskProgress,
    currentStep?: string,
  ): WorkTask {
    const existing = this.requireTask(taskId);
    const updated: WorkTask = {
      ...existing,
      progress: { ...progress },
      ...(currentStep !== undefined ? { currentStep } : {}),
    };

    this.tasksMap.set(taskId, updated);
    this.rebuildSnapshot();

    this.eventLog.appendEvent({
      taskId: updated.id,
      type: "progress",
      message: progress.label,
      metadata: {
        completedSteps: progress.completedSteps,
        totalSteps: progress.totalSteps,
        ...(currentStep !== undefined ? { currentStep } : {}),
      },
    });

    this.emit();
    return updated;
  }

  addTaskOutput(taskId: string, outputRef: string, message?: string): WorkTask {
    const existing = this.requireTask(taskId);
    const hasOutput = existing.outputRefs.includes(outputRef);
    const updated: WorkTask = {
      ...existing,
      outputRefs: hasOutput ? [...existing.outputRefs] : [...existing.outputRefs, outputRef],
    };

    this.tasksMap.set(taskId, updated);
    this.rebuildSnapshot();

    this.eventLog.appendEvent({
      taskId: updated.id,
      type: "output",
      message: message ?? `Output ditambahkan: ${outputRef}`,
      metadata: { outputRef },
    });

    this.emit();
    return updated;
  }

  recordTaskRevision(
    taskId: string,
    currentStep: string,
    message: string,
    metadata?: Record<string, unknown>,
  ): WorkTask {
    const existing = this.requireTask(taskId);
    const updated: WorkTask = {
      ...existing,
      currentStep,
    };

    this.tasksMap.set(taskId, updated);
    this.rebuildSnapshot();

    this.eventLog.appendEvent({
      taskId: updated.id,
      type: "output",
      message,
      metadata: {
        projectId: updated.projectId,
        role: updated.role,
        ...(metadata ?? {}),
      },
    });

    this.emit();
    return updated;
  }

  getTask(taskId: string): WorkTask | undefined {
    return this.tasksMap.get(taskId);
  }

  getAllTasks(): readonly WorkTask[] {
    return this.snapshot.tasks;
  }

  getTasksByProject(projectId: string): readonly WorkTask[] {
    return this.snapshot.tasks.filter((task) => task.projectId === projectId);
  }

  getTasksByRole(role: EmployeeRole): readonly WorkTask[] {
    return this.snapshot.tasks.filter((task) => task.role === role);
  }

  getRoleSummaries(): readonly RoleStatusSummary[] {
    return EMPLOYEE_ROLES.map((role) => {
      const roleTasks = this.getTasksByRole(role);
      const counts = createEmptyStatusCounts();
      for (const task of roleTasks) {
        counts[task.status] += 1;
      }

      const { status, activeTask } = resolveRoleAggregateStatus(roleTasks);

      return {
        role,
        status,
        ...(activeTask
          ? { activeTaskId: activeTask.id, activeTaskTitle: activeTask.title }
          : {}),
        counts,
        totalTasks: roleTasks.length,
      };
    });
  }

  getSnapshot(): TaskStoreSnapshot {
    return this.snapshot;
  }

  subscribe(listener: TaskStoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  reset(clearEvents = false): void {
    this.tasksMap.clear();
    this.rebuildSnapshot();
    if (clearEvents) {
      this.eventLog.clear();
    }
    this.emit();
  }

  hydrate(tasks: readonly WorkTask[]): void {
    this.tasksMap.clear();
    for (const task of tasks) {
      this.tasksMap.set(task.id, {
        ...task,
        dependsOn: [...task.dependsOn],
        outputRefs: [...task.outputRefs],
        ...(task.progress ? { progress: { ...task.progress } } : {}),
        ...(task.error ? { error: { ...task.error } } : {}),
      });
    }
    this.rebuildSnapshot();
    this.emit();
  }

  private requireTask(taskId: string): WorkTask {
    const task = this.tasksMap.get(taskId);
    if (!task) {
      throw new Error(`Task dengan id "${taskId}" tidak ditemukan di TaskStore.`);
    }
    return task;
  }

  private rebuildSnapshot(): void {
    const tasks = Array.from(this.tasksMap.values());
    const tasksById: Record<string, WorkTask> = {};
    for (const task of tasks) {
      tasksById[task.id] = task;
    }
    this.snapshot = { tasks, tasksById };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const taskStore = new TaskStore(taskEventLog);
