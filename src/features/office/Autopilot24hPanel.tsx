import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  CheckCircle2,
  Clock3,
  Copy,
  Film,
  Image as ImageIcon,
  Loader2,
  Play,
  Power,
  Rocket,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Webhook,
  Zap,
} from "lucide-react";
import {
  AI_IMAGE_DENSITY_OPTIONS,
  AI_IMAGE_STYLE_PRESETS,
  subscribePreferredAiImageStyle,
  type AiImageDensityMode,
  type AiImageStyleId,
} from "../../agents/ai-image-client.ts";
import {
  COLOR_GRADE_OPTIONS,
  type ColorGradePreset,
} from "../../agents/cinematic-types.ts";
import {
  autopilot24hStore,
  executeAutopilot24hCycle,
  generateNextAutopilotTopic,
  resolveLabParityProfile,
  syncLabProfileToBackendAutopilot,
  type Autopilot24hIntervalHours,
} from "../../agents/autopilot-24h-engine.ts";
import type { BriefDurationSeconds } from "../../agents/task-orchestrator.ts";
import { taskEventLog, type TaskEventLog } from "../../agents/task-event-log.ts";
import { taskOrchestrator, type TaskOrchestrator } from "../../agents/task-orchestrator.ts";
import { taskStore, type TaskStore } from "../../agents/task-store.ts";
import { subscribeLastUsedVoicePreferences } from "../../agents/voice-engine-store.ts";
import {
  SLANG_STYLE_PRESETS,
  subscribePreferredBgmPreset,
  subscribePreferredSlangStyle,
  type SlangStyleId,
} from "../../agents/voice-style-presets.ts";

export interface Autopilot24hPanelProps {
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  eventLog?: TaskEventLog;
  onProjectCreated?: (projectId: string) => void;
  onOpenEditor?: (projectId: string) => void;
  onOpenThumbnail?: (projectId: string) => void;
  onOpenSettings?: () => void;
}

const INTERVAL_OPTIONS: readonly Autopilot24hIntervalHours[] = [1, 2, 4, 6, 12, 24];
const DURATION_OPTIONS: readonly { value: BriefDurationSeconds; label: string }[] = [
  { value: 60, label: "60d (Shorts)" },
  { value: 180, label: "3 Menit" },
  { value: 300, label: "5 Menit" },
];
const DAILY_CAP_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 4, label: "4 / hari" },
  { value: 6, label: "6 / hari" },
  { value: 12, label: "12 / hari" },
  { value: 24, label: "24 / hari" },
  { value: 0, label: "Tanpa Batas" },
];

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return "Siap jalan sekarang";
  const totalSec = Math.floor(msRemaining / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function Autopilot24hPanel({
  store = taskStore,
  orchestrator = taskOrchestrator,
  eventLog = taskEventLog,
  onProjectCreated,
  onOpenEditor,
  onOpenThumbnail,
  onOpenSettings,
}: Autopilot24hPanelProps) {
  const snap = useSyncExternalStore(
    (cb) => autopilot24hStore.subscribe(cb),
    () => autopilot24hStore.getSnapshot(),
    () => autopilot24hStore.getSnapshot(),
  );
  const cfg = snap.config;

  const [queueDraft, setQueueDraft] = useState<string>(() =>
    cfg.customTopicQueue.join("\n"),
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [notice, setNotice] = useState<string | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [labSyncTick, setLabSyncTick] = useState(0);

  // Pantau perubahan gaya visual, suara, gaya bahasa, & BGM dari Studio Lab secara real-time
  useEffect(() => {
    const bump = () => setLabSyncTick((n) => n + 1);
    const u1 = subscribePreferredAiImageStyle(bump);
    const u2 = subscribeLastUsedVoicePreferences(bump);
    const u3 = subscribePreferredSlangStyle(bump);
    const u4 = subscribePreferredBgmPreset(bump);
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, []);

  const labProfile = useMemo(() => {
    void labSyncTick;
    return resolveLabParityProfile();
  }, [labSyncTick]);

  const handleSyncFromLabNow = async () => {
    const freshLab = resolveLabParityProfile();
    const updated = autopilot24hStore.updateConfig({
      syncWithLabSettings: true,
      aiImageStyle: freshLab.aiImageStyle,
      slangStyleId: freshLab.slangStyleId,
      colorGrade: freshLab.colorGrade,
      subtitleAccentColor: freshLab.subtitleAccentColor,
    });
    const syncedBackend = await syncLabProfileToBackendAutopilot(updated);
    setNotice(
      syncedBackend
        ? `Profil Studio Lab disinkronkan ke Auto-Pilot 24 Jam & Server Daemon (${freshLab.aiImageStyleLabel} · ${freshLab.voiceSummaryLabel} · ${freshLab.slangStyleLabel}).`
        : `Profil Studio Lab aktif di Auto-Pilot 24 Jam (${freshLab.aiImageStyleLabel} · ${freshLab.voiceSummaryLabel} · ${freshLab.slangStyleLabel}).`,
    );
  };

  // Ticker hitung mundur real-time 1 detik ketika Auto-Pilot 24 Jam AKTIF
  useEffect(() => {
    if (!cfg.enabled) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [cfg.enabled]);

  const nextTopicPreview = useMemo(
    () => generateNextAutopilotTopic(cfg, snap.usedTopics),
    [cfg, snap.usedTopics],
  );

  const handleRunNow = async () => {
    if (snap.isRunningCycle) return;
    setNotice(null);
    const res = await executeAutopilot24hCycle({
      storeInstance: autopilot24hStore,
      taskStoreInstance: store,
      orchestratorInstance: orchestrator,
      eventLogInstance: eventLog,
      onProjectCreated,
    });
    setNotice(
      res.status === "completed"
        ? `Siklus selesai: "${res.topic}" — ${res.sceneCount} scene, ${res.visualPanelsReady} visual, ${res.voiceScenesReady} suara Ardi, Thumbnail SEO siap (${res.publishDetail}).`
        : `Siklus gagal: ${res.errorMessage ?? "kesalahan tidak diketahui"}`,
    );
  };

  const handleTestWebhook = async () => {
    const url = cfg.publishWebhookUrl.trim();
    if (!url || !/^https:\/\//i.test(url)) {
      setNotice("Masukkan URL Webhook HTTPS yang valid dulu (mis. Make.com / n8n / Zapier).");
      return;
    }
    setTestingWebhook(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/autopilot-cron", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "relay_webhook",
          webhookUrl: url,
          payload: {
            event: "albet_ai_studio.webhook_test",
            testedAtIso: new Date().toISOString(),
            masterCommand: cfg.masterCommand,
            nextTopicPreview: nextTopicPreview.topic,
          },
        }),
      });
      if (resp.ok) {
        setNotice("Tes Webhook berhasil! Koneksi Auto-Publish siap menerima konten 24 jam.");
      } else {
        const txt = await resp.text().catch(() => "");
        setNotice(`Tes Webhook gagal (HTTP ${resp.status}): ${txt.slice(0, 120)}`);
      }
    } catch (err) {
      setNotice(
        `Tes Webhook error: ${err instanceof Error ? err.message : "gagal terhubung"}`,
      );
    } finally {
      setTestingWebhook(false);
    }
  };

  const handleSaveQueue = () => {
    const lines = queueDraft
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    autopilot24hStore.updateConfig({ customTopicQueue: lines });
    setNotice(`Antrean topik disimpan (${lines.length} topik prioritas).`);
  };

  const remainingMs =
    cfg.enabled && snap.nextRunAtMs ? snap.nextRunAtMs - nowMs : 0;
  const cronUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/autopilot-cron?run=1`
      : "https://albet-ai-studio.vercel.app/api/autopilot-cron?run=1";

  return (
    <div className="space-y-4">
      {/* Banner Kontrol Utama Pabrik Konten 24 Jam */}
      <section className="rounded-2xl border border-violet-400/30 bg-gradient-to-br from-[#121735] via-[#0c1122] to-[#0a1420] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/40 bg-violet-500/20 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-violet-200">
                <Rocket size={11} />
                PABRIK KONTEN AUTO-PILOT 24 JAM
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                  cfg.enabled
                    ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                    : "border-slate-600/50 bg-slate-800/60 text-slate-300"
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${
                    cfg.enabled ? "bg-emerald-400" : "bg-slate-400"
                  }`}
                />
                {cfg.enabled ? "AKTIF 24/7" : "STANDBY"}
              </span>
            </div>
            <h1 className="mt-2 text-lg font-bold tracking-tight text-white sm:text-xl">
              Produksi Konten, Thumbnail SEO &amp; Auto-Publish Otomatis Sesuai Perintah
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              Cukup tulis 1 perintah utama. Sistem otomatis mencari sudut topik unik tanpa duplikat, menulis naskah anti-AI, membuat gambar AI 5-layer, mengisi suara Ardi Edge TTS, menyusun Thumbnail SEO, &amp; mengirim paket siap publish sesuai jadwal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                autopilot24hStore.updateConfig({ enabled: !cfg.enabled })
              }
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                cfg.enabled
                  ? "border-rose-400/50 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30"
                  : "border-emerald-400/60 bg-emerald-500/25 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.2)] hover:bg-emerald-500/35"
              }`}
            >
              <Power size={14} />
              <span>
                {cfg.enabled
                  ? "Matikan Auto-Pilot 24 Jam"
                  : "Aktifkan Auto-Pilot 24 Jam"}
              </span>
            </button>

            <button
              type="button"
              disabled={snap.isRunningCycle}
              onClick={() => void handleRunNow()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/50 bg-violet-500/25 px-3.5 py-2.5 text-xs font-bold text-violet-100 transition hover:bg-violet-500/35 disabled:opacity-50"
            >
              {snap.isRunningCycle ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Play size={14} />
              )}
              <span>
                {snap.isRunningCycle
                  ? "Sedang Memproduksi..."
                  : "Jalankan 1 Siklus Sekarang"}
              </span>
            </button>
          </div>
        </div>

        {/* Status Bar Real-Time Jujur */}
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#070b14]/80 px-3 py-2">
            <p className="text-[10px] text-slate-400">Siklus Berikutnya</p>
            <p className="mt-0.5 flex items-center gap-1.5 font-mono text-xs font-bold text-cyan-200">
              <Clock3 size={12} />
              {snap.isRunningCycle
                ? "Sedang berjalan..."
                : cfg.enabled
                  ? formatCountdown(remainingMs)
                  : "Nonaktif (Klik Aktifkan)"}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#070b14]/80 px-3 py-2">
            <p className="text-[10px] text-slate-400">Produksi Hari Ini</p>
            <p className="mt-0.5 font-mono text-xs font-bold text-emerald-200">
              {snap.producedTodayCount} video{" "}
              <span className="font-normal text-slate-400">
                / {cfg.maxVideosPerDay === 0 ? "Tanpa batas" : `${cfg.maxVideosPerDay} target`}
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#070b14]/80 px-3 py-2">
            <p className="text-[10px] text-slate-400">Topik Berikutnya (Otomatis)</p>
            <p className="mt-0.5 truncate text-xs font-semibold text-white" title={nextTopicPreview.topic}>
              {nextTopicPreview.topic}
            </p>
          </div>
        </div>

        {snap.liveStageLabel && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100">
            <Loader2 size={14} className="shrink-0 animate-spin text-cyan-300" />
            <span>{snap.liveStageLabel}</span>
          </div>
        )}
        {notice && (
          <div className="mt-3 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
            {notice}
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Kiri: Perintah Utama + Parameter Produksi Tanpa Batas */}
        <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#0c1220] p-4 lg:col-span-7">
          <div>
            <label
              htmlFor="ap24-command"
              className="flex items-center gap-1.5 text-xs font-bold text-white"
            >
              <Sparkles size={13} className="text-violet-300" />
              Perintah Utama Auto-Pilot 24 Jam (Kompas Niche &amp; Gaya)
            </label>
            <textarea
              id="ap24-command"
              rows={3}
              value={cfg.masterCommand}
              onChange={(e) =>
                autopilot24hStore.updateConfig({ masterCommand: e.target.value })
              }
              placeholder="Contoh: Buat konten edukasi keuangan anak muda & produktivitas kerja Indonesia, to the point tanpa basa-basi..."
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#070b14] p-3 text-xs text-white placeholder-slate-500 focus:border-violet-400 focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Interval Produksi
              </label>
              <select
                value={cfg.intervalHours}
                onChange={(e) =>
                  autopilot24hStore.updateConfig({
                    intervalHours: Number(e.target.value) as Autopilot24hIntervalHours,
                  })
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#070b14] px-2.5 py-2 text-xs text-white"
              >
                {INTERVAL_OPTIONS.map((h) => (
                  <option key={h} value={h}>
                    Setiap {h} jam ({Math.round(24 / h)}×/hari)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Batas Harian
              </label>
              <select
                value={cfg.maxVideosPerDay}
                onChange={(e) =>
                  autopilot24hStore.updateConfig({
                    maxVideosPerDay: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#070b14] px-2.5 py-2 text-xs text-white"
              >
                {DAILY_CAP_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Format &amp; Durasi
              </label>
              <div className="mt-1 grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    autopilot24hStore.updateConfig({ aspectRatio: "16:9" })
                  }
                  className={`rounded-lg border py-1.5 text-[10.5px] font-bold ${
                    cfg.aspectRatio === "16:9"
                      ? "border-violet-400/60 bg-violet-500/20 text-white"
                      : "border-white/10 bg-[#070b14] text-slate-400"
                  }`}
                >
                  16:9 YT
                </button>
                <button
                  type="button"
                  onClick={() =>
                    autopilot24hStore.updateConfig({ aspectRatio: "9:16" })
                  }
                  className={`rounded-lg border py-1.5 text-[10.5px] font-bold ${
                    cfg.aspectRatio === "9:16"
                      ? "border-violet-400/60 bg-violet-500/20 text-white"
                      : "border-white/10 bg-[#070b14] text-slate-400"
                  }`}
                >
                  9:16 Short
                </button>
              </div>
            </div>
          </div>

          {/* Banner Kesetaraan Kualitas Studio Lab */}
          <div className="rounded-xl border border-cyan-400/35 bg-cyan-500/[0.07] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-cyan-100">
                  <Sparkles size={12} className="text-cyan-300" />
                  Kualitas Identik Studio Lab (Visual, Suara, Thumbnail &amp; Editing)
                </p>
                <p className="mt-0.5 text-[10px] text-slate-300">
                  Visual: <strong className="text-white">{labProfile.aiImageStyleLabel}</strong> · Suara:{" "}
                  <strong className="text-white">{labProfile.voiceSummaryLabel}</strong> · Bahasa:{" "}
                  <strong className="text-white">{labProfile.slangStyleLabel}</strong> · Editing:{" "}
                  <strong className="text-white">Manhwa Maskot + EQ + SFX + {labProfile.colorGrade}</strong>
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    autopilot24hStore.updateConfig({
                      syncWithLabSettings: !cfg.syncWithLabSettings,
                    })
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold transition ${
                    cfg.syncWithLabSettings
                      ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-100"
                      : "border-white/10 bg-[#070b14] text-slate-400"
                  }`}
                >
                  {cfg.syncWithLabSettings ? "Sinkron Lab: ON" : "Mode Kustom"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSyncFromLabNow()}
                  className="rounded-lg border border-cyan-400/45 bg-cyan-500/20 px-2.5 py-1 text-[10px] font-bold text-cyan-100 hover:bg-cyan-500/30"
                >
                  Ambil Setting Lab
                </button>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Durasi Video
              </label>
              <select
                value={cfg.durationSeconds}
                onChange={(e) =>
                  autopilot24hStore.updateConfig({
                    durationSeconds: Number(e.target.value) as BriefDurationSeconds,
                  })
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#070b14] px-2.5 py-2 text-xs text-white"
              >
                {DURATION_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Gaya Visual AI {cfg.syncWithLabSettings ? "(Mengikuti Lab)" : "(Kustom 24 Jam)"}
              </label>
              <select
                value={cfg.syncWithLabSettings ? labProfile.aiImageStyle : cfg.aiImageStyle}
                disabled={cfg.syncWithLabSettings}
                onChange={(e) =>
                  autopilot24hStore.updateConfig({
                    aiImageStyle: e.target.value as AiImageStyleId,
                  })
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#070b14] px-2.5 py-2 text-xs text-white disabled:opacity-70"
              >
                {AI_IMAGE_STYLE_PRESETS.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Gaya Bahasa Naskah
              </label>
              <select
                value={cfg.syncWithLabSettings ? labProfile.slangStyleId : cfg.slangStyleId}
                disabled={cfg.syncWithLabSettings}
                onChange={(e) =>
                  autopilot24hStore.updateConfig({
                    slangStyleId: e.target.value as SlangStyleId,
                  })
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#070b14] px-2.5 py-2 text-xs text-white disabled:opacity-70"
              >
                {SLANG_STYLE_PRESETS.map((sl) => (
                  <option key={sl.id} value={sl.id}>
                    {sl.shortLabel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Color Grading Video
              </label>
              <select
                value={cfg.syncWithLabSettings ? labProfile.colorGrade : cfg.colorGrade}
                disabled={cfg.syncWithLabSettings}
                onChange={(e) =>
                  autopilot24hStore.updateConfig({
                    colorGrade: e.target.value as ColorGradePreset,
                  })
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#070b14] px-2.5 py-2 text-xs text-white disabled:opacity-70"
              >
                {COLOR_GRADE_OPTIONS.map((cg) => (
                  <option key={cg.id} value={cg.id}>
                    {cg.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-300">
                Densitas Ilustrasi
              </label>
              <select
                value={cfg.aiImageDensity}
                onChange={(e) =>
                  autopilot24hStore.updateConfig({
                    aiImageDensity: e.target.value as AiImageDensityMode,
                  })
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#070b14] px-2.5 py-2 text-xs text-white"
              >
                {AI_IMAGE_DENSITY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.shortLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 4 Sakelar Otomasi Inti */}
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              {
                key: "autoGenerateVisuals" as const,
                label: "Auto-Generate Gambar AI",
                sub: "Cloudflare / HF / Pollinations / AI Horde",
              },
              {
                key: "autoGenerateVoice" as const,
                label: "Auto-Suara Ardi Edge TTS",
                sub: "id-ID-ArdiNeural natural (Rp 0)",
              },
              {
                key: "autoGenerateSeoThumbnail" as const,
                label: "Auto-Thumbnail Relevan + SEO",
                sub: "3 variasi A/B/C + nama file keyword",
              },
              {
                key: "autoPublishEnabled" as const,
                label: "Auto-Publish Setelah Selesai",
                sub: "Kirim ke Webhook / antrean sosmed",
              },
            ].map((item) => {
              const on = cfg[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() =>
                    autopilot24hStore.updateConfig({ [item.key]: !on })
                  }
                  className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition ${
                    on
                      ? "border-emerald-400/40 bg-emerald-500/10"
                      : "border-white/[0.08] bg-[#070b14]"
                  }`}
                >
                  <div>
                    <p className="text-[11px] font-bold text-white">
                      {item.label}
                    </p>
                    <p className="text-[10px] text-slate-400">{item.sub}</p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                      on
                        ? "bg-emerald-500/25 text-emerald-200"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {on ? "ON" : "OFF"}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Antrean Topik Prioritas Opsional */}
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="ap24-queue"
                className="text-[11px] font-semibold text-slate-300"
              >
                Antrean Topik Prioritas (Opsional — 1 topik per baris)
              </label>
              <button
                type="button"
                onClick={handleSaveQueue}
                className="rounded-md border border-cyan-400/35 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/25"
              >
                Simpan Antrean
              </button>
            </div>
            <textarea
              id="ap24-queue"
              rows={3}
              value={queueDraft}
              onChange={(e) => setQueueDraft(e.target.value)}
              placeholder="Kosongkan agar sistem membuat variasi topik otomatis tanpa batas dari Perintah Utama di atas..."
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#070b14] p-2.5 text-xs text-slate-200 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>
        </section>

        {/* Kanan: Auto-Publish Sosmed & Server Cron 24/7 */}
        <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#0c1220] p-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Send size={13} className="text-emerald-300" />
              Auto-Publish Sosmed &amp; Webhook
            </h2>
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 text-[10.5px] font-medium text-cyan-300 hover:text-cyan-200"
              >
                <Settings size={11} />
                API Key AI
              </button>
            )}
          </div>

          {/* Platform ON/OFF */}
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: "youtube", label: "YouTube" },
                { id: "tiktok", label: "TikTok" },
                { id: "instagram_reels", label: "IG Reels" },
              ] as const
            ).map((plat) => {
              const active = cfg.platforms[plat.id];
              return (
                <button
                  key={plat.id}
                  type="button"
                  onClick={() =>
                    autopilot24hStore.updateConfig({
                      platforms: { ...cfg.platforms, [plat.id]: !active },
                    })
                  }
                  className={`rounded-xl border px-2 py-2 text-center text-[11px] font-bold transition ${
                    active
                      ? "border-emerald-400/55 bg-emerald-500/20 text-emerald-100"
                      : "border-white/[0.08] bg-[#070b14] text-slate-400"
                  }`}
                >
                  {plat.label}
                  <span className="mt-0.5 block text-[9px] font-normal">
                    {active ? "AUTO ON" : "OFF"}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Webhook Auto-Publish URL */}
          <div>
            <label
              htmlFor="ap24-webhook"
              className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300"
            >
              <Webhook size={12} className="text-cyan-300" />
              Webhook URL Auto-Publish (Make.com / n8n / Zapier / API)
            </label>
            <div className="mt-1 flex gap-1.5">
              <input
                id="ap24-webhook"
                type="url"
                value={cfg.publishWebhookUrl}
                onChange={(e) =>
                  autopilot24hStore.updateConfig({
                    publishWebhookUrl: e.target.value,
                  })
                }
                placeholder="https://hook.make.com/... atau https://n8n.domain.com/webhook/..."
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#070b14] px-2.5 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="button"
                disabled={testingWebhook}
                onClick={() => void handleTestWebhook()}
                className="shrink-0 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-[11px] font-bold text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-50"
              >
                {testingWebhook ? "..." : "Tes"}
              </button>
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
              Setiap siklus selesai, paket lengkap (Topik, Naskah, Judul SEO, Nama File Thumbnail SEO, Caption, Hashtag, &amp; Tag) dikirim otomatis lewat relay server bebas CORS.
            </p>
          </div>

          {/* Mode Server Cron 24/7 (Meski Laptop Mati) */}
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/[0.06] p-3 text-[10.5px]">
            <p className="flex items-center gap-1.5 font-bold text-amber-200">
              <Zap size={12} />
              Tetap Jalan 24 Jam Meski Laptop Mati (Server Cron)
            </p>
            <p className="mt-1 leading-relaxed text-slate-300">
              Auto-Pilot di halaman ini berjalan terus selama tab browser terbuka. Agar tetap memproduksi &amp; mengirim ke Webhook <strong>24 jam nonstop meski komputer mati</strong>, setel <code className="text-amber-200">AUTOPILOT_MASTER_COMMAND</code> &amp; <code className="text-amber-200">PUBLISH_WEBHOOK_URL</code> di Vercel Env lalu panggil endpoint cron ini (via cron-job.org gratis / GitHub Actions):
            </p>
            <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#070b14] px-2 py-1.5">
              <code className="min-w-0 flex-1 truncate text-[10px] text-cyan-200">
                {cronUrl}
              </code>
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== "undefined" && navigator.clipboard) {
                    void navigator.clipboard.writeText(cronUrl);
                    setNotice("Endpoint Cron 24/7 berhasil disalin.");
                  }
                }}
                className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[10px] text-white hover:bg-white/20"
              >
                <Copy size={10} />
                Salin
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Riwayat Produksi Auto-Pilot 24 Jam */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0c1220] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold text-white">
            Riwayat Hasil Pabrik Konten 24 Jam ({snap.runs.length})
          </h2>
          {snap.runs.length > 0 && (
            <button
              type="button"
              onClick={() => autopilot24hStore.clearHistory()}
              className="inline-flex items-center gap-1 text-[10.5px] text-slate-400 hover:text-rose-300"
            >
              <Trash2 size={11} />
              Bersihkan Riwayat
            </button>
          )}
        </div>

        {snap.runs.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-white/10 bg-[#070b14] p-4 text-center text-xs text-slate-400">
            Belum ada siklus yang dijalankan. Klik <strong>Jalankan 1 Siklus Sekarang</strong> untuk menguji produksi otomatis penuh (Naskah + Visual AI + Suara Ardi + Thumbnail SEO + Auto-Publish).
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {snap.runs.map((run) => (
              <div
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#070b14] p-3"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {run.thumbnailPreviewDataUrl && (
                    <img
                      src={run.thumbnailPreviewDataUrl}
                      alt={run.topic}
                      className="h-14 w-24 shrink-0 rounded-lg border border-white/15 object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CheckCircle2
                        size={13}
                        className={
                          run.status === "completed"
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }
                      />
                      <p className="truncate text-xs font-bold text-white">
                        {run.topic}
                      </p>
                      <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] text-slate-300">
                        {run.sceneCount} scene · {run.visualPanelsReady} visual · {run.voiceScenesReady} suara
                      </span>
                      {typeof run.seoScore === "number" && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-emerald-200">
                          SEO {run.seoScore} ({run.seoGrade ?? "A"})
                        </span>
                      )}
                    </div>
                    {(run.visualStyleLabel || run.voiceEngineLabel) && (
                      <p className="mt-0.5 truncate text-[10px] text-cyan-200/80">
                        {[run.visualStyleLabel, run.voiceEngineLabel, run.slangStyleLabel]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                    {run.seoThumbnailFilename && (
                      <p className="mt-0.5 truncate font-mono text-[10px] text-amber-200/90">
                        Thumbnail Lab: {run.seoThumbnailFilename}
                      </p>
                    )}
                    <p className="mt-0.5 text-[10.5px] text-slate-400">
                      {run.publishDetail}
                    </p>
                  </div>
                </div>

                {run.projectId && (
                  <div className="flex items-center gap-1.5">
                    {onOpenEditor && (
                      <button
                        type="button"
                        onClick={() => onOpenEditor(run.projectId!)}
                        className="inline-flex items-center gap-1 rounded-lg border border-violet-400/40 bg-violet-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-violet-100 hover:bg-violet-500/25"
                      >
                        <Film size={12} />
                        Editor &amp; Render
                      </button>
                    )}
                    {onOpenThumbnail && (
                      <button
                        type="button"
                        onClick={() => onOpenThumbnail(run.projectId!)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/25"
                      >
                        <ImageIcon size={12} />
                        Thumbnail SEO
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
