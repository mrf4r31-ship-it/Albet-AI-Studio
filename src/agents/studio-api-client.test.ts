import { detectAiCliches } from "./anti-ai-rules.ts";
import {
  LocalFallbackStudioController,
  VIDEO_STYLE_OPTIONS,
  bumpBlueprintVersion,
  resolveDefaultRenderEngine,
} from "./studio-api-client.ts";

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

test("Pemetaan 6 kategori style video memilih default render engine yang tepat", () => {
  assert(VIDEO_STYLE_OPTIONS.length === 6, "Harus ada tepat 6 kategori style video.");
  assert(resolveDefaultRenderEngine("motion_graph") === "hyperframes", "motion_graph -> hyperframes");
  assert(resolveDefaultRenderEngine("whiteboard_doodle") === "hyperframes", "whiteboard_doodle -> hyperframes");
  assert(
    resolveDefaultRenderEngine("cinematic_storytelling") === "hyperframes",
    "cinematic_storytelling -> hyperframes",
  );
  assert(resolveDefaultRenderEngine("illustration_3d") === "remotion", "illustration_3d -> remotion");
  assert(resolveDefaultRenderEngine("cartoon_2d") === "remotion", "cartoon_2d -> remotion");
  assert(
    resolveDefaultRenderEngine("hybrid_talking_head") === "remotion",
    "hybrid_talking_head -> remotion",
  );
});

test("Alur 2-Gate Approval, Targeted Revision (v1.0 -> v1.1), & Auto-Publish lokal bebas klise AI", () => {
  const ctrl = new LocalFallbackStudioController();
  const s1 = ctrl.startProject({
    theme: "Kebiasaan Fokus 45 Menit Tanpa Gangguan",
    format: "reels",
    video_style: "motion_graph",
    production_mode: "full_ai",
    auto_pilot: false,
  });

  assert(
    s1.blueprint?.status === "waiting_script_approval",
    `Expected waiting_script_approval, got ${s1.blueprint?.status}`,
  );
  assert(s1.blueprint?.version === "v1.0", "Versi awal wajib v1.0");
  assert(s1.blueprint?.config.render_engine === "hyperframes", "Default engine motion_graph wajib hyperframes");
  for (const scene of s1.blueprint?.scenes ?? []) {
    assert(
      detectAiCliches(scene.narration).length === 0,
      `Narasi mengandung klise AI: ${scene.narration}`,
    );
  }

  const s2 = ctrl.approveScript();
  assert(
    s2.blueprint?.status === "waiting_video_approval",
    `Expected waiting_video_approval, got ${s2.blueprint?.status}`,
  );

  const s3 = ctrl.revise("audio_sfx", "Naikkan punch SFX di pembuka");
  assert(s3.blueprint?.version === "v1.1", "Targeted revision wajib menaikkan versi v1.0 -> v1.1");
  assert(bumpBlueprintVersion("v1.1") === "v1.2", "bumpBlueprintVersion v1.1 -> v1.2");
  const affected = s3.blueprint?.revision_history[0]?.affected_roles ?? [];
  assert(
    affected.join(",") === "audio-engineer,video-assembler,qc-inspector",
    `Unexpected affected roles: ${affected.join(",")}`,
  );

  const s4 = ctrl.enqueuePublish();
  assert(s4.blueprint?.status === "scheduled_publish", "Status akhir setelah enqueue wajib scheduled_publish");
  assert(s4.publish_queue.length === 1, "Antrean publish wajib berisi 1 job");
  for (const plat of Object.values(s4.blueprint?.publish_schedule.platforms ?? {})) {
    assert(
      detectAiCliches(plat.caption).length === 0,
      `Caption sosmed mengandung klise AI: ${plat.caption}`,
    );
  }
});

test("Auto-Produksi dengan hold_for_review menyimpan hasil & menunggu cek CEO (B-Roll + Ardi Edge TTS)", () => {
  const ctrl = new LocalFallbackStudioController();
  const s1 = ctrl.startProject({
    theme: "Tips Fokus Harian",
    format: "reels",
    video_style: "cinematic_storytelling",
    production_mode: "full_ai",
    voice_id: "id-ID-ArdiNeural",
    auto_pilot: true,
    hold_for_review: true,
    raw_asset_source: "broll",
  });
  assert(
    s1.blueprint?.status === "waiting_video_approval",
    `Auto-produksi dengan hold_for_review harus berhenti di waiting_video_approval, got ${s1.blueprint?.status}`,
  );
  assert(
    s1.blueprint?.config.raw_asset_source === "broll",
    "Default aset mentahan wajib broll",
  );
  assert(
    s1.blueprint?.audio.voice_id === "id-ID-ArdiNeural",
    "Default voiceover wajib id-ID-ArdiNeural",
  );
  assert(s1.publish_queue.length === 0, "Belum boleh masuk antrean publish sebelum ACC CEO");

  const s2 = ctrl.saveRenderedMedia({
    fileName: "tips-fokus-9x16.webm",
    theme: "Tips Fokus Harian",
    format: "reels",
    voiceId: "id-ID-ArdiNeural",
  });
  assert(
    s2.blueprint?.master_video_path === "output/tips-fokus-9x16.webm",
    "Path hasil render wajib tersimpan ke blueprint",
  );
  assert(
    s2.blueprint?.status === "waiting_video_approval",
    "Setelah simpan hasil render tetap menunggu cek CEO",
  );
});

console.log(`\nRingkasan verifikasi Studio API Client v1.1: ${passed} lulus, ${failed} gagal.`);
if (failed > 0) {
  throw new Error(`${failed} kasus uji studio-api-client gagal.`);
}
