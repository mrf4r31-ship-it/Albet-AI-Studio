import {
  STUDIO_STORAGE_KEY,
  bindStudioPersistence,
  loadStudioSnapshot,
  rehydrateStudioState,
  resetStudioState,
  saveStudioSnapshot,
  type StorageLike,
} from "./studio-persistence.ts";
import { TaskEventLog } from "./task-event-log.ts";
import { TaskOrchestrator } from "./task-orchestrator.ts";
import { canTransition } from "./task-state-machine.ts";
import { TaskStore } from "./task-store.ts";

let passed = 0;
let failed = 0;

interface RegisteredTest {
  name: string;
  fn: () => void | Promise<void>;
}

const tests: RegisteredTest[] = [];

function test(name: string, fn: () => void | Promise<void>): void {
  tests.push({ name, fn });
}

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

function createMemoryStorage(): StorageLike & { dump(): Record<string, string> } {
  const data = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      data.set(key, value);
    },
    removeItem(key: string): void {
      data.delete(key);
    },
    dump(): Record<string, string> {
      return Object.fromEntries(data.entries());
    },
  };
}

test("Auto-save & rehydration memulihkan tasks, event log, dan ProjectArtifacts", async () => {
  const storage = createMemoryStorage();
  const log1 = new TaskEventLog();
  const store1 = new TaskStore(log1);
  const orchestrator1 = new TaskOrchestrator(store1);

  const binding1 = bindStudioPersistence(
    { store: store1, eventLog: log1, orchestrator: orchestrator1 },
    { storage },
  );
  assert(!binding1.rehydration.restored, "Storage kosong seharusnya tidak memulihkan apa pun");

  const plan = orchestrator1.createProductionPlan({
    topic: "Tips Editing Video Cepat",
    durationSeconds: 30,
    tone: "edukatif",
    format: "voice",
  });
  await orchestrator1.runUntilPauseOrDone(plan.projectId);

  const waitingScriptTask = store1
    .getTasksByProject(plan.projectId)
    .find((task) => task.role === "scriptwriter");
  assert(
    waitingScriptTask?.status === "waiting_user",
    "Scriptwriter seharusnya berhenti di waiting_user sebelum reload",
  );

  binding1.unsubscribe();
  orchestrator1.dispose();

  // Simulasi reload browser dengan instance store & orchestrator baru.
  const log2 = new TaskEventLog();
  const store2 = new TaskStore(log2);
  const orchestrator2 = new TaskOrchestrator(store2);

  const rehydration = rehydrateStudioState(
    { store: store2, eventLog: log2, orchestrator: orchestrator2 },
    { storage },
  );

  assert(rehydration.restored, "Rehydration harus berhasil dari storage");
  assert(rehydration.taskCount === 4, `Seharusnya ada 4 task, aktual: ${rehydration.taskCount}`);
  assert(rehydration.projectCount === 1, "Seharusnya ada 1 proyek tersimpan");
  assert(
    rehydration.eventCount === log1.getSnapshot().length,
    "Jumlah event log setelah reload harus sama",
  );

  const restoredArtifacts = orchestrator2.getProjectArtifacts(plan.projectId);
  assert(Boolean(restoredArtifacts?.plan), "Artefak plan harus dipulihkan");
  assert(Boolean(restoredArtifacts?.script), "Artefak script harus dipulihkan");
  assert(
    orchestrator2.getProjectBrief(plan.projectId)?.topic === "Tips Editing Video Cepat",
    "Brief proyek harus dipulihkan",
  );

  // Pastikan pipeline tetap bisa dilanjutkan setelah reload (approve -> selesai).
  orchestrator2.approveTask(waitingScriptTask!.id, "Lanjut produksi", { stepDelayMs: 600 });
  orchestrator2.stopAutoRunner(plan.projectId);
  await orchestrator2.runUntilPauseOrDone(plan.projectId);
  const finalArtifacts = orchestrator2.getProjectArtifacts(plan.projectId);
  assert(Boolean(finalArtifacts?.timeline), "Artefak timeline harus terbentuk setelah reload");
  assert(Boolean(finalArtifacts?.qcReport), "Artefak qcReport harus terbentuk setelah reload");
  orchestrator2.dispose();
});

test("Sanitasi menghapus rahasia/API key sebelum tersimpan & fallback aman saat JSON korup", () => {
  const storage = createMemoryStorage();
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const orchestrator = new TaskOrchestrator(store);

  const task = store.createTask({
    id: "t-secret",
    projectId: "proj-secret",
    role: "researcher",
    title: "Cek sk-supersecretkey123456 dan AIzaSyTestKey12345678",
  });
  store.transitionTask(task.id, "ready", {
    message: "Header Bearer rahasiaToken999 tidak boleh tersimpan",
    metadata: {
      apiKey: "sk-999999999999",
      nested: { accessToken: "tok-rahasia" },
      safe: "tetap-ada",
    },
  });

  const saved = saveStudioSnapshot(
    { store, eventLog: log, orchestrator },
    { storage },
  );
  assert(saved, "saveStudioSnapshot harus mengembalikan true");

  const raw = storage.getItem(STUDIO_STORAGE_KEY) ?? "";
  assert(!raw.includes("sk-supersecretkey123456"), "API key OpenAI tidak boleh ada di storage");
  assert(!raw.includes("AIzaSyTestKey12345678"), "API key Google tidak boleh ada di storage");
  assert(!raw.includes("rahasiaToken999"), "Bearer token tidak boleh ada di storage");
  assert(!raw.includes("tok-rahasia"), "Nested accessToken tidak boleh ada di storage");
  assert(raw.includes("tetap-ada"), "Field aman harus tetap tersimpan");

  // Uji fallback aman untuk data korup.
  storage.setItem(STUDIO_STORAGE_KEY, "{json-rusak-tidak-valid");
  assert(
    loadStudioSnapshot({ storage }) === null,
    "JSON korup harus fallback aman ke null",
  );

  storage.setItem(
    STUDIO_STORAGE_KEY,
    JSON.stringify({ version: 99, savedAt: "2026-01-01", tasks: [], events: [], projects: [] }),
  );
  assert(
    loadStudioSnapshot({ storage }) === null,
    "Versi snapshot tidak dikenali harus fallback aman ke null",
  );
});

test("Task tertinggal pada status running saat reload dipulihkan aman ke failed (retryable: true)", async () => {
  const storage = createMemoryStorage();
  const log1 = new TaskEventLog();
  const store1 = new TaskStore(log1);
  const orchestrator1 = new TaskOrchestrator(store1);

  const plan = orchestrator1.createProductionPlan({
    topic: "Pemulihan Reload Aman",
    durationSeconds: 15,
    tone: "santai",
    format: "text",
  });

  // Jalankan 2 langkah: promote manager -> start manager (status menjadi running).
  await orchestrator1.runNextStep(plan.projectId);
  const startedAction = await orchestrator1.runNextStep(plan.projectId);
  if (startedAction.kind !== "started") {
    throw new Error("Langkah kedua harus membuat manager running");
  }

  const runningTaskId = startedAction.task.id;
  saveStudioSnapshot({ store: store1, eventLog: log1, orchestrator: orchestrator1 }, { storage });

  // Simulasi browser ditutup mendadak lalu dibuka kembali.
  const log2 = new TaskEventLog();
  const store2 = new TaskStore(log2);
  const orchestrator2 = new TaskOrchestrator(store2);

  const result = rehydrateStudioState(
    { store: store2, eventLog: log2, orchestrator: orchestrator2 },
    { storage },
  );

  assert(
    result.recoveredRunningTaskIds.length === 1 &&
      result.recoveredRunningTaskIds[0] === runningTaskId,
    "Task running harus terdeteksi dan dipulihkan",
  );

  const recovered = store2.getTask(runningTaskId);
  assert(recovered?.status === "failed", "Task running saat reload harus dipulihkan ke failed");
  assert(
    recovered?.error?.code === "INTERRUPTED_BY_RELOAD" &&
      recovered?.error?.retryable === true,
    "Error pemulihan harus bertanda INTERRUPTED_BY_RELOAD dan retryable: true",
  );
  assert(
    canTransition(recovered!, "ready"),
    "Task hasil pemulihan harus valid untuk transisi failed -> ready",
  );

  // Pastikan CEO dapat menjalankan retry dan pipeline berjalan normal sampai waiting_user.
  orchestrator2.retryTask(runningTaskId, { stepDelayMs: 600 });
  orchestrator2.stopAutoRunner(plan.projectId);
  await orchestrator2.runUntilPauseOrDone(plan.projectId);
  const afterRetryManager = store2.getTask(runningTaskId);
  assert(
    afterRetryManager?.status === "completed",
    "Manager seharusnya selesai setelah di-retry",
  );
  orchestrator2.dispose();
});

test("resetStudioState menghapus storage dan mereset seluruh store tanpa menulis ulang data", async () => {
  const storage = createMemoryStorage();
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const orchestrator = new TaskOrchestrator(store);

  const binding = bindStudioPersistence(
    { store, eventLog: log, orchestrator },
    { storage },
  );

  const plan = orchestrator.createProductionPlan({
    topic: "Uji Reset Studio",
    durationSeconds: 45,
    tone: "profesional",
    format: "voice",
  });
  await orchestrator.runNextStep(plan.projectId);

  assert(storage.getItem(STUDIO_STORAGE_KEY) !== null, "Snapshot harus tersimpan sebelum reset");
  assert(store.getAllTasks().length === 4, "Harus ada 4 task sebelum reset");
  assert(log.getSnapshot().length > 0, "Harus ada event log sebelum reset");
  assert(orchestrator.getProjectsSnapshot().length === 1, "Harus ada 1 proyek sebelum reset");

  resetStudioState({ store, eventLog: log, orchestrator }, { storage });

  assert(storage.getItem(STUDIO_STORAGE_KEY) === null, "Storage harus kosong setelah reset");
  assert(store.getAllTasks().length === 0, "TaskStore harus kosong setelah reset");
  assert(log.getSnapshot().length === 0, "TaskEventLog harus kosong setelah reset");
  assert(orchestrator.getProjectsSnapshot().length === 0, "TaskOrchestrator harus kosong setelah reset");

  binding.unsubscribe();
});

async function runAll(): Promise<void> {
  for (const item of tests) {
    try {
      await item.fn();
      passed += 1;
      console.log(`PASS: ${item.name}`);
    } catch (error) {
      failed += 1;
      console.error(`FAIL: ${item.name}`);
      console.error(" ", error instanceof Error ? error.message : error);
    }
  }

  console.log(`\nRingkasan verifikasi persistensi: ${passed} lulus, ${failed} gagal.`);
  if (failed > 0) {
    throw new Error(`${failed} pengujian persistensi gagal.`);
  }
}

await runAll();
