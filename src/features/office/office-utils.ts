import type { EmployeeRole, TaskStatus, WorkTask } from "../../agents/agent-types.ts";
import { sanitizeForStorage } from "../../agents/studio-persistence.ts";
import {
  formatDurationShort,
  type BriefFormat,
  type BriefTone,
  type PersistedProjectContext,
} from "../../agents/task-orchestrator.ts";
import type { ScriptDraftArtifact, ScriptScene } from "../../agents/workers/scriptwriter.worker.ts";

export type ProjectAggregateStatus =
  | "running"
  | "waiting_user"
  | "completed"
  | "failed"
  | "cancelled";

export interface DerivedProjectRecord {
  projectId: string;
  topic: string;
  durationSeconds: number;
  tone?: BriefTone;
  format?: BriefFormat;
  mode: "AI" | "DEMO";
  modelUsed?: string;
  status: ProjectAggregateStatus;
  tasks: readonly WorkTask[];
  completedTaskCount: number;
  totalTaskCount: number;
  progressPercent: number;
  createdAt?: string;
  startedAt?: string;
  finishedAt?: string;
  elapsedMs?: number;
  focusTask?: WorkTask;
  waitingTask?: WorkTask;
  failedTask?: WorkTask;
  context?: PersistedProjectContext;
}

export interface ProductionHistoryStats {
  totalProjects: number;
  completedProjects: number;
  activeProjects: number;
  waitingProjects: number;
  failedProjects: number;
  cancelledProjects: number;
  averageCompletionMs: number | null;
  aiProjectCount: number;
  demoProjectCount: number;
  aiRatioPercent: number;
  demoRatioPercent: number;
}

export const OFFICE_ROLE_LABELS: Record<EmployeeRole, string> = {
  manager: "Manager Produksi",
  researcher: "Peneliti",
  scriptwriter: "Penulis Naskah",
  animator: "Animator AI",
  creative_director: "Creative Director",
  visual_designer: "Desainer Visual",
  voice_artist: "Pengisi Suara",
  video_editor: "Editor Video",
  thumbnail_designer: "Desainer Thumbnail",
  quality_control: "Quality Control",
  social_publisher: "Social Publisher",
};

export const TONE_LABELS_MAP: Record<BriefTone, string> = {
  edukatif: "Edukatif",
  santai: "Santai",
  profesional: "Profesional",
  energik: "Energik",
  storytelling: "Storytelling",
};

export const FORMAT_LABELS_MAP: Record<BriefFormat, string> = {
  voice: "Voice (Narasi Suara)",
  text: "Text (Teks Layar)",
};

export function formatDurationBadge(seconds: number): string {
  if (seconds >= 180 && seconds % 60 === 0) {
    return `${seconds / 60}m`;
  }
  return formatDurationShort(seconds);
}

export function formatDurationDetailed(seconds: number): string {
  if (seconds >= 60) {
    const mins = Math.floor(seconds / 60);
    const rem = seconds % 60;
    if (rem === 0) {
      return `${mins}m (${seconds}d)`;
    }
    return `${mins}m ${rem}d`;
  }
  return `${seconds}d`;
}

export function formatTimecode(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatElapsedDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) {
    return "—";
  }
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 1) {
    return "< 1d";
  }
  if (totalSeconds < 60) {
    return `${totalSeconds}d`;
  }
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins < 60) {
    return secs > 0 ? `${mins}m ${secs}d` : `${mins}m`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}j ${remMins}m` : `${hours}j`;
}

export function formatTimestampShort(isoString?: string): string {
  if (!isoString) {
    return "—";
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function computeSceneRanges(
  scenes: readonly ScriptScene[],
): readonly { sceneNumber: number; startSecond: number; endSecond: number }[] {
  let cursor = 0;
  return scenes.map((scene) => {
    const startSecond = cursor;
    const endSecond = startSecond + Math.max(1, Math.round(scene.durationSeconds));
    cursor = endSecond;
    return {
      sceneNumber: scene.sceneNumber,
      startSecond,
      endSecond,
    };
  });
}

export function rebalanceScenesToTargetDuration(
  scenes: readonly ScriptScene[],
  targetDurationSeconds: number,
): ScriptScene[] {
  if (scenes.length === 0) {
    return [];
  }
  const normalized = scenes.map((scene, index) => ({
    ...scene,
    sceneNumber: index + 1,
    durationSeconds: Math.max(1, Math.round(scene.durationSeconds)),
  }));

  let currentTotal = normalized.reduce((sum, item) => sum + item.durationSeconds, 0);
  if (currentTotal === targetDurationSeconds) {
    return normalized;
  }

  if (currentTotal > 0) {
    const scale = targetDurationSeconds / currentTotal;
    for (const scene of normalized) {
      scene.durationSeconds = Math.max(1, Math.round(scene.durationSeconds * scale));
    }
    currentTotal = normalized.reduce((sum, item) => sum + item.durationSeconds, 0);
  }

  let diff = targetDurationSeconds - currentTotal;
  if (diff > 0) {
    const targetIdx = normalized.length > 1 ? normalized.length - 2 : 0;
    normalized[targetIdx].durationSeconds += diff;
  } else if (diff < 0) {
    while (diff < 0) {
      let longestIdx = -1;
      let longestVal = 1;
      for (let i = 0; i < normalized.length; i += 1) {
        if (normalized[i].durationSeconds > longestVal) {
          longestVal = normalized[i].durationSeconds;
          longestIdx = i;
        }
      }
      if (longestIdx === -1) {
        break;
      }
      normalized[longestIdx].durationSeconds -= 1;
      diff += 1;
    }
  }

  return normalized;
}

function resolveProjectAggregateStatus(
  tasks: readonly WorkTask[],
): ProjectAggregateStatus {
  if (tasks.length === 0) {
    return "running";
  }
  if (tasks.some((task) => task.status === "waiting_user")) {
    return "waiting_user";
  }
  if (tasks.some((task) => task.status === "failed" || task.status === "blocked")) {
    return "failed";
  }
  if (
    tasks.some(
      (task) =>
        task.status === "running" ||
        task.status === "ready" ||
        task.status === "queued",
    )
  ) {
    return "running";
  }
  if (tasks.every((task) => task.status === "completed")) {
    return "completed";
  }
  return "cancelled";
}

function pickProjectFocusTask(tasks: readonly WorkTask[]): WorkTask | undefined {
  const priority: readonly TaskStatus[] = [
    "waiting_user",
    "failed",
    "blocked",
    "running",
    "ready",
    "queued",
  ];
  for (const status of priority) {
    const found = tasks.find((task) => task.status === status);
    if (found) {
      return found;
    }
  }
  return tasks[tasks.length - 1];
}

export function deriveProjectRecords(
  tasks: readonly WorkTask[],
  projects: readonly PersistedProjectContext[],
): DerivedProjectRecord[] {
  const tasksByProject = new Map<string, WorkTask[]>();
  for (const task of tasks) {
    const list = tasksByProject.get(task.projectId);
    if (list) {
      list.push(task);
    } else {
      tasksByProject.set(task.projectId, [task]);
    }
  }

  const contextByProject = new Map<string, PersistedProjectContext>();
  for (const ctx of projects) {
    contextByProject.set(ctx.projectId, ctx);
  }

  const projectIds = new Set<string>([
    ...contextByProject.keys(),
    ...tasksByProject.keys(),
  ]);

  const records: DerivedProjectRecord[] = [];

  for (const projectId of projectIds) {
    const projectTasks = tasksByProject.get(projectId) ?? [];
    const context = contextByProject.get(projectId);
    const script = context?.artifacts.script;

    const totalTaskCount = projectTasks.length;
    const completedTaskCount = projectTasks.filter(
      (task) => task.status === "completed",
    ).length;
    const progressPercent =
      totalTaskCount > 0
        ? Math.round((completedTaskCount / totalTaskCount) * 100)
        : 0;

    const status = resolveProjectAggregateStatus(projectTasks);
    const waitingTask = projectTasks.find((task) => task.status === "waiting_user");
    const failedTask = projectTasks.find(
      (task) => task.status === "failed" || task.status === "blocked",
    );
    const focusTask = pickProjectFocusTask(projectTasks);

    const createdTimestamps = projectTasks
      .map((t) => Date.parse(t.createdAt))
      .filter((ts) => Number.isFinite(ts));
    const startedTimestamps = projectTasks
      .map((t) => (t.startedAt ? Date.parse(t.startedAt) : Number.NaN))
      .filter((ts) => Number.isFinite(ts));
    const finishedTimestamps = projectTasks
      .map((t) => (t.finishedAt ? Date.parse(t.finishedAt) : Number.NaN))
      .filter((ts) => Number.isFinite(ts));

    const earliestCreatedMs =
      createdTimestamps.length > 0 ? Math.min(...createdTimestamps) : undefined;
    const earliestStartedMs =
      startedTimestamps.length > 0 ? Math.min(...startedTimestamps) : undefined;
    const latestFinishedMs =
      status === "completed" && finishedTimestamps.length > 0
        ? Math.max(...finishedTimestamps)
        : undefined;

    const startReferenceMs = earliestStartedMs ?? earliestCreatedMs;
    const elapsedMs =
      startReferenceMs !== undefined && latestFinishedMs !== undefined
        ? Math.max(0, latestFinishedMs - startReferenceMs)
        : undefined;

    const fallbackTopic =
      projectTasks
        .find((task) => task.role === "manager")
        ?.title.replace(/^Pemetaan Brief:\s*/i, "") ?? projectId;

    const mode: "AI" | "DEMO" = script?.mode === "AI" ? "AI" : "DEMO";
    const modelUsed = script?.modelUsed ?? script?.model;

    records.push({
      projectId,
      topic: context?.brief.topic ?? script?.topic ?? fallbackTopic,
      durationSeconds:
        context?.brief.durationSeconds ?? script?.totalDurationSeconds ?? 0,
      tone: context?.brief.tone ?? script?.tone,
      format: context?.brief.format ?? script?.format,
      mode,
      ...(modelUsed ? { modelUsed } : {}),
      status,
      tasks: projectTasks,
      completedTaskCount,
      totalTaskCount,
      progressPercent,
      ...(earliestCreatedMs !== undefined
        ? { createdAt: new Date(earliestCreatedMs).toISOString() }
        : {}),
      ...(earliestStartedMs !== undefined
        ? { startedAt: new Date(earliestStartedMs).toISOString() }
        : {}),
      ...(latestFinishedMs !== undefined
        ? { finishedAt: new Date(latestFinishedMs).toISOString() }
        : {}),
      ...(elapsedMs !== undefined ? { elapsedMs } : {}),
      ...(focusTask ? { focusTask } : {}),
      ...(waitingTask ? { waitingTask } : {}),
      ...(failedTask ? { failedTask } : {}),
      ...(context ? { context } : {}),
    });
  }

  // Urutkan terbaru lebih dulu.
  records.sort((a, b) => {
    const aMs = a.createdAt ? Date.parse(a.createdAt) : 0;
    const bMs = b.createdAt ? Date.parse(b.createdAt) : 0;
    if (bMs !== aMs) {
      return bMs - aMs;
    }
    return b.projectId.localeCompare(a.projectId);
  });

  return records;
}

export function computeProductionHistoryStats(
  records: readonly DerivedProjectRecord[],
): ProductionHistoryStats {
  const totalProjects = records.length;
  let completedProjects = 0;
  let activeProjects = 0;
  let waitingProjects = 0;
  let failedProjects = 0;
  let cancelledProjects = 0;
  let aiProjectCount = 0;
  let demoProjectCount = 0;
  let totalElapsedMs = 0;
  let elapsedSamples = 0;

  for (const record of records) {
    switch (record.status) {
      case "completed":
        completedProjects += 1;
        if (record.elapsedMs !== undefined) {
          totalElapsedMs += record.elapsedMs;
          elapsedSamples += 1;
        }
        break;
      case "running":
        activeProjects += 1;
        break;
      case "waiting_user":
        waitingProjects += 1;
        break;
      case "failed":
        failedProjects += 1;
        break;
      case "cancelled":
        cancelledProjects += 1;
        break;
    }

    if (record.mode === "AI") {
      aiProjectCount += 1;
    } else {
      demoProjectCount += 1;
    }
  }

  const averageCompletionMs =
    elapsedSamples > 0 ? Math.round(totalElapsedMs / elapsedSamples) : null;

  const aiRatioPercent =
    totalProjects > 0 ? Math.round((aiProjectCount / totalProjects) * 100) : 0;
  const demoRatioPercent =
    totalProjects > 0 ? 100 - aiRatioPercent : 0;

  return {
    totalProjects,
    completedProjects,
    activeProjects,
    waitingProjects,
    failedProjects,
    cancelledProjects,
    averageCompletionMs,
    aiProjectCount,
    demoProjectCount,
    aiRatioPercent,
    demoRatioPercent,
  };
}

export function buildExportSlug(topic: string, projectId: string): string {
  const slug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${slug || "naskah"}-${projectId}`;
}

export function formatStoryboardAsMarkdown(
  record: DerivedProjectRecord,
  script: ScriptDraftArtifact,
): string {
  const ranges = computeSceneRanges(script.scenes);
  const modelInfo = script.modelUsed ?? script.model;
  const lines: string[] = [
    `# ${script.topic}`,
    "",
    `- **Proyek:** \`${record.projectId}\``,
    `- **Mode:** ${script.mode}${modelInfo ? ` (${modelInfo})` : ""}`,
    `- **Target Durasi Brief:** ${formatDurationDetailed(script.durationSeconds)}`,
    `- **Total Durasi Storyboard:** ${formatDurationDetailed(script.totalDurationSeconds)}`,
    `- **Gaya Bahasa:** ${TONE_LABELS_MAP[script.tone]}`,
    `- **Format Produksi:** ${FORMAT_LABELS_MAP[script.format]}`,
    `- **Status Naskah:** ${script.approved ? "Disetujui CEO" : "Draf / Menunggu Review"}`,
    "",
    "## 3 Alternatif Hook",
    "",
  ];

  script.hooks.forEach((hook, index) => {
    const isSelected = hook.id === script.selectedHookId;
    lines.push(
      `${index + 1}. **${hook.angle}** (${hook.estimatedSeconds}d)${isSelected ? " — _Terpilih_" : ""}`,
    );
    lines.push(`   > ${hook.text}`);
    lines.push("");
  });

  lines.push("## Storyboard & Naskah Per Scene", "");

  script.scenes.forEach((scene, index) => {
    const range = ranges[index];
    const timeLabel = range
      ? `${formatTimecode(range.startSecond)} – ${formatTimecode(range.endSecond)}`
      : `${scene.durationSeconds}d`;

    lines.push(
      `### Scene ${scene.sceneNumber}: ${scene.label} (${timeLabel} · ${scene.durationSeconds}d)`,
    );
    lines.push("");
    lines.push(`- **Narasi:** ${scene.narration}`);
    lines.push(`- **Teks Layar:** ${scene.onScreenText}`);
    lines.push(`- **Arahan Visual:** ${scene.visualCue}`);
    lines.push("");
  });

  const qcReport = record.context?.artifacts.qcReport;
  if (qcReport) {
    lines.push("## Ringkasan Quality Control", "");
    lines.push(`- **Hasil QC:** ${qcReport.passed ? "LULUS" : "GAGAL"}`);
    for (const check of qcReport.checks) {
      lines.push(`- [${check.passed ? "x" : " "}] **${check.label}:** ${check.detail}`);
    }
    lines.push("");
  }

  return lines.join("\n").trimEnd() + "\n";
}

export function formatStoryboardAsPlainText(
  record: DerivedProjectRecord,
  script: ScriptDraftArtifact,
): string {
  const ranges = computeSceneRanges(script.scenes);
  const modelInfo = script.modelUsed ?? script.model;
  const lines: string[] = [
    `ALBET AI STUDIO — NASKAH & STORYBOARD`,
    `==================================================`,
    `Topik        : ${script.topic}`,
    `Proyek ID    : ${record.projectId}`,
    `Mode         : ${script.mode}${modelInfo ? ` (${modelInfo})` : ""}`,
    `Durasi       : ${formatDurationDetailed(script.totalDurationSeconds)} (Target: ${formatDurationDetailed(script.durationSeconds)})`,
    `Gaya Bahasa  : ${TONE_LABELS_MAP[script.tone]}`,
    `Format       : ${FORMAT_LABELS_MAP[script.format]}`,
    ``,
    `3 ALTERNATIF HOOK`,
    `--------------------------------------------------`,
  ];

  script.hooks.forEach((hook, index) => {
    const marker = hook.id === script.selectedHookId ? " [TERPILIH]" : "";
    lines.push(`${index + 1}. [${hook.angle} | ${hook.estimatedSeconds}d]${marker}`);
    lines.push(`   ${hook.text}`);
  });

  lines.push(
    ``,
    `STORYBOARD PER SCENE (${script.scenes.length} SCENE)`,
    `--------------------------------------------------`,
  );

  script.scenes.forEach((scene, index) => {
    const range = ranges[index];
    const timeLabel = range
      ? `${formatTimecode(range.startSecond)} - ${formatTimecode(range.endSecond)}`
      : `${scene.durationSeconds}d`;

    lines.push(
      `[Scene ${scene.sceneNumber}] ${scene.label} (${timeLabel} | ${scene.durationSeconds}d)`,
    );
    lines.push(`Narasi       : ${scene.narration}`);
    lines.push(`Teks Layar   : ${scene.onScreenText}`);
    lines.push(`Arahan Visual: ${scene.visualCue}`);
    lines.push(``);
  });

  return lines.join("\n").trimEnd() + "\n";
}

export function formatStoryboardAsJson(
  record: DerivedProjectRecord,
  script: ScriptDraftArtifact,
): string {
  const payload = sanitizeForStorage({
    studio: "Albet AI Studio",
    exportedAt: new Date().toISOString(),
    projectId: record.projectId,
    status: record.status,
    brief: record.context?.brief ?? {
      topic: script.topic,
      durationSeconds: script.durationSeconds,
      tone: script.tone,
      format: script.format,
    },
    script,
    animationPlan: record.context?.artifacts.animationPlan ?? null,
    timeline: record.context?.artifacts.timeline ?? null,
    qcReport: record.context?.artifacts.qcReport ?? null,
    outputRefs: record.tasks.flatMap((task) => task.outputRefs),
  });

  return JSON.stringify(payload, null, 2) + "\n";
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    return;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
