import { resolveVideoRenderSourceState } from "./video-canvas-renderer.ts";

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

runCase("resolveVideoRenderSourceState memilih live_video saat readyState >= 2 dan tidak sedang seeking", () => {
  const res = resolveVideoRenderSourceState({
    readyState: 4,
    seeking: false,
    videoWidth: 1280,
    videoHeight: 720,
    hasCachedFrame: true,
    hasFallbackImage: true,
  });
  assert(res === "live_video", `Harus live_video, aktual: ${res}`);
});

runCase("resolveVideoRenderSourceState bertahan di cached_frame (Hold-Last-Good-Frame) saat decoder Pixabay sedang seek / readyState turun ke 1", () => {
  const whileSeeking = resolveVideoRenderSourceState({
    readyState: 4,
    seeking: true,
    videoWidth: 1280,
    videoHeight: 720,
    hasCachedFrame: true,
    hasFallbackImage: true,
  });
  assert(
    whileSeeking === "cached_frame",
    `Saat seeking=true harus tetap memakai cached_frame (tidak kedip ke gradien), aktual: ${whileSeeking}`,
  );

  const whileBuffering = resolveVideoRenderSourceState({
    readyState: 1,
    seeking: false,
    videoWidth: 1280,
    videoHeight: 720,
    hasCachedFrame: true,
    hasFallbackImage: true,
  });
  assert(
    whileBuffering === "cached_frame",
    `Saat readyState=1 harus tetap memakai cached_frame (tidak kedip ke gradien), aktual: ${whileBuffering}`,
  );
});

runCase("resolveVideoRenderSourceState memakai fallback_image sebelum frame pertama selesai di-cache dan hanya none bila tidak ada media", () => {
  const beforeFirstFrame = resolveVideoRenderSourceState({
    readyState: 1,
    seeking: true,
    videoWidth: 0,
    videoHeight: 0,
    hasCachedFrame: false,
    hasFallbackImage: true,
  });
  assert(
    beforeFirstFrame === "fallback_image",
    `Harus memakai fallback_image sebelum frame 0 tersedia, aktual: ${beforeFirstFrame}`,
  );

  const noMedia = resolveVideoRenderSourceState({
    readyState: 0,
    seeking: false,
    videoWidth: 0,
    videoHeight: 0,
    hasCachedFrame: false,
    hasFallbackImage: false,
  });
  assert(noMedia === "none", `Harus none bila tidak ada cache/fallback, aktual: ${noMedia}`);
});

console.log(
  `\nRingkasan verifikasi Anti-Flicker Video Pixabay: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} pengujian video-canvas-renderer gagal.`);
}
