import {
  generateBatchSceneAiImages,
  getPreferredAiImageStyle,
  type AiImageStyleId,
} from "./ai-image-client.ts";
import { getMultiLlmStatusSnapshot } from "./multi-llm-client.ts";
import {
  DEFAULT_NEURAL_VOICE_ID,
  generateBatchSceneNeuralAudio,
} from "./neural-tts-client.ts";
import {
  buildDeterministicSocialCopyPack,
  generateSocialCopyWithAi,
} from "./social-caption-client.ts";
import { TaskEventLog, taskEventLog } from "./task-event-log.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
  validateProductionBrief,
  type BriefDurationSeconds,
  type BriefTone,
} from "./task-orchestrator.ts";
import { TaskStore, taskStore } from "./task-store.ts";
import { buildSeoThumbnailPackage } from "../features/office/thumbnail-seo.ts";
import { generateThumbnailHeadlineSet } from "./thumbnail-headline-llm.ts";

export type Autopilot24hIntervalHours = 1 | 2 | 4 | 6 | 12 | 24;

export interface Autopilot24hPlatforms {
  youtube: boolean;
  tiktok: boolean;
  instagram_reels: boolean;
}

export interface Autopilot24hConfig {
  enabled: boolean;
  /** Perintah utama CEO sebagai kompas produksi 24 jam nonstop */
  masterCommand: string;
  /** Antrean topik prioritas opsional (satu per baris); jika habis, sistem membuat sudut topik baru otomatis tanpa duplikat */
  customTopicQueue: string[];
  intervalHours: Autopilot24hIntervalHours;
  /** Batas maksimal video per hari (0 = tanpa batas mengikuti interval) */
  maxVideosPerDay: number;
  aspectRatio: "16:9" | "9:16";
  durationSeconds: BriefDurationSeconds;
  tone: BriefTone;
  aiImageStyle: AiImageStyleId;
  autoGenerateVisuals: boolean;
  autoGenerateVoice: boolean;
  autoGenerateSeoThumbnail: boolean;
  autoPublishEnabled: boolean;
  platforms: Autopilot24hPlatforms;
  /** URL Webhook HTTPS (Make.com / n8n / Zapier / YouTube API Worker) untuk auto-publish otomatis */
  publishWebhookUrl: string;
}

export interface Autopilot24hRunRecord {
  id: string;
  startedAtIso: string;
  finishedAtIso: string;
  topic: string;
  projectId?: string;
  status: "completed" | "failed";
  sceneCount: number;
  visualPanelsReady: number;
  voiceScenesReady: number;
  seoThumbnailFilename?: string;
  seoCompanionTitle?: string;
  seoPrimaryKeyword?: string;
  publishStatus:
    | "published_webhook"
    | "queued_ready"
    | "webhook_error"
    | "skipped";
  publishDetail: string;
  errorMessage?: string;
}

export interface Autopilot24hSnapshot {
  config: Autopilot24hConfig;
  nextRunAtMs: number | null;
  isRunningCycle: boolean;
  liveStageLabel: string | null;
  usedTopics: string[];
  runs: Autopilot24hRunRecord[];
  producedTodayCount: number;
}

const STORAGE_KEY = "albet_ai_studio_autopilot_24h_v1";

export const DEFAULT_AUTOPILOT_24H_CONFIG: Autopilot24hConfig = {
  enabled: false,
  masterCommand:
    "Buat konten edukasi produktivitas, fokus belajar, dan manajemen waktu untuk audiens Indonesia dengan contoh nyata dan solusi praktis",
  customTopicQueue: [],
  intervalHours: 4,
  maxVideosPerDay: 6,
  aspectRatio: "16:9",
  durationSeconds: 180,
  tone: "edukatif",
  aiImageStyle: "anime_ghibli",
  autoGenerateVisuals: true,
  autoGenerateVoice: true,
  autoGenerateSeoThumbnail: true,
  autoPublishEnabled: true,
  platforms: {
    youtube: true,
    tiktok: true,
    instagram_reels: false,
  },
  publishWebhookUrl: "",
};

const TOPIC_ANGLE_TEMPLATES: readonly ((core: string, idx: number) => string)[] = [
  (core) => `5 Kesalahan Terbesar Saat Menerapkan ${core} yang Jarang Disadari`,
  (core) => `Cara Cepat Menguasai ${core} dalam 15 Menit Sehari`,
  (core) => `Kenapa 90% Orang Gagal di ${core} dan Solusi Nyatanya`,
  (core) => `Perbandingan Metode Lama vs Cara Baru ${core} yang Hasilnya 2x Lebih Cepat`,
  (core) => `3 Kebiasaan Kecil ${core} yang Mengubah Hasil dalam 30 Hari`,
  (core) => `Rahasia ${core} Anti Burnout untuk Pemula hingga Profesional`,
  (core) => `Bukti Nyata: Dampak Menerapkan ${core} Secara Konsisten Selama 14 Hari`,
  (core) => `Panduan Praktis ${core} Tanpa Ribet Langsung Bisa Dipraktikkan Hari Ini`,
  (core) => `7 Tanda Strategi ${core} Kamu Perlu Segera Diubah`,
  (core) => `Rumus 3 Langkah ${core} yang Dipakai Kreator & Pekerja Produktif`,
  (core) => `Eksperimen ${core}: Apa yang Terjadi Jika Dilakukan Setiap Pagi?`,
  (core) => `Checklist Harian ${core} Agar Hasil Stabil Meski Jadwal Padat`,
  (core, idx) => `Bedah Tuntas ${core} Edisi #${idx + 1}: Strategi Paling Efektif Tahun Ini`,
  (core, idx) => `Tips Rahasia ${core} Bagian ${idx + 1}: Hemat Waktu Hingga 50%`,
];

const COMMAND_PREFIX_NOISE =
  /^(?:tolong\s+)?(?:buatkan|buat|bikin|hasilkan|produksi|konten|video|youtube|shorts|tiktok|reels|tentang|mengenai|seputar)\s+/i;

/**
 * Mengekstrak inti niche/topik bersih dari perintah bebas CEO.
 */
export function extractCoreSubjectFromCommand(masterCommand: string): string {
  let clean = masterCommand.replace(/\s+/g, " ").trim();
  for (let i = 0; i < 4; i += 1) {
    clean = clean.replace(COMMAND_PREFIX_NOISE, "").trim();
  }
  const firstClause = clean.split(/[,.;\n]/)[0]?.trim() || clean;
  const words = firstClause.split(" ").filter(Boolean).slice(0, 6);
  return words.join(" ") || "Produktivitas & Fokus Kerja";
}

/**
 * Menghasilkan topik unik berikutnya sesuai perintah CEO tanpa pernah menduplikasi
 * topik yang sudah pernah diproduksi sebelumnya.
 */
export function generateNextAutopilotTopic(
  config: Pick<Autopilot24hConfig, "masterCommand" | "customTopicQueue">,
  usedTopics: readonly string[],
): { topic: string; fromQueue: boolean; remainingQueue: string[] } {
  const usedSet = new Set(usedTopics.map((t) => t.trim().toLowerCase()));
  const cleanQueue = config.customTopicQueue
    .map((line) => line.trim())
    .filter(Boolean);

  for (let i = 0; i < cleanQueue.length; i += 1) {
    const candidate = cleanQueue[i];
    if (!usedSet.has(candidate.toLowerCase())) {
      const remainingQueue = [
        ...cleanQueue.slice(0, i),
        ...cleanQueue.slice(i + 1),
      ];
      return { topic: candidate, fromQueue: true, remainingQueue };
    }
  }

  const core = extractCoreSubjectFromCommand(config.masterCommand);
  const totalUsed = usedTopics.length;
  for (let attempt = 0; attempt < 48; attempt += 1) {
    const idx = totalUsed + attempt;
    const tpl = TOPIC_ANGLE_TEMPLATES[idx % TOPIC_ANGLE_TEMPLATES.length];
    const generated = tpl(core, idx);
    if (!usedSet.has(generated.toLowerCase())) {
      return { topic: generated, fromQueue: false, remainingQueue: [] };
    }
  }

  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  return {
    topic: `Strategi ${core} Praktis (${stamp})`,
    fromQueue: false,
    remainingQueue: [],
  };
}

function getBrowserStorage(): Storage | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function countProducedToday(runs: readonly Autopilot24hRunRecord[]): number {
  const todayPrefix = new Date().toISOString().slice(0, 10);
  return runs.filter(
    (r) => r.status === "completed" && r.startedAtIso.startsWith(todayPrefix),
  ).length;
}

export class Autopilot24hStore {
  private listeners = new Set<() => void>();
  private snapshot: Autopilot24hSnapshot;

  constructor() {
    this.snapshot = this.loadInitialSnapshot();
  }

  private loadInitialSnapshot(): Autopilot24hSnapshot {
    const fallbackConfig: Autopilot24hConfig = {
      ...DEFAULT_AUTOPILOT_24H_CONFIG,
      aiImageStyle: getPreferredAiImageStyle() ?? "anime_ghibli",
    };
    const storage = getBrowserStorage();
    if (!storage) {
      return {
        config: fallbackConfig,
        nextRunAtMs: null,
        isRunningCycle: false,
        liveStageLabel: null,
        usedTopics: [],
        runs: [],
        producedTodayCount: 0,
      };
    }
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) {
        return {
          config: fallbackConfig,
          nextRunAtMs: null,
          isRunningCycle: false,
          liveStageLabel: null,
          usedTopics: [],
          runs: [],
          producedTodayCount: 0,
        };
      }
      const parsed = JSON.parse(raw) as Partial<{
        config: Partial<Autopilot24hConfig>;
        nextRunAtMs: number | null;
        usedTopics: string[];
        runs: Autopilot24hRunRecord[];
      }>;
      const mergedConfig: Autopilot24hConfig = {
        ...fallbackConfig,
        ...(parsed.config ?? {}),
        platforms: {
          ...fallbackConfig.platforms,
          ...(parsed.config?.platforms ?? {}),
        },
        customTopicQueue: Array.isArray(parsed.config?.customTopicQueue)
          ? parsed.config.customTopicQueue.filter((x) => typeof x === "string")
          : [],
      };
      const runs = Array.isArray(parsed.runs) ? parsed.runs.slice(0, 40) : [];
      const usedTopics = Array.isArray(parsed.usedTopics)
        ? parsed.usedTopics.slice(-120)
        : [];
      return {
        config: mergedConfig,
        nextRunAtMs:
          mergedConfig.enabled && typeof parsed.nextRunAtMs === "number"
            ? parsed.nextRunAtMs
            : mergedConfig.enabled
              ? Date.now() + mergedConfig.intervalHours * 3_600_000
              : null,
        isRunningCycle: false,
        liveStageLabel: null,
        usedTopics,
        runs,
        producedTodayCount: countProducedToday(runs),
      };
    } catch {
      return {
        config: fallbackConfig,
        nextRunAtMs: null,
        isRunningCycle: false,
        liveStageLabel: null,
        usedTopics: [],
        runs: [],
        producedTodayCount: 0,
      };
    }
  }

  private persist(): void {
    const storage = getBrowserStorage();
    if (!storage) return;
    try {
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          config: this.snapshot.config,
          nextRunAtMs: this.snapshot.nextRunAtMs,
          usedTopics: this.snapshot.usedTopics.slice(-120),
          runs: this.snapshot.runs.slice(0, 40),
        }),
      );
    } catch {
      // Abaikan quota storage penuh
    }
  }

  private emit(): void {
    this.persist();
    for (const l of this.listeners) {
      l();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): Autopilot24hSnapshot {
    return this.snapshot;
  }

  updateConfig(patch: Partial<Autopilot24hConfig>): Autopilot24hConfig {
    const nextConfig: Autopilot24hConfig = {
      ...this.snapshot.config,
      ...patch,
      platforms: {
        ...this.snapshot.config.platforms,
        ...(patch.platforms ?? {}),
      },
    };
    const nextRunAtMs = nextConfig.enabled
      ? this.snapshot.nextRunAtMs && !patch.intervalHours && patch.enabled !== true
        ? this.snapshot.nextRunAtMs
        : Date.now() + nextConfig.intervalHours * 3_600_000
      : null;

    this.snapshot = {
      ...this.snapshot,
      config: nextConfig,
      nextRunAtMs,
    };
    this.emit();
    return nextConfig;
  }

  setCycleState(isRunningCycle: boolean, liveStageLabel: string | null): void {
    this.snapshot = {
      ...this.snapshot,
      isRunningCycle,
      liveStageLabel,
    };
    for (const l of this.listeners) {
      l();
    }
  }

  recordRun(
    record: Autopilot24hRunRecord,
    remainingQueue?: string[],
  ): void {
    const nextRuns = [record, ...this.snapshot.runs].slice(0, 40);
    const nextUsed =
      record.status === "completed"
        ? [...this.snapshot.usedTopics, record.topic].slice(-120)
        : this.snapshot.usedTopics;
    const nextConfig =
      remainingQueue !== undefined
        ? { ...this.snapshot.config, customTopicQueue: remainingQueue }
        : this.snapshot.config;
    const nextRunAtMs = nextConfig.enabled
      ? Date.now() + nextConfig.intervalHours * 3_600_000
      : null;

    this.snapshot = {
      ...this.snapshot,
      config: nextConfig,
      usedTopics: nextUsed,
      runs: nextRuns,
      nextRunAtMs,
      isRunningCycle: false,
      liveStageLabel: null,
      producedTodayCount: countProducedToday(nextRuns),
    };
    this.emit();
  }

  clearHistory(): void {
    this.snapshot = {
      ...this.snapshot,
      runs: [],
      usedTopics: [],
      producedTodayCount: 0,
    };
    this.emit();
  }
}

export const autopilot24hStore = new Autopilot24hStore();

async function waitForProjectScriptReady(
  orchestrator: TaskOrchestrator,
  store: TaskStore,
  projectId: string,
  timeoutMs = 45_000,
): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const arts = orchestrator.getProjectArtifacts(projectId);
    const tasks = store
      .getSnapshot()
      .tasks.filter((t) => t.projectId === projectId);
    const allFinished =
      tasks.length > 0 &&
      tasks.every(
        (t) =>
          t.status === "completed" ||
          t.status === "failed" ||
          t.status === "cancelled",
      );
    if (arts?.script && allFinished) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return Boolean(orchestrator.getProjectArtifacts(projectId)?.script);
}

/**
 * Menjalankan 1 siklus penuh Pabrik Konten Auto-Pilot 24 Jam:
 * Topik Unik -> Naskah & QC -> Visual AI -> Suara Ardi Edge TTS -> Thumbnail SEO -> Caption SEO -> Auto-Publish Webhook.
 */
export async function executeAutopilot24hCycle(options: {
  storeInstance?: Autopilot24hStore;
  taskStoreInstance?: TaskStore;
  orchestratorInstance?: TaskOrchestrator;
  eventLogInstance?: TaskEventLog;
  fetchImpl?: typeof fetch;
  onProjectCreated?: (projectId: string) => void;
} = {}): Promise<Autopilot24hRunRecord> {
  const apStore = options.storeInstance ?? autopilot24hStore;
  const tStore = options.taskStoreInstance ?? taskStore;
  const orch = options.orchestratorInstance ?? taskOrchestrator;
  const evLog = options.eventLogInstance ?? taskEventLog;
  const fetchFn =
    options.fetchImpl ??
    (typeof fetch === "function" ? fetch.bind(globalThis) : undefined);

  const snap = apStore.getSnapshot();
  const cfg = snap.config;
  const startedAtIso = new Date().toISOString();
  const runId = `ap24_${Date.now().toString(36)}`;

  const picked = generateNextAutopilotTopic(cfg, snap.usedTopics);
  const topic = picked.topic;

  apStore.setCycleState(true, `1/5 Menyiapkan naskah & QC untuk "${topic}"...`);

  try {
    const llmStatus = getMultiLlmStatusSnapshot();
    const validation = validateProductionBrief({
      topic,
      durationSeconds: cfg.durationSeconds,
      tone: cfg.tone,
      format: "voice",
      aspectRatio: cfg.aspectRatio,
      aiImageStyle: cfg.aiImageStyle,
      autoPilot: true,
      llmProvider: llmStatus.activeProvider,
    });
    if (!validation.valid) {
      throw new Error(validation.errors.join("; ") || "Brief produksi tidak valid.");
    }

    const plan = orch.startProduction(validation.normalized, {
      stepDelayMs: 120,
    });
    options.onProjectCreated?.(plan.projectId);

    const scriptReady = await waitForProjectScriptReady(
      orch,
      tStore,
      plan.projectId,
    );
    const script = orch.getProjectArtifacts(plan.projectId)?.script;
    if (!scriptReady || !script || script.scenes.length === 0) {
      throw new Error("Naskah proyek tidak selesai tepat waktu.");
    }

    let workingScenes = [...script.scenes];
    let visualPanelsReady = 0;

    // 2/5 Generate Visual AI otomatis jika diaktifkan
    if (cfg.autoGenerateVisuals) {
      apStore.setCycleState(
        true,
        `2/5 Membuat gambar AI (${cfg.aiImageStyle}) untuk ${workingScenes.length} scene...`,
      );
      try {
        const batchVisuals = await generateBatchSceneAiImages(workingScenes, {
          projectId: plan.projectId,
          topic,
          aspectRatio: cfg.aspectRatio,
          styleId: cfg.aiImageStyle,
          density: "standard",
          allowLocalFallback: true,
          ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
        });
        workingScenes = workingScenes.map((scene) => {
          const seq = batchVisuals.mediaSequenceByScene[scene.sceneNumber];
          if (seq && seq.length > 0) {
            visualPanelsReady += seq.length;
            return {
              ...scene,
              media: seq[0],
              mediaSequence: seq,
            };
          }
          return scene;
        });
        orch.updateProjectScriptScenes(plan.projectId, workingScenes);
      } catch {
        // Tetap lanjutkan siklus agar suara, thumbnail SEO, & publish tidak terhenti
      }
    }

    // 3/5 Generate Suara Ardi Edge TTS otomatis jika diaktifkan
    let voiceScenesReady = 0;
    if (cfg.autoGenerateVoice) {
      apStore.setCycleState(
        true,
        `3/5 Mengisi suara Ardi Edge TTS untuk ${workingScenes.length} scene...`,
      );
      try {
        const voiceBatch = await generateBatchSceneNeuralAudio(
          workingScenes.map((s) => ({
            sceneNumber: s.sceneNumber,
            narration: s.narration,
            voiceEmotion: s.voiceEmotion,
          })),
          {
            projectId: plan.projectId,
            voice: DEFAULT_NEURAL_VOICE_ID,
            rate: 1.0,
            ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
          },
        );
        voiceScenesReady = voiceBatch.generatedCount + voiceBatch.cachedCount;
      } catch {
        // Tetap lanjutkan siklus
      }
    }

    // 4/5 Paket Thumbnail SEO Relevan & Caption SEO Sosmed
    apStore.setCycleState(
      true,
      "4/5 Menyusun Thumbnail SEO relevan & metadata caption/hashtag...",
    );
    const fullNarration = workingScenes
      .map((s) => `${s.onScreenText} ${s.narration}`)
      .join(" ")
      .slice(0, 1400);
    const firstSceneImg = workingScenes
      .map((s) => (s.media?.kind === "image" ? s.media.url : s.media?.previewImageUrl))
      .find(Boolean);
    // Headline utuh via LLM (3-5 kata, divalidasi). Gagal/tanpa API key -> judul utuh, tanpa potong per kata.
    const headlineSet = await generateThumbnailHeadlineSet({
      topic,
      narration: fullNarration,
    }).catch(() => undefined);
    const seoThumb = buildSeoThumbnailPackage({
      topic,
      narration: fullNarration,
      aspect: cfg.aspectRatio,
      backgroundImageUrl: firstSceneImg,
      headlines: headlineSet,
    });

    const socialCopyInput = {
      topic,
      format: (cfg.aspectRatio === "9:16" ? "reels" : "youtube") as
        | "reels"
        | "youtube",
      tone: cfg.tone,
      durationSeconds: cfg.durationSeconds,
      sceneNarrations: workingScenes.map((s) => s.narration),
    };
    const socialCopy = await generateSocialCopyWithAi(socialCopyInput).catch(
      () => buildDeterministicSocialCopyPack(socialCopyInput),
    );

    // 5/5 Auto-Publish via Webhook HTTPS (Make.com / n8n / Zapier / YouTube API Worker)
    let publishStatus: Autopilot24hRunRecord["publishStatus"] = "skipped";
    let publishDetail = "Auto-Publish dimatikan — proyek tersimpan siap render.";

    if (cfg.autoPublishEnabled) {
      const enabledPlatforms = (
        Object.entries(cfg.platforms) as Array<[keyof Autopilot24hPlatforms, boolean]>
      )
        .filter(([, on]) => on)
        .map(([k]) => k);

      const webhookUrl = cfg.publishWebhookUrl.trim();
      if (webhookUrl && /^https:\/\//i.test(webhookUrl) && fetchFn) {
        apStore.setCycleState(
          true,
          `5/5 Mengirim paket siap tayang ke Webhook Auto-Publish (${enabledPlatforms.join(", ")})...`,
        );
        try {
          const relayRes = await fetchFn("/api/autopilot-cron", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "relay_webhook",
              webhookUrl,
              payload: {
                event: "albet_ai_studio.autopilot_ready",
                generatedAtIso: new Date().toISOString(),
                projectId: plan.projectId,
                topic,
                masterCommand: cfg.masterCommand,
                aspectRatio: cfg.aspectRatio,
                durationSeconds: cfg.durationSeconds,
                platforms: enabledPlatforms,
                seoThumbnail: {
                  primaryKeyword: seoThumb.primaryKeyword,
                  seoFilename: seoThumb.seoFilename,
                  companionTitle: seoThumb.companionTitle,
                  altText: seoThumb.altText,
                  seoTags: seoThumb.seoTags,
                  variationA: seoThumb.variations[0].spec,
                },
                socialCopy,
                scenes: workingScenes.map((s) => ({
                  sceneNumber: s.sceneNumber,
                  label: s.label,
                  durationSeconds: s.durationSeconds,
                  onScreenText: s.onScreenText,
                  narration: s.narration,
                  visualCue: s.visualCue,
                })),
              },
            }),
          });
          if (relayRes.ok) {
            publishStatus = "published_webhook";
            publishDetail = `Terkirim ke Webhook Auto-Publish (${enabledPlatforms.join(", ") || "semua platform"}).`;
          } else {
            const errTxt = await relayRes.text().catch(() => "");
            publishStatus = "webhook_error";
            publishDetail = `Webhook mengembalikan HTTP ${relayRes.status}${errTxt ? ` (${errTxt.slice(0, 90)})` : ""}. Proyek tetap tersimpan lokal.`;
          }
        } catch (err) {
          publishStatus = "webhook_error";
          publishDetail = `Gagal menghubungi Webhook (${err instanceof Error ? err.message : "network error"}). Proyek tetap tersimpan siap render.`;
        }
      } else {
        publishStatus = "queued_ready";
        publishDetail = `Siap tayang untuk ${enabledPlatforms.join(", ") || "YouTube"} (isi Webhook URL HTTPS untuk kirim otomatis ke Make/n8n/YouTube).`;
      }
    }

    const record: Autopilot24hRunRecord = {
      id: runId,
      startedAtIso,
      finishedAtIso: new Date().toISOString(),
      topic,
      projectId: plan.projectId,
      status: "completed",
      sceneCount: workingScenes.length,
      visualPanelsReady,
      voiceScenesReady,
      seoThumbnailFilename: seoThumb.seoFilename,
      seoCompanionTitle: seoThumb.companionTitle,
      seoPrimaryKeyword: seoThumb.primaryKeyword,
      publishStatus,
      publishDetail,
    };

    evLog.appendEvent({
      taskId: `autopilot24h_${plan.projectId}`,
      type: "output",
      message: `Auto-Pilot 24 Jam selesai: "${topic}" (${workingScenes.length} scene, ${visualPanelsReady} visual, ${voiceScenesReady} suara Ardi, Thumbnail SEO siap, ${publishStatus}).`,
      metadata: {
        projectId: plan.projectId,
        publishStatus,
        seoKeyword: seoThumb.primaryKeyword,
      },
    });

    apStore.recordRun(record, picked.fromQueue ? picked.remainingQueue : undefined);
    return record;
  } catch (error) {
    const errMsg =
      error instanceof Error ? error.message : "Siklus Auto-Pilot 24 Jam gagal.";
    const failedRecord: Autopilot24hRunRecord = {
      id: runId,
      startedAtIso,
      finishedAtIso: new Date().toISOString(),
      topic,
      status: "failed",
      sceneCount: 0,
      visualPanelsReady: 0,
      voiceScenesReady: 0,
      publishStatus: "skipped",
      publishDetail: "Dibatalkan karena siklus gagal.",
      errorMessage: errMsg,
    };
    evLog.appendEvent({
      taskId: runId,
      type: "error",
      message: `Auto-Pilot 24 Jam gagal untuk "${topic}": ${errMsg}`,
    });
    apStore.recordRun(failedRecord);
    return failedRecord;
  }
}
