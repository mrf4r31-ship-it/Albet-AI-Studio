import {
  DEFAULT_CLOUDFLARE_IMAGE_MODELS,
  DEFAULT_NEGATIVE_PROMPT,
  GLOBAL_NEGATIVE_PROMPT,
  GLOBAL_STYLE_SUFFIX,
  isValidRasterImageBuffer,
  parseCloudflareCredentialPool,
  resolveAiHordeDimensions,
  sanitizeUpstreamImagePrompt,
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

runCase("isValidRasterImageBuffer memvalidasi magic bytes PNG/JPEG/WebP dan menolak HTML/JSON palsu", () => {
  const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const jpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
  const webpBuf = Buffer.from("RIFF1234WEBP", "ascii");
  const htmlErrBuf = Buffer.from("<!DOCTYPE html><html>502 Bad Gateway</html>", "utf8");
  const jsonErrBuf = Buffer.from('{"error":"rate limit"}', "utf8");

  assert(isValidRasterImageBuffer(pngBuf) === true, "PNG valid harus lulus");
  assert(isValidRasterImageBuffer(jpgBuf) === true, "JPEG valid harus lulus");
  assert(isValidRasterImageBuffer(webpBuf) === true, "WebP valid harus lulus");
  assert(isValidRasterImageBuffer(htmlErrBuf) === false, "Halaman error HTML harus ditolak");
  assert(isValidRasterImageBuffer(jsonErrBuf) === false, "Respons error JSON harus ditolak");
  assert(
    DEFAULT_NEGATIVE_PROMPT === GLOBAL_NEGATIVE_PROMPT &&
      DEFAULT_NEGATIVE_PROMPT.includes("deformed hands") &&
      DEFAULT_NEGATIVE_PROMPT.includes("extra fingers") &&
      DEFAULT_NEGATIVE_PROMPT.includes("split screen") &&
      DEFAULT_NEGATIVE_PROMPT.includes("gibberish text"),
    "DEFAULT_NEGATIVE_PROMPT wajib sesuai GLOBAL_NEGATIVE_PROMPT (anti-bug anatomi, anti-teks, anti-split-screen)",
  );
  const cleanedPrompt = sanitizeUpstreamImagePrompt('Wide shot of "GAJI BOCOR" wallet on wooden desk');
  assert(
    !cleanedPrompt.includes('"') && cleanedPrompt.endsWith(GLOBAL_STYLE_SUFFIX),
    `sanitizeUpstreamImagePrompt wajib menghapus tanda kutip & menempel GLOBAL_STYLE_SUFFIX: ${cleanedPrompt}`,
  );
  assert(
    !DEFAULT_CLOUDFLARE_IMAGE_MODELS.some((m) =>
      m.includes("stable-diffusion-xl-base-1.0"),
    ),
    `Model Cloudflare deprecated (SDXL 1.0 HTTP 410) tidak boleh lagi ada di DEFAULT_CLOUDFLARE_IMAGE_MODELS: ${JSON.stringify(DEFAULT_CLOUDFLARE_IMAGE_MODELS)}`,
  );
});

console.log(`\nRingkasan verifikasi api/ai-image.ts: ${passed} lulus, ${failed} gagal.`);
if (failed > 0) {
  throw new Error(`${failed} pengujian api/ai-image.ts gagal.`);
}
