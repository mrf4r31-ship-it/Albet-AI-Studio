import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
} from "react";
import {
  Download,
  Eye,
  Film,
  Image as ImageIcon,
  Loader2,
  Palette,
  RefreshCw,
  Send,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import { studioReferenceStore } from "../../agents/reference-style-dna.ts";
import {
  analyzeReferenceThumbnailImage,
  buildThumbnailSpecFromReference,
  generateAiThumbnailBackgroundFromReference,
  type ReferenceThumbnailAnalysis,
} from "../../agents/thumbnail-reference-client.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
} from "../../agents/task-orchestrator.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import { buildExportSlug, deriveProjectRecords } from "./office-utils.ts";
import { triggerUrlDownload } from "./session-video-store.ts";
import {
  THUMBNAIL_ACCENT_PALETTE,
  THUMBNAIL_ARCHETYPE_OPTIONS,
  buildAntiAiThumbnailSpecFromTopic,
  buildThumbnailVariations,
  renderAntiAiThumbnail,
  type ThumbnailArchetype,
  type ThumbnailAspect,
  type ThumbnailSpec,
} from "./thumbnail-engine.ts";

export interface ThumbnailLabProps {
  initialProjectId?: string | null;
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  onOpenEditor?: (projectId: string) => void;
  onOpenAutoPublish?: (projectId: string) => void;
}

function loadHtmlImage(url?: string): Promise<HTMLImageElement | null> {
  if (!url) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(url)) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function ThumbnailLab({
  initialProjectId = null,
  store = taskStore,
  orchestrator = taskOrchestrator,
  onOpenEditor,
  onOpenAutoPublish,
}: ThumbnailLabProps) {
  const snapshot = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.getSnapshot(),
    () => store.getSnapshot(),
  );
  const projectsSnapshot = useSyncExternalStore(
    (listener) => orchestrator.subscribe(listener),
    () => orchestrator.getProjectsSnapshot(),
    () => orchestrator.getProjectsSnapshot(),
  );
  const studioRefState = useSyncExternalStore(
    (listener) => studioReferenceStore.subscribe(listener),
    () => studioReferenceStore.getSnapshot(),
    () => studioReferenceStore.getSnapshot(),
  );

  const records = deriveProjectRecords(snapshot.tasks, projectsSnapshot).filter(
    (rec) => Boolean(rec.context?.artifacts.script),
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    initialProjectId,
  );
  const activeRecord =
    records.find((r) => r.projectId === selectedProjectId) ?? records[0];

  const [spec, setSpec] = useState<ThumbnailSpec>(() =>
    buildAntiAiThumbnailSpecFromTopic(
      activeRecord?.topic ?? "Rahasia Konten Viral Albet AI Studio",
      activeRecord && activeRecord.durationSeconds >= 180 ? "16:9" : "16:9",
    ),
  );
  const [mobilePreview, setMobilePreview] = useState(false);
  const [variationSpecs, setVariationSpecs] = useState<ThumbnailSpec[]>([]);
  const [subjectImageUrl, setSubjectImageUrl] = useState<string | undefined>(
    undefined,
  );
  const [bgImageUrl, setBgImageUrl] = useState<string | undefined>(undefined);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [refThumbAnalysis, setRefThumbAnalysis] =
    useState<ReferenceThumbnailAnalysis | null>(null);
  const [refBusyLabel, setRefBusyLabel] = useState<string | null>(null);

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const variationCanvasRefs = useRef<Array<HTMLCanvasElement | null>>([]);
  const subjectInputRef = useRef<HTMLInputElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const refThumbInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());

  const sceneCandidateImages: Array<{ label: string; url: string }> = [];
  for (const s of activeRecord?.context?.artifacts.script?.scenes ?? []) {
    const candidate =
      s.media?.kind === "image" ? s.media.url : s.media?.previewImageUrl;
    if (candidate) {
      sceneCandidateImages.push({
        label: `Scene ${s.sceneNumber}: ${s.label}`,
        url: candidate,
      });
    }
  }

  const defaultBgCandidateUrl = sceneCandidateImages[0]?.url;

  useEffect(() => {
    const tracked = objectUrlsRef.current;
    return () => {
      if (
        typeof URL !== "undefined" &&
        typeof URL.revokeObjectURL === "function"
      ) {
        for (const u of tracked) {
          URL.revokeObjectURL(u);
        }
        tracked.clear();
      }
    };
  }, []);

  // Render kanvas utama + 3 variasi A/B secara reaktif
  useEffect(() => {
    let cancelled = false;
    const renderAll = async () => {
      const [subImg, bgImg] = await Promise.all([
        loadHtmlImage(subjectImageUrl),
        loadHtmlImage(bgImageUrl ?? defaultBgCandidateUrl),
      ]);
      if (cancelled) {
        return;
      }

      const canvas = mainCanvasRef.current;
      if (canvas) {
        canvas.width = spec.aspect === "9:16" ? 1080 : 1280;
        canvas.height = spec.aspect === "9:16" ? 1920 : 720;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          renderAntiAiThumbnail(ctx, spec, {
            subject: subImg,
            background: bgImg,
          });
        }
      }

      variationSpecs.forEach((varSpec, idx) => {
        const vCanvas = variationCanvasRefs.current[idx];
        if (!vCanvas) {
          return;
        }
        vCanvas.width = varSpec.aspect === "9:16" ? 540 : 640;
        vCanvas.height = varSpec.aspect === "9:16" ? 960 : 360;
        const vCtx = vCanvas.getContext("2d");
        if (vCtx) {
          renderAntiAiThumbnail(vCtx, varSpec, {
            subject: subImg,
            background: bgImg,
          });
        }
      });
    };

    void renderAll();
    return () => {
      cancelled = true;
    };
  }, [spec, variationSpecs, subjectImageUrl, bgImageUrl, defaultBgCandidateUrl]);

  const handleLoadFromProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    const found = records.find((r) => r.projectId === projectId);
    if (found) {
      setSpec((prev) => ({
        ...buildAntiAiThumbnailSpecFromTopic(found.topic, prev.aspect),
        archetype: prev.archetype,
        showSafeZone: prev.showSafeZone,
      }));
    }
  };

  const handleUploadImage = (
    event: ChangeEvent<HTMLInputElement>,
    target: "subject" | "bg",
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/")) {
      return;
    }
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.add(url);
    if (target === "subject") {
      setSubjectImageUrl(url);
    } else {
      setBgImageUrl(url);
    }
  };

  const handleUploadReferenceThumbnail = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/")) {
      return;
    }
    setRefBusyLabel("Desainer Thumbnail AI sedang membedah palet & arketipe referensi...");
    setExportFeedback(null);
    try {
      const analysis = await analyzeReferenceThumbnailImage(file);
      if (analysis.previewUrl) {
        objectUrlsRef.current.add(analysis.previewUrl);
      }
      setRefThumbAnalysis(analysis);

      const script = activeRecord?.context?.artifacts.script;
      const hookText =
        script && script.hooks.length > 0
          ? (script.hooks.find((h) => h.id === script.selectedHookId)?.text ??
              script.hooks[0]?.text)
          : undefined;
      const clonedSpec = buildThumbnailSpecFromReference({
        topic: activeRecord?.topic ?? `${spec.headlineTop} ${spec.headlineAccent}`,
        hookText,
        imageRefAnalysis: analysis,
        videoRefDna: studioRefState.activeReferenceDna,
        fallbackAspect: spec.aspect,
      });
      setSpec((prev) => ({
        ...clonedSpec,
        showSafeZone: prev.showSafeZone,
      }));
      setVariationSpecs(buildThumbnailVariations(clonedSpec));
      setExportFeedback(
        `Gaya referensi "${file.name}" berhasil dikloning! Arketipe: ${analysis.suggestedArchetype} · Aksen ${analysis.accentColor} · 3 variasi A/B diperbarui.`,
      );
    } catch (err) {
      setExportFeedback(
        err instanceof Error
          ? err.message
          : "Gagal membedah gambar thumbnail referensi.",
      );
    } finally {
      setRefBusyLabel(null);
    }
  };

  const handleSyncFromVideoReferenceDna = () => {
    const dna = studioRefState.activeReferenceDna;
    if (!dna) {
      setExportFeedback(
        "Belum ada Video Referensi aktif di sidebar Studio. Pilih preset atau unggah video referensi terlebih dahulu.",
      );
      return;
    }
    const script = activeRecord?.context?.artifacts.script;
    const hookText =
      script && script.hooks.length > 0
        ? (script.hooks.find((h) => h.id === script.selectedHookId)?.text ??
            script.hooks[0]?.text)
        : undefined;
    const clonedSpec = buildThumbnailSpecFromReference({
      topic: activeRecord?.topic ?? `${spec.headlineTop} ${spec.headlineAccent}`,
      hookText,
      videoRefDna: dna,
      imageRefAnalysis: refThumbAnalysis,
      fallbackAspect: spec.aspect,
    });
    setSpec((prev) => ({
      ...clonedSpec,
      showSafeZone: prev.showSafeZone,
    }));
    setVariationSpecs(buildThumbnailVariations(clonedSpec));
    setExportFeedback(
      `Thumbnail disinkronkan dengan DNA Video Referensi "${dna.label}" (${dna.aspectRatio}).`,
    );
  };

  const handleGenerateAiBgFromReference = async () => {
    setRefBusyLabel(
      "Desainer Thumbnail AI sedang merender latar visual sesuai referensi...",
    );
    setExportFeedback(null);
    try {
      const result = await generateAiThumbnailBackgroundFromReference({
        topic: activeRecord?.topic ?? `${spec.headlineTop} ${spec.headlineAccent}`,
        spec,
        imageRefAnalysis: refThumbAnalysis,
        videoRefDna: studioRefState.activeReferenceDna,
      });
      setBgImageUrl(result.imageUrl);
      setExportFeedback(
        result.notice ?? `Latar visual thumbnail berhasil dibuat (${result.modelUsed}).`,
      );
    } catch (err) {
      setExportFeedback(
        err instanceof Error
          ? err.message
          : "Gagal menghasilkan latar visual AI sesuai referensi.",
      );
    } finally {
      setRefBusyLabel(null);
    }
  };

  const handleClearReferenceClone = () => {
    setRefThumbAnalysis(null);
    setSpec((prev) => ({
      ...prev,
      customBgPrimary: undefined,
      customBgSecondary: undefined,
      headlineColor: undefined,
      referenceLabel: undefined,
    }));
    setExportFeedback("Kloning warna referensi dihapus — kembali ke palet studio standar.");
  };

  const handleExport = (format: "png" | "jpeg") => {
    const canvas = mainCanvasRef.current;
    if (!canvas) {
      return;
    }
    const mime = format === "png" ? "image/png" : "image/jpeg";
    const quality = format === "jpeg" ? 0.92 : undefined;
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          return;
        }
        const url = URL.createObjectURL(blob);
        const slug = buildExportSlug(
          activeRecord?.topic ?? spec.headlineTop,
          activeRecord?.projectId ?? "thumb",
        );
        const ratioTag = spec.aspect === "9:16" ? "9x16" : "16x9";
        const ext = format === "png" ? "png" : "jpg";
        const fileName = `${slug}-thumbnail-${ratioTag}.${ext}`;
        triggerUrlDownload(url, fileName);
        setTimeout(() => URL.revokeObjectURL(url), 4_000);
        const sizeKb = Math.round(blob.size / 1024);
        setExportFeedback(
          `Thumbnail ${fileName} (${sizeKb} KB · siap unggah YouTube < 2 MB) diunduh.`,
        );
      },
      mime,
      quality,
    );
  };

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1.5 text-[10px] font-semibold tracking-[0.2em] text-amber-300">
            ANTI-AI MODULAR THUMBNAIL LAB
          </p>
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
            Studio Thumbnail High-CTR (Rp0 Canvas Engine)
          </h1>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            Rakit thumbnail berlapis bergaya editor profesional (4 Archetype, 3 Variasi A/B, Safe-Zone Durasi YouTube, dan Uji Layar HP 160×90 px).
          </p>
        </div>

        {records.length > 0 && activeRecord && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="thumb-project-select" className="sr-only">
              Pilih proyek untuk thumbnail
            </label>
            <select
              id="thumb-project-select"
              value={activeRecord.projectId}
              onChange={(event) => handleLoadFromProject(event.target.value)}
              className="max-w-[300px] rounded-lg border border-white/[0.1] bg-[#0c1220] px-3 py-2 text-xs text-white focus:border-amber-400/60 focus:outline-none"
            >
              {records.map((rec) => (
                <option key={rec.projectId} value={rec.projectId}>
                  {rec.topic}
                </option>
              ))}
            </select>
            {onOpenEditor && (
              <button
                type="button"
                onClick={() => onOpenEditor(activeRecord.projectId)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0c1220] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-violet-400/45 hover:text-white"
              >
                <Film size={13} aria-hidden="true" className="text-violet-300" />
                Kembali ke Editor
              </button>
            )}
            {onOpenAutoPublish && (
              <button
                type="button"
                onClick={() => onOpenAutoPublish(activeRecord.projectId)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/25"
              >
                <Send size={13} aria-hidden="true" />
                Lanjut Auto-Publish
              </button>
            )}
          </div>
        )}
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* Panel Kontrol Kiri */}
        <section className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0c1220] p-4">
          {/* Kloning Gaya Thumbnail Referensi (Desainer Thumbnail AI) */}
          <div className="space-y-2.5 rounded-xl border border-amber-400/25 bg-amber-500/[0.06] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Palette size={14} className="text-amber-300" aria-hidden="true" />
                <span className="text-xs font-semibold text-amber-100">
                  Kloning Gaya Thumbnail Referensi
                </span>
              </div>
              {spec.referenceLabel && (
                <button
                  type="button"
                  onClick={handleClearReferenceClone}
                  title="Reset kloning referensi"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <Trash2 size={11} aria-hidden="true" />
                  Reset
                </button>
              )}
            </div>

            <p className="text-[11px] leading-4 text-slate-300">
              Unggah contoh thumbnail (PNG/JPG) atau sinkron dari Video Referensi agar palet warna, mood, arketipe &amp; latar AI meniru gaya acuan.
            </p>

            <input
              ref={refThumbInputRef}
              type="file"
              accept="image/*"
              onChange={(event) => void handleUploadReferenceThumbnail(event)}
              className="hidden"
            />

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={Boolean(refBusyLabel)}
                onClick={() => refThumbInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 py-2 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30 disabled:opacity-50"
              >
                <Upload size={12} aria-hidden="true" />
                Upload Referensi
              </button>
              <button
                type="button"
                disabled={Boolean(refBusyLabel) || !studioRefState.activeReferenceDna}
                onClick={handleSyncFromVideoReferenceDna}
                title={
                  studioRefState.activeReferenceDna
                    ? `Sinkron DNA: ${studioRefState.activeReferenceDna.label}`
                    : "Aktifkan Video Referensi di Sidebar Studio dulu"
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-2 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-40"
              >
                <RefreshCw size={12} aria-hidden="true" />
                Sinkron DNA Video
              </button>
            </div>

            {refThumbAnalysis && (
              <div className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#080d18] p-2">
                {refThumbAnalysis.previewUrl && (
                  <img
                    src={refThumbAnalysis.previewUrl}
                    alt={`Referensi ${refThumbAnalysis.fileName}`}
                    className="h-11 w-16 shrink-0 rounded object-cover border border-white/15"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-[10px] font-semibold text-white">
                    {refThumbAnalysis.fileName}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300">
                    <span className="inline-flex items-center gap-1">
                      <span
                        className="size-2.5 rounded-full border border-white/30"
                        style={{ backgroundColor: refThumbAnalysis.dominantBgColor }}
                      />
                      Bg
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span
                        className="size-2.5 rounded-full border border-white/30"
                        style={{ backgroundColor: refThumbAnalysis.accentColor }}
                      />
                      Aksen
                    </span>
                    <span className="rounded bg-amber-400/15 px-1 text-[9px] text-amber-200">
                      {refThumbAnalysis.suggestedArchetype}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={Boolean(refBusyLabel)}
              onClick={() => void handleGenerateAiBgFromReference()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-600 px-3 py-2 text-[11px] font-semibold text-white hover:brightness-110 disabled:opacity-50"
            >
              {refBusyLabel ? (
                <Loader2 size={12} className="animate-spin" aria-hidden="true" />
              ) : (
                <Wand2 size={12} aria-hidden="true" />
              )}
              {refBusyLabel ? "Memproses Latar Referensi..." : "Generate Latar AI Sesuai Referensi"}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-white/[0.08] bg-[#080d18] p-1 text-xs">
            {(["16:9", "9:16"] as const).map((ratio) => (
              <button
                key={ratio}
                type="button"
                aria-pressed={spec.aspect === ratio}
                onClick={() =>
                  setSpec((prev) => ({ ...prev, aspect: ratio as ThumbnailAspect }))
                }
                className={`rounded-md py-1.5 font-semibold transition-colors ${
                  spec.aspect === ratio
                    ? "bg-amber-400/20 text-amber-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {ratio === "16:9" ? "YouTube 16:9" : "Shorts 9:16"}
              </button>
            ))}
          </div>

          <div>
            <label
              htmlFor="thumb-archetype-select"
              className="mb-1 block text-xs font-medium text-slate-200"
            >
              4 Archetype Layout Anti-AI
            </label>
            <select
              id="thumb-archetype-select"
              value={spec.archetype}
              onChange={(event) =>
                setSpec((prev) => ({
                  ...prev,
                  archetype: event.target.value as ThumbnailArchetype,
                }))
              }
              className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-2 text-xs text-white focus:border-amber-400/60 focus:outline-none"
            >
              {THUMBNAIL_ARCHETYPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2.5">
            <div>
              <label
                htmlFor="thumb-headline-top"
                className="mb-1 block text-xs font-medium text-slate-200"
              >
                Baris Atas (1–2 Kata Tajam)
              </label>
              <input
                id="thumb-headline-top"
                type="text"
                maxLength={22}
                value={spec.headlineTop}
                onChange={(event) =>
                  setSpec((prev) => ({
                    ...prev,
                    headlineTop: event.target.value,
                  }))
                }
                className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-1.5 text-xs font-bold uppercase text-white focus:border-amber-400/60 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="thumb-headline-accent"
                className="mb-1 block text-xs font-medium text-slate-200"
              >
                Baris Sorotan Stabilo (1–2 Kata)
              </label>
              <input
                id="thumb-headline-accent"
                type="text"
                maxLength={22}
                value={spec.headlineAccent}
                onChange={(event) =>
                  setSpec((prev) => ({
                    ...prev,
                    headlineAccent: event.target.value,
                  }))
                }
                className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-1.5 text-xs font-bold uppercase text-amber-200 focus:border-amber-400/60 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="thumb-badge-text"
                className="mb-1 block text-xs font-medium text-slate-200"
              >
                Badge Atas
              </label>
              <input
                id="thumb-badge-text"
                type="text"
                maxLength={18}
                value={spec.badgeText}
                onChange={(event) =>
                  setSpec((prev) => ({
                    ...prev,
                    badgeText: event.target.value,
                  }))
                }
                className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-1.5 text-xs uppercase text-slate-200 focus:border-amber-400/60 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-200">
              Warna Aksen Kontras
            </p>
            <div className="flex flex-wrap gap-2">
              {THUMBNAIL_ACCENT_PALETTE.map((swatch) => (
                <button
                  key={swatch.hex}
                  type="button"
                  onClick={() =>
                    setSpec((prev) => ({ ...prev, accentColor: swatch.hex }))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-medium ${
                    spec.accentColor === swatch.hex
                      ? "border-white text-white"
                      : "border-white/10 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <span
                    className="size-3 rounded-full"
                    style={{ backgroundColor: swatch.hex }}
                  />
                  {swatch.label}
                </button>
              ))}
            </div>
          </div>

          {/* Unggah Foto Ekspresi & Latar */}
          <div className="space-y-2 border-t border-white/[0.06] pt-3">
            <input
              ref={subjectInputRef}
              type="file"
              accept="image/*"
              onChange={(event) => handleUploadImage(event, "subject")}
              className="hidden"
            />
            <input
              ref={bgInputRef}
              type="file"
              accept="image/*"
              onChange={(event) => handleUploadImage(event, "bg")}
              className="hidden"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => subjectInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-2 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/25"
              >
                <Upload size={12} aria-hidden="true" />
                Foto Subjek
              </button>
              <button
                type="button"
                onClick={() => bgInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-2 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/25"
              >
                <ImageIcon size={12} aria-hidden="true" />
                Foto Latar
              </button>
            </div>
            {sceneCandidateImages.length > 0 && (
              <button
                type="button"
                onClick={() => setBgImageUrl(sceneCandidateImages[0].url)}
                className="w-full rounded-md border border-white/10 bg-[#080d18] px-2.5 py-1.5 text-[10px] text-slate-300 hover:text-white"
              >
                Pakai Visual B-Roll Proyek ({sceneCandidateImages[0].label})
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2 border-t border-white/[0.06] pt-3">
            <button
              type="button"
              aria-pressed={spec.showSafeZone}
              onClick={() =>
                setSpec((prev) => ({
                  ...prev,
                  showSafeZone: !prev.showSafeZone,
                }))
              }
              className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                spec.showSafeZone
                  ? "border-rose-400/45 bg-rose-500/15 text-rose-100"
                  : "border-white/10 bg-[#080d18] text-slate-300"
              }`}
            >
              <ShieldAlert size={12} aria-hidden="true" />
              Safe-Zone YT
            </button>
            <button
              type="button"
              aria-pressed={mobilePreview}
              onClick={() => setMobilePreview((prev) => !prev)}
              className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                mobilePreview
                  ? "border-cyan-400/45 bg-cyan-500/15 text-cyan-100"
                  : "border-white/10 bg-[#080d18] text-slate-300"
              }`}
            >
              <Smartphone size={12} aria-hidden="true" />
              Skala HP
            </button>
          </div>

          <button
            type="button"
            onClick={() => setVariationSpecs(buildThumbnailVariations(spec))}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-400 to-orange-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition-opacity hover:opacity-95"
          >
            <Sparkles size={13} aria-hidden="true" />
            Generate 3 Variasi A/B Sekali Klik
          </button>
        </section>

        {/* Pratinjau Kanvas Utama & Galeri A/B */}
        <section className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0c1220] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <Eye size={14} className="text-amber-300" aria-hidden="true" />
                Pratinjau Kanvas ({spec.aspect === "9:16" ? "1080×1920" : "1280×720"})
              </span>
              {spec.referenceLabel && (
                <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-medium text-amber-200">
                  {spec.referenceLabel}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleExport("jpeg")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                <Download size={13} aria-hidden="true" />
                Unduh .JPG (&lt; 2 MB)
              </button>
              <button
                type="button"
                onClick={() => handleExport("png")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#080d18] px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/[0.06]"
              >
                <Download size={13} aria-hidden="true" />
                Unduh .PNG
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.06] bg-[#070b14] p-4">
            <canvas
              ref={mainCanvasRef}
              className={`rounded-lg border border-white/15 shadow-2xl ${
                mobilePreview
                  ? spec.aspect === "9:16"
                    ? "h-[180px] w-[101px]"
                    : "h-[90px] w-[160px]"
                  : spec.aspect === "9:16"
                    ? "max-h-[480px] w-auto"
                    : "w-full max-w-[740px]"
              }`}
            />
            {mobilePreview && (
              <p className="mt-2 text-[11px] text-cyan-200">
                Mode Uji Layar HP (160×90 px): pastikan teks 2–4 kata tetap terbaca jelas seketika.
              </p>
            )}
          </div>

          {exportFeedback && (
            <p
              role="status"
              className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
            >
              {exportFeedback}
            </p>
          )}

          {variationSpecs.length > 0 && (
            <div className="space-y-2 border-t border-white/[0.06] pt-4">
              <p className="text-xs font-semibold text-amber-200">
                3 Variasi A/B Siap Pakai (klik kartu untuk menerapkan)
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                {variationSpecs.map((vSpec, idx) => (
                  <button
                    key={`${vSpec.archetype}-${idx}`}
                    type="button"
                    onClick={() => setSpec(vSpec)}
                    className={`overflow-hidden rounded-lg border bg-[#080d18] p-2 text-left transition-all ${
                      spec.archetype === vSpec.archetype
                        ? "border-amber-400 ring-2 ring-amber-400/30"
                        : "border-white/10 hover:border-white/30"
                    }`}
                  >
                    <canvas
                      ref={(el) => {
                        variationCanvasRefs.current[idx] = el;
                      }}
                      className="w-full rounded"
                    />
                    <p className="mt-1.5 truncate text-[10px] font-semibold text-slate-200">
                      Variasi {String.fromCharCode(65 + idx)} ·{" "}
                      {THUMBNAIL_ARCHETYPE_OPTIONS.find(
                        (o) => o.id === vSpec.archetype,
                      )?.label.split(" ")[0] ?? vSpec.archetype}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default ThumbnailLab;
