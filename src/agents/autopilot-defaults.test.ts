import {
  AUTOPILOT_DEFAULTS_STORAGE_KEY,
  RECOMMENDED_AUTOPILOT_DEFAULTS,
  getAutoPilotDefaults,
  mapStudioStyleToBlueprintStyle,
  normalizeAutoPilotDefaults,
  resetAutoPilotDefaults,
  saveAutoPilotDefaults,
  subscribeAutoPilotDefaults,
  type AutoPilotStorageLike,
} from "./autopilot-defaults.ts";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void): void {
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

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function createMemoryStorage(): AutoPilotStorageLike {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

test("Default rekomendasi Auto-Pilot menggunakan B-Roll HD, 9:16, 30d, dan tunggu cek CEO", () => {
  const storage = createMemoryStorage();
  const defaults = getAutoPilotDefaults(storage);
  assert(defaults.rawAssetSource === "broll", "Default aset mentahan wajib broll");
  assert(defaults.aspectRatio === "9:16", "Default rasio wajib 9:16");
  assert(defaults.durationSeconds === 30, "Default durasi wajib 30d");
  assert(defaults.autoPilotEnabled === true, "Default autoPilotEnabled wajib true");
  assert(defaults.autoRenderWebm === true, "Default autoRenderWebm wajib true");
  assert(
    defaults.holdForReviewBeforePublish === true,
    "Default holdForReviewBeforePublish wajib true",
  );
  assert(defaults.primeTimeSlot === "18:30", "Default prime-time wajib 18:30 WIB");
});

test("saveAutoPilotDefaults menyimpan perubahan di localStorage, memicu subscriber, dan reset mengembalikan default", () => {
  const storage = createMemoryStorage();
  const events: number[] = [];
  const unsub = subscribeAutoPilotDefaults(() => {
    events.push(1);
  });

  const saved = saveAutoPilotDefaults(
    {
      rawAssetSource: "ai_illustration",
      aspectRatio: "16:9",
      durationSeconds: 60,
      tone: "storytelling",
      videoStyleCategory: "motion_graph",
      holdForReviewBeforePublish: false,
      publishMode: "immediate",
      primeTimeSlot: "20:00",
      deliveryChannel: "webhook_aggregator",
    },
    storage,
  );

  assert(events.length === 1, "Subscriber wajib dipanggil saat simpan");
  assert(
    Boolean(storage.getItem(AUTOPILOT_DEFAULTS_STORAGE_KEY)),
    "Data wajib tersimpan di storage",
  );
  const reloaded = getAutoPilotDefaults(storage);
  assert(reloaded.rawAssetSource === "ai_illustration", "rawAssetSource harus bertahan");
  assert(reloaded.aspectRatio === "16:9", "aspectRatio harus bertahan");
  assert(reloaded.durationSeconds === 60, "durationSeconds harus bertahan");
  assert(reloaded.tone === "storytelling", "tone harus bertahan");
  assert(reloaded.holdForReviewBeforePublish === false, "holdForReview harus bertahan");
  assert(reloaded.deliveryChannel === "webhook_aggregator", "deliveryChannel harus bertahan");
  assert(
    mapStudioStyleToBlueprintStyle(saved.videoStyleCategory) === "motion_graph",
    "Mapping style blueprint harus konsisten",
  );

  const reset = resetAutoPilotDefaults(storage);
  unsub();
  const totalEvents: number = events.length;
  assert(totalEvents === 2, "Subscriber wajib dipanggil saat reset");
  assert(
    reset.rawAssetSource === RECOMMENDED_AUTOPILOT_DEFAULTS.rawAssetSource &&
      reset.holdForReviewBeforePublish === true,
    "Reset wajib mengembalikan nilai rekomendasi",
  );
});

test("normalizeAutoPilotDefaults aman terhadap JSON korup atau field tidak valid", () => {
  const cleaned = normalizeAutoPilotDefaults({
    rawAssetSource: "invalid_source",
    durationSeconds: 999,
    tone: "ngawur",
    primeTimeSlot: "03:00",
  });
  assert(cleaned.rawAssetSource === "broll", "Fallback rawAssetSource wajib broll");
  assert(cleaned.durationSeconds === 30, "Fallback durationSeconds wajib 30");
  assert(cleaned.tone === "edukatif", "Fallback tone wajib edukatif");
  assert(cleaned.primeTimeSlot === "18:30", "Fallback primeTimeSlot wajib 18:30");
});

console.log(
  `\nRingkasan verifikasi Auto-Pilot Defaults: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} pengujian gagal.`);
}
