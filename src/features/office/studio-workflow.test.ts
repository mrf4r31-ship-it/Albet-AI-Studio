import type { WorkTask } from "../../agents/agent-types.ts";
import type { PersistedProjectContext } from "../../agents/task-orchestrator.ts";
import type { SessionVideoAsset } from "./session-video-store.ts";
import { deriveStudioWorkflowSteps } from "./studio-workflow.ts";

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

function makeTask(
  partial: Partial<WorkTask> & Pick<WorkTask, "id" | "role" | "status">,
): WorkTask {
  return {
    projectId: "proj-test-1",
    title: `Tugas ${partial.role}`,
    createdAt: "2026-12-02T00:00:00.000Z",
    dependsOn: [],
    outputRefs: [],
    attempt: 1,
    ...partial,
  };
}

function makeProjectContext(approved = false): PersistedProjectContext {
  return {
    projectId: "proj-test-1",
    approvedTaskIds: approved ? ["t2"] : [],
    brief: {
      topic: "Cara Fokus 45 Menit Tanpa Distraksi",
      durationSeconds: 30,
      tone: "edukatif",
      format: "voice",
    },
    artifacts: {
      script: {
        projectId: "proj-test-1",
        topic: "Cara Fokus 45 Menit Tanpa Distraksi",
        durationSeconds: 30,
        tone: "edukatif",
        format: "voice",
        mode: "DEMO",
        approved,
        selectedHookId: "hook-1",
        hooks: [
          {
            id: "hook-1",
            angle: "Kontras",
            text: "Satu notifikasi bisa merampas 23 menit fokus Anda.",
            estimatedSeconds: 3,
          },
        ],
        scenes: [
          {
            sceneNumber: 1,
            label: "Hook",
            durationSeconds: 10,
            narration: "Satu notifikasi bisa merampas 23 menit fokus Anda.",
            onScreenText: "23 Menit Fokus Hilang",
            visualCue: "person phone desk",
          },
          {
            sceneNumber: 2,
            label: "Solusi",
            durationSeconds: 20,
            narration: "Aktifkan mode fokus selama 45 menit penuh.",
            onScreenText: "Mode Fokus 45 Menit",
            visualCue: "timer study workspace",
          },
        ],
        totalDurationSeconds: 30,
        outputRef: "script://proj-test-1",
      },
    },
  };
}

test("deriveStudioWorkflowSteps menandai langkah 1 aktif saat studio kosong", () => {
  const steps = deriveStudioWorkflowSteps({
    activeProject: undefined,
    projectTasks: [],
    sessionVideos: [],
    hasAiConfigured: false,
  });
  assert(steps.length === 4, "Harus mengembalikan 4 langkah alur kerja");
  assert(steps[0].state === "active", "Langkah 1 harus aktif");
  assert(steps[1].state === "pending", "Langkah 2 harus pending");
  assert(steps[2].state === "pending", "Langkah 3 harus pending");
  assert(steps[3].state === "pending", "Langkah 4 harus pending");
});

test("deriveStudioWorkflowSteps menandai langkah 2 waiting_user saat menunggu ACC CEO", () => {
  const steps = deriveStudioWorkflowSteps({
    activeProject: makeProjectContext(false),
    projectTasks: [
      makeTask({ id: "t1", role: "manager", status: "completed" }),
      makeTask({ id: "t2", role: "scriptwriter", status: "waiting_user" }),
    ],
    sessionVideos: [],
    hasAiConfigured: true,
  });
  assert(steps[0].state === "done", "Langkah 1 harus selesai");
  assert(steps[1].state === "waiting_user", "Langkah 2 harus waiting_user");
  assert(steps[1].actionLabel === "Tinjau ACC", "Label aksi harus Tinjau ACC");
  assert(steps[2].state === "pending", "Langkah 3 masih pending sebelum ACC");
});

test("deriveStudioWorkflowSteps menandai langkah 3 selesai dan langkah 4 aktif setelah render .webm", () => {
  const video: SessionVideoAsset = {
    id: "vid-1",
    projectId: "proj-test-1",
    topic: "Cara Fokus 45 Menit Tanpa Distraksi",
    fileName: "fokus-45-menit.webm",
    objectUrl: "blob:test-video",
    mimeType: "video/webm",
    sizeBytes: 1_200_000,
    durationSeconds: 30,
    aspectRatio: "9:16",
    sceneCount: 2,
    hasAudioTrack: true,
    createdAt: "2026-12-02T00:05:00.000Z",
  };

  const steps = deriveStudioWorkflowSteps({
    activeProject: makeProjectContext(true),
    projectTasks: [
      makeTask({ id: "t1", role: "manager", status: "completed" }),
      makeTask({ id: "t2", role: "scriptwriter", status: "completed" }),
      makeTask({ id: "t3", role: "quality_control", status: "completed" }),
    ],
    sessionVideos: [video],
    hasAiConfigured: true,
  });

  assert(steps[0].state === "done", "Langkah 1 harus selesai");
  assert(steps[1].state === "done", "Langkah 2 harus selesai");
  assert(steps[2].state === "done", "Langkah 3 harus selesai");
  assert(steps[2].badgeText === "1 video .webm", "Badge langkah 3 harus akurat");
  assert(steps[3].state === "active", "Langkah 4 harus aktif untuk publish");
});

async function run(): Promise<void> {
  for (const t of tests) {
    try {
      await t.fn();
      console.log(`PASS: ${t.name}`);
      passed += 1;
    } catch (error) {
      console.error(`FAIL: ${t.name}`);
      console.error(error);
      failed += 1;
    }
  }
  console.log(
    `\nRingkasan verifikasi studio workflow: ${passed} lulus, ${failed} gagal.`,
  );
  if (failed > 0) {
    throw new Error(`${failed} pengujian gagal.`);
  }
}

await run();
