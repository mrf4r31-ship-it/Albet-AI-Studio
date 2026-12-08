import {
  cleanCaptionXmlOrVtt,
  detectVideoPlatform,
  extractYouTubeVideoId,
  isBlockedSsrfHost,
} from "./clone-script.ts";

let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function runCase(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(" ", err instanceof Error ? err.message : err);
  }
}

runCase("api/clone-script mendeteksi platform, YouTube ID, & blokir SSRF", () => {
  assert(
    detectVideoPlatform("https://www.youtube.com/watch?v=dQw4w9WgXcQ") === "youtube" &&
      detectVideoPlatform("https://www.tiktok.com/@creator/video/123456") === "tiktok" &&
      detectVideoPlatform("https://www.instagram.com/reel/ABC123/") === "instagram",
    "Deteksi platform gagal",
  );
  assert(
    extractYouTubeVideoId("https://www.youtube.com/shorts/aBcDeFgHiJk?feature=share") ===
      "aBcDeFgHiJk" &&
      extractYouTubeVideoId("https://youtu.be/aBcDeFgHiJk") === "aBcDeFgHiJk",
    "Ekstrak YouTube Video ID gagal",
  );
  assert(
    isBlockedSsrfHost("localhost") === true &&
      isBlockedSsrfHost("127.0.0.1") === true &&
      isBlockedSsrfHost("192.168.1.5") === true &&
      isBlockedSsrfHost("youtube.com") === false,
    "Proteksi SSRF gagal",
  );
});

runCase("cleanCaptionXmlOrVtt membersihkan XML timedtext & VTT tanpa duplikat", () => {
  const xml =
    '<transcript><text start="0.0">Gaji &amp; uang sering habis</text><text start="2.5">Gaji &amp; uang sering habis</text><text start="4.0">karena bocor halus setiap hari.</text></transcript>';
  assert(
    cleanCaptionXmlOrVtt(xml) ===
      "Gaji & uang sering habis karena bocor halus setiap hari.",
    "Pembersihan XML gagal",
  );
  const vtt = `WEBVTT\nKind: captions\n\n00:00:01.000 --> 00:00:03.000\nHalo teman\n\n00:00:03.000 --> 00:00:05.000\nIni rahasianya`;
  assert(cleanCaptionXmlOrVtt(vtt) === "Halo teman Ini rahasianya", "Pembersihan VTT gagal");
});

console.log(`\nRingkasan verifikasi api/clone-script.ts: ${passed} lulus, ${failed} gagal.`);
if (failed > 0) {
  throw new Error(`${failed} pengujian api/clone-script gagal.`);
}
