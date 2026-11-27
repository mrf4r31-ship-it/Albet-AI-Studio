import { bindStudioPersistence, rehydrateStudioState, type StorageLike } from "../../agents/studio-persistence.ts";
import { TaskEventLog } from "../../agents/task-event-log.ts";
import { TaskOrchestrator, deterministicCoreWorkerAdapter } from "../../agents/task-orchestrator.ts";
import { TaskStore } from "../../agents/task-store.ts";
import {
  computeProductionHistoryStats,
  deriveProjectRecords,
  formatDurationDetailed,
  formatElapsedDuration,
  formatStoryboardAsJson,
  formatStoryboardAsMarkdown,
  formatStoryboardAsPlainText,
  formatTimecode,
  rebalanceScenesToTargetDuration,
} from "./office-utils.ts";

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

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function createMemoryStorage(): StorageLike {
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
  };
}

test("Format durasi, timecode, dan elapsed duration konsisten untuk short-form dan YouTube panjang", () => {
  assert(formatDurationDetailed(30) === "30d", "30 detik harus diformat 30d");
  assert(formatDurationDetailed(180) === "3m (180d)", "180 detik harus diformat 3m (180d)");
  assert(formatDurationDetailed(300) === "5m (300d)", "300 detik harus diformat 5m (300d)");
  assert(formatTimecode(0) === "00:00", "0 detik harus 00:00");
  assert(formatTimecode(185) === "03:05", "185 detik harus 03:05");
  assert(formatElapsedDuration(null) === "—", "null elapsed harus tanda —");
  assert(formatElapsedDuration(75_000) === "1m 15d", "75000ms harus 1m 15d");
});

test("rebalanceScenesToTargetDuration menyesuaikan total durasi tepat ke target brief", () => {
  const scenes = [
    { sceneNumber: 1, label: "Hook", durationSeconds: 15, narration: "A", onScreenText: "A", visualCue: "A" },
    { sceneNumber: 2, label: "Bab 1", durationSeconds: 40, narration: "B", onScreenText: "B", visualCue: "B" },
    { sceneNumber: 3, label: "Penutup", durationSeconds: 20, narration: "C", onScreenText: "C", visualCue: "C" },
  ];
  const balanced = rebalanceScenesToTargetDuration(scenes, 180);
  const sum = balanced.reduce((acc, item) => acc + item.durationSeconds, 0);
  assert(sum === 180, `Total durasi setelah rebalance harus tepat 180d, aktual: ${sum}`);
  assert(
    balanced.every((item) => item.durationSeconds >= 1),
    "Setiap scene harus minimal 1 detik",
  );
});

test("deriveProjectRecords, computeProductionHistoryStats, export formatter (.md/.txt/.json), dan rehydration edit storyboard sinkron", async () => {
  const storage = createMemoryStorage();
  const log = new TaskEventLog();
  const store = new TaskStore(log);
  const orchestrator = new TaskOrchestrator(store, deterministicCoreWorkerAdapter);
  const binding = bindStudioPersistence({ store, eventLog: log, orchestrator }, { storage });

  // Proyek 1: selesai (300d / 5m)
  const plan1 = orchestrator.createProductionPlan({
    topic: "Bedah Arsitektur AI Studio 5 Menit",
    durationSeconds: 300,
    tone: "profesional",
    format: "voice",
  });
  const paused1 = await orchestrator.runUntilPauseOrDone(plan1.projectId);
  assert(paused1.kind === "waiting_user", "Proyek 1 harus berhenti di review CEO");

  // Edit scene 1 sebelum approve
  const draft1 = orchestrator.getProjectArtifacts(plan1.projectId)!.script!;
  orchestrator.updateProjectScriptScenes(
    plan1.projectId,
    draft1.scenes.map((scene, idx) =>
      idx === 0 ? { ...scene, onScreenText: "HOOK 5 MENIT TERBARU" } : scene,
    ),
  );

  orchestrator.approveTask(paused1.task.id, undefined, { stepDelayMs: 600 });
  orchestrator.stopAutoRunner(plan1.projectId);
  await orchestrator.runUntilPauseOrDone(plan1.projectId);

  // Proyek 2: berhenti di waiting_user (180d / 3m)
  const plan2 = orchestrator.createProductionPlan({
    topic: "Strategi Konten 3 Menit",
    durationSeconds: 180,
    tone: "edukatif",
    format: "text",
  });
  await orchestrator.runUntilPauseOrDone(plan2.projectId);

  const records = deriveProjectRecords(
    store.getAllTasks(),
    orchestrator.getProjectsSnapshot(),
  );
  assert(records.length === 2, "Harus ada 2 proyek di records");

  const stats = computeProductionHistoryStats(records);
  assert(stats.totalProjects === 2, "Total proyek harus 2");
  assert(stats.completedProjects === 1, "Total video selesai harus 1");
  assert(stats.waitingProjects === 1, "Total menunggu review harus 1");
  assert(stats.demoProjectCount === 2 && stats.demoRatioPercent === 100, "Rasio DEMO harus 100%");
  assert(stats.averageCompletionMs !== null, "Rata-rata waktu selesai harus terhitung untuk proyek selesai");

  const completedRecord = records.find((r) => r.projectId === plan1.projectId)!;
  const completedScript = completedRecord.context!.artifacts.script!;

  const md = formatStoryboardAsMarkdown(completedRecord, completedScript);
  assert(md.includes("# Bedah Arsitektur AI Studio 5 Menit"), "Markdown harus memuat judul topik");
  assert(md.includes("HOOK 5 MENIT TERBARU"), "Markdown harus memuat hasil suntingan Editor");
  assert(md.includes("Scene 12:"), "Markdown 5m harus memuat 12 scene");

  const txt = formatStoryboardAsPlainText(completedRecord, completedScript);
  assert(txt.includes("STORYBOARD PER SCENE (12 SCENE)"), "TXT harus memuat header 12 scene");

  const jsonRaw = formatStoryboardAsJson(completedRecord, completedScript);
  const parsedJson = JSON.parse(jsonRaw) as { projectId: string; script: { scenes: unknown[] } };
  assert(parsedJson.projectId === plan1.projectId, "JSON ekspor harus memuat projectId");
  assert(parsedJson.script.scenes.length === 12, "JSON ekspor 5m harus memuat 12 scene");

  binding.unsubscribe();
  orchestrator.dispose();

  // Rehydrate di instance baru untuk memastikan hasil edit 300d/180d tersimpan di localStorage.
  const log2 = new TaskEventLog();
  const store2 = new TaskStore(log2);
  const orchestrator2 = new TaskOrchestrator(store2);
  const rehydration = rehydrateStudioState(
    { store: store2, eventLog: log2, orchestrator: orchestrator2 },
    { storage },
  );
  assert(rehydration.restored && rehydration.projectCount === 2, "Rehydration harus memulihkan kedua proyek panjang");
  assert(
    orchestrator2.getProjectArtifacts(plan1.projectId)?.script?.scenes[0]?.onScreenText ===
      "HOOK 5 MENIT TERBARU",
    "Suntingan Editor harus bertahan setelah reload/rehydration localStorage",
  );
  orchestrator2.dispose();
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

  console.log(`\nRingkasan verifikasi office utils: ${passed} lulus, ${failed} gagal.`);
  if (failed > 0) {
    throw new Error(`${failed} pengujian gagal.`);
  }
}

await runAll();
