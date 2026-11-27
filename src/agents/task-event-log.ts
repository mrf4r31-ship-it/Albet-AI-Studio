import type { TaskEvent, TaskEventType } from "./agent-types.ts";

export interface AppendTaskEventInput {
  id?: string;
  taskId: string;
  timestamp?: string;
  type: TaskEventType;
  message: string;
  metadata?: Record<string, unknown>;
}

export interface TaskEventFilter {
  taskId?: string;
  type?: TaskEventType;
  limit?: number;
}

export type TaskEventListener = () => void;

const SENSITIVE_KEY_PATTERN =
  /(api[_-]?key|secret|token|password|passwd|authorization|credential|private[_-]?key)/i;

const SENSITIVE_VALUE_PATTERN =
  /\b(sk[-_][a-zA-Z0-9_-]{8,}|Bearer\s+[a-zA-Z0-9._-]+|AIza[0-9A-Za-z_-]{10,})\b/g;

function generateEventId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `evt_${crypto.randomUUID()}`;
  }
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4) {
    return "[TRUNCATED]";
  }

  if (typeof value === "string") {
    return value.replace(SENSITIVE_VALUE_PATTERN, "[REDACTED]");
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }

  if (value !== null && typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        clean[key] = "[REDACTED]";
      } else {
        clean[key] = sanitizeValue(entry, depth + 1);
      }
    }
    return clean;
  }

  return value;
}

export function sanitizeEventMetadata(
  metadata?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (!metadata) {
    return undefined;
  }
  return sanitizeValue(metadata, 0) as Record<string, unknown>;
}

export class TaskEventLog {
  private events: readonly TaskEvent[] = [];
  private listeners = new Set<TaskEventListener>();

  appendEvent(input: AppendTaskEventInput): TaskEvent {
    const sanitizedMetadata = sanitizeEventMetadata(input.metadata);
    const event: TaskEvent = {
      id: input.id ?? generateEventId(),
      taskId: input.taskId,
      timestamp: input.timestamp ?? new Date().toISOString(),
      type: input.type,
      message: input.message.replace(SENSITIVE_VALUE_PATTERN, "[REDACTED]"),
      ...(sanitizedMetadata !== undefined ? { metadata: sanitizedMetadata } : {}),
    };

    this.events = [...this.events, event];
    this.emit();
    return event;
  }

  getEvents(filter?: TaskEventFilter): readonly TaskEvent[] {
    let result = this.events;

    if (filter?.taskId) {
      result = result.filter((event) => event.taskId === filter.taskId);
    }

    if (filter?.type) {
      result = result.filter((event) => event.type === filter.type);
    }

    if (filter?.limit !== undefined && filter.limit >= 0) {
      result = result.slice(-filter.limit);
    }

    return result;
  }

  getTaskEvents(taskId: string): readonly TaskEvent[] {
    return this.getEvents({ taskId });
  }

  getSnapshot(): readonly TaskEvent[] {
    return this.events;
  }

  subscribe(listener: TaskEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  clear(): void {
    if (this.events.length === 0) {
      return;
    }
    this.events = [];
    this.emit();
  }

  hydrate(events: readonly TaskEvent[]): void {
    this.events = events.map((event) => {
      const sanitizedMetadata = sanitizeEventMetadata(event.metadata);
      return {
        id: event.id,
        taskId: event.taskId,
        timestamp: event.timestamp,
        type: event.type,
        message: event.message.replace(SENSITIVE_VALUE_PATTERN, "[REDACTED]"),
        ...(sanitizedMetadata !== undefined ? { metadata: sanitizedMetadata } : {}),
      };
    });
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const taskEventLog = new TaskEventLog();
