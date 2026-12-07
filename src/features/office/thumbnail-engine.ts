import { drawFilmGrain, drawHandHighlighter } from "./fx-organic.ts";
import {
  drawChibiComicMascot,
  type AnimeHostExpression,
} from "./puppet-engine.ts";

export type ThumbnailAspect = "16:9" | "9:16";
export type ThumbnailArchetype =
  | "editorial_cutout"
  | "depth_text_behind"
  | "split_vs"
  | "proof_magnifier";

export interface ThumbnailSpec {
  aspect: ThumbnailAspect;
  archetype: ThumbnailArchetype;
  headlineTop: string;
  headlineAccent: string;
  badgeText: string;
  accentColor: string;
  showSafeZone: boolean;
  subjectImageUrl?: string;
  backgroundImageUrl?: string;
  customBgPrimary?: string;
  customBgSecondary?: string;
  headlineColor?: string;
  referenceLabel?: string;
  /** Ekspresi otomatis Maskot Anime Host v3.0 saat tidak ada foto subjek kustom */
  mascotEmotion?: AnimeHostExpression;
}

export const THUMBNAIL_ARCHETYPE_OPTIONS: readonly {
  id: ThumbnailArchetype;
  label: string;
  description: string;
}[] = [
  {
    id: "editorial_cutout",
    label: "Editorial Cutout (Vox / Dokumenter)",
    description: "Latar 35mm pudar + subjek outline sobekan kertas + stabilo kuning + panah tangan.",
  },
  {
    id: "depth_text_behind",
    label: "Depth Text-Behind (Teks di Belakang)",
    description: "Tipografi raksasa 2–4 kata di belakang bingkai subjek dengan directional scrim.",
  },
  {
    id: "split_vs",
    label: "Split VS (Perbandingan Kontras)",
    description: "Pembagian diagonal kiri (merah ✕) vs kanan (hijau/kuning ✓) untuk klik tinggi.",
  },
  {
    id: "proof_magnifier",
    label: "Proof Magnifier (Kaca Pembesar)",
    description: "Kartu bukti miring + lingkaran kaca pembesar 1.8× + panah melengkung organik.",
  },
] as const;

export const THUMBNAIL_ACCENT_PALETTE: readonly {
  label: string;
  hex: string;
}[] = [
  { label: "Stabilo Amber", hex: "#facc15" },
  { label: "Emerald Pop", hex: "#34d399" },
  { label: "Cyber Cyan", hex: "#22d3ee" },
  { label: "Danger Crimson", hex: "#f43f5e" },
] as const;

/**
 * Menjaga aturan Anti-AI Thumbnail:
 * - Teks thumbnail ringkas maksimal 2–4 kata agar terbaca di layar HP (160×90 px)
 * - Tidak menduplikasi judul video penuh kata demi kata.
 */
export function buildAntiAiThumbnailSpecFromTopic(
  topic: string,
  aspect: ThumbnailAspect = "16:9",
): ThumbnailSpec {
  const words = topic
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const topWords = words.slice(0, 2).join(" ").toUpperCase() || "STOP SALAH!";
  const accentWords =
    words.slice(2, 4).join(" ").toUpperCase() || "INI CARANYA";

  return {
    aspect,
    archetype: "editorial_cutout",
    headlineTop: topWords.slice(0, 18),
    headlineAccent: accentWords.slice(0, 18),
    badgeText: "WAJIB TAHU",
    accentColor: "#facc15",
    showSafeZone: false,
  };
}

export function buildThumbnailVariations(base: ThumbnailSpec): ThumbnailSpec[] {
  const orderedArchetypes: ThumbnailArchetype[] = [
    base.archetype,
    ...(["editorial_cutout", "depth_text_behind", "split_vs", "proof_magnifier"] as const).filter(
      (a) => a !== base.archetype,
    ),
  ];
  return [
    { ...base, archetype: orderedArchetypes[0], accentColor: base.accentColor },
    { ...base, archetype: orderedArchetypes[1], accentColor: base.accentColor || "#22d3ee" },
    { ...base, archetype: orderedArchetypes[2], accentColor: "#34d399" },
  ];
}

function drawImperfectArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  color: string,
  lineWidth = 9,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cx, cy, x2, y2);
  ctx.stroke();

  const angle = Math.atan2(y2 - cy, x2 - cx);
  const headLen = lineWidth * 3.1;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - Math.PI / 6),
    y2 - headLen * Math.sin(angle - Math.PI / 6),
  );
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + Math.PI / 6),
    y2 - headLen * Math.sin(angle + Math.PI / 6),
  );
  ctx.stroke();
  ctx.restore();
}

function drawTornPaperFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  ctx.save();
  ctx.fillStyle = "#f8fafc";
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;

  ctx.beginPath();
  const jag = 10;
  const stepsX = Math.max(8, Math.floor(w / 28));
  const stepsY = Math.max(8, Math.floor(h / 28));

  ctx.moveTo(x, y);
  for (let i = 1; i <= stepsX; i += 1) {
    const px = x + (w * i) / stepsX;
    const py = y + (i % 2 === 0 ? -jag * 0.45 : jag * 0.35);
    ctx.lineTo(px, py);
  }
  for (let i = 1; i <= stepsY; i += 1) {
    const px = x + w + (i % 2 === 0 ? jag * 0.45 : -jag * 0.35);
    const py = y + (h * i) / stepsY;
    ctx.lineTo(px, py);
  }
  for (let i = stepsX - 1; i >= 0; i -= 1) {
    const px = x + (w * i) / stepsX;
    const py = y + h + (i % 2 === 0 ? jag * 0.45 : -jag * 0.35);
    ctx.lineTo(px, py);
  }
  for (let i = stepsY - 1; i >= 0; i -= 1) {
    const px = x + (i % 2 === 0 ? -jag * 0.45 : jag * 0.35);
    const py = y + (h * i) / stepsY;
    ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): void {
  const sr = img.naturalWidth / Math.max(1, img.naturalHeight);
  const dr = dw / Math.max(1, dh);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (sr > dr) {
    sw = img.naturalHeight * dr;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / dr;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function fitThumbnailFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxFontPx: number,
  minFontPx = 36,
): number {
  let size = maxFontPx;
  while (size > minFontPx) {
    ctx.font = `900 ${size}px Inter, system-ui, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) {
      return size;
    }
    size -= 3;
  }
  return minFontPx;
}

/**
 * Merender Thumbnail Anti-AI berlapis langsung ke HTML5 Canvas (`1280x720` atau `1080x1920`).
 */
export function renderAntiAiThumbnail(
  ctx: CanvasRenderingContext2D,
  spec: ThumbnailSpec,
  images: {
    subject?: HTMLImageElement | null;
    background?: HTMLImageElement | null;
  } = {},
): void {
  const { width, height } = ctx.canvas;
  const isPortrait = spec.aspect === "9:16";
  const accent = spec.accentColor || "#facc15";
  const bgPrimary = spec.customBgPrimary || "#0b1120";
  const bgSecondary = spec.customBgSecondary || "#111827";
  const primaryHeadlineColor = spec.headlineColor || "#ffffff";

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // 1. Latar Belakang (mengikuti palet referensi bila dikloning) + Directional Scrim
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, bgPrimary);
  bgGrad.addColorStop(0.55, bgSecondary);
  bgGrad.addColorStop(1, "#090c12");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  if (images.background) {
    ctx.save();
    ctx.filter =
      spec.archetype === "editorial_cutout"
        ? "saturate(0.45) contrast(1.12) brightness(0.65)"
        : "contrast(1.08) brightness(0.72)";
    drawCoverImage(ctx, images.background, 0, 0, width, height);
    ctx.restore();
  } else {
    // Tekstur dokumenter & cahaya aksen organik
    const glow = ctx.createRadialGradient(
      width * 0.72,
      height * 0.35,
      10,
      width * 0.72,
      height * 0.35,
      Math.max(width, height) * 0.65,
    );
    glow.addColorStop(0, `${accent}33`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  // Directional scrim satu arah agar teks sangat kontras tanpa menggelapkan subjek
  const scrim = ctx.createLinearGradient(0, 0, width * 0.75, 0);
  scrim.addColorStop(0, "rgba(6, 10, 18, 0.90)");
  scrim.addColorStop(0.6, "rgba(6, 10, 18, 0.55)");
  scrim.addColorStop(1, "rgba(6, 10, 18, 0.14)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  const topText = (spec.headlineTop || "STOP SALAH!").toUpperCase();
  const accentText = (spec.headlineAccent || "INI CARANYA").toUpperCase();
  const badge = (spec.badgeText || "WAJIB TAHU").toUpperCase();

  if (spec.archetype === "split_vs") {
    // Sisi kiri (Merah/Masalah) vs Sisi kanan (Hijau/Solusi)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(width * 0.54, 0);
    ctx.lineTo(width * 0.44, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fillStyle = "rgba(159, 18, 57, 0.42)";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(width * 0.54, 0);
    ctx.lineTo(width, 0);
    ctx.lineTo(width, height);
    ctx.lineTo(width * 0.44, height);
    ctx.closePath();
    ctx.fillStyle = "rgba(6, 95, 70, 0.38)";
    ctx.fill();

    // Garis diagonal pemisah
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(width * 0.54, 0);
    ctx.lineTo(width * 0.44, height);
    ctx.stroke();

    // Badge VS tengah
    ctx.beginPath();
    ctx.arc(width * 0.49, height * 0.5, isPortrait ? 52 : 56, 0, Math.PI * 2);
    ctx.fillStyle = "#090c12";
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = `900 ${isPortrait ? 40 : 44}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("VS", width * 0.49, height * 0.5 + 2);

    // Kiri ✕ & Kanan ✓
    ctx.font = `900 ${isPortrait ? 66 : 74}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = "#fb7185";
    ctx.fillText("✕", width * 0.24, height * 0.28);
    ctx.fillStyle = "#34d399";
    ctx.fillText("✓", width * 0.76, height * 0.28);

    ctx.font = `900 ${isPortrait ? 52 : 62}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(topText, width * 0.24, height * 0.54, width * 0.4);
    ctx.fillStyle = accent;
    ctx.fillText(accentText, width * 0.75, height * 0.54, width * 0.42);
    ctx.restore();
  } else if (spec.archetype === "depth_text_behind") {
    // Layer Teks Raksasa di belakang bingkai subjek
    const bigFont = isPortrait ? 128 : 138;
    ctx.font = `900 ${bigFont}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
    ctx.fillText(topText, width * 0.5, height * 0.27, width * 0.9);
    ctx.fillStyle = accent;
    ctx.fillText(accentText, width * 0.5, height * 0.46, width * 0.9);

    // Subjek di depan teks dengan rim light neon
    const subW = isPortrait ? width * 0.54 : width * 0.34;
    const subH = isPortrait ? height * 0.38 : height * 0.58;
    const subX = width * 0.5 - subW / 2;
    const subY = height * 0.42;

    ctx.save();
    ctx.shadowColor = accent;
    ctx.shadowBlur = 32;
    ctx.beginPath();
    ctx.roundRect(subX, subY, subW, subH, 28);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.clip();
    if (images.subject) {
      drawCoverImage(ctx, images.subject, subX, subY, subW, subH);
    } else {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(subX, subY, subW, subH);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "700 28px Inter, system-ui, sans-serif";
      ctx.fillText("SUBJEK / FOTO EKSPRESI", width * 0.5, subY + subH / 2);
    }
    ctx.restore();
  } else if (spec.archetype === "proof_magnifier") {
    // Kiri: Headline tegas; Kanan: Kartu bukti miring + Kaca Pembesar 1.8x
    const padX = isPortrait ? 64 : 74;
    const cardW = isPortrait ? width * 0.42 : width * 0.34;
    const cardH = isPortrait ? height * 0.26 : height * 0.46;
    const cardX = width * 0.58;
    const cardY = height * 0.2;
    const leftSafeW = isPortrait ? width - padX * 2 : Math.max(240, cardX - padX - 42);
    const proofFont = Math.min(
      fitThumbnailFontSize(ctx, topText, leftSafeW, isPortrait ? 78 : 84, 40),
      fitThumbnailFontSize(ctx, accentText, leftSafeW - 18, isPortrait ? 78 : 84, 40),
    );

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `900 ${proofFont}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(topText, padX, height * 0.22, leftSafeW);

    const accYProof = height * 0.22 + proofFont * 1.18;
    const accW = Math.min(leftSafeW, ctx.measureText(accentText).width + 20);
    drawHandHighlighter(
      ctx,
      padX - 6,
      accYProof - 4,
      accW,
      proofFont * 1.08,
      accent,
      1,
    );
    ctx.fillStyle = "#090c12";
    ctx.fillText(accentText, padX, accYProof, leftSafeW);

    // Kartu bukti miring di kanan atas
    ctx.save();
    ctx.translate(cardX + cardW / 2, cardY + cardH / 2);
    ctx.rotate(-0.055);
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 22);
    ctx.fill();
    ctx.stroke();
    ctx.clip();
    if (images.subject || images.background) {
      drawCoverImage(
        ctx,
        (images.subject ?? images.background)!,
        -cardW / 2,
        -cardH / 2,
        cardW,
        cardH,
      );
    } else {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(-cardW / 2, -cardH / 2, cardW, cardH);
      ctx.fillStyle = accent;
      ctx.font = "900 48px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("+340%", 0, 0);
    }
    ctx.restore();

    // Kaca Pembesar 1.8x
    const lensR = isPortrait ? 96 : 105;
    const lensX = width * 0.64;
    const lensY = height * 0.54;
    ctx.save();
    ctx.beginPath();
    ctx.arc(lensX, lensY, lensR, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
    ctx.fill();
    ctx.clip();
    if (images.subject || images.background) {
      drawCoverImage(
        ctx,
        (images.subject ?? images.background)!,
        lensX - lensR * 1.8,
        lensY - lensR * 1.8,
        lensR * 3.6,
        lensR * 3.6,
      );
    } else {
      ctx.fillStyle = accent;
      ctx.font = "900 56px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("BUKTI", lensX, lensY);
    }
    ctx.restore();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(lensX, lensY, lensR, 0, Math.PI * 2);
    ctx.stroke();

    drawImperfectArrow(
      ctx,
      width * 0.34,
      height * 0.68,
      width * 0.44,
      height * 0.72,
      lensX - lensR - 14,
      lensY + 12,
      accent,
      9,
    );
  } else {
    // editorial_cutout (Default Vox / Dokumenter High-CTR)
    const padX = isPortrait ? 64 : 74;

    // Badge atas
    ctx.font = `900 ${isPortrait ? 28 : 26}px ui-monospace, SFMono-Regular, monospace`;
    const badgeW = ctx.measureText(badge).width + 40;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(padX, height * 0.13, badgeW, 50, 10);
    ctx.fill();
    ctx.fillStyle = "#090c12";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(badge, padX + 20, height * 0.13 + 26);

    // Subjek dengan frame sobekan kertas putih (bebas zona durasi kanan bawah)
    const frameW = isPortrait ? width * 0.48 : width * 0.33;
    const frameH = isPortrait ? height * 0.32 : height * 0.56;
    const frameX = isPortrait ? width * 0.44 : width * 0.61;
    const frameY = isPortrait ? height * 0.52 : height * 0.13;
    const leftSafeW = isPortrait
      ? width - padX * 2
      : Math.max(260, frameX - padX - 42);

    // Headline 2–4 kata raksasa dengan auto-fit agar tidak pernah bertabrakan dengan bingkai subjek
    const baseHeadFont = isPortrait ? 90 : 94;
    const headFont = Math.min(
      fitThumbnailFontSize(ctx, topText, leftSafeW, baseHeadFont, 44),
      fitThumbnailFontSize(ctx, accentText, leftSafeW - 22, baseHeadFont, 44),
    );
    ctx.font = `900 ${headFont}px Inter, system-ui, sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillStyle = primaryHeadlineColor;
    ctx.fillText(topText, padX, height * 0.26, leftSafeW);

    const accY = height * 0.26 + headFont * 1.22;
    const accW = Math.min(leftSafeW, ctx.measureText(accentText).width + 24);
    drawHandHighlighter(ctx, padX - 8, accY - 4, accW, headFont * 1.08, accent, 1);
    ctx.fillStyle = "#090c12";
    ctx.fillText(accentText, padX, accY, leftSafeW);

    drawTornPaperFrame(ctx, frameX - 10, frameY - 10, frameW + 20, frameH + 20);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(frameX, frameY, frameW, frameH, 8);
    ctx.clip();
    if (images.subject) {
      drawCoverImage(ctx, images.subject, frameX, frameY, frameW, frameH);
    } else {
      const subGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY + frameH);
      subGrad.addColorStop(0, "#1e1b4b");
      subGrad.addColorStop(1, "#0f172a");
      ctx.fillStyle = subGrad;
      ctx.fillRect(frameX, frameY, frameW, frameH);
      ctx.fillStyle = accent;
      ctx.font = `900 ${isPortrait ? 44 : 48}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("SUBJEK", frameX + frameW / 2, frameY + frameH / 2 - 16);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 20px Inter, system-ui, sans-serif";
      ctx.fillText("Unggah foto ekspresi", frameX + frameW / 2, frameY + frameH / 2 + 28);
    }
    ctx.restore();

    // Panah melengkung tangan menunjuk subjek
    drawImperfectArrow(
      ctx,
      padX + width * 0.22,
      accY + headFont * 1.38,
      padX + width * 0.38,
      accY + headFont * 1.56,
      frameX - 24,
      frameY + frameH * 0.58,
      accent,
      10,
    );
  }

  // 35mm Organic Film Grain
  drawFilmGrain(ctx, width, height, 7, 0.28);

  // Safe-Zone Durasi YouTube (pojok kanan bawah 22% × 18%)
  if (spec.showSafeZone) {
    drawYouTubeSafeZoneOverlay(ctx, width, height);
  }

  ctx.restore();
}

function drawYouTubeSafeZoneOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const safeW = width * 0.22;
  const safeH = height * 0.18;
  const safeX = width - safeW;
  const safeY = height - safeH;
  ctx.save();
  ctx.fillStyle = "rgba(244, 63, 94, 0.28)";
  ctx.fillRect(safeX, safeY, safeW, safeH);
  ctx.strokeStyle = "#fb7185";
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 6]);
  ctx.strokeRect(safeX, safeY, safeW, safeH);
  ctx.setLineDash([]);
  ctx.fillStyle = "#ffe4e6";
  ctx.font = "800 20px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("ZONA DURASI YT", safeX + safeW / 2, safeY + safeH / 2);
  ctx.restore();
}

// ============================================================================
// LAYERED DECONSTRUCTABLE THUMBNAIL ENGINE (CLONING + BONGKAR TEKS & GAMBAR)
// ============================================================================

export type ThumbnailFontStyle = "impact" | "sans" | "comic" | "mono";
export type ThumbnailScrimMode = "none" | "left" | "bottom" | "radial" | "split_vs";

export interface ThumbnailMascotPreset {
  expression: AnimeHostExpression;
  facingDir?: 1 | -1;
  rimColor?: string;
  channelName?: string;
}

export interface ThumbnailBackgroundLayer {
  imageUrl?: string;
  primaryColor: string;
  secondaryColor: string;
  scale: number;
  offsetX: number;
  offsetY: number;
  brightness: number;
  contrast: number;
  blur: number;
  scrimMode: ThumbnailScrimMode;
  scrimOpacity: number;
}

export interface ThumbnailBaseLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  /** Posisi pusat X ter-normalisasi (0..1) */
  x: number;
  /** Posisi pusat Y ter-normalisasi (0..1) */
  y: number;
  /** Rotasi dalam derajat (-45..45) */
  rotation: number;
}

export interface ThumbnailTextLayer extends ThumbnailBaseLayer {
  kind: "text";
  text: string;
  /** Ukuran font referensi pada kanvas 1280px */
  fontSize: number;
  fontStyle: ThumbnailFontStyle;
  color: string;
  strokeColor: string;
  strokeWidth: number;
  bgColor?: string;
  bgRadius: number;
  bgPaddingX: number;
  bgPaddingY: number;
  uppercase: boolean;
  align: "left" | "center" | "right";
  shadow: boolean;
  /** Batas lebar relatif terhadap lebar kanvas (0.2..0.95) agar auto-fit tidak menabrak subjek */
  maxWidthRatio?: number;
}

export interface ThumbnailImageLayer extends ThumbnailBaseLayer {
  kind: "image";
  imageUrl?: string;
  placeholderLabel?: string;
  /** Bila diisi dan imageUrl kosong, otomatis merender Maskot Anime Host v3.0 dengan rim-light glow */
  mascotPreset?: ThumbnailMascotPreset;
  /** Lebar ter-normalisasi terhadap lebar kanvas (0.08..1.0) */
  width: number;
  /** Tinggi ter-normalisasi terhadap tinggi kanvas (0.08..1.0) */
  height: number;
  fit: "contain" | "cover";
  flipX: boolean;
  borderRadius: number;
  outlineColor?: string;
  outlineWidth: number;
  tornPaperFrame: boolean;
}

export interface ThumbnailShapeLayer extends ThumbnailBaseLayer {
  kind: "shape";
  shapeKind: "arrow" | "circle_focus" | "rect_patch";
  width: number;
  height: number;
  color: string;
  strokeWidth: number;
  opacity: number;
}

export type ThumbnailLayer =
  | ThumbnailTextLayer
  | ThumbnailImageLayer
  | ThumbnailShapeLayer;

export interface ThumbnailDocument {
  aspect: ThumbnailAspect;
  background: ThumbnailBackgroundLayer;
  layers: ThumbnailLayer[];
  showSafeZone: boolean;
  referenceLabel?: string;
  referencePrompt?: string;
  referenceAnalysisMode?: "gemini_vision" | "local_analyzer";
}

export interface ThumbnailLayerBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

let layerUidCounter = 1;

function nextLayerId(prefix: string): string {
  layerUidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${layerUidCounter}`;
}

export function resolveThumbnailCanvasSize(aspect: ThumbnailAspect): {
  width: number;
  height: number;
} {
  return aspect === "9:16"
    ? { width: 1080, height: 1920 }
    : { width: 1280, height: 720 };
}

export function resolveThumbnailFontStack(style: ThumbnailFontStyle): string {
  switch (style) {
    case "impact":
      return "Impact, 'Arial Black', 'Inter', system-ui, sans-serif";
    case "comic":
      return "'Comic Sans MS', 'Trebuchet MS', 'Inter', system-ui, sans-serif";
    case "mono":
      return "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    default:
      return "'Inter', 'Segoe UI', system-ui, sans-serif";
  }
}

export function createNewTextLayer(
  partial: Partial<ThumbnailTextLayer> = {},
): ThumbnailTextLayer {
  return {
    id: partial.id ?? nextLayerId("txt"),
    kind: "text",
    name: partial.name ?? "Teks Baru",
    visible: partial.visible ?? true,
    locked: partial.locked ?? false,
    x: partial.x ?? 0.34,
    y: partial.y ?? 0.5,
    rotation: partial.rotation ?? 0,
    text: partial.text ?? "TEKS BARU",
    fontSize: partial.fontSize ?? 82,
    fontStyle: partial.fontStyle ?? "impact",
    color: partial.color ?? "#ffffff",
    strokeColor: partial.strokeColor ?? "#090c12",
    strokeWidth: partial.strokeWidth ?? 10,
    bgColor: partial.bgColor,
    bgRadius: partial.bgRadius ?? 12,
    bgPaddingX: partial.bgPaddingX ?? 20,
    bgPaddingY: partial.bgPaddingY ?? 10,
    uppercase: partial.uppercase ?? true,
    align: partial.align ?? "center",
    shadow: partial.shadow ?? true,
    maxWidthRatio: partial.maxWidthRatio,
  };
}

export function createNewImageLayer(
  imageUrl?: string,
  partial: Partial<ThumbnailImageLayer> = {},
): ThumbnailImageLayer {
  return {
    id: partial.id ?? nextLayerId("img"),
    kind: "image",
    name: partial.name ?? "Gambar / Karakter",
    visible: partial.visible ?? true,
    locked: partial.locked ?? false,
    x: partial.x ?? 0.74,
    y: partial.y ?? 0.52,
    rotation: partial.rotation ?? 0,
    imageUrl,
    placeholderLabel: partial.placeholderLabel ?? "UPLOAD GAMBAR / KARAKTER",
    mascotPreset: partial.mascotPreset,
    width: partial.width ?? 0.36,
    height: partial.height ?? 0.68,
    fit: partial.fit ?? "cover",
    flipX: partial.flipX ?? false,
    borderRadius: partial.borderRadius ?? 18,
    outlineColor: partial.outlineColor ?? "#ffffff",
    outlineWidth: partial.outlineWidth ?? 8,
    tornPaperFrame: partial.tornPaperFrame ?? false,
  };
}

export function createNewShapeLayer(
  shapeKind: ThumbnailShapeLayer["shapeKind"],
  partial: Partial<ThumbnailShapeLayer> = {},
): ThumbnailShapeLayer {
  const defaultNames: Record<ThumbnailShapeLayer["shapeKind"], string> = {
    arrow: "Panah Aksen",
    circle_focus: "Lingkaran Fokus",
    rect_patch: "Penutup Teks Lama",
  };
  return {
    id: partial.id ?? nextLayerId("shp"),
    kind: "shape",
    shapeKind,
    name: partial.name ?? defaultNames[shapeKind],
    visible: partial.visible ?? true,
    locked: partial.locked ?? false,
    x: partial.x ?? (shapeKind === "rect_patch" ? 0.32 : 0.52),
    y: partial.y ?? (shapeKind === "rect_patch" ? 0.35 : 0.62),
    rotation: partial.rotation ?? 0,
    width:
      partial.width ??
      (shapeKind === "rect_patch" ? 0.42 : shapeKind === "circle_focus" ? 0.22 : 0.2),
    height:
      partial.height ??
      (shapeKind === "rect_patch" ? 0.16 : shapeKind === "circle_focus" ? 0.32 : 0.14),
    color:
      partial.color ??
      (shapeKind === "rect_patch" ? "#0f172a" : "#facc15"),
    strokeWidth: partial.strokeWidth ?? (shapeKind === "rect_patch" ? 0 : 10),
    opacity: partial.opacity ?? (shapeKind === "rect_patch" ? 0.96 : 1),
  };
}

/**
 * Mengonversi ThumbnailSpec menjadi ThumbnailDocument berlapis yang bisa dibongkar & diedit
 * bebas (setiap teks, badge, subjek gambar, dan panah adalah layer mandiri).
 */
export function createThumbnailDocumentFromSpec(
  spec: ThumbnailSpec,
  options: {
    backgroundImageUrl?: string;
    subjectImageUrl?: string;
    referencePrompt?: string;
    referenceAnalysisMode?: "gemini_vision" | "local_analyzer";
  } = {},
): ThumbnailDocument {
  const isPortrait = spec.aspect === "9:16";
  const accent = spec.accentColor || "#facc15";
  const layers: ThumbnailLayer[] = [];
  const subjectUrl = options.subjectImageUrl ?? spec.subjectImageUrl;
  const resolvedEmotion: AnimeHostExpression =
    spec.mascotEmotion ??
    (spec.archetype === "split_vs"
      ? "authoritative"
      : spec.archetype === "proof_magnifier"
        ? "curious"
        : "shocked");

  const createAutoHostLayer = (cfg: {
    name: string;
    x: number;
    y: number;
    width: number;
    height: number;
    rimColor: string;
    tornPaperFrame?: boolean;
    outlineColor?: string;
    outlineWidth?: number;
    borderRadius?: number;
  }): ThumbnailImageLayer =>
    createNewImageLayer(subjectUrl, {
      name: subjectUrl ? cfg.name : "Maskot Manhwa Host (Auto)",
      x: cfg.x,
      y: cfg.y,
      width: cfg.width,
      height: cfg.height,
      tornPaperFrame: subjectUrl ? (cfg.tornPaperFrame ?? false) : false,
      outlineColor: subjectUrl ? (cfg.outlineColor ?? cfg.rimColor) : undefined,
      outlineWidth: subjectUrl ? (cfg.outlineWidth ?? 6) : 0,
      borderRadius: cfg.borderRadius ?? 22,
      mascotPreset: subjectUrl
        ? undefined
        : {
            expression: resolvedEmotion,
            facingDir: -1,
            rimColor: cfg.rimColor,
            channelName: "ALBET STUDIO",
          },
    });

  if (spec.archetype === "depth_text_behind") {
    // Teks raksasa di belakang bingkai subjek/maskot yang menonjol di depan
    if (spec.badgeText.trim().length > 0) {
      layers.push(
        createNewTextLayer({
          name: "Badge Pemicu",
          text: spec.badgeText,
          x: 0.5,
          y: isPortrait ? 0.11 : 0.12,
          fontSize: isPortrait ? 34 : 28,
          fontStyle: "mono",
          color: "#090c12",
          strokeColor: "#090c12",
          strokeWidth: 0,
          bgColor: accent,
          bgRadius: 10,
          bgPaddingX: 24,
          bgPaddingY: 10,
          rotation: -1.4,
          shadow: true,
          maxWidthRatio: 0.56,
        }),
      );
    }

    layers.push(
      createNewTextLayer({
        name: "Judul Raksasa (Belakang)",
        text: spec.headlineTop || "TERNYATA SALAH!",
        x: 0.5,
        y: isPortrait ? 0.23 : 0.29,
        fontSize: isPortrait ? 114 : 124,
        fontStyle: "impact",
        color: spec.headlineColor || "#ffffff",
        strokeColor: "#05070e",
        strokeWidth: 14,
        shadow: true,
        maxWidthRatio: 0.88,
      }),
    );

    layers.push(
      createNewTextLayer({
        name: "Sorotan Bawah (Belakang)",
        text: spec.headlineAccent || "BONGKAR FAKTA",
        x: 0.5,
        y: isPortrait ? 0.36 : 0.48,
        fontSize: isPortrait ? 96 : 102,
        fontStyle: "impact",
        color: "#090c12",
        strokeColor: "#090c12",
        strokeWidth: 0,
        bgColor: accent,
        bgRadius: 14,
        bgPaddingX: 28,
        bgPaddingY: 12,
        rotation: -2.0,
        shadow: true,
        maxWidthRatio: 0.82,
      }),
    );

    layers.push(
      createAutoHostLayer({
        name: "Subjek Depan (Rim Glow)",
        x: 0.5,
        y: isPortrait ? 0.72 : 0.69,
        width: isPortrait ? 0.6 : 0.38,
        height: isPortrait ? 0.42 : 0.72,
        rimColor: accent,
        outlineColor: accent,
        outlineWidth: 7,
        borderRadius: 24,
      }),
    );
  } else if (spec.archetype === "split_vs") {
    // Kontras Ekstrem Kiri (Merah Crimson / Masalah) vs Kanan (Hijau Emerald / Solusi) + Badge VS + Anime Host Kanan
    layers.push(
      createAutoHostLayer({
        name: "Subjek Kontras",
        x: isPortrait ? 0.5 : 0.79,
        y: isPortrait ? 0.76 : 0.68,
        width: isPortrait ? 0.56 : 0.36,
        height: isPortrait ? 0.38 : 0.74,
        rimColor: "#34d399",
        outlineColor: "#34d399",
        outlineWidth: 6,
        borderRadius: 20,
      }),
    );

    if (spec.badgeText.trim().length > 0) {
      layers.push(
        createNewTextLayer({
          name: "Badge Kontras",
          text: spec.badgeText,
          x: isPortrait ? 0.5 : 0.22,
          y: isPortrait ? 0.1 : 0.14,
          fontSize: isPortrait ? 32 : 27,
          fontStyle: "mono",
          color: "#ffffff",
          strokeColor: "#05070e",
          strokeWidth: 0,
          bgColor: "#e11d48",
          bgRadius: 10,
          bgPaddingX: 22,
          bgPaddingY: 9,
          rotation: -1.5,
          shadow: true,
          maxWidthRatio: 0.4,
        }),
      );
    }

    layers.push(
      createNewTextLayer({
        name: "Sisi Kiri (Masalah / Salah)",
        text: spec.headlineTop || "CARA LAMA",
        x: isPortrait ? 0.5 : 0.23,
        y: isPortrait ? 0.25 : 0.48,
        fontSize: isPortrait ? 88 : 94,
        fontStyle: "impact",
        color: "#ffffff",
        strokeColor: "#05070e",
        strokeWidth: 14,
        rotation: -1.2,
        shadow: true,
        maxWidthRatio: isPortrait ? 0.84 : 0.39,
      }),
    );

    layers.push(
      createNewTextLayer({
        name: "Badge VS Tengah",
        text: "VS",
        x: 0.51,
        y: isPortrait ? 0.39 : 0.5,
        fontSize: isPortrait ? 60 : 62,
        fontStyle: "impact",
        color: "#090c12",
        strokeColor: "#ffffff",
        strokeWidth: 4,
        bgColor: "#facc15",
        bgRadius: 99,
        bgPaddingX: 24,
        bgPaddingY: 14,
        shadow: true,
      }),
    );

    layers.push(
      createNewTextLayer({
        name: "Sisi Kanan (Solusi / Menang)",
        text: spec.headlineAccent || "TRIK BARU",
        x: isPortrait ? 0.5 : 0.77,
        y: isPortrait ? 0.52 : 0.17,
        fontSize: isPortrait ? 86 : 76,
        fontStyle: "impact",
        color: "#052e16",
        strokeColor: "#052e16",
        strokeWidth: 0,
        bgColor: "#34d399",
        bgRadius: 14,
        bgPaddingX: 24,
        bgPaddingY: 12,
        rotation: 1.8,
        shadow: true,
        maxWidthRatio: isPortrait ? 0.82 : 0.36,
      }),
    );
  } else if (spec.archetype === "proof_magnifier") {
    // Misteri & Bukti Nyata: Anime Host Curious + Lingkaran Fokus Merah framing "?" + Panah Penunjuk + Headline Raksasa
    layers.push(
      createAutoHostLayer({
        name: "Subjek Bukti",
        x: isPortrait ? 0.5 : 0.77,
        y: isPortrait ? 0.74 : 0.62,
        width: isPortrait ? 0.6 : 0.42,
        height: isPortrait ? 0.42 : 0.84,
        rimColor: "#38bdf8",
        outlineColor: accent,
        outlineWidth: 6,
        borderRadius: 20,
      }),
    );

    layers.push(
      createNewShapeLayer("circle_focus", {
        name: "Lingkaran Sorot Misteri",
        x: isPortrait ? 0.34 : 0.698,
        y: isPortrait ? 0.6 : 0.382,
        width: isPortrait ? 0.24 : 0.125,
        height: isPortrait ? 0.14 : 0.22,
        color: "#f43f5e",
        strokeWidth: 10,
        opacity: 0.98,
      }),
    );

    if (spec.badgeText.trim().length > 0) {
      layers.push(
        createNewTextLayer({
          name: "Badge Bukti",
          text: spec.badgeText,
          x: isPortrait ? 0.5 : 0.22,
          y: isPortrait ? 0.1 : 0.15,
          fontSize: isPortrait ? 34 : 28,
          fontStyle: "mono",
          color: "#090c12",
          strokeColor: "#090c12",
          strokeWidth: 0,
          bgColor: accent,
          bgRadius: 10,
          bgPaddingX: 22,
          bgPaddingY: 10,
          rotation: -1.4,
          shadow: true,
          maxWidthRatio: 0.42,
        }),
      );
    }

    layers.push(
      createNewTextLayer({
        name: "Judul Misteri (Baris 1)",
        text: spec.headlineTop || "KENAPA BISA?!",
        x: isPortrait ? 0.5 : 0.27,
        y: isPortrait ? 0.23 : 0.35,
        fontSize: isPortrait ? 96 : 108,
        fontStyle: "impact",
        color: spec.headlineColor || "#ffffff",
        strokeColor: "#05070e",
        strokeWidth: 14,
        shadow: true,
        maxWidthRatio: isPortrait ? 0.86 : 0.45,
      }),
    );

    layers.push(
      createNewTextLayer({
        name: "Sorotan Penasaran (Baris 2)",
        text: spec.headlineAccent || "EFEKNYA GILA!",
        x: isPortrait ? 0.5 : 0.27,
        y: isPortrait ? 0.36 : 0.57,
        fontSize: isPortrait ? 88 : 94,
        fontStyle: "impact",
        color: "#090c12",
        strokeColor: "#090c12",
        strokeWidth: 0,
        bgColor: accent,
        bgRadius: 14,
        bgPaddingX: 26,
        bgPaddingY: 13,
        rotation: -2.4,
        shadow: true,
        maxWidthRatio: isPortrait ? 0.82 : 0.44,
      }),
    );

    layers.push(
      createNewShapeLayer("arrow", {
        name: "Panah Menuju Bukti",
        x: isPortrait ? 0.44 : 0.48,
        y: isPortrait ? 0.49 : 0.72,
        width: 0.16,
        height: 0.13,
        color: accent,
        rotation: isPortrait ? 48 : -24,
      }),
    );
  } else {
    // editorial_cutout (Default High-CTR Pro YouTube: Rule of Thirds + Rim-Light Anime Host + Giant Impact + Tilted Stabilo Ribbon)
    layers.push(
      createAutoHostLayer({
        name: "Subjek / Karakter",
        x: isPortrait ? 0.5 : 0.77,
        y: isPortrait ? 0.74 : 0.62,
        width: isPortrait ? 0.6 : 0.42,
        height: isPortrait ? 0.42 : 0.84,
        rimColor: "#fbbf24",
        tornPaperFrame: true,
        outlineColor: accent,
        outlineWidth: 0,
      }),
    );

    if (spec.badgeText.trim().length > 0) {
      layers.push(
        createNewTextLayer({
          name: "Badge / Tag",
          text: spec.badgeText,
          x: isPortrait ? 0.5 : 0.21,
          y: isPortrait ? 0.1 : 0.15,
          fontSize: isPortrait ? 34 : 28,
          fontStyle: "mono",
          color: "#090c12",
          strokeColor: "#090c12",
          strokeWidth: 0,
          bgColor: accent,
          bgRadius: 10,
          bgPaddingX: 22,
          bgPaddingY: 9,
          rotation: -1.4,
          shadow: true,
          maxWidthRatio: 0.42,
        }),
      );
    }

    layers.push(
      createNewTextLayer({
        name: "Judul Utama (Baris 1)",
        text: spec.headlineTop || "INDONESIA 2026",
        x: isPortrait ? 0.5 : 0.27,
        y: isPortrait ? 0.23 : 0.35,
        fontSize: isPortrait ? 96 : 112,
        fontStyle: "impact",
        color: spec.headlineColor || "#ffffff",
        strokeColor: "#05070e",
        strokeWidth: 14,
        shadow: true,
        maxWidthRatio: isPortrait ? 0.86 : 0.46,
      }),
    );

    layers.push(
      createNewTextLayer({
        name: "Sorotan Stabilo (Baris 2)",
        text: spec.headlineAccent || "BIKIN KAGET!",
        x: isPortrait ? 0.5 : 0.27,
        y: isPortrait ? 0.36 : 0.57,
        fontSize: isPortrait ? 86 : 94,
        fontStyle: "impact",
        color: "#090c12",
        strokeColor: "#090c12",
        strokeWidth: 0,
        bgColor: accent,
        bgRadius: 14,
        bgPaddingX: 26,
        bgPaddingY: 13,
        rotation: -2.4,
        shadow: true,
        maxWidthRatio: isPortrait ? 0.82 : 0.44,
      }),
    );

    layers.push(
      createNewShapeLayer("arrow", {
        name: "Panah Penunjuk",
        x: isPortrait ? 0.5 : 0.49,
        y: isPortrait ? 0.49 : 0.76,
        width: 0.16,
        height: 0.11,
        color: accent,
        rotation: isPortrait ? 42 : -18,
      }),
    );
  }

  return {
    aspect: spec.aspect,
    background: {
      imageUrl: options.backgroundImageUrl ?? spec.backgroundImageUrl,
      primaryColor: spec.customBgPrimary || "#0b1120",
      secondaryColor: spec.customBgSecondary || "#1e293b",
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      brightness: 0.96,
      contrast: 1.15,
      blur: 0,
      scrimMode:
        spec.archetype === "split_vs"
          ? "split_vs"
          : spec.archetype === "depth_text_behind"
            ? "radial"
            : isPortrait
              ? "bottom"
              : "left",
      scrimOpacity:
        spec.archetype === "split_vs" ? 0.62 : 0.82,
    },
    layers,
    showSafeZone: spec.showSafeZone,
    referenceLabel: spec.referenceLabel,
    referencePrompt: options.referencePrompt,
    referenceAnalysisMode: options.referenceAnalysisMode,
  };
}

export function measureThumbnailLayerBounds(
  layer: ThumbnailLayer,
  canvasW: number,
  canvasH: number,
  ctx?: CanvasRenderingContext2D | null,
): ThumbnailLayerBounds {
  const cx = layer.x * canvasW;
  const cy = layer.y * canvasH;

  if (layer.kind === "text") {
    const scaleFactor = canvasW / 1280;
    const fontPx = Math.max(16, Math.round(layer.fontSize * scaleFactor));
    const displayText = layer.uppercase ? layer.text.toUpperCase() : layer.text;
    const lines = (displayText || " ").split("\n");
    const padX = layer.bgColor ? layer.bgPaddingX * scaleFactor : 10 * scaleFactor;
    const padY = layer.bgColor ? layer.bgPaddingY * scaleFactor : 8 * scaleFactor;
    let maxLineW = fontPx * 2.5;
    if (ctx) {
      ctx.save();
      ctx.font = `900 ${fontPx}px ${resolveThumbnailFontStack(layer.fontStyle)}`;
      maxLineW = Math.max(
        40,
        ...lines.map((line) => ctx.measureText(line || " ").width),
      );
      ctx.restore();
    } else {
      const longest = Math.max(1, ...lines.map((l) => l.length));
      maxLineW = longest * fontPx * 0.58;
    }
    const lineH = fontPx * 1.15;
    const totalW = maxLineW + padX * 2;
    const totalH = lines.length * lineH + padY * 2;
    return {
      x: cx - totalW / 2,
      y: cy - totalH / 2,
      w: totalW,
      h: totalH,
    };
  }

  const w = Math.max(36, layer.width * canvasW);
  const h = Math.max(36, layer.height * canvasH);
  return {
    x: cx - w / 2,
    y: cy - h / 2,
    w,
    h,
  };
}

export function hitTestThumbnailLayer(
  doc: ThumbnailDocument,
  canvasX: number,
  canvasY: number,
  canvasW: number,
  canvasH: number,
  ctx?: CanvasRenderingContext2D | null,
): ThumbnailLayer | null {
  for (let i = doc.layers.length - 1; i >= 0; i -= 1) {
    const layer = doc.layers[i];
    if (!layer.visible || layer.locked) {
      continue;
    }
    const cx = layer.x * canvasW;
    const cy = layer.y * canvasH;
    const rad = (-layer.rotation * Math.PI) / 180;
    const dx = canvasX - cx;
    const dy = canvasY - cy;
    const localX = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
    const localY = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
    const bounds = measureThumbnailLayerBounds(layer, canvasW, canvasH, ctx);
    const pad = 10;
    if (
      localX >= bounds.x - pad &&
      localX <= bounds.x + bounds.w + pad &&
      localY >= bounds.y - pad &&
      localY <= bounds.y + bounds.h + pad
    ) {
      return layer;
    }
  }
  return null;
}

/**
 * Merender ThumbnailDocument berlapis ke HTML5 Canvas (`1280×720` atau `1080×1920`).
 * Dipakai identik untuk pratinjau interaktif maupun ekspor PNG/JPG (WYSIWYG zero-bug).
 */
export function renderThumbnailDocument(
  ctx: CanvasRenderingContext2D,
  doc: ThumbnailDocument,
  loadedImages: ReadonlyMap<string, HTMLImageElement>,
  options: {
    selectedLayerId?: string | null;
    includeSafeZone?: boolean;
  } = {},
): void {
  const { width, height } = ctx.canvas;
  const bg = doc.background;
  const scaleFactor = width / 1280;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // 1. Base Gradient Background
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, bg.primaryColor || "#0b1120");
  bgGrad.addColorStop(0.58, bg.secondaryColor || "#1e293b");
  bgGrad.addColorStop(1, "#090c12");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Background Image Layer (zoom, offset, brightness, contrast, blur)
  const bgImg = bg.imageUrl ? loadedImages.get(bg.imageUrl) : undefined;
  if (bgImg && bgImg.naturalWidth > 0 && bgImg.naturalHeight > 0) {
    ctx.save();
    const filters: string[] = [
      `brightness(${Math.max(0.25, Math.min(2, bg.brightness)).toFixed(2)})`,
      `contrast(${Math.max(0.4, Math.min(2, bg.contrast)).toFixed(2)})`,
    ];
    if (bg.blur > 0.2) {
      filters.push(`blur(${(bg.blur * scaleFactor).toFixed(1)}px)`);
    }
    ctx.filter = filters.join(" ");
    const zoom = Math.max(0.8, Math.min(2.6, bg.scale));
    const drawW = width * zoom;
    const drawH = height * zoom;
    const dx = (width - drawW) / 2 + bg.offsetX * width;
    const dy = (height - drawH) / 2 + bg.offsetY * height;
    drawCoverImage(ctx, bgImg, dx, dy, drawW, drawH);
    ctx.restore();
  }

  // 2.5 Dramatic Atmospheric Spotlight & Edge Depth (bikin thumbnail langsung pop di feed HP!)
  ctx.save();
  const spotlight = ctx.createRadialGradient(
    width * 0.76,
    height * 0.44,
    Math.min(width, height) * 0.06,
    width * 0.76,
    height * 0.44,
    Math.max(width, height) * 0.62,
  );
  spotlight.addColorStop(0, "rgba(250, 204, 21, 0.16)");
  spotlight.addColorStop(0.55, "rgba(56, 189, 248, 0.06)");
  spotlight.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = spotlight;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // 3. Directional / Radial Scrim untuk keterbacaan teks
  if (bg.scrimMode !== "none" && bg.scrimOpacity > 0.01) {
    const op = Math.max(0, Math.min(0.95, bg.scrimOpacity));
    ctx.save();
    if (bg.scrimMode === "left") {
      const scrim = ctx.createLinearGradient(0, 0, width * 0.78, 0);
      scrim.addColorStop(0, `rgba(6, 10, 18, ${op.toFixed(2)})`);
      scrim.addColorStop(0.58, `rgba(6, 10, 18, ${(op * 0.55).toFixed(2)})`);
      scrim.addColorStop(1, "rgba(6, 10, 18, 0)");
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);
    } else if (bg.scrimMode === "bottom") {
      const scrim = ctx.createLinearGradient(0, height * 0.25, 0, height);
      scrim.addColorStop(0, "rgba(6, 10, 18, 0)");
      scrim.addColorStop(0.55, `rgba(6, 10, 18, ${(op * 0.45).toFixed(2)})`);
      scrim.addColorStop(1, `rgba(6, 10, 18, ${op.toFixed(2)})`);
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);
    } else if (bg.scrimMode === "split_vs") {
      // Split VS Pro Lighting: Merah Crimson Kiri vs Emas-Emerald Kanan + Garis Diagonal Tajam
      const topSplit = width * 0.55;
      const botSplit = width * 0.47;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(topSplit, 0);
      ctx.lineTo(botSplit, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.fillStyle = `rgba(128, 14, 42, ${(op * 1.05).toFixed(2)})`;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(topSplit, 0);
      ctx.lineTo(width, 0);
      ctx.lineTo(width, height);
      ctx.lineTo(botSplit, height);
      ctx.closePath();
      ctx.fillStyle = `rgba(6, 95, 70, ${(op * 0.78).toFixed(2)})`;
      ctx.fill();

      // Garis diagonal pemisah bercahaya
      ctx.strokeStyle = "rgba(8, 12, 22, 0.92)";
      ctx.lineWidth = Math.max(10, 16 * scaleFactor);
      ctx.beginPath();
      ctx.moveTo(topSplit, 0);
      ctx.lineTo(botSplit, height);
      ctx.stroke();

      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = Math.max(4, 7 * scaleFactor);
      ctx.beginPath();
      ctx.moveTo(topSplit, 0);
      ctx.lineTo(botSplit, height);
      ctx.stroke();
    } else if (bg.scrimMode === "radial") {
      const scrim = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.16,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.7,
      );
      scrim.addColorStop(0, "rgba(6, 10, 18, 0)");
      scrim.addColorStop(1, `rgba(6, 10, 18, ${op.toFixed(2)})`);
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  // 4. Render semua layer secara berurutan (bawah ke atas)
  for (const layer of doc.layers) {
    if (!layer.visible) continue;

    const cx = layer.x * width;
    const cy = layer.y * height;

    ctx.save();
    ctx.translate(cx, cy);
    if (layer.rotation !== 0) {
      ctx.rotate((layer.rotation * Math.PI) / 180);
    }

    if (layer.kind === "image") {
      const w = Math.max(36, layer.width * width);
      const h = Math.max(36, layer.height * height);
      const halfW = w / 2;
      const halfH = h / 2;
      const img = layer.imageUrl ? loadedImages.get(layer.imageUrl) : undefined;
      const useAutoMascot = !(img && img.naturalWidth > 0 && img.naturalHeight > 0) && Boolean(layer.mascotPreset);

      if (useAutoMascot && layer.mascotPreset) {
        // Maskot Anime Host v3.0 Bust-Up dengan Rim-Light Studio Halo (tanpa kotak border kaku!)
        const rimColor = layer.mascotPreset.rimColor || "#fbbf24";
        ctx.save();
        const haloR = Math.max(w, h) * 0.62;
        const halo = ctx.createRadialGradient(0, -h * 0.08, haloR * 0.08, 0, -h * 0.08, haloR);
        halo.addColorStop(0, `${rimColor}88`);
        halo.addColorStop(0.5, `${rimColor}33`);
        halo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, -h * 0.08, haloR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        if (layer.flipX) {
          ctx.scale(-1, 1);
        }
        ctx.shadowColor = rimColor;
        ctx.shadowBlur = 24 * scaleFactor;
        const mouthLv =
          layer.mascotPreset.expression === "shocked" ||
          layer.mascotPreset.expression === "enthusiastic" ||
          layer.mascotPreset.expression === "idea"
            ? 0.72
            : 0.34;
        drawChibiComicMascot(ctx, {
          width,
          height,
          isPortrait: doc.aspect === "9:16",
          elapsedSec: 0.4,
          sceneElapsedSec: 2,
          sceneIndex: 0,
          mouthLevel: mouthLv,
          emotion: "conversational",
          brandMascot: {
            channelName: layer.mascotPreset.channelName || "ALBET STUDIO",
          },
          overrideAnchor: {
            anchorX: 0,
            anchorY: halfH,
            heightPx: Math.min(h * 0.94, w * 1.18),
            facingDir: layer.mascotPreset.facingDir ?? -1,
            expressionOverride: layer.mascotPreset.expression,
          },
        });
        ctx.restore();
      } else {
        if (layer.tornPaperFrame) {
          drawTornPaperFrame(ctx, -halfW - 10, -halfH - 10, w + 20, h + 20);
        } else if (layer.outlineColor && layer.outlineWidth > 0) {
          ctx.save();
          ctx.shadowColor = "rgba(0,0,0,0.48)";
          ctx.shadowBlur = 22 * scaleFactor;
          ctx.shadowOffsetY = 8 * scaleFactor;
          ctx.beginPath();
          ctx.roundRect(-halfW, -halfH, w, h, layer.borderRadius * scaleFactor);
          ctx.strokeStyle = layer.outlineColor;
          ctx.lineWidth = layer.outlineWidth * scaleFactor * 2;
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(-halfW, -halfH, w, h, layer.borderRadius * scaleFactor);
        ctx.clip();

        if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
          if (layer.flipX) {
            ctx.scale(-1, 1);
          }
          if (layer.fit === "contain") {
            const ir = img.naturalWidth / Math.max(1, img.naturalHeight);
            const br = w / Math.max(1, h);
            let dw = w;
            let dh = h;
            if (ir > br) {
              dh = w / ir;
            } else {
              dw = h * ir;
            }
            ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
          } else {
            drawCoverImage(ctx, img, -halfW, -halfH, w, h);
          }
        } else {
          ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
          ctx.fillRect(-halfW, -halfH, w, h);
          ctx.fillStyle = "#94a3b8";
          ctx.font = `700 ${Math.round(22 * scaleFactor)}px Inter, system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(layer.placeholderLabel ?? "GAMBAR", 0, 0, w * 0.85);
        }
        ctx.restore();
      }
    } else if (layer.kind === "shape") {
      const w = Math.max(24, layer.width * width);
      const h = Math.max(24, layer.height * height);
      ctx.globalAlpha = Math.max(0.05, Math.min(1, layer.opacity));

      if (layer.shapeKind === "rect_patch") {
        ctx.fillStyle = layer.color;
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h / 2, w, h, 14 * scaleFactor);
        ctx.fill();
      } else if (layer.shapeKind === "circle_focus") {
        // Multi-ring curiosity magnifier glow (menarik mata langsung ke titik bukti/misteri!)
        const rx = w / 2;
        const ry = h / 2;
        ctx.save();
        // Lapisan sheen kaca halus di dalam lingkaran
        const lensSheen = ctx.createRadialGradient(-rx * 0.25, -ry * 0.25, 4, 0, 0, Math.max(rx, ry));
        lensSheen.addColorStop(0, "rgba(255,255,255,0.16)");
        lensSheen.addColorStop(1, "rgba(255,255,255,0.0)");
        ctx.fillStyle = lensSheen;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // Dark outer contrast halo agar lingkaran kontras di latar terang maupun gelap
        ctx.strokeStyle = "rgba(5, 7, 14, 0.85)";
        ctx.lineWidth = Math.max(6, (layer.strokeWidth + 6) * scaleFactor);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Ring utama bercahaya
        ctx.strokeStyle = layer.color;
        ctx.lineWidth = Math.max(3, layer.strokeWidth * scaleFactor);
        ctx.shadowColor = layer.color;
        ctx.shadowBlur = 22 * scaleFactor;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Ring aksen putih tipis bagian dalam
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(255,255,255,0.65)";
        ctx.lineWidth = Math.max(1.5, 2.5 * scaleFactor);
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(8, rx - 7 * scaleFactor), Math.max(8, ry - 7 * scaleFactor), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else {
        // arrow dengan dark contrast under-stroke agar tajam di semua warna background
        const arrowW = Math.max(4, layer.strokeWidth * scaleFactor);
        drawImperfectArrow(
          ctx,
          -w * 0.45,
          h * 0.35,
          0,
          -h * 0.35,
          w * 0.45,
          0,
          "rgba(5, 7, 14, 0.88)",
          arrowW + 7 * scaleFactor,
        );
        drawImperfectArrow(
          ctx,
          -w * 0.45,
          h * 0.35,
          0,
          -h * 0.35,
          w * 0.45,
          0,
          layer.color,
          arrowW,
        );
      }
    } else if (layer.kind === "text") {
      let fontPx = Math.max(16, Math.round(layer.fontSize * scaleFactor));
      const displayText = layer.uppercase ? layer.text.toUpperCase() : layer.text;
      const lines = (displayText || " ").split("\n");
      const fontStack = resolveThumbnailFontStack(layer.fontStyle);

      // Auto-fit proporsional bila layer memiliki maxWidthRatio agar judul raksasa tidak menabrak Maskot Anime
      if (layer.maxWidthRatio && layer.maxWidthRatio > 0.15) {
        const maxAllowedW = width * layer.maxWidthRatio - (layer.bgColor ? layer.bgPaddingX * 2 * scaleFactor : 0);
        while (fontPx > Math.round(28 * scaleFactor)) {
          ctx.font = `900 ${fontPx}px ${fontStack}`;
          const widest = Math.max(...lines.map((l) => ctx.measureText(l || " ").width));
          if (widest <= maxAllowedW) break;
          fontPx -= Math.max(2, Math.round(4 * scaleFactor));
        }
      }

      const lineH = fontPx * 1.15;

      ctx.font = `900 ${fontPx}px ${fontStack}`;
      ctx.textAlign = layer.align;
      ctx.textBaseline = "middle";

      const maxLineW = Math.max(
        40,
        ...lines.map((line) => ctx.measureText(line || " ").width),
      );
      const padX = layer.bgColor ? layer.bgPaddingX * scaleFactor : 0;
      const padY = layer.bgColor ? layer.bgPaddingY * scaleFactor : 0;
      const boxW = maxLineW + padX * 2;
      const boxH = lines.length * lineH + padY * 2;

      if (layer.bgColor) {
        ctx.save();
        if (layer.shadow) {
          ctx.shadowColor = "rgba(0,0,0,0.68)";
          ctx.shadowBlur = 22 * scaleFactor;
          ctx.shadowOffsetX = 4 * scaleFactor;
          ctx.shadowOffsetY = 8 * scaleFactor;
        }
        ctx.fillStyle = layer.bgColor;
        ctx.beginPath();
        ctx.roundRect(
          -boxW / 2,
          -boxH / 2,
          boxW,
          boxH,
          layer.bgRadius * scaleFactor,
        );
        ctx.fill();
        // Border highlight halus agar pita stabilo/badge tampil tajam 3D
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.strokeStyle = "rgba(255,255,255,0.28)";
        ctx.lineWidth = Math.max(1.5, 2.5 * scaleFactor);
        ctx.stroke();
        ctx.restore();
      }

      const textX =
        layer.align === "left"
          ? -maxLineW / 2
          : layer.align === "right"
            ? maxLineW / 2
            : 0;
      const startY = -((lines.length - 1) * lineH) / 2;

      for (let idx = 0; idx < lines.length; idx += 1) {
        const line = lines[idx];
        const yPos = startY + idx * lineH;

        // Hard 3D extrusion shadow untuk teks YouTube High-CTR (terbaca jelas di ukuran HP 160x90)
        if (layer.shadow && !layer.bgColor) {
          ctx.save();
          ctx.fillStyle = "rgba(5, 7, 14, 0.92)";
          const drop = Math.max(3, 6 * scaleFactor);
          ctx.fillText(line, textX + drop * 0.65, yPos + drop);
          ctx.restore();
        }

        if (layer.strokeWidth > 0) {
          ctx.save();
          ctx.lineJoin = "round";
          ctx.miterLimit = 2;
          ctx.lineWidth = layer.strokeWidth * scaleFactor;
          ctx.strokeStyle = layer.strokeColor;
          ctx.strokeText(line, textX, yPos);
          ctx.restore();
        }

        ctx.save();
        if (layer.shadow && !layer.bgColor) {
          ctx.shadowColor = "rgba(0,0,0,0.82)";
          ctx.shadowBlur = 18 * scaleFactor;
          ctx.shadowOffsetY = 6 * scaleFactor;
        }
        ctx.fillStyle = layer.color;
        ctx.fillText(line, textX, yPos);
        ctx.restore();
      }
    }

    // Kotak seleksi interaktif (hanya saat editing, tidak ikut terekspor)
    if (options.selectedLayerId && options.selectedLayerId === layer.id) {
      const bounds = measureThumbnailLayerBounds(layer, width, height, ctx);
      const bw = bounds.w + 16 * scaleFactor;
      const bh = bounds.h + 16 * scaleFactor;
      ctx.save();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = Math.max(2, 3 * scaleFactor);
      ctx.setLineDash([10 * scaleFactor, 6 * scaleFactor]);
      ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);
      ctx.setLineDash([]);
      const handleSize = 10 * scaleFactor;
      ctx.fillStyle = "#38bdf8";
      for (const [hx, hy] of [
        [-bw / 2, -bh / 2],
        [bw / 2, -bh / 2],
        [-bw / 2, bh / 2],
        [bw / 2, bh / 2],
      ]) {
        ctx.fillRect(
          hx - handleSize / 2,
          hy - handleSize / 2,
          handleSize,
          handleSize,
        );
      }
      ctx.restore();
    }

    ctx.restore();
  }

  if (options.includeSafeZone ?? doc.showSafeZone) {
    drawYouTubeSafeZoneOverlay(ctx, width, height);
  }

  ctx.restore();
}
