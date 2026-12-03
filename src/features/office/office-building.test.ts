import {
  BUILDING_ROOMS,
  EmployeeCoachingStore,
  buildContextualCoachingReply,
} from "./office-building.ts";
import {
  applyCeoChatToSimulation,
  createInitialOfficeSimulation,
  resolveEmployeeBuildingRoom,
} from "./office-simulation.ts";

let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function runCase(name: string, fn: () => void): void {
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

runCase("Gedung Albet AI Studio memiliki 5 ruangan fungsional lengkap (Kerja, Rapat, Istirahat, Refreshing, Lab Riset)", () => {
  const ids = BUILDING_ROOMS.map((r) => r.id);
  assert(
    ids.length === 5 &&
      ids.includes("workspace") &&
      ids.includes("meeting_room") &&
      ids.includes("break_room") &&
      ids.includes("refreshing_zone") &&
      ids.includes("research_lab"),
    `Ruangan gedung belum lengkap: ${JSON.stringify(ids)}`,
  );
});

runCase("resolveEmployeeBuildingRoom menyelaraskan ruangan dengan status tugas nyata", () => {
  assert(
    resolveEmployeeBuildingRoom("scriptwriter", "running", "break_room") ===
      "workspace",
    "Karyawan yang tugasnya running WAJIB berada di Ruang Kerja (workspace) meski sebelumnya di break_room",
  );
  assert(
    resolveEmployeeBuildingRoom("video_editor", "failed", "refreshing_zone") ===
      "workspace",
    "Karyawan yang tugasnya failed WAJIB berada di Ruang Kerja (workspace)",
  );
  assert(
    resolveEmployeeBuildingRoom("scriptwriter", "waiting_user") === "meeting_room",
    "Karyawan yang menunggu persetujuan CEO (waiting_user) diarahkan ke Ruang Rapat",
  );
  assert(
    resolveEmployeeBuildingRoom("animator", "completed") === "refreshing_zone",
    "Karyawan yang baru menyelesaikan tugas dapat beristirahat/refreshing",
  );
  assert(
    resolveEmployeeBuildingRoom("manager", "idle", "break_room") === "break_room",
    "Saat idle, karyawan mengikuti ruangan pilihan CEO",
  );
});

runCase("Obrolan coaching CEO meningkatkan performa, menyimpan arahan, & menggerakkan karyawan antar ruangan", () => {
  const store = new EmployeeCoachingStore();
  store.resetAll();

  const before = store.getEmployee("scriptwriter");
  const strategyRes = store.sendMessageToEmployee(
    "scriptwriter",
    "Fokus hook 3 detik yang bikin penasaran tanpa klise AI",
    {
      status: "idle",
      currentRoom: "research_lab",
    },
  );
  assert(
    strategyRes.employeeState.performanceBoostPct > before.performanceBoostPct &&
      strategyRes.employeeState.activeDirective?.includes("hook 3 detik") &&
      strategyRes.replyText.includes("hook 3 detik"),
    "Arahan strategis CEO harus meningkatkan performanceBoostPct dan tersimpan di activeDirective",
  );

  // Suruh istirahat saat idle -> pindah ke break_room + energi naik
  const breakRes = store.sendMessageToEmployee(
    "scriptwriter",
    "Istirahat dulu ngopi",
    {
      status: "idle",
      currentRoom: "workspace",
    },
    "send_break",
  );
  assert(
    breakRes.nextRoom === "break_room" &&
      breakRes.employeeState.preferredRoom === "break_room",
    `Suruh istirahat saat idle harus memindahkan ke break_room, aktual: ${breakRes.nextRoom}`,
  );

  // Suruh istirahat saat running -> TIDAK meninggalkan Ruang Kerja sebelum selesai
  const runningBreak = buildContextualCoachingReply(
    "video_editor",
    "Istirahat dulu ngopi",
    {
      status: "running",
      currentRoom: "workspace",
    },
    "send_break",
  );
  assert(
    runningBreak.nextRoom === undefined &&
      runningBreak.replyText.toLowerCase().includes("selesaikan dulu"),
    "Saat sedang running, karyawan harus menyelesaikan tugas aktif dulu di Ruang Kerja",
  );

  // Integrasi simulasi gedung memunculkan speech bubble & log interaksi CEO
  const sim0 = createInitialOfficeSimulation(1000);
  const sim1 = applyCeoChatToSimulation(
    sim0,
    "scriptwriter",
    breakRes.replyText,
    "break_room",
    2000,
  );
  assert(
    sim1.agents.scriptwriter.currentRoom === "break_room" &&
      Boolean(sim1.agents.scriptwriter.speechBubble) &&
      sim1.interactions[0]?.kind === "ceo_chat",
    "applyCeoChatToSimulation harus memindahkan ruangan, menampilkan speech bubble, & mencatat interaksi CEO",
  );
});

console.log(
  `\nRingkasan verifikasi Gedung & Coaching Karyawan: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} pengujian office-building gagal.`);
}
