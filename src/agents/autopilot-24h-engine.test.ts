import {
  Autopilot24hStore,
  DEFAULT_AUTOPILOT_24H_CONFIG,
  extractCoreSubjectFromCommand,
  generateNextAutopilotTopic,
  resolveLabParityProfile,
} from "./autopilot-24h-engine.ts";
import {
  buildSeoThumbnailFilename,
  buildSeoThumbnailPackage,
  evaluateThumbnailSeoScore,
} from "../features/office/thumbnail-seo.ts";
import { createThumbnailDocumentFromSpec } from "../features/office/thumbnail-engine.ts";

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

runCase("extractCoreSubjectFromCommand mengambil inti niche bersih dari perintah bebas CEO", () => {
  const core = extractCoreSubjectFromCommand(
    "Tolong buatkan konten YouTube tentang manajemen waktu belajar mahasiswa Indonesia, gaya santai",
  );
  assert(
    core.toLowerCase().includes("manajemen waktu belajar"),
    `Inti subjek tidak sesuai: "${core}"`,
  );
});

runCase("generateNextAutopilotTopic memprioritaskan antrean lalu menghasilkan topik unik 24 jam tanpa duplikat", () => {
  const first = generateNextAutopilotTopic(
    {
      masterCommand: "Buat konten edukasi produktivitas kerja",
      customTopicQueue: ["Topik Prioritas 1", "Topik Prioritas 2"],
    },
    [],
  );
  assert(
    first.fromQueue &&
      first.topic === "Topik Prioritas 1" &&
      first.remainingQueue.length === 1,
    `Harus mengambil antrean prioritas pertama: ${JSON.stringify(first)}`,
  );

  const used: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const next = generateNextAutopilotTopic(
      {
        masterCommand: "Buat konten edukasi produktivitas kerja",
        customTopicQueue: [],
      },
      used,
    );
    assert(
      !used.includes(next.topic) && next.topic.toLowerCase().includes("produktivitas"),
      `Topik otomatis harus unik dan relevan dengan perintah CEO: "${next.topic}"`,
    );
    used.push(next.topic);
  }
});

runCase("Autopilot24hStore menyimpan konfigurasi, jadwal siklus, & riwayat produksi harian", () => {
  const store = new Autopilot24hStore();
  store.clearHistory();
  store.updateConfig({
    enabled: true,
    intervalHours: 2,
    masterCommand: "Edukasi keuangan pemula",
    maxVideosPerDay: 8,
  });
  const snap = store.getSnapshot();
  assert(
    snap.config.enabled === true &&
      snap.config.intervalHours === 2 &&
      snap.nextRunAtMs !== null &&
      snap.nextRunAtMs > Date.now(),
    "Saat diaktifkan, nextRunAtMs harus terisi ke masa depan sesuai interval",
  );
});

runCase("buildSeoThumbnailPackage & evaluateThumbnailSeoScore menghasilkan 3 variasi relevan + skor SEO tinggi", () => {
  const topic = "Cara Mengatur Waktu Belajar 45 Menit Anti Burnout";
  const pkg = buildSeoThumbnailPackage({
    topic,
    narration: "Gunakan blok fokus 45 menit lalu istirahat 10 menit agar otak tidak burnout dan hasil belajar naik 2 kali lipat.",
    aspect: "16:9",
    backgroundImageUrl: "https://example.com/bg.jpg",
  });

  assert(pkg.variations.length === 3, "Harus menghasilkan tepat 3 variasi A/B/C");
  assert(
    pkg.seoFilename.endsWith("-youtube-thumbnail-a.png") &&
      pkg.seoFilename.includes("mengatur-waktu"),
    `Nama file SEO tidak memuat keyword: ${pkg.seoFilename}`,
  );
  assert(
    pkg.variations[0].spec.headlineTop.includes("45"),
    `Variasi A harus memanfaatkan angka relevan dari topik: ${pkg.variations[0].spec.headlineTop}`,
  );

  const shortsName = buildSeoThumbnailFilename(topic, "B", "9:16");
  assert(
    shortsName.endsWith("-shorts-thumbnail-b.png"),
    `Nama file Shorts harus berakhiran -shorts-thumbnail-b.png: ${shortsName}`,
  );

  const doc = createThumbnailDocumentFromSpec(pkg.variations[0].spec, {
    backgroundImageUrl: "https://example.com/bg.jpg",
  });
  const audit = evaluateThumbnailSeoScore(
    doc,
    topic,
    pkg.variations[0].companionTitle,
  );
  assert(
    audit.score >= 80 && (audit.grade === "S" || audit.grade === "A"),
    `Thumbnail SEO terstruktur dengan latar relevan harus mendapat skor >= 80, aktual: ${audit.score} (${audit.grade})`,
  );
});

runCase("resolveLabParityProfile menyamakan visual, suara, bahasa, color grade, maskot, & progress bar OFF antara Lab dan 24 Jam", () => {
  const lab = resolveLabParityProfile();
  assert(
    DEFAULT_AUTOPILOT_24H_CONFIG.syncWithLabSettings === true &&
      lab.colorGrade === "kodak_warm" &&
      lab.subtitleAccentColor === "#FFD600" &&
      lab.mascotChannelName === "ALBET STUDIO" &&
      lab.showProgressBar === false &&
      Boolean(lab.aiImageStyleLabel) &&
      Boolean(lab.voiceSummaryLabel) &&
      Boolean(lab.slangStyleLabel),
    `Profil parity Studio Lab tidak lengkap: ${JSON.stringify(lab)}`,
  );
});

console.log(
  `\nRingkasan verifikasi Auto-Pilot 24 Jam & Thumbnail SEO: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} pengujian autopilot-24h-engine gagal.`);
}
