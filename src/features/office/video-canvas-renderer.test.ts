import {
  computeCameraMotionTransform,
  computeSafeCoverViewportTransform,
  computeSmartFocalPointY,
  resolveVideoRenderSourceState,
} from "./video-canvas-renderer.ts";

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

runCase("computeSafeCoverViewportTransform menjamin full-bleed tanpa celah tepi saat pan + rotasi di 16:9 dan 9:16", () => {
  const widePan = computeSafeCoverViewportTransform({
    scale: 1.05,
    panXRatio: 0.048,
    panYRatio: 0.012,
    rotationRad: 0.012,
    viewportWidth: 1280,
    viewportHeight: 720,
  });
  assert(
    widePan.scale >= widePan.minSafeScale && widePan.scale > 1.11,
    `Scale 16:9 harus otomatis terangkat ke overscan aman (minSafeScale=${widePan.minSafeScale}, aktual=${widePan.scale})`,
  );

  const portraitPan = computeSafeCoverViewportTransform({
    scale: 1.02,
    panXRatio: 0.036,
    panYRatio: 0.01,
    rotationRad: -0.008,
    viewportWidth: 720,
    viewportHeight: 1280,
  });
  assert(
    portraitPan.scale >= portraitPan.minSafeScale && portraitPan.scale > 1.09,
    `Scale 9:16 harus otomatis terangkat ke overscan aman (minSafeScale=${portraitPan.minSafeScale}, aktual=${portraitPan.scale})`,
  );
});

runCase("computeSmartFocalPointY menjaga fokus tengah untuk rasio cocok dan menaikkan fokus kepala untuk gambar 1:1 di frame 16:9", () => {
  const matched = computeSmartFocalPointY(1280, 720, 1280, 720);
  assert(matched === 0.5, `Rasio 16:9 cocok harus tepat 0.5, aktual: ${matched}`);

  const squareInWide = computeSmartFocalPointY(1024, 1024, 1280, 720);
  assert(
    squareInWide >= 0.28 && squareInWide <= 0.36,
    `Gambar 1:1 di frame 16:9 harus memfokuskan area atas (~0.32) agar kepala karakter tidak terpotong, aktual: ${squareInWide}`,
  );
});

runCase("computeCameraMotionTransform menghasilkan gerak Ken Burns monotonik mulus tanpa dip mundur", () => {
  const t0 = computeCameraMotionTransform("ken-burns-in", 0, 0);
  const t1 = computeCameraMotionTransform("ken-burns-in", 0.1, 0.5);
  const t2 = computeCameraMotionTransform("ken-burns-in", 0.5, 3.0);
  const t3 = computeCameraMotionTransform("ken-burns-in", 1.0, 6.0);
  assert(
    t0.scale < t1.scale && t1.scale < t2.scale && t2.scale < t3.scale,
    `Ken Burns In wajib monotonik naik tanpa dip mundur (${t0.scale} -> ${t1.scale} -> ${t2.scale} -> ${t3.scale})`,
  );

  const outStart = computeCameraMotionTransform("ken-burns-out", 0, 0);
  const outEnd = computeCameraMotionTransform("ken-burns-out", 1, 6);
  assert(
    outStart.scale > outEnd.scale,
    `Ken Burns Out wajib monotonik turun (${outStart.scale} -> ${outEnd.scale})`,
  );
});

console.log(
  `\nRingkasan verifikasi Video Canvas Renderer & Framing: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} pengujian video-canvas-renderer gagal.`);
}
