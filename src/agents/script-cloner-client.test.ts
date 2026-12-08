import { buildScriptPrompt } from "./gemini-client.ts";
import {
  buildReferenceScriptCloneDirective,
  detectVideoPlatformFromUrl,
  extractReferenceScriptFromLink,
  isValidPublicVideoUrl,
  resolveClonedProjectTopic,
} from "./script-cloner-client.ts";
import { validateProductionBrief } from "./task-orchestrator.ts";

let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function runCase(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(" ", err instanceof Error ? err.message : err);
  }
}

await runCase("Deteksi platform YouTube, Shorts, TikTok, Instagram, Facebook, X & validasi URL publik", () => {
  assert(
    detectVideoPlatformFromUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ") === "youtube" &&
      detectVideoPlatformFromUrl("https://youtu.be/dQw4w9WgXcQ") === "youtube" &&
      detectVideoPlatformFromUrl("https://www.tiktok.com/@creator/video/123456") === "tiktok" &&
      detectVideoPlatformFromUrl("https://www.instagram.com/reel/ABC123/") === "instagram" &&
      detectVideoPlatformFromUrl("https://fb.watch/xyz/") === "facebook" &&
      detectVideoPlatformFromUrl("https://x.com/user/status/999") === "x",
    "Deteksi platform gagal",
  );
  assert(
    isValidPublicVideoUrl("https://www.tiktok.com/@test/video/123") === true &&
      isValidPublicVideoUrl("http://127.0.0.1:8000/secret") === false,
    "Validasi URL publik gagal",
  );
});

await runCase("extractReferenceScriptFromLink menarik data dari /api/clone-script & fallback backend lokal", async () => {
  const mockFetch: typeof fetch = async (input) => {
    const u = String(input);
    if (u.includes("/api/clone-script")) {
      return new Response(
        JSON.stringify({
          ok: true,
          platform: "youtube",
          url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          title: "Kenapa Gaji 5 Juta Cepat Habis",
          author: "Albet Channel",
          durationSec: 60,
          description: "",
          transcript: "Gaji lima juta sering habis sebelum tanggal sepuluh karena kebiasaan jajan kecil.",
          transcriptSource: "youtube_captions",
          needsManualTranscript: false,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response("{}", { status: 404 });
  };

  const res = await extractReferenceScriptFromLink(
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    { fetchImpl: mockFetch, skipLocalBackend: true },
  );
  assert(
    res.ok &&
      res.platform === "youtube" &&
      res.title === "Kenapa Gaji 5 Juta Cepat Habis" &&
      res.transcript.includes("tanggal sepuluh"),
    `Ekstraksi mock YouTube gagal: ${JSON.stringify(res)}`,
  );
});

await runCase("Mode rewrite_same & clone_new_topic masuk bersih ke validateProductionBrief & buildScriptPrompt", () => {
  const sameTopic = resolveClonedProjectTopic({
    mode: "rewrite_same",
    referenceTitle: "Kenapa Gaji 5 Juta Ludes #keuangan | Channel X",
  });
  assert(
    sameTopic === "Kenapa Gaji 5 Juta Ludes",
    `Topik rewrite_same harus bersih: "${sameTopic}"`,
  );

  const newTopic = resolveClonedProjectTopic({
    mode: "clone_new_topic",
    newTopic: "Cara Fokus Belajar 30 Menit Tanpa HP",
    referenceTitle: "Kenapa Gaji 5 Juta Ludes",
  });
  assert(
    newTopic === "Cara Fokus Belajar 30 Menit Tanpa HP",
    `Topik clone_new_topic harus memakai topik baru: "${newTopic}"`,
  );

  const refCtx = {
    sourceUrl: "https://www.tiktok.com/@creator/video/777",
    platform: "tiktok" as const,
    referenceTitle: "Kenapa Gaji 5 Juta Ludes",
    referenceTranscript: "Tanggal sepuluh saldo udah tipis padahal nggak beli barang mahal.",
    mode: "clone_new_topic" as const,
    targetTopic: newTopic,
  };

  const validated = validateProductionBrief({
    topic: newTopic,
    durationSeconds: 60,
    tone: "santai",
    format: "voice",
    aspectRatio: "9:16",
    referenceScriptContext: refCtx,
  });
  assert(validated.valid, "Brief dengan referenceScriptContext wajib valid");
  if (validated.valid) {
    const prompt = buildScriptPrompt(validated.normalized);
    assert(
      prompt.includes("REFERENSI CLONE SCRIPT (TIKTOK)") &&
        prompt.includes("MODE CLONE STRUKTUR UNTUK TOPIK BARU") &&
        prompt.includes("Tanggal sepuluh saldo udah tipis"),
      `buildScriptPrompt wajib menyuntikkan direktif clone script: ${prompt.slice(0, 400)}`,
    );
  }

  const rewriteDir = buildReferenceScriptCloneDirective({
    ...refCtx,
    mode: "rewrite_same",
  });
  assert(
    rewriteDir.includes("MODE REWRITE TOPIK SAMA (100% ORIGINAL ANTI-PLAGIAT)"),
    "Mode rewrite_same wajib menginstruksikan anti-plagiat",
  );
});

console.log(`\nRingkasan verifikasi Script Cloner dari Link: ${passed} lulus, ${failed} gagal.`);
if (failed > 0) {
  throw new Error(`${failed} pengujian script-cloner-client gagal.`);
}
