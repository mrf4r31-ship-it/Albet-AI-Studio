export type TaskStatus =
  | "queued"
  | "ready"
  | "running"
  | "waiting_user"
  | "blocked"
  | "failed"
  | "cancelled"
  | "completed";

export type EmployeeRole =
  | "manager"
  | "researcher"
  | "scriptwriter"
  | "animator"
  | "creative_director"
  | "visual_designer"
  | "voice_artist"
  | "video_editor"
  | "thumbnail_designer"
  | "quality_control"
  | "social_publisher";

export const EMPLOYEE_ROLES: readonly EmployeeRole[] = [
  "manager",
  "researcher",
  "scriptwriter",
  "animator",
  "creative_director",
  "visual_designer",
  "voice_artist",
  "video_editor",
  "thumbnail_designer",
  "quality_control",
  "social_publisher",
] as const;

export const TERMINAL_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set<TaskStatus>([
  "completed",
  "cancelled",
]);

export interface TaskProgress {
  completedSteps: number;
  totalSteps: number;
  label: string;
}

export interface TaskError {
  code: string;
  message: string;
  retryable: boolean;
}

export interface WorkTask {
  id: string;
  projectId: string;
  parentTaskId?: string;
  role: EmployeeRole;
  title: string;
  status: TaskStatus;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  dependsOn: string[];
  progress?: TaskProgress;
  currentStep?: string;
  outputRefs: string[];
  error?: TaskError;
  attempt: number;
}

export type TaskEventType =
  | "status"
  | "progress"
  | "output"
  | "warning"
  | "error"
  | "approval";

export interface TaskEvent {
  id: string;
  taskId: string;
  timestamp: string;
  type: TaskEventType;
  message: string;
  metadata?: Record<string, unknown>;
}

export interface CreateTaskInput {
  id?: string;
  projectId: string;
  parentTaskId?: string;
  role: EmployeeRole;
  title: string;
  status?: "queued" | "ready";
  dependsOn?: string[];
  currentStep?: string;
  outputRefs?: string[];
  createdAt?: string;
}

export type RoleAggregateStatus =
  | "running"
  | "waiting_user"
  | "blocked"
  | "failed"
  | "queued"
  | "completed"
  | "idle";

export interface RoleStatusSummary {
  role: EmployeeRole;
  status: RoleAggregateStatus;
  activeTaskId?: string;
  activeTaskTitle?: string;
  counts: Record<TaskStatus, number>;
  totalTasks: number;
}
