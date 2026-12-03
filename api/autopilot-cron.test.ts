import { isSafePublicHttpsWebhook } from "./autopilot-cron.ts";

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

runCase("isSafePublicHttpsWebhook hanya mengizinkan HTTPS publik & memblokir SSRF/HTTP/IP privat", () => {
  assert(
    isSafePublicHttpsWebhook("https://hook.eu2.make.com/abc123") === true,
    "Webhook HTTPS publik Make.com harus diizinkan",
  );
  assert(
    isSafePublicHttpsWebhook("http://hook.eu2.make.com/abc123") === false,
    "HTTP non-TLS harus ditolak",
  );
  assert(
    isSafePublicHttpsWebhook("https://127.0.0.1/webhook") === false &&
      isSafePublicHttpsWebhook("https://169.254.169.254/latest/meta-data") === false &&
      isSafePublicHttpsWebhook("https://192.168.1.5/hook") === false &&
      isSafePublicHttpsWebhook("https://localhost:3000/hook") === false,
    "Host lokal/metadata/privat wajib ditolak untuk mencegah SSRF",
  );
});

console.log(
  `\nRingkasan verifikasi api/autopilot-cron.ts: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} pengujian api/autopilot-cron.ts gagal.`);
}
