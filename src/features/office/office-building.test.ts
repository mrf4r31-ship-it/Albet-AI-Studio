import {
  DEFAULT_TOWER_3D_CAMERA,
  isPointInPolygon,
  projectTower3DPoint,
} from "./office-3d-renderer.ts";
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

runCase("Proyeksi Gedung Bertingkat 5 Lantai menumpuk Lt. 1 hingga Lt. 5 secara vertikal & hit-test poligon akurat", () => {
  const w = 960;
  const h = 560;
  const lt1 = projectTower3DPoint(0, 0, 0, DEFAULT_TOWER_3D_CAMERA, w, h);
  const lt3 = projectTower3DPoint(0, 0, 7.5, DEFAULT_TOWER_3D_CAMERA, w, h);
  const lt5 = projectTower3DPoint(0, 0, 15.0, DEFAULT_TOWER_3D_CAMERA, w, h);

  assert(
    lt5.y < lt3.y && lt3.y < lt1.y,
    `Lantai atas harus berada lebih tinggi (y lebih kecil) dari lantai bawah: Lt5=${lt5.y}, Lt3=${lt3.y}, Lt1=${lt1.y}`,
  );
  assert(
    lt5.y > 20 && lt1.y < h - 20,
    `Seluruh tinggi gedung harus berada di dalam viewport (0..${h}): Lt5=${lt5.y}, Lt1=${lt1.y}`,
  );

  const diamond = [
    { x: 100, y: 50 },
    { x: 200, y: 100 },
    { x: 100, y: 150 },
    { x: 0, y: 100 },
  ];
  assert(
    isPointInPolygon(100, 100, diamond) === true,
    "Titik tengah poligon lantai harus terdeteksi di dalam",
  );
  assert(
    isPointInPolygon(250, 250, diamond) === false,
    "Titik di luar poligon lantai harus terdeteksi false",
  );
});

console.log(
  `\nRingkasan verifikasi Gedung & Coaching Karyawan: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} pengujian office-building gagal.`);
}
