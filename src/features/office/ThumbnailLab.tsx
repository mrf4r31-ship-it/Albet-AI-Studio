import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal2,
  Image as ImageIcon,
  Layers,
  Loader2,
  MoveRight,
  Palette,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Smartphone,
  Square,
  Trash2,
  Type,
  Undo2,
  Upload,
  Wand2,
} from "lucide-react";
import {
  AI_IMAGE_STYLE_GROUPS,
  AI_IMAGE_STYLE_PRESETS,
  getPreferredAiImageStyle,
  savePreferredAiImageStyle,
  subscribePreferredAiImageStyle,
  type AiImageStyleId,
} from "../../agents/ai-image-client.ts";
import {
  getCustomAiImageStylesSnapshot,
  subscribeCustomAiImageStyles,
} from "../../agents/custom-image-style-store.ts";
import { studioReferenceStore } from "../../agents/reference-style-dna.ts";
import {
  generateThumbnailHeadlineSet,
  type GeneratedThumbnailHeadline,
} from "../../agents/thumbnail-headline-llm.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
} from "../../agents/task-orchestrator.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import {
  deconstructReferenceThumbnailToDocument,
  generateAiThumbnailBackgroundFromReference,
  type ReferenceThumbnailAnalysis,
} from "../../agents/thumbnail-reference-client.ts";
import { deriveProjectRecords } from "./office-utils.ts";
import {
  buildSeoThumbnailFilename,
  buildSeoThumbnailPackage,
  evaluateThumbnailSeoScore,
  type ThumbnailSeoVariation,
} from "./thumbnail-seo.ts";
import { triggerUrlDownload } from "./session-video-store.ts";
import { preloadManhwaMascotSprites } from "./puppet-engine.ts";
import {
  THUMBNAIL_ACCENT_PALETTE,
  THUMBNAIL_ARCHETYPE_OPTIONS,
  buildAntiAiThumbnailSpecFromTopic,
  createNewImageLayer,
  createNewShapeLayer,
  createNewTextLayer,
  createThumbnailDocumentFromSpec,
  hitTestThumbnailLayer,
  renderThumbnailDocument,
  resolveThumbnailCanvasSize,
  type ThumbnailArchetype,
  type ThumbnailAspect,
  type ThumbnailDocument,
  type ThumbnailFontStyle,
  type ThumbnailImageLayer,
  type ThumbnailLayer,
  type ThumbnailScrimMode,
  type ThumbnailShapeLayer,
  type ThumbnailTextLayer,
} from "./thumbnail-engine.ts";

export interface ThumbnailLabProps {
  initialProjectId?: string | null;
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  onOpenEditor?: (projectId: string) => void;
  onOpenAutoPublish?: (projectId: string) => void;
}

type LabLeftTab = "seo" | "layers" | "clone";

const FONT_STYLE_OPTIONS: readonly { id: ThumbnailFontStyle; label: string }[] = [
  { id: "montserrat", label: "Montserrat Black (Modern)" },
  { id: "anton", label: "Anton Display (Raksasa)" },
  { id: "poppins", label: "Poppins ExtraBold (Clean)" },
  { id: "impact", label: "Impact / Display Tebal" },
  { id: "sans", label: "Modern Sans Tebal" },
  { id: "comic", label: "Komik / Webcomic" },
  { id: "mono", label: "Mono" },
];

const SCRIM_OPTIONS: readonly { id: ThumbnailScrimMode; label: string }[] = [
  { id: "left", label: "Gelap Kiri" },
  { id: "split_vs", label: "Split VS (Merah vs Hijau)" },
  { id: "bottom", label: "Gelap Bawah" },
  { id: "radial", label: "Vignette Tepi" },
  { id: "none", label: "Tanpa Gelap" },
];

function loadCorsSafeImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(url)) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () => {
      // Coba ulang tanpa crossOrigin untuk URL lokal/preview tertentu agar tetap tampil
      if (/^https?:\/\//i.test(url)) {
        const retry = new Image();
        retry.onload = () => resolve(retry);
        retry.onerror = () => resolve(null);
        retry.src = url;
      } else {
        resolve(null);
      }
    };
    img.src = url;
  });
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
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
  const preferredStyleId = useSyncExternalStore(
    (listener) => subscribePreferredAiImageStyle(listener),
    () => getPreferredAiImageStyle(),
    () => getPreferredAiImageStyle(),
  );
  const customAiStyles = useSyncExternalStore(
    (listener) => subscribeCustomAiImageStyles(listener),
    () => getCustomAiImageStylesSnapshot(),
    () => getCustomAiImageStylesSnapshot(),
  );

  const records = useMemo(
    () =>
      deriveProjectRecords(snapshot.tasks, projectsSnapshot).filter((rec) =>
        Boolean(rec.context?.artifacts.script),
      ),
    [snapshot.tasks, projectsSnapshot],
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    initialProjectId,
  );
  const activeRecord =
    records.find((r) => r.projectId === selectedProjectId) ?? records[0];

  const sceneCandidateImages = useMemo(() => {
    const list: Array<{ label: string; url: string }> = [];
    for (const s of activeRecord?.context?.artifacts.script?.scenes ?? []) {
      const candidate =
        s.media?.kind === "image" ? s.media.url : s.media?.previewImageUrl;
      if (candidate) {
        list.push({
          label: `Scene ${s.sceneNumber}: ${s.label}`,
          url: candidate,
        });
      }
    }
    return list;
  }, [activeRecord]);

  const activeTopic =
    activeRecord?.topic ?? "Cara Mengatur Waktu Belajar 45 Menit Anti Burnout";
  const activeNarrationSummary = useMemo(
    () =>
      (activeRecord?.context?.artifacts.script?.scenes ?? [])
        .map((s) => `${s.onScreenText} ${s.narration}`)
        .join(" ")
        .slice(0, 1400),
    [activeRecord],
  );
  const activeFallbackCandidates = useMemo(() => {
    const script = activeRecord?.context?.artifacts.script;
    if (!script) return [] as string[];
    const list: string[] = [];
    for (const h of script.hooks ?? []) {
      if (h?.text?.trim()) list.push(h.text.trim());
    }
    for (const s of script.scenes ?? []) {
      if (s?.onScreenText?.trim()) list.push(s.onScreenText.trim());
    }
    return list.slice(0, 8);
  }, [activeRecord]);

  const [selectedSeoVarId, setSelectedSeoVarId] = useState<"A" | "B" | "C">("A");
  const bgRegenNonceRef = useRef<number>(0);
  const [lastBgPromptDebug, setLastBgPromptDebug] = useState<{
    headline: string;
    prompt: string;
    seed?: number;
  } | null>(null);
  const [aiHeadlineState, setAiHeadlineState] = useState<{
    topic: string;
    items: readonly GeneratedThumbnailHeadline[];
  } | null>(null);
  const aiHeadlines =
    aiHeadlineState && aiHeadlineState.topic === activeTopic
      ? aiHeadlineState.items
      : undefined;

  const [doc, setDoc] = useState<ThumbnailDocument>(() => {
    const initialAspect: ThumbnailAspect =
      studioRefState.aspectRatio === "9:16" ? "9:16" : "16:9";
    const initialSeo = buildSeoThumbnailPackage({
      topic: activeTopic,
      narration: activeNarrationSummary,
      aspect: initialAspect,
      backgroundImageUrl: sceneCandidateImages[0]?.url,
      fallbackCandidates: activeFallbackCandidates,
    });
    return createThumbnailDocumentFromSpec(initialSeo.variations[0].spec, {
      backgroundImageUrl: sceneCandidateImages[0]?.url,
    });
  });

  const seoPackage = useMemo(
    () =>
      buildSeoThumbnailPackage({
        topic: activeTopic,
        narration: activeNarrationSummary,
        aspect: doc.aspect,
        backgroundImageUrl: doc.background.imageUrl ?? sceneCandidateImages[0]?.url,
        headlines: aiHeadlines,
        fallbackCandidates: activeFallbackCandidates,
      }),
    [
      activeTopic,
      activeNarrationSummary,
      doc.aspect,
      doc.background.imageUrl,
      sceneCandidateImages,
      aiHeadlines,
      activeFallbackCandidates,
    ],
  );
  const activeSeoVariation =
    seoPackage.variations.find((v) => v.id === selectedSeoVarId) ??
    seoPackage.variations[0];
  const seoAudit = useMemo(
    () =>
      evaluateThumbnailSeoScore(
        doc,
        activeTopic,
        activeSeoVariation.companionTitle,
      ),
    [doc, activeTopic, activeSeoVariation.companionTitle],
  );

  const [undoStack, setUndoStack] = useState<ThumbnailDocument[]>([]);
  // Default null agar pratinjau thumbnail otomatis langsung bersih tanpa kotak seleksi biru putus-putus
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const autoHeadlineTopicRef = useRef<string | null>(null);
  const [leftTab, setLeftTab] = useState<LabLeftTab>("seo");
  const [mobilePreview, setMobilePreview] = useState(false);
  const [refThumbAnalysis, setRefThumbAnalysis] =
    useState<ReferenceThumbnailAnalysis | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [imageCacheVersion, setImageCacheVersion] = useState(0);

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const refThumbInputRef = useRef<HTMLInputElement | null>(null);
  const bgUploadInputRef = useRef<HTMLInputElement | null>(null);
  const layerImgUploadRef = useRef<HTMLInputElement | null>(null);
  const replaceLayerImgRef = useRef<HTMLInputElement | null>(null);
  const loadedImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const dragStateRef = useRef<{
    layerId: string;
    pointerId: number;
    startCanvasX: number;
    startCanvasY: number;
    origX: number;
    origY: number;
    snapshotPushed: boolean;
  } | null>(null);

  const selectedLayer: ThumbnailLayer | null =
    doc.layers.find((layer) => layer.id === selectedLayerId) ?? null;

  const docRef = useRef<ThumbnailDocument>(doc);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);

  const commitDocUpdate = useCallback(
    (updater: (prev: ThumbnailDocument) => ThumbnailDocument, saveUndo = true) => {
      const currentDoc = docRef.current;
      const nextDoc = updater(currentDoc);
      if (saveUndo && nextDoc !== currentDoc) {
        setUndoStack((hist) => [...hist.slice(-19), currentDoc]);
      }
      setDoc(nextDoc);
    },
    [setDoc, setUndoStack],
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((hist) => hist.slice(0, -1));
    setDoc(previous);
    setFeedback("Perubahan terakhir dibatalkan (Undo).");
  };

  // Preload aset cutout RGBA Maskot Korean Manhwa v4.0 + pastikan Google Fonts siap sebelum render kanvas
  useEffect(() => {
    let active = true;
    void preloadManhwaMascotSprites().then(() => {
      if (active) {
        setImageCacheVersion((v) => v + 1);
      }
    });
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (active) {
          setImageCacheVersion((v) => v + 1);
        }
      });
    }
    return () => {
      active = false;
    };
  }, []);

  // Bersihkan seluruh Object URL saat unmount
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

  // Otomatis tulis headline thumbnail utuh (3-5 kata) via LLM saat membuka Thumbnail Lab atau berganti proyek
  useEffect(() => {
    const trimmedTopic = activeTopic.trim();
    if (!trimmedTopic || autoHeadlineTopicRef.current === trimmedTopic) {
      return;
    }
    autoHeadlineTopicRef.current = trimmedTopic;
    let cancelled = false;

    void generateThumbnailHeadlineSet({
      topic: trimmedTopic,
      narration: activeNarrationSummary,
      fallbackCandidates: activeFallbackCandidates,
    })
      .then((items) => {
        if (cancelled) return;
        setAiHeadlineState({ topic: trimmedTopic, items });

        setDoc((prev) => {
          const pkg = buildSeoThumbnailPackage({
            topic: trimmedTopic,
            narration: activeNarrationSummary,
            aspect: prev.aspect,
            backgroundImageUrl: prev.background.imageUrl ?? sceneCandidateImages[0]?.url,
            headlines: items,
            fallbackCandidates: activeFallbackCandidates,
          });
          const target =
            pkg.variations.find((v) => v.id === selectedSeoVarId) ?? pkg.variations[0];
          const existingSubject = prev.layers.find(
            (l): l is ThumbnailImageLayer => l.kind === "image" && Boolean(l.imageUrl),
          );
          return createThumbnailDocumentFromSpec(target.spec, {
            backgroundImageUrl: prev.background.imageUrl ?? sceneCandidateImages[0]?.url,
            subjectImageUrl: existingSubject?.imageUrl,
            referencePrompt: prev.referencePrompt,
            referenceAnalysisMode: prev.referenceAnalysisMode,
          });
        });
        setSelectedLayerId(null);
      })
      .catch(() => {
        // Fallback klausa pendek utuh sudah aktif di kanvas
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeTopic,
    activeNarrationSummary,
    activeFallbackCandidates,
    sceneCandidateImages,
    selectedSeoVarId,
  ]);

  // Preload seluruh URL gambar (latar + setiap image layer) secara aman & non-blocking
  const requiredImageUrls = useMemo(() => {
    const urls = new Set<string>();
    if (doc.background.imageUrl) {
      urls.add(doc.background.imageUrl);
    }
    for (const layer of doc.layers) {
      if (layer.kind === "image" && layer.imageUrl) {
        urls.add(layer.imageUrl);
      }
    }
    return Array.from(urls);
  }, [doc]);

  useEffect(() => {
    let cancelled = false;
    const missing = requiredImageUrls.filter(
      (url) => !loadedImagesRef.current.has(url),
    );
    if (missing.length === 0) {
      return undefined;
    }

    void Promise.all(
      missing.map(async (url) => {
        const img = await loadCorsSafeImage(url);
        if (img && !cancelled) {
          loadedImagesRef.current.set(url, img);
        }
      }),
    ).then(() => {
      if (!cancelled) {
        setImageCacheVersion((v) => v + 1);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [requiredImageUrls]);

  // Render kanvas interaktif setiap kali dokumen, layer terpilih, atau cache gambar berubah
  useEffect(() => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const { width, height } = resolveThumbnailCanvasSize(doc.aspect);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderThumbnailDocument(ctx, doc, loadedImagesRef.current, {
      selectedLayerId,
      includeSafeZone: doc.showSafeZone,
    });
  }, [doc, selectedLayerId, imageCacheVersion]);

  // Konversi koordinat mouse/touch ke koordinat kanvas asli (1280×720 atau 1080×1920)
  const getCanvasPointFromPointer = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ): { x: number; y: number; width: number; height: number } | null => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
      width: canvas.width,
      height: canvas.height,
    };
  };

  const handleCanvasPointerDown = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    const pt = getCanvasPointFromPointer(event);
    const canvas = mainCanvasRef.current;
    if (!pt || !canvas) return;
    const ctx = canvas.getContext("2d");
    const hit = hitTestThumbnailLayer(
      doc,
      pt.x,
      pt.y,
      pt.width,
      pt.height,
      ctx,
    );
    if (!hit) {
      setSelectedLayerId(null);
      return;
    }

    setSelectedLayerId(hit.id);
    setLeftTab("layers");
    canvas.setPointerCapture(event.pointerId);
    dragStateRef.current = {
      layerId: hit.id,
      pointerId: event.pointerId,
      startCanvasX: pt.x,
      startCanvasY: pt.y,
      origX: hit.x,
      origY: hit.y,
      snapshotPushed: false,
    };
  };

  const handleCanvasPointerMove = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const pt = getCanvasPointFromPointer(event);
    if (!pt) return;

    const deltaX = (pt.x - drag.startCanvasX) / pt.width;
    const deltaY = (pt.y - drag.startCanvasY) / pt.height;
    const nextX = clamp(drag.origX + deltaX, 0.03, 0.97);
    const nextY = clamp(drag.origY + deltaY, 0.03, 0.97);

    if (!drag.snapshotPushed) {
      drag.snapshotPushed = true;
      setUndoStack((hist) => [...hist.slice(-19), doc]);
    }

    setDoc((prev) => ({
      ...prev,
      layers: prev.layers.map((l) =>
        l.id === drag.layerId ? { ...l, x: nextX, y: nextY } : l,
      ),
    }));
  };

  const handleCanvasPointerUp = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragStateRef.current = null;
    try {
      mainCanvasRef.current?.releasePointerCapture(event.pointerId);
    } catch {
      // Abaikan bila pointer sudah dilepas browser
    }
  };

  // Mutasi properti layer terpilih
  const updateSelectedLayer = (
    patch: (layer: ThumbnailLayer) => ThumbnailLayer,
    saveUndo = false,
  ) => {
    if (!selectedLayerId) return;
    commitDocUpdate(
      (prev) => ({
        ...prev,
        layers: prev.layers.map((l) =>
          l.id === selectedLayerId ? patch(l) : l,
        ),
      }),
      saveUndo,
    );
  };

  const handleAddTextLayer = () => {
    const layer = createNewTextLayer({
      name: `Teks ${doc.layers.filter((l) => l.kind === "text").length + 1}`,
      text: "TEKS HOOK BARU",
      x: 0.38,
      y: 0.48,
    });
    commitDocUpdate((prev) => ({ ...prev, layers: [...prev.layers, layer] }));
    setSelectedLayerId(layer.id);
    setLeftTab("layers");
  };

  const handleAddShapeLayer = (shapeKind: ThumbnailShapeLayer["shapeKind"]) => {
    const color =
      shapeKind === "rect_patch"
        ? doc.background.primaryColor
        : refThumbAnalysis?.accentColor ?? "#facc15";
    const layer = createNewShapeLayer(shapeKind, { color });
    commitDocUpdate((prev) => ({ ...prev, layers: [...prev.layers, layer] }));
    setSelectedLayerId(layer.id);
    setLeftTab("layers");
  };

  const handleUploadNewImageLayer = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.add(url);
    const layer = createNewImageLayer(url, {
      name: file.name.replace(/\.[^.]+$/, "").slice(0, 22) || "Foto Subjek",
    });
    commitDocUpdate((prev) => ({ ...prev, layers: [...prev.layers, layer] }));
    setSelectedLayerId(layer.id);
    setLeftTab("layers");
    setFeedback(`Layer gambar "${file.name}" ditambahkan — seret langsung di kanvas.`);
  };

  const handleReplaceSelectedImageLayer = (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/") || !selectedLayerId) return;
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.add(url);
    updateSelectedLayer(
      (l) => (l.kind === "image" ? { ...l, imageUrl: url } : l),
      true,
    );
    setFeedback(`Gambar layer diganti ke "${file.name}".`);
  };

  const handleUploadBackgroundImage = (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.add(url);
    commitDocUpdate((prev) => ({
      ...prev,
      background: {
        ...prev.background,
        imageUrl: url,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
      },
    }));
    setFeedback(`Latar belakang diganti dengan "${file.name}".`);
  };

  const handleDeleteLayer = (layerId: string) => {
    commitDocUpdate((prev) => ({
      ...prev,
      layers: prev.layers.filter((l) => l.id !== layerId),
    }));
    if (selectedLayerId === layerId) {
      setSelectedLayerId(null);
    }
  };

  const handleDuplicateLayer = (layerId: string) => {
    const target = doc.layers.find((l) => l.id === layerId);
    if (!target) return;
    const copy: ThumbnailLayer = {
      ...target,
      id: `${target.kind}_${Date.now().toString(36)}_dup`,
      name: `${target.name} (Salinan)`,
      x: clamp(target.x + 0.04, 0.06, 0.94),
      y: clamp(target.y + 0.04, 0.06, 0.94),
    };
    commitDocUpdate((prev) => ({ ...prev, layers: [...prev.layers, copy] }));
    setSelectedLayerId(copy.id);
  };

  const handleMoveLayerOrder = (layerId: string, direction: "up" | "down") => {
    commitDocUpdate((prev) => {
      const idx = prev.layers.findIndex((l) => l.id === layerId);
      if (idx === -1) return prev;
      const targetIdx = direction === "up" ? idx + 1 : idx - 1;
      if (targetIdx < 0 || targetIdx >= prev.layers.length) return prev;
      const next = [...prev.layers];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return { ...prev, layers: next };
    });
  };

  // CLONING & BONGKAR OTOMATIS DARI GAMBAR REFERENSI
  const handleUploadReferenceThumbnail = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/")) return;

    setBusyLabel("Membongkar gambar referensi menjadi layer teks & latar...");
    setFeedback(null);
    try {
      const script = activeRecord?.context?.artifacts.script;
      const hookText =
        script && script.hooks.length > 0
          ? (script.hooks.find((h) => h.id === script.selectedHookId)?.text ??
              script.hooks[0]?.text)
          : undefined;
      const result = await deconstructReferenceThumbnailToDocument({
        file,
        topic: activeRecord?.topic ?? "Video YouTube Viral",
        hookText,
        fallbackAspect: doc.aspect,
        videoRefDna: studioRefState.activeReferenceDna,
      });

      if (result.analysis.previewUrl) {
        objectUrlsRef.current.add(result.analysis.previewUrl);
      }
      setRefThumbAnalysis(result.analysis);
      commitDocUpdate(() => result.document);
      setSelectedLayerId(result.document.layers[0]?.id ?? null);
      setFeedback(result.summaryNotice);
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : "Gagal membedah gambar thumbnail referensi.",
      );
    } finally {
      setBusyLabel(null);
    }
  };

  // GENERATE / CLONE LATAR THUMBNAIL AI PENASARAN (HIGH-CTR, BEBAS WAJAH/KARAKTER & BEBAS TEKS!)
  const handleCloneCleanAiBackground = async (
    overrideVariation?: ThumbnailSeoVariation,
  ) => {
    const targetVariation = overrideVariation ?? activeSeoVariation;
    const textLayers = doc.layers.filter(
      (l): l is ThumbnailTextLayer => l.kind === "text" && l.visible,
    );
    const headlineTop = overrideVariation
      ? overrideVariation.spec.headlineTop
      : (textLayers[0]?.text ?? targetVariation.spec.headlineTop);
    const headlineAccent = overrideVariation
      ? overrideVariation.spec.headlineAccent
      : (textLayers[1]?.text ?? targetVariation.spec.headlineAccent);
    const activeHeadline = `${headlineTop ?? ""} ${headlineAccent ?? ""}`.trim();

    setBusyLabel(
      `Merender latar objek/suasana High-CTR untuk "${activeHeadline || activeTopic}" (tanpa wajah & tanpa teks)...`,
    );
    setFeedback(null);
    try {
      bgRegenNonceRef.current += 1;
      const regenNonce = bgRegenNonceRef.current;

      const pseudoSpec = {
        ...targetVariation.spec,
        aspect: doc.aspect,
        headlineTop,
        headlineAccent,
        accentColor:
          refThumbAnalysis?.accentColor ?? targetVariation.spec.accentColor ?? "#facc15",
      };

      const res = await generateAiThumbnailBackgroundFromReference({
        topic: activeRecord?.topic ?? activeTopic ?? "Konten YouTube",
        activeHeadline,
        narration: activeNarrationSummary,
        spec: pseudoSpec,
        aiStyleId: preferredStyleId,
        variationKey: targetVariation.id,
        regenNonce,
        imageRefAnalysis: refThumbAnalysis,
        videoRefDna: studioRefState.activeReferenceDna,
      });

      commitDocUpdate((prev) => ({
        ...prev,
        background: {
          ...prev.background,
          imageUrl: res.imageUrl,
          scale: 1.09,
          offsetX: 0,
          offsetY: 0.035,
          blur: 0,
        },
      }));
      if (res.exactPrompt) {
        setLastBgPromptDebug({
          headline: activeHeadline || activeTopic,
          prompt: res.exactPrompt,
          seed: res.seed,
        });
      }
      setFeedback(
        res.notice ??
          `Latar bersih berhasil dibuat (${res.modelUsed}) untuk "${activeHeadline}". Semua teks kini bisa diedit bebas!`,
      );
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : "Gagal membuat latar thumbnail AI.",
      );
    } finally {
      setBusyLabel(null);
    }
  };

  // Tulis ulang headline thumbnail via LLM (1 frasa utuh 3-5 kata, divalidasi; fallback = judul utuh)
  const handleGenerateAiHeadlines = async () => {
    setBusyLabel("Menulis headline thumbnail utuh via AI (3-5 kata, divalidasi)...");
    setFeedback(null);
    try {
      const items = await generateThumbnailHeadlineSet({
        topic: activeTopic,
        narration: activeNarrationSummary,
        fallbackCandidates: activeFallbackCandidates,
      });
      setAiHeadlineState({ topic: activeTopic, items });
      const pkg = buildSeoThumbnailPackage({
        topic: activeTopic,
        narration: activeNarrationSummary,
        aspect: doc.aspect,
        backgroundImageUrl: doc.background.imageUrl ?? sceneCandidateImages[0]?.url,
        headlines: items,
        fallbackCandidates: activeFallbackCandidates,
      });
      const target =
        pkg.variations.find((v) => v.id === selectedSeoVarId) ?? pkg.variations[0];
      const existingSubject = doc.layers.find(
        (l): l is ThumbnailImageLayer => l.kind === "image" && Boolean(l.imageUrl),
      );
      const nextDoc = createThumbnailDocumentFromSpec(target.spec, {
        backgroundImageUrl: doc.background.imageUrl ?? sceneCandidateImages[0]?.url,
        subjectImageUrl: existingSubject?.imageUrl,
        referencePrompt: doc.referencePrompt,
        referenceAnalysisMode: doc.referenceAnalysisMode,
      });
      commitDocUpdate(() => nextDoc);
      setSelectedLayerId(null);
      const llmCount = items.filter((i) => i.source === "llm").length;
      const firstFallback = items.find((i) => i.source !== "llm");
      setFeedback(
        llmCount === items.length
          ? `Headline AI utuh siap (${items.length}/3 lolos validasi): "${target.spec.headlineTop} ${target.spec.headlineAccent}".`
          : `${llmCount}/3 headline dari AI; sisanya memakai judul utuh. ${firstFallback?.fallbackReason ?? ""}`.trim(),
      );
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal menulis headline thumbnail via AI.",
      );
    } finally {
      setBusyLabel(null);
    }
  };

  const handleApplySeoVariation = (variation: ThumbnailSeoVariation) => {
    setSelectedSeoVarId(variation.id);
    const existingSubject = doc.layers.find(
      (l): l is ThumbnailImageLayer => l.kind === "image" && Boolean(l.imageUrl),
    );
    const nextDoc = createThumbnailDocumentFromSpec(variation.spec, {
      backgroundImageUrl: doc.background.imageUrl ?? sceneCandidateImages[0]?.url,
      subjectImageUrl: existingSubject?.imageUrl,
      referencePrompt: doc.referencePrompt,
      referenceAnalysisMode: doc.referenceAnalysisMode,
    });
    commitDocUpdate(() => nextDoc);
    setSelectedLayerId(null);
    setFeedback(
      `Variasi SEO ${variation.id} diterapkan (${variation.spec.headlineTop} · ${variation.spec.headlineAccent}) — menyegarkan latar AI sesuai headline baru...`,
    );
    void handleCloneCleanAiBackground(variation);
  };

  const handleCopySeoText = (label: string, text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text).then(
        () => setFeedback(`${label} berhasil disalin ke clipboard.`),
        () => setFeedback(`Gagal menyalin ${label}.`),
      );
    }
  };

  const handleLoadFromProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    const found = records.find((r) => r.projectId === projectId);
    if (!found) return;
    const firstImg = found.context?.artifacts.script?.scenes
      .map((s) => (s.media?.kind === "image" ? s.media.url : s.media?.previewImageUrl))
      .find(Boolean);
    const narrSummary = (found.context?.artifacts.script?.scenes ?? [])
      .map((s) => `${s.onScreenText} ${s.narration}`)
      .join(" ")
      .slice(0, 1400);
    const projectCandidates = [
      ...(found.context?.artifacts.script?.hooks ?? []).map((h) => h.text),
      ...(found.context?.artifacts.script?.scenes ?? []).map((s) => s.onScreenText),
    ]
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    const pkg = buildSeoThumbnailPackage({
      topic: found.topic,
      narration: narrSummary,
      aspect: doc.aspect,
      backgroundImageUrl: firstImg ?? doc.background.imageUrl,
      fallbackCandidates: projectCandidates,
    });
    setSelectedSeoVarId("A");
    const nextDoc = createThumbnailDocumentFromSpec(pkg.variations[0].spec, {
      backgroundImageUrl: firstImg ?? doc.background.imageUrl,
    });
    commitDocUpdate(() => nextDoc);
    setSelectedLayerId(null);
    setFeedback(`Thumbnail SEO & visual proyek "${found.topic}" otomatis dimuat.`);
  };

  const handleApplyArchetypeTemplate = (archetype: ThumbnailArchetype) => {
    const existingTexts = doc.layers.filter(
      (l): l is ThumbnailTextLayer =>
        l.kind === "text" && l.text.trim().toUpperCase() !== "VS",
    );
    const existingSubject = doc.layers.find(
      (l): l is ThumbnailImageLayer => l.kind === "image" && Boolean(l.imageUrl),
    );
    const baseSpec = buildAntiAiThumbnailSpecFromTopic(
      activeRecord?.topic ?? existingTexts[0]?.text ?? "Konten YouTube",
      doc.aspect,
    );
    const nextTop = existingTexts[0]?.text ?? baseSpec.headlineTop;
    const nextHighlight = existingTexts[1]?.text ?? baseSpec.headlineAccent;
    const nextDoc = createThumbnailDocumentFromSpec(
      {
        ...baseSpec,
        archetype,
        headlineTop: nextTop,
        headlineAccent: nextHighlight,
        top_text: nextTop,
        highlight_text: nextHighlight,
        badgeText: "",
        accentColor: refThumbAnalysis?.accentColor ?? baseSpec.accentColor,
        customBgPrimary: doc.background.primaryColor,
        customBgSecondary: doc.background.secondaryColor,
        referenceLabel: doc.referenceLabel,
      },
      {
        backgroundImageUrl: doc.background.imageUrl,
        subjectImageUrl: existingSubject?.imageUrl,
        referencePrompt: doc.referencePrompt,
        referenceAnalysisMode: doc.referenceAnalysisMode,
      },
    );
    commitDocUpdate(() => nextDoc);
    setSelectedLayerId(nextDoc.layers[0]?.id ?? null);
    setFeedback(`Template "${archetype}" diterapkan — semua layer tetap bisa digeser & diedit.`);
  };

  // EKSPOR ZERO-BUG (OFFSCREEN CANVAS BERSIH TANPA KOTAK SELEKSI & ANTI-CORS)
  const handleExport = (format: "png" | "jpeg") => {
    const { width, height } = resolveThumbnailCanvasSize(doc.aspect);
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = width;
    exportCanvas.height = height;
    const ctx = exportCanvas.getContext("2d");
    if (!ctx) {
      setFeedback("Gagal menyiapkan kanvas ekspor.");
      return;
    }

    renderThumbnailDocument(ctx, doc, loadedImagesRef.current, {
      selectedLayerId: null,
      includeSafeZone: false,
    });

    const mime = format === "png" ? "image/png" : "image/jpeg";
    const quality = format === "jpeg" ? 0.92 : undefined;

    try {
      exportCanvas.toBlob(
        (blob) => {
          if (!blob) {
            setFeedback(
              "Ekspor diblokir CORS gambar eksternal. Gunakan tombol 'Upload Foto Latar' atau 'Clone Latar Bersih AI' lalu ekspor ulang.",
            );
            return;
          }
          const url = URL.createObjectURL(blob);
          const seoPngName = buildSeoThumbnailFilename(
            activeTopic,
            selectedSeoVarId,
            doc.aspect,
          );
          const fileName =
            format === "png" ? seoPngName : seoPngName.replace(/\.png$/i, ".jpg");
          triggerUrlDownload(url, fileName);
          setTimeout(() => URL.revokeObjectURL(url), 4_000);
          const sizeKb = Math.round(blob.size / 1024);
          setFeedback(
            `Berhasil diunduh: ${fileName} (${width}×${height} · ${sizeKb} KB · siap unggah YouTube).`,
          );
        },
        mime,
        quality,
      );
    } catch {
      setFeedback(
        "Ekspor terkena batas CORS dari gambar eksternal. Klik 'Clone Latar Bersih AI' atau unggah foto lokal agar ekspor 100% mulus.",
      );
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Ringkas */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold tracking-[0.18em] text-amber-300">
            THUMBNAIL SEO &amp; CTR STUDIO
          </p>
          <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
            Thumbnail Relevan Topik + Skor &amp; Metadata SEO
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Otomatis menyusun 3 variasi A/B/C yang relevan dengan topik &amp; naskah, lengkap dengan skor SEO 0–100, nama file keyword, alt-text, &amp; judul pendamping anti-duplikat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {records.length > 0 && activeRecord && (
            <select
              aria-label="Pilih proyek untuk thumbnail"
              value={activeRecord.projectId}
              onChange={(event) => handleLoadFromProject(event.target.value)}
              className="max-w-[240px] rounded-lg border border-white/10 bg-[#0c1220] px-2.5 py-2 text-xs text-white focus:border-amber-400/60 focus:outline-none"
            >
              {records.map((rec) => (
                <option key={rec.projectId} value={rec.projectId}>
                  {rec.topic}
                </option>
              ))}
            </select>
          )}
          {activeRecord && onOpenEditor && (
            <button
              type="button"
              onClick={() => onOpenEditor(activeRecord.projectId)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0c1220] px-3 py-2 text-xs font-medium text-slate-200 hover:border-violet-400/45 hover:text-white"
            >
              <Film size={13} className="text-violet-300" />
              Editor Video
            </button>
          )}
          {activeRecord && onOpenAutoPublish && (
            <button
              type="button"
              onClick={() => onOpenAutoPublish(activeRecord.projectId)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/25"
            >
              <Send size={13} />
              Publish
            </button>
          )}
        </div>
      </section>

      {/* Hidden File Inputs */}
      <input
        ref={refThumbInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleUploadReferenceThumbnail(e)}
        className="hidden"
      />
      <input
        ref={bgUploadInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadBackgroundImage}
        className="hidden"
      />
      <input
        ref={layerImgUploadRef}
        type="file"
        accept="image/*"
        onChange={handleUploadNewImageLayer}
        className="hidden"
      />
      <input
        ref={replaceLayerImgRef}
        type="file"
        accept="image/*"
        onChange={handleReplaceSelectedImageLayer}
        className="hidden"
      />

      <div className="grid items-start gap-4 xl:grid-cols-[380px_minmax(0,1fr)]">
        {/* PANEL KIRI: 3 TAB RAPI (SEO & TOPIK | EDIT LAYER | CLONE REFERENSI) */}
        <section className="space-y-3.5 rounded-2xl border border-white/[0.08] bg-[#0c1220] p-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-[#070b14] p-1 text-[11px]">
            {(
              [
                { id: "seo", label: "1. SEO & A/B/C", icon: Search },
                { id: "layers", label: "2. Edit Layer", icon: Layers },
                { id: "clone", label: "3. Clone Ref", icon: Palette },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setLeftTab(id)}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 font-semibold transition ${
                  leftTab === id
                    ? "bg-amber-400/20 text-amber-200 shadow"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon size={12} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* TAB 1: THUMBNAIL RELEVAN TOPIK + AUDIT SEO & 3 VARIASI A/B/C */}
          {leftTab === "seo" && (
            <div className="space-y-3">
              {/* Skor Audit SEO & CTR Real-Time */}
              <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/[0.07] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold tracking-wider text-emerald-300">
                      SKOR SEO &amp; CTR THUMBNAIL
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-300">
                      Keyword utama:{" "}
                      <span className="font-semibold text-white">
                        {seoPackage.primaryKeyword}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-[#070b14] px-2.5 py-1.5">
                    <span className="font-mono text-base font-black text-emerald-300">
                      {seoAudit.score}
                    </span>
                    <span className="text-[10px] text-slate-400">/100</span>
                    <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                      {seoAudit.grade}
                    </span>
                  </div>
                </div>
                <div className="mt-2 space-y-1">
                  {seoAudit.checks.map((chk) => (
                    <div
                      key={chk.id}
                      className="flex items-start gap-1.5 text-[10.5px]"
                    >
                      <CheckCircle2
                        size={12}
                        className={`mt-0.5 shrink-0 ${
                          chk.passed ? "text-emerald-400" : "text-amber-400"
                        }`}
                      />
                      <span className={chk.passed ? "text-slate-200" : "text-amber-200"}>
                        <strong className="font-semibold">{chk.label}:</strong>{" "}
                        {chk.detail}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3 Variasi Relevan Topik (A / B / C) */}
              <div className="space-y-1.5">
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  Pilih Variasi Hook Relevan Topik (A/B/C)
                </p>
                {seoPackage.variations.map((v) => {
                  const isActiveVar = selectedSeoVarId === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handleApplySeoVariation(v)}
                      className={`w-full rounded-xl border p-2.5 text-left transition ${
                        isActiveVar
                          ? "border-amber-400/60 bg-amber-500/15"
                          : "border-white/[0.08] bg-[#070b14] hover:border-white/20"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-white">
                          {v.angleLabel}
                        </span>
                        {isActiveVar && (
                          <span className="shrink-0 rounded-full bg-amber-400/20 px-2 py-0.5 text-[9.5px] font-bold text-amber-200">
                            Aktif
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 rounded-lg border border-white/[0.07] bg-black/35 px-2.5 py-1.5">
                        {v.spec.headlineTop && (
                          <span className="text-[10.5px] font-bold tracking-tight text-slate-200">
                            {v.spec.headlineTop}
                          </span>
                        )}
                        <span
                          className="text-[11.5px] font-black tracking-tight"
                          style={{ color: v.spec.accentColor }}
                        >
                          {v.spec.headlineAccent}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[10px] leading-snug text-slate-400">
                        {v.ctrTrigger}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Tulis ulang headline utuh via AI (3-5 kata, tervalidasi) */}
              <button
                type="button"
                disabled={Boolean(busyLabel)}
                onClick={() => void handleGenerateAiHeadlines()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 py-2.5 text-xs font-bold text-amber-100 transition hover:bg-amber-500/30 disabled:opacity-50"
              >
                {busyLabel ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Type size={14} />
                )}
                <span>Tulis Headline Utuh via AI (3–5 Kata)</span>
              </button>

              {/* 1-Klik Generate Latar AI Relevan Topik */}
              <button
                type="button"
                disabled={Boolean(busyLabel)}
                onClick={() => void handleCloneCleanAiBackground()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-violet-400/50 bg-violet-500/20 px-3 py-2.5 text-xs font-bold text-violet-100 transition hover:bg-violet-500/30 disabled:opacity-50"
              >
                {busyLabel ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Wand2 size={14} />
                )}
                <span>Generate Latar AI Penasaran · High-CTR (Tanpa Teks)</span>
              </button>

              {lastBgPromptDebug && (
                <details className="rounded-lg border border-violet-400/25 bg-[#070b14] px-2.5 py-1.5 text-[10px] text-slate-300">
                  <summary
                    title={lastBgPromptDebug.prompt}
                    className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-violet-200 hover:text-violet-100"
                  >
                    <span className="truncate">
                      <strong className="text-cyan-300">
                        Exact Prompt Latar
                        {lastBgPromptDebug.seed ? ` (Seed ${lastBgPromptDebug.seed})` : ""}:
                      </strong>{" "}
                      {lastBgPromptDebug.prompt.slice(0, 85)}…
                    </span>
                    <span className="shrink-0 rounded border border-violet-400/30 bg-violet-500/10 px-1.5 py-0.5 text-[9px]">
                      Lihat
                    </span>
                  </summary>
                  <p className="mt-1.5 select-all break-words rounded border border-white/10 bg-black/40 p-2 font-mono text-[9.5px] leading-relaxed text-slate-200">
                    {lastBgPromptDebug.prompt}
                  </p>
                </details>
              )}

              {/* Paket Metadata SEO Siap Upload */}
              <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#070b14] p-3 text-[10.5px]">
                <p className="font-bold uppercase tracking-wider text-cyan-300">
                  Metadata SEO Thumbnail (Siap YouTube)
                </p>
                <div>
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Nama File PNG SEO (Otomatis saat Unduh)</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopySeoText(
                          "Nama File SEO",
                          buildSeoThumbnailFilename(
                            activeTopic,
                            selectedSeoVarId,
                            doc.aspect,
                          ),
                        )
                      }
                      className="text-cyan-300 hover:text-cyan-200"
                    >
                      Salin
                    </button>
                  </div>
                  <p className="mt-0.5 truncate rounded bg-white/[0.04] px-2 py-1 font-mono text-[10px] text-emerald-200">
                    {buildSeoThumbnailFilename(
                      activeTopic,
                      selectedSeoVarId,
                      doc.aspect,
                    )}
                  </p>
                </div>
                <div>
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Judul Pendamping SEO (Anti-Duplikat)</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopySeoText(
                          "Judul Pendamping SEO",
                          activeSeoVariation.companionTitle,
                        )
                      }
                      className="text-cyan-300 hover:text-cyan-200"
                    >
                      Salin
                    </button>
                  </div>
                  <p className="mt-0.5 rounded bg-white/[0.04] px-2 py-1 text-slate-200">
                    {activeSeoVariation.companionTitle}
                  </p>
                </div>
                <div>
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Alt-Text &amp; Tag SEO ({seoPackage.seoTags.length} keyword)</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopySeoText("Tag SEO", seoPackage.seoTags.join(", "))
                      }
                      className="text-cyan-300 hover:text-cyan-200"
                    >
                      Salin Tag
                    </button>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[10px] text-slate-400">
                    {seoPackage.altText}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {seoPackage.seoTags.slice(0, 6).map((tag) => (
                      <span
                        key={tag}
                        className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[9.5px] text-slate-300"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Pilihan Tata Letak Arketipe Cepat */}
              <div className="grid grid-cols-2 gap-1.5">
                {THUMBNAIL_ARCHETYPE_OPTIONS.map((arch) => (
                  <button
                    key={arch.id}
                    type="button"
                    onClick={() => handleApplyArchetypeTemplate(arch.id)}
                    className="rounded-lg border border-white/[0.08] bg-[#070b14] px-2 py-1.5 text-left text-[10px] font-medium text-slate-300 hover:border-amber-400/40 hover:text-white"
                  >
                    {arch.label.split("(")[0].trim()}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: CLONING REFERENSI & KONTROL LATAR */}
          {leftTab === "clone" && (
            <div className="space-y-3.5">
              <div className="space-y-2.5 rounded-xl border border-amber-400/30 bg-amber-500/[0.06] p-3">
                <p className="text-xs font-bold text-amber-100">
                  Upload Thumbnail Referensi untuk Dikloning
                </p>
                <p className="text-[11px] leading-relaxed text-slate-300">
                  Unggah gambar contoh thumbnail YouTube/Shorts. Sistem otomatis membaca palet warna, komposisi, &amp; teks lalu membongkarnya menjadi layer yang bisa Anda edit bebas.
                </p>
                <button
                  type="button"
                  disabled={Boolean(busyLabel)}
                  onClick={() => refThumbInputRef.current?.click()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/25 px-3 py-2.5 text-xs font-bold text-amber-100 transition hover:bg-amber-500/35 disabled:opacity-50"
                >
                  {busyLabel ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Upload size={14} />
                  )}
                  <span>
                    {refThumbAnalysis
                      ? "Ganti Gambar Referensi Thumbnail"
                      : "Upload Gambar Referensi Thumbnail"}
                  </span>
                </button>

                {refThumbAnalysis && (
                  <div className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#070b14] p-2">
                    {refThumbAnalysis.previewUrl && (
                      <img
                        src={refThumbAnalysis.previewUrl}
                        alt={refThumbAnalysis.fileName}
                        className="h-12 w-20 shrink-0 rounded border border-white/15 object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="truncate text-[10.5px] font-bold text-white">
                        {refThumbAnalysis.fileName}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <span
                            className="size-2.5 rounded-full border border-white/30"
                            style={{
                              backgroundColor: refThumbAnalysis.dominantBgColor,
                            }}
                          />
                          Latar
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span
                            className="size-2.5 rounded-full border border-white/30"
                            style={{
                              backgroundColor: refThumbAnalysis.accentColor,
                            }}
                          />
                          Aksen
                        </span>
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200">
                          {doc.referenceAnalysisMode === "gemini_vision"
                            ? "AI Vision"
                            : "Lokal Rp0"}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Clone Latar Bersih via AI (Hapus Teks Lama di Gambar) */}
              <div className="space-y-2 rounded-xl border border-violet-400/25 bg-violet-500/[0.06] p-3">
                <label className="block space-y-1 text-[11px] font-semibold text-violet-100">
                  <span>Gaya Gambar saat Clone Latar AI (Tanpa Teks Lama)</span>
                  <select
                    value={preferredStyleId}
                    onChange={(e) =>
                      savePreferredAiImageStyle(e.target.value as AiImageStyleId)
                    }
                    className="w-full rounded-lg border border-violet-400/35 bg-[#070b14] px-2.5 py-2 text-xs text-white focus:border-violet-400 focus:outline-none"
                  >
                    {customAiStyles.length > 0 && (
                      <optgroup label="★ Gaya Referensi Saya (Custom)">
                        {customAiStyles.map((custom) => (
                          <option key={custom.id} value={custom.id}>
                            ★ {custom.label} (Referensi Custom)
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {AI_IMAGE_STYLE_GROUPS.map((group) => (
                      <optgroup key={group.id} label={group.label}>
                        {AI_IMAGE_STYLE_PRESETS.filter(
                          (st) => st.groupId === group.id,
                        ).map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.isReferenceCore ? "★ " : ""}
                            {st.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  disabled={Boolean(busyLabel)}
                  onClick={() => void handleCloneCleanAiBackground()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2.5 text-xs font-bold text-white shadow transition hover:brightness-110 disabled:opacity-50"
                >
                  {busyLabel ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Wand2 size={13} />
                  )}
                  <span>Clone Latar Bersih AI (Hapus Teks Lama)</span>
                </button>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => bgUploadInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2 py-1.5 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/25"
                  >
                    <ImageIcon size={12} />
                    Upload Latar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitDocUpdate((prev) => ({
                        ...prev,
                        background: { ...prev.background, imageUrl: undefined },
                      }))
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#070b14] px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white"
                  >
                    <Trash2 size={12} />
                    Pakai Gradien
                  </button>
                </div>

                {sceneCandidateImages.length > 0 && (
                  <label className="block space-y-1 pt-1 text-[10.5px] text-slate-300">
                    <span>Atau Ambil Gambar dari Scene Video:</span>
                    <select
                      value=""
                      onChange={(e) => {
                        if (!e.target.value) return;
                        commitDocUpdate((prev) => ({
                          ...prev,
                          background: {
                            ...prev.background,
                            imageUrl: e.target.value,
                            scale: 1,
                            offsetX: 0,
                            offsetY: 0,
                          },
                        }));
                      }}
                      className="w-full rounded-lg border border-white/10 bg-[#070b14] px-2 py-1.5 text-[11px] text-slate-200"
                    >
                      <option value="">-- Pilih gambar scene proyek --</option>
                      {sceneCandidateImages.map((item, idx) => (
                        <option key={`${item.url}-${idx}`} value={item.url}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {/* Pengaturan Latar (Zoom, Kecerahan, Blur, Scrim) */}
              <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#070b14] p-3">
                <p className="text-[11px] font-bold text-white">
                  Atur Latar Belakang
                </p>
                <div className="grid grid-cols-2 gap-2.5 text-[10.5px] text-slate-300">
                  <label className="space-y-1">
                    <span>Zoom ({Math.round(doc.background.scale * 100)}%)</span>
                    <input
                      type="range"
                      min={1}
                      max={2.2}
                      step={0.05}
                      value={doc.background.scale}
                      onChange={(e) =>
                        setDoc((prev) => ({
                          ...prev,
                          background: {
                            ...prev.background,
                            scale: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full accent-violet-400"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>
                      Terang ({Math.round(doc.background.brightness * 100)}%)
                    </span>
                    <input
                      type="range"
                      min={0.4}
                      max={1.45}
                      step={0.05}
                      value={doc.background.brightness}
                      onChange={(e) =>
                        setDoc((prev) => ({
                          ...prev,
                          background: {
                            ...prev.background,
                            brightness: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full accent-violet-400"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>Blur ({doc.background.blur}px)</span>
                    <input
                      type="range"
                      min={0}
                      max={14}
                      step={1}
                      value={doc.background.blur}
                      onChange={(e) =>
                        setDoc((prev) => ({
                          ...prev,
                          background: {
                            ...prev.background,
                            blur: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full accent-violet-400"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>
                      Gelap Teks ({Math.round(doc.background.scrimOpacity * 100)}%)
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={0.9}
                      step={0.05}
                      value={doc.background.scrimOpacity}
                      onChange={(e) =>
                        setDoc((prev) => ({
                          ...prev,
                          background: {
                            ...prev.background,
                            scrimOpacity: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full accent-violet-400"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {SCRIM_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        commitDocUpdate((prev) => ({
                          ...prev,
                          background: { ...prev.background, scrimMode: opt.id },
                        }))
                      }
                      className={`rounded-md border py-1 text-[10px] font-semibold ${
                        doc.background.scrimMode === opt.id
                          ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-100"
                          : "border-white/10 bg-[#0c1220] text-slate-400 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: BONGKAR & EDIT LAYER (TEKS, GAMBAR, PANAH, PENUTUP TEKS) */}
          {leftTab === "layers" && (
            <div className="space-y-3">
              {/* Tombol Tambah Elemen Cepat */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-white">
                  Tambah Elemen ke Kanvas
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleAddTextLayer}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-2 text-[11px] font-bold text-amber-100 hover:bg-amber-500/25"
                  >
                    <Type size={13} />+ Teks Baru
                  </button>
                  <button
                    type="button"
                    onClick={() => layerImgUploadRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-2 text-[11px] font-bold text-cyan-100 hover:bg-cyan-500/25"
                  >
                    <ImageIcon size={13} />+ Foto / Karakter
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleAddShapeLayer("arrow")}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#070b14] py-1.5 text-[10.5px] font-medium text-slate-200 hover:border-amber-400/40"
                  >
                    <MoveRight size={12} className="text-amber-300" />
                    Panah
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddShapeLayer("circle_focus")}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#070b14] py-1.5 text-[10.5px] font-medium text-slate-200 hover:border-rose-400/40"
                  >
                    <Circle size={12} className="text-rose-300" />
                    Lingkaran
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddShapeLayer("rect_patch")}
                    title="Kotak solid untuk menutup teks asli di foto referensi"
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#070b14] py-1.5 text-[10.5px] font-medium text-slate-200 hover:border-violet-400/40"
                  >
                    <Square size={12} className="text-violet-300" />
                    Tutup Teks
                  </button>
                </div>
              </div>

              {/* Daftar Layer (Urutan Atas -> Bawah) */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-white">
                  Daftar Layer ({doc.layers.length}) — klik untuk edit
                </p>
                <div className="max-h-[190px] space-y-1 overflow-y-auto pr-0.5">
                  {[...doc.layers].reverse().map((layer) => {
                    const isSelected = layer.id === selectedLayerId;
                    const displayLabel =
                      layer.kind === "text"
                        ? layer.text.replace(/\n/g, " ") || layer.name
                        : layer.name;
                    return (
                      <div
                        key={layer.id}
                        className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] transition ${
                          isSelected
                            ? "border-cyan-400 bg-cyan-500/15 text-white"
                            : "border-white/[0.07] bg-[#070b14] text-slate-300 hover:border-white/20"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedLayerId(layer.id)}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          <span className="shrink-0 rounded bg-white/10 px-1 py-0.5 font-mono text-[9px] uppercase text-slate-300">
                            {layer.kind === "text"
                              ? "TXT"
                              : layer.kind === "image"
                                ? "IMG"
                                : "SHP"}
                          </span>
                          <span className="truncate font-semibold">
                            {displayLabel}
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            title={layer.visible ? "Sembunyikan" : "Tampilkan"}
                            onClick={() =>
                              commitDocUpdate((prev) => ({
                                ...prev,
                                layers: prev.layers.map((l) =>
                                  l.id === layer.id
                                    ? { ...l, visible: !l.visible }
                                    : l,
                                ),
                              }))
                            }
                            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                          >
                            {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                          </button>
                          <button
                            type="button"
                            title="Naikkan layer"
                            onClick={() => handleMoveLayerOrder(layer.id, "up")}
                            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                          >
                            <ArrowUp size={11} />
                          </button>
                          <button
                            type="button"
                            title="Turunkan layer"
                            onClick={() => handleMoveLayerOrder(layer.id, "down")}
                            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                          >
                            <ArrowDown size={11} />
                          </button>
                          <button
                            type="button"
                            title="Duplikat"
                            onClick={() => handleDuplicateLayer(layer.id)}
                            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                          >
                            <Copy size={11} />
                          </button>
                          <button
                            type="button"
                            title="Hapus layer"
                            onClick={() => handleDeleteLayer(layer.id)}
                            className="rounded p-1 text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Editor Properti Layer Terpilih */}
              {selectedLayer ? (
                <div className="space-y-2.5 rounded-xl border border-cyan-400/30 bg-[#070b14] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-bold text-cyan-200">
                      Edit: {selectedLayer.name}
                    </p>
                    <span className="font-mono text-[9.5px] text-slate-400">
                      X:{Math.round(selectedLayer.x * 100)}% Y:
                      {Math.round(selectedLayer.y * 100)}%
                    </span>
                  </div>

                  {/* PROPERTI TEXT LAYER */}
                  {selectedLayer.kind === "text" && (
                    <div className="space-y-2.5 text-[11px]">
                      <label className="block space-y-1">
                        <span className="text-slate-300">
                          Isi Teks (Enter untuk baris baru)
                        </span>
                        <textarea
                          rows={2}
                          value={selectedLayer.text}
                          onChange={(e) =>
                            updateSelectedLayer((l) =>
                              l.kind === "text" ? { ...l, text: e.target.value } : l,
                            )
                          }
                          className="w-full rounded-lg border border-white/15 bg-[#0c1220] px-2.5 py-1.5 text-xs font-bold text-white focus:border-cyan-400 focus:outline-none"
                        />
                      </label>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-slate-300">Jenis Font</span>
                          <select
                            value={selectedLayer.fontStyle}
                            onChange={(e) =>
                              updateSelectedLayer(
                                (l) =>
                                  l.kind === "text"
                                    ? {
                                        ...l,
                                        fontStyle: e.target
                                          .value as ThumbnailFontStyle,
                                      }
                                    : l,
                                true,
                              )
                            }
                            className="w-full rounded-lg border border-white/15 bg-[#0c1220] px-2 py-1.5 text-[11px] text-white"
                          >
                            {FONT_STYLE_OPTIONS.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-slate-300">
                            Ukuran ({selectedLayer.fontSize}px)
                          </span>
                          <input
                            type="range"
                            min={22}
                            max={160}
                            step={2}
                            value={selectedLayer.fontSize}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "text"
                                  ? { ...l, fontSize: Number(e.target.value) }
                                  : l,
                              )
                            }
                            className="mt-1.5 w-full accent-cyan-400"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <label className="space-y-1">
                          <span className="text-[10px] text-slate-300">
                            Warna Teks
                          </span>
                          <input
                            type="color"
                            value={selectedLayer.color}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "text"
                                  ? { ...l, color: e.target.value }
                                  : l,
                              )
                            }
                            className="h-8 w-full cursor-pointer rounded border border-white/15 bg-transparent"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[10px] text-slate-300">
                            Garis Tepi
                          </span>
                          <input
                            type="color"
                            value={selectedLayer.strokeColor}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "text"
                                  ? { ...l, strokeColor: e.target.value }
                                  : l,
                              )
                            }
                            className="h-8 w-full cursor-pointer rounded border border-white/15 bg-transparent"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[10px] text-slate-300">
                            Tebal ({selectedLayer.strokeWidth})
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={24}
                            step={1}
                            value={selectedLayer.strokeWidth}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "text"
                                  ? { ...l, strokeWidth: Number(e.target.value) }
                                  : l,
                              )
                            }
                            className="mt-2 w-full accent-cyan-400"
                          />
                        </label>
                      </div>

                      {/* Kotak Stabilo / Sorotan */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0c1220] px-2.5 py-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10.5px] font-semibold text-slate-200">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedLayer.bgColor)}
                            onChange={(e) =>
                              updateSelectedLayer(
                                (l) =>
                                  l.kind === "text"
                                    ? {
                                        ...l,
                                        bgColor: e.target.checked
                                          ? "#facc15"
                                          : undefined,
                                        color: e.target.checked
                                          ? "#090c12"
                                          : "#ffffff",
                                        strokeWidth: e.target.checked ? 0 : 10,
                                      }
                                    : l,
                                true,
                              )
                            }
                            className="accent-amber-400"
                          />
                          <span>Kotak Stabilo</span>
                        </label>
                        {selectedLayer.bgColor && (
                          <div className="flex items-center gap-1">
                            {THUMBNAIL_ACCENT_PALETTE.map((sw) => (
                              <button
                                key={sw.hex}
                                type="button"
                                title={sw.label}
                                onClick={() =>
                                  updateSelectedLayer(
                                    (l) =>
                                      l.kind === "text"
                                        ? { ...l, bgColor: sw.hex }
                                        : l,
                                    true,
                                  )
                                }
                                className="size-4 rounded-full border border-white/30"
                                style={{ backgroundColor: sw.hex }}
                              />
                            ))}
                            <input
                              type="color"
                              value={selectedLayer.bgColor}
                              onChange={(e) =>
                                updateSelectedLayer((l) =>
                                  l.kind === "text"
                                    ? { ...l, bgColor: e.target.value }
                                    : l,
                                )
                              }
                              className="h-5 w-6 cursor-pointer rounded border border-white/20 bg-transparent"
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <label className="flex-1 space-y-1 text-[10.5px] text-slate-300">
                          <span>Miring / Rotasi ({selectedLayer.rotation}°)</span>
                          <input
                            type="range"
                            min={-25}
                            max={25}
                            step={1}
                            value={selectedLayer.rotation}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "text"
                                  ? { ...l, rotation: Number(e.target.value) }
                                  : l,
                              )
                            }
                            className="w-full accent-cyan-400"
                          />
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10.5px] text-slate-200">
                          <input
                            type="checkbox"
                            checked={selectedLayer.uppercase}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "text"
                                  ? { ...l, uppercase: e.target.checked }
                                  : l,
                              )
                            }
                            className="accent-cyan-400"
                          />
                          <span>KAPITAL</span>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* PROPERTI IMAGE LAYER */}
                  {selectedLayer.kind === "image" && (
                    <div className="space-y-2.5 text-[11px]">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => replaceLayerImgRef.current?.click()}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 py-1.5 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/25"
                        >
                          <Upload size={12} />
                          Ganti Foto
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedLayer(
                              (l) =>
                                l.kind === "image"
                                  ? { ...l, flipX: !l.flipX }
                                  : l,
                              true,
                            )
                          }
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-[#0c1220] py-1.5 text-[11px] font-medium text-slate-200 hover:text-white"
                        >
                          <FlipHorizontal2 size={12} />
                          Balik Kiri/Kanan
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1 text-slate-300">
                          <span>Lebar ({Math.round(selectedLayer.width * 100)}%)</span>
                          <input
                            type="range"
                            min={0.1}
                            max={0.95}
                            step={0.02}
                            value={selectedLayer.width}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "image"
                                  ? { ...l, width: Number(e.target.value) }
                                  : l,
                              )
                            }
                            className="w-full accent-cyan-400"
                          />
                        </label>
                        <label className="space-y-1 text-slate-300">
                          <span>Tinggi ({Math.round(selectedLayer.height * 100)}%)</span>
                          <input
                            type="range"
                            min={0.1}
                            max={0.95}
                            step={0.02}
                            value={selectedLayer.height}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "image"
                                  ? { ...l, height: Number(e.target.value) }
                                  : l,
                              )
                            }
                            className="w-full accent-cyan-400"
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-200">
                          <input
                            type="checkbox"
                            checked={selectedLayer.tornPaperFrame}
                            onChange={(e) =>
                              updateSelectedLayer(
                                (l) =>
                                  l.kind === "image"
                                    ? { ...l, tornPaperFrame: e.target.checked }
                                    : l,
                                true,
                              )
                            }
                            className="accent-amber-400"
                          />
                          <span>Bingkai Sobekan Kertas</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-slate-300">
                          <span>Outline</span>
                          <input
                            type="color"
                            value={selectedLayer.outlineColor ?? "#ffffff"}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "image"
                                  ? { ...l, outlineColor: e.target.value }
                                  : l,
                              )
                            }
                            className="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {/* PROPERTI SHAPE LAYER */}
                  {selectedLayer.kind === "shape" && (
                    <div className="space-y-2.5 text-[11px]">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1 text-slate-300">
                          <span>Warna Elemen</span>
                          <input
                            type="color"
                            value={selectedLayer.color}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "shape"
                                  ? { ...l, color: e.target.value }
                                  : l,
                              )
                            }
                            className="h-8 w-full cursor-pointer rounded border border-white/15 bg-transparent"
                          />
                        </label>
                        <label className="space-y-1 text-slate-300">
                          <span>Rotasi ({selectedLayer.rotation}°)</span>
                          <input
                            type="range"
                            min={-45}
                            max={45}
                            step={1}
                            value={selectedLayer.rotation}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "shape"
                                  ? { ...l, rotation: Number(e.target.value) }
                                  : l,
                              )
                            }
                            className="mt-2 w-full accent-cyan-400"
                          />
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1 text-slate-300">
                          <span>Lebar ({Math.round(selectedLayer.width * 100)}%)</span>
                          <input
                            type="range"
                            min={0.05}
                            max={0.85}
                            step={0.02}
                            value={selectedLayer.width}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "shape"
                                  ? { ...l, width: Number(e.target.value) }
                                  : l,
                              )
                            }
                            className="w-full accent-cyan-400"
                          />
                        </label>
                        <label className="space-y-1 text-slate-300">
                          <span>Tinggi ({Math.round(selectedLayer.height * 100)}%)</span>
                          <input
                            type="range"
                            min={0.04}
                            max={0.85}
                            step={0.02}
                            value={selectedLayer.height}
                            onChange={(e) =>
                              updateSelectedLayer((l) =>
                                l.kind === "shape"
                                  ? { ...l, height: Number(e.target.value) }
                                  : l,
                              )
                            }
                            className="w-full accent-cyan-400"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="rounded-xl border border-white/[0.06] bg-[#070b14] px-3 py-2.5 text-[11px] text-slate-400">
                  Klik salah satu teks atau gambar di kanvas (atau dari daftar layer di atas) untuk mengedit warna, ukuran, font, dan posisi.
                </p>
              )}
            </div>
          )}
        </section>

        {/* PANEL KANAN: KANVAS INTERAKTIF DRAG-AND-DROP + EKSPOR */}
        <section className="space-y-3.5 rounded-2xl border border-white/[0.08] bg-[#0c1220] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Format Switcher + Alat Kanvas */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex rounded-lg border border-white/10 bg-[#070b14] p-0.5 text-[11px]">
                {(["16:9", "9:16"] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() =>
                      commitDocUpdate((prev) => ({ ...prev, aspect: ratio }))
                    }
                    className={`rounded-md px-2.5 py-1 font-bold transition ${
                      doc.aspect === ratio
                        ? "bg-amber-400/20 text-amber-200"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {ratio === "16:9" ? "YouTube 16:9" : "Shorts 9:16"}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#070b14] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-white/25 disabled:opacity-40"
              >
                <Undo2 size={12} />
                Undo
              </button>

              <button
                type="button"
                aria-pressed={doc.showSafeZone}
                onClick={() =>
                  setDoc((prev) => ({
                    ...prev,
                    showSafeZone: !prev.showSafeZone,
                  }))
                }
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                  doc.showSafeZone
                    ? "border-rose-400/50 bg-rose-500/15 text-rose-100"
                    : "border-white/10 bg-[#070b14] text-slate-300"
                }`}
              >
                <ShieldAlert size={12} />
                Safe-Zone
              </button>

              <button
                type="button"
                aria-pressed={mobilePreview}
                onClick={() => setMobilePreview((prev) => !prev)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                  mobilePreview
                    ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100"
                    : "border-white/10 bg-[#070b14] text-slate-300"
                }`}
              >
                <Smartphone size={12} />
                Skala HP
              </button>
            </div>

            {/* Tombol Ekspor */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleExport("jpeg")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                <Download size={13} />
                Unduh .JPG (&lt; 2 MB)
              </button>
              <button
                type="button"
                onClick={() => handleExport("png")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#070b14] px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/[0.06]"
              >
                <Download size={13} />
                Unduh .PNG
              </button>
            </div>
          </div>

          {/* Area Kanvas Interaktif */}
          <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#070b14] p-3 sm:p-4">
            <canvas
              ref={mainCanvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              className={`cursor-grab touch-none rounded-lg border border-white/15 shadow-2xl active:cursor-grabbing ${
                mobilePreview
                  ? doc.aspect === "9:16"
                    ? "h-[180px] w-[101px]"
                    : "h-[90px] w-[160px]"
                  : doc.aspect === "9:16"
                    ? "max-h-[540px] w-auto"
                    : "w-full max-w-[820px]"
              }`}
            />
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-400">
              <span>
                Klik &amp; seret teks atau gambar langsung di kanvas untuk memindahkan posisi.
              </span>
              {doc.referenceLabel && (
                <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                  {doc.referenceLabel}
                </span>
              )}
            </div>
          </div>

          {/* Shortcut Tambah Cepat di Bawah Kanvas */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#070b14] px-3 py-2 text-[11px]">
            <span className="text-slate-400">Aksi cepat bongkar:</span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={handleAddTextLayer}
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0c1220] px-2.5 py-1 font-semibold text-amber-200 hover:border-amber-400/40"
              >
                <Plus size={11} />
                Teks
              </button>
              <button
                type="button"
                onClick={() => layerImgUploadRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0c1220] px-2.5 py-1 font-semibold text-cyan-200 hover:border-cyan-400/40"
              >
                <Plus size={11} />
                Gambar / Karakter
              </button>
              <button
                type="button"
                onClick={() => handleAddShapeLayer("rect_patch")}
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0c1220] px-2.5 py-1 font-semibold text-violet-200 hover:border-violet-400/40"
              >
                <Plus size={11} />
                Kotak Penutup Teks Lama
              </button>
            </div>
          </div>

          {feedback && (
            <p
              role="status"
              className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-100"
            >
              {feedback}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

export default ThumbnailLab;
