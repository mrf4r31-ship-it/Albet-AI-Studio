import { drawFilmGrain, drawHandHighlighter } from "./fx-organic.ts";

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

  ctx.restore();
}
