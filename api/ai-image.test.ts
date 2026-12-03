import {
  parseCloudflareCredentialPool,
  resolveAiHordeDimensions,
  splitKeyPool,
} from "./ai-image.ts";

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

runCase("splitKeyPool memecah multi-key (koma, titik koma, baris baru) & menghapus duplikat", () => {
  const pool = splitKeyPool("pk_1, pk_2\npk_3; pk_1");
  assert(
    pool.length === 3 && pool[0] === "pk_1" && pool[1] === "pk_2" && pool[2] === "pk_3",
    `Hasil splitKeyPool tidak sesuai: ${JSON.stringify(pool)}`,
  );
});

runCase("parseCloudflareCredentialPool mendukung pasangan accountId:token multi-akun & paralel koma", () => {
  const inlinePairs = parseCloudflareCredentialPool(
    "",
    "acc12345678:tok_one, acc87654321:tok_two",
  );
  assert(
    inlinePairs.length === 2 &&
      inlinePairs[0].accountId === "acc12345678" &&
      inlinePairs[0].apiToken === "tok_one" &&
      inlinePairs[1].accountId === "acc87654321" &&
      inlinePairs[1].apiToken === "tok_two",
    `Inline Cloudflare pool gagal: ${JSON.stringify(inlinePairs)}`,
  );

  const parallelPairs = parseCloudflareCredentialPool(
    "acc11111111, acc22222222",
    "tok_alpha, tok_beta",
  );
  assert(
    parallelPairs.length === 2 &&
      parallelPairs[1].accountId === "acc22222222" &&
      parallelPairs[1].apiToken === "tok_beta",
    `Parallel Cloudflare pool gagal: ${JSON.stringify(parallelPairs)}`,
  );
});

runCase("resolveAiHordeDimensions menjaga resolusi 0-kudos (<= 262.144 px & kelipatan 64) untuk mode gratis anonim", () => {
  const landAnon = resolveAiHordeDimensions(1024, 576, true);
  assert(
    landAnon.width % 64 === 0 &&
      landAnon.height % 64 === 0 &&
      landAnon.width * landAnon.height <= 512 * 512 &&
      landAnon.width > landAnon.height,
    `Dimensi landscape anonim harus 0-kudos (<=262144px): ${JSON.stringify(landAnon)}`,
  );

  const portAnon = resolveAiHordeDimensions(576, 1024, true);
  assert(
    portAnon.width % 64 === 0 &&
      portAnon.height % 64 === 0 &&
      portAnon.width * portAnon.height <= 512 * 512 &&
      portAnon.height > portAnon.width,
    `Dimensi portrait anonim harus 0-kudos (<=262144px): ${JSON.stringify(portAnon)}`,
  );

  const landKey = resolveAiHordeDimensions(1024, 576, false);
  assert(
    landKey.width === 768 && landKey.height === 512,
    `Dimensi dengan API Key pribadi harus 768x512: ${JSON.stringify(landKey)}`,
  );
});

console.log(`\nRingkasan verifikasi api/ai-image.ts: ${passed} lulus, ${failed} gagal.`);
if (failed > 0) {
  throw new Error(`${failed} pengujian api/ai-image.ts gagal.`);
}
