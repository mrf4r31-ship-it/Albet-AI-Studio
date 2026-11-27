import { TaskEventLog } from "./task-event-log.ts";
import {
  InvalidTransitionError,
  applyTaskTransition,
  canTransition,
} from "./task-state-machine.ts";
import { TaskStore } from "./task-store.ts";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(" ", error instanceof Error ? error.message : error);
  }
}

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

function assertThrowsInvalidTransition(fn: () => void, label: string): void {
  try {
    fn();
  } catch (error) {
    if (error instanceof InvalidTransitionError) {
      return;
    }
    throw new Error(
      `${label}: mengharapkan InvalidTransitionError, tetapi mendapat ${String(error)}`,
    );
  }
  throw new Error(`${label}: transisi ilegal seharusnya melempar InvalidTransitionError.`);
}

test("Alur valid lengkap: queued -> ready -> running -> waiting_user -> ready -> running -> completed", () => {
  const log = new TaskEventLog();
  const store = new TaskStore(log);

  let task = store.createTask({
    id: "t-happy",
    projectId: "proj-1",
    role: "scriptwriter",
    title: "Tulis naskah pembuka",
  });
  assert(task.status === "queued" && task.attempt === 0, "Status awal harus queued dengan attempt 0");

  task = store.transitionTask(task.id, "ready");
  assert(task.status === "ready", "Harus berpindah ke ready");

  task = store.transitionTask(task.id, "running");
  assert(task.status === "running" && task.attempt === 1 && Boolean(task.startedAt), "Harus running dengan attempt 1");

  task = store.transitionTask(task.id, "waiting_user", {
    message: "Menunggu persetujuan CEO untuk naskah",
  });
  assert(task.status === "waiting_user", "Harus berpindah ke waiting_user");

  task = store.transitionTask(task.id, "ready");
  task = store.transitionTask(task.id, "running");
  assert(task.attempt === 2, "Attempt harus bertambah menjadi 2 saat running kedua");

  task = store.addTaskOutput(task.id, "script://proj-1/v1");
  task = store.transitionTask(task.id, "completed");
  assert(task.status === "completed" && Boolean(task.finishedAt), "Harus completed dengan finishedAt");
  assert(task.outputRefs.includes("script://proj-1/v1"), "Output ref harus tersimpan");
  assert(log.getTaskEvents(task.id).length === 8, "Jumlah event log harus sesuai aksi nyata");
});

test("Alur blocked & retryable failed -> ready valid", () => {
  const log = new TaskEventLog();
  const store = new TaskStore(log);

  let task = store.createTask({
    id: "t-retry",
    projectId: "proj-1",
    role: "voice_artist",
    title: "Generate voice over",
    status: "ready",
  });

  task = store.transitionTask(task.id, "blocked", { message: "Menunggu naskah final" });
  task = store.transitionTask(task.id, "ready");
  task = store.transitionTask(task.id, "running");
  task = store.transitionTask(task.id, "failed", {
    error: { code: "PROVIDER_TIMEOUT", message: "Timeout sementara", retryable: true },
  });

  assert(canTransition(task, "ready"), "failed (retryable: true) harus boleh ke ready");
  task = store.transitionTask(task.id, "ready");
  assert(task.status === "ready" && task.error === undefined, "Error lama harus dibersihkan saat retry");
});

test("Tolak failed -> ready jika error.retryable === false", () => {
  const log = new TaskEventLog();
  const store = new TaskStore(log);

  let task = store.createTask({
    id: "t-fatal",
    projectId: "proj-1",
    role: "video_editor",
    title: "Render final",
    status: "ready",
  });

  task = store.transitionTask(task.id, "running");
  task = store.transitionTask(task.id, "failed", {
    error: { code: "INVALID_ASSET", message: "Format file tidak valid", retryable: false },
  });

  assert(!canTransition(task, "ready"), "failed (retryable: false) tidak boleh ke ready");
  assertThrowsInvalidTransition(
    () => applyTaskTransition(task, "ready"),
    "failed(non-retryable) -> ready",
  );
});

test("Tolak semua transisi ilegal (lompat status & keluar dari terminal)", () => {
  const log = new TaskEventLog();
  const store = new TaskStore(log);

  const queued = store.createTask({
    id: "t-illegal",
    projectId: "proj-1",
    role: "researcher",
    title: "Riset topik",
  });

  assertThrowsInvalidTransition(() => applyTaskTransition(queued, "running"), "queued -> running");
  assertThrowsInvalidTransition(() => applyTaskTransition(queued, "completed"), "queued -> completed");

  const ready = store.transitionTask(queued.id, "ready");
  assertThrowsInvalidTransition(() => applyTaskTransition(ready, "completed"), "ready -> completed");

  const running = store.transitionTask(queued.id, "running");
  const waiting = store.transitionTask(running.id, "waiting_user");
  assertThrowsInvalidTransition(() => applyTaskTransition(waiting, "running"), "waiting_user -> running");

  const cancelled = store.transitionTask(waiting.id, "cancelled");
  assertThrowsInvalidTransition(() => applyTaskTransition(cancelled, "ready"), "cancelled -> ready");

  const completedTask = store.createTask({
    id: "t-done",
    projectId: "proj-1",
    role: "quality_control",
    title: "Cek kualitas",
    status: "ready",
  });
  store.transitionTask(completedTask.id, "running");
  const done = store.transitionTask(completedTask.id, "completed");
  assertThrowsInvalidTransition(() => applyTaskTransition(done, "ready"), "completed -> ready");
});

test("TaskEventLog menyensor API key/secret & TaskStore memberi notifikasi subscriber", () => {
  const log = new TaskEventLog();
  const store = new TaskStore(log);

  let notifications = 0;
  const unsubscribe = store.subscribe(() => {
    notifications += 1;
  });

  const task = store.createTask({
    id: "t-sec",
    projectId: "proj-sec",
    role: "visual_designer",
    title: "Buat storyboard",
  });
  store.transitionTask(task.id, "ready", {
    message: "Memakai header Bearer supersecrettoken123",
    metadata: {
      apiKey: "sk-1234567890abcdef",
      nested: { authToken: "secret-value" },
      safeField: "ok",
    },
  });

  unsubscribe();
  assert(notifications === 2, `Seharusnya ada 2 notifikasi subscriber, aktual: ${notifications}`);

  const events = log.getTaskEvents(task.id);
  const lastEvent = events[events.length - 1];
  assert(
    !lastEvent.message.includes("supersecrettoken123"),
    "Bearer token di message harus disensor",
  );
  assert(lastEvent.metadata?.apiKey === "[REDACTED]", "apiKey di metadata harus disensor");
  assert(
    (lastEvent.metadata?.nested as Record<string, unknown>)?.authToken === "[REDACTED]",
    "nested authToken harus disensor",
  );
  assert(lastEvent.metadata?.safeField === "ok", "Field aman tidak boleh ikut disensor");

  const summaries = store.getRoleSummaries();
  const visualSummary = summaries.find((item) => item.role === "visual_designer");
  assert(visualSummary?.status === "queued" && visualSummary.totalTasks === 1, "Ringkasan role harus sinkron");
});

console.log(`\nRingkasan verifikasi: ${passed} lulus, ${failed} gagal.`);
if (failed > 0) {
  throw new Error(`${failed} pengujian gagal.`);
}
