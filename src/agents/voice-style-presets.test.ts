import { buildScriptPrompt } from "./gemini-client.ts";
import { TaskEventLog } from "./task-event-log.ts";
import { TaskOrchestrator } from "./task-orchestrator.ts";
import { TaskStore } from "./task-store.ts";
import {
  DEFAULT_SLANG_STYLE_ID,
  SLANG_STYLE_PRESETS,
  getPreferredBgmPreset,
  getPreferredSlangStyle,
  getSlangStylePreset,
  resolveStyleSyncedVoiceDirection,
  savePreferredBgmPreset,
  savePreferredSlangStyle,
  subscribePreferredBgmPreset,
  subscribePreferredSlangStyle,
} from "./voice-style-presets.ts";
import { normalizeIndonesianTtsPronunciation } from "./voice-emotion.ts";
import { runScriptwriterWorker } from "./workers/scriptwriter.worker.ts";

let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function runCase(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

await runCase(
  "Default Gaya Bahasa Gaul adalah Tongkrongan Cerdas + Lo-Fi Vinyl dan persistensi localStorage bekerja",
  () => {
    const storage = createMemoryStorage();
    assert(
      SLANG_STYLE_PRESETS.length === 7,
      `Harus tersedia 7 pilihan gaya bahasa termasuk Sehari-hari & Santai Hangat (aktual: ${SLANG_STYLE_PRESETS.length})`,
    );
    assert(
      getSlangStylePreset("sehari_hari").id === "sehari_hari" &&
        getSlangStylePreset("santai_hangat").id === "santai_hangat" &&
        getSlangStylePreset("formal_netral").id === "formal_netral",
      "Preset sehari_hari, santai_hangat, dan formal_netral wajib tersedia",
    );
    const dirSantai = resolveStyleSyncedVoiceDirection("santai_hangat");
    const dirMerged = resolveStyleSyncedVoiceDirection("formal_netral", "jeda sejenak");
    assert(
      Boolean(dirSantai && dirSantai.includes("hangat")) &&
        Boolean(dirMerged && dirMerged.includes("jeda sejenak") && dirMerged.includes("tegas")),
      `resolveStyleSyncedVoiceDirection wajib menyinkronkan intonasi gaya bahasa: ${dirSantai} | ${dirMerged}`,
    );
    const spoken = normalizeIndonesianTtsPronunciation(
      "Gaji Rp300.000 tinggal 15% krn sering scroll YouTube, AI, burnout & deadline 24/7.",
    );
    assert(
      spoken.includes("300 ribu rupiah") &&
        spoken.includes("15 persen") &&
        spoken.includes("karena") &&
        spoken.includes("skrol Yutub") &&
        spoken.includes("E Ai") &&
        spoken.includes("bern-aut") &&
        spoken.includes("dedlain") &&
        spoken.includes("dua puluh empat jam sehari"),
      `Pelafalan VO Indonesia tidak sinkron: ${spoken}`,
    );
    assert(
      getPreferredSlangStyle(storage) === DEFAULT_SLANG_STYLE_ID &&
        DEFAULT_SLANG_STYLE_ID === "tongkrongan_cerdas",
      "Default gaya bahasa wajib tongkrongan_cerdas",
    );
    assert(
      getPreferredBgmPreset(storage) === "lofi_vinyl",
      "Default BGM wajib lofi_vinyl",
    );

    let slangEvents = 0;
    let bgmEvents = 0;
    const unsubSlang = subscribePreferredSlangStyle(() => {
      slangEvents += 1;
    });
    const unsubBgm = subscribePreferredBgmPreset(() => {
      bgmEvents += 1;
    });

    savePreferredSlangStyle("sarkas_halus", storage);
    savePreferredBgmPreset("tech_pulse", storage);
    unsubSlang();
    unsubBgm();

    assert(
      getPreferredSlangStyle(storage) === "sarkas_halus" &&
        getPreferredBgmPreset(storage) === "tech_pulse" &&
        slangEvents === 1 &&
        bgmEvents === 1,
      "Preferensi gaya bahasa & BGM wajib tersimpan dan memicu subscriber",
    );
  },
);

await runCase(
  "Prompt Gemini, Fallback Scriptwriter, dan TaskOrchestrator sinkron dengan slangStyleId dan bgmPreset",
  async () => {
    const prompt = buildScriptPrompt({
      topic: "Kenapa gaji selalu habis tiap akhir bulan",
      durationSeconds: 180,
      tone: "edukatif",
      format: "voice",
      slangStyleId: "tongkrongan_cerdas",
      bgmPreset: "lofi_vinyl",
    });
    assert(
      prompt.includes("TONGKRONGAN CERDAS") && prompt.includes("Biang keroknya"),
      `Prompt Scriptwriter wajib menyertakan instruksi gaya Tongkrongan Cerdas: ${prompt}`,
    );

    const log = new TaskEventLog();
    const store = new TaskStore(log);
    const orchestrator = new TaskOrchestrator(store);
    const plan = orchestrator.createProductionPlan({
      topic: "Kenapa gaji selalu habis tiap akhir bulan",
      durationSeconds: 180,
      tone: "edukatif",
      format: "voice",
      slangStyleId: "bestie_analogi",
      bgmPreset: "playful_acoustic",
    });

    const artifacts = orchestrator.getProjectArtifacts(plan.projectId);
    assert(
      plan.brief.slangStyleId === "bestie_analogi" &&
        plan.brief.bgmPreset === "playful_acoustic" &&
        artifacts?.mediaConfig?.cinematic?.bgmPreset === "playful_acoustic",
      "TaskOrchestrator wajib menyimpan slangStyleId & menerapkan bgmPreset ke mediaConfig",
    );

    const scriptTask = plan.tasks.find((t) => t.role === "scriptwriter");
    assert(scriptTask !== undefined, "Harus ada task scriptwriter");

    const scriptRes = await runScriptwriterWorker({
      task: scriptTask,
      brief: plan.brief,
      isApproved: false,
      allowDemoFallback: true,
    });
    const firstHook = scriptRes.artifact?.hooks[0]?.text ?? "";
    const slangMeta = getSlangStylePreset("bestie_analogi");
    assert(
      firstHook.toLowerCase().includes("gampangnya gini") &&
        slangMeta.recommendedBgm === "playful_acoustic",
      `Hook fallback Bestie Analogi wajib memakai ciri khasnya, aktual: ${firstHook}`,
    );
  },
);

console.log(
  `\nRingkasan verifikasi Gaya Bahasa Gaul & BGM: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} kasus uji voice-style-presets gagal.`);
}
