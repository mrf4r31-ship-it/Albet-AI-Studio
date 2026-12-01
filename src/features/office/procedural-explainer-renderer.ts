import { sanitizeOnScreenText } from "../../agents/anti-ai-rules.ts";
import type { VoiceEmotion } from "../../agents/voice-emotion.ts";
import type { ScriptScene } from "../../agents/workers/scriptwriter.worker.ts";

export type PaperCutoutSceneKind =
  | "room_walkthrough"
  | "chapter_compare"
  | "research_floorplan"
  | "formula_polaroid"
  | "solution_action"
  | "poll_cta";

export type LowPolyStageKind =
  | "warung_table"
  | "village_market"
  | "ocean_voyage"
  | "cooking_bowl"
  | "hillside_field";

export type StickmanCostumeKind =
  | "peci"
  | "blangkon"
  | "explorer"
  | "traditional_bun"
  | "casual";

export interface ProceduralExplainerDrawOptions {
  width: number;
  height: number;
  isPortrait: boolean;
  scene: ScriptScene;
  sceneIndex: number;
  totalScenes: number;
  sceneProgress: number;
  sceneElapsedSec: number;
  totalElapsedSec: number;
  mouthLevel: number;
  emotion: VoiceEmotion;
  accentColor: string;
  hasCustomMedia?: boolean;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export function resolvePaperCutoutSceneKind(
  scene: ScriptScene,
  sceneIndex: number,
  totalScenes: number,
): PaperCutoutSceneKind {
  const text = `${scene.label} ${scene.onScreenText} ${scene.narration}`.toLowerCase();
  if (sceneIndex === totalScenes - 1 && totalScenes >= 3) {
    return "poll_cta";
  }
  if (sceneIndex === 0) {
    return "room_walkthrough";
  }
  if (/(penelitian|riset|studi|uji|eksperimen|data|persen|dibanding)/.test(text)) {
    return "research_floorplan";
  }
  if (/(bab|ruang|pindah|ganti|biang kerok|pintu|otak|konteks)/.test(text)) {
    return sceneIndex % 2 === 1 ? "chapter_compare" : "formula_polaroid";
  }
  if (/(penuh|pemicu|syarat|stres|banyak|pikiran|rumus|kombinasi)/.test(text)) {
    return "formula_polaroid";
  }
  if (/(jadi|solusi|ucapin|cara|langkah|tips|praktik|trik)/.test(text)) {
    return "solution_action";
  }
  const cycle: PaperCutoutSceneKind[] = [
    "room_walkthrough",
    "chapter_compare",
    "research_floorplan",
    "formula_polaroid",
    "solution_action",
  ];
  return cycle[sceneIndex % cycle.length];
}

export function resolveLowPolyStageKind(
  scene: ScriptScene,
  sceneIndex: number,
): { stage: LowPolyStageKind; costume: StickmanCostumeKind } {
  const text = `${scene.label} ${scene.onScreenText} ${scene.narration} ${scene.visualCue}`.toLowerCase();

  if (/(laut|samudra|kapal|berlayar|portugis|amerika|pelabuhan|dunia|ekspedisi|seberang)/.test(text)) {
    return { stage: "ocean_voyage", costume: "explorer" };
  }
  if (/(ulek|cobek|masak|racik|rempah|dapur|nenek|bumbu|campur|resep)/.test(text)) {
    return { stage: "cooking_bowl", costume: "traditional_bun" };
  }
  if (/(desa|pasar|nusantara|ratusan tahun|zaman|tradisi|kerajaan|sejarah|kuno)/.test(text)) {
    return { stage: "village_market", costume: "blangkon" };
  }
  if (/(ladang|kebun|terbesar|tanam|panen|tumbuh|alam|gunung|hutan|juta)/.test(text)) {
    return { stage: "hillside_field", costume: "peci" };
  }
  if (sceneIndex === 0) {
    return { stage: "warung_table", costume: "peci" };
  }
  const stages: Array<{ stage: LowPolyStageKind; costume: StickmanCostumeKind }> = [
    { stage: "warung_table", costume: "peci" },
    { stage: "village_market", costume: "blangkon" },
    { stage: "ocean_voyage", costume: "explorer" },
    { stage: "cooking_bowl", costume: "traditional_bun" },
    { stage: "hillside_field", costume: "peci" },
  ];
  return stages[sceneIndex % stages.length];
}

function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sceneIndex: number,
): void {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, "#1E1B43");
  grad.addColorStop(0.55, "#19163A");
  grad.addColorStop(1, "#14112E");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Tekstur bintik kertas halus deterministik (tactile kraft grain)
  ctx.save();
  ctx.fillStyle = "rgba(255, 245, 225, 0.032)";
  const step = Math.max(18, Math.round(Math.min(width, height) / 36));
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const hash = ((x * 73 + y * 151 + sceneIndex * 31) % 97) / 97;
      if (hash > 0.55) {
        ctx.fillRect(x + hash * 8, y + (1 - hash) * 8, 2.2, 1.4);
      }
    }
  }
  ctx.restore();
}

function drawPaperRibbonBanner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  width: number,
  isPortrait: boolean,
  bgColor = "#E6DEC8",
  textColor = "#1C1A3C",
  scale = 1,
): void {
  const clean = text.trim().toUpperCase();
  if (!clean) return;

  ctx.save();
  const fontSize = Math.round((isPortrait ? 30 : 28) * Math.min(1.1, Math.max(0.7, width / 720)));
  ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
  const textW = ctx.measureText(clean).width;
  const padX = Math.round(fontSize * 1.05);
  const boxW = Math.min(width * 0.84, textW + padX * 2);
  const boxH = Math.round(fontSize * 1.9);

  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Ujung pita terlipat kiri & kanan
  const tailW = Math.round(boxH * 0.45);
  ctx.fillStyle = "#B8AF9B";
  ctx.beginPath();
  ctx.moveTo(-boxW / 2 + 8, -boxH / 2 + 8);
  ctx.lineTo(-boxW / 2 - tailW, -boxH / 2 + 12);
  ctx.lineTo(-boxW / 2 - tailW * 0.65, 6);
  ctx.lineTo(-boxW / 2 - tailW, boxH / 2 + 4);
  ctx.lineTo(-boxW / 2 + 8, boxH / 2 + 2);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(boxW / 2 - 8, -boxH / 2 + 8);
  ctx.lineTo(boxW / 2 + tailW, -boxH / 2 + 12);
  ctx.lineTo(boxW / 2 + tailW * 0.65, 6);
  ctx.lineTo(boxW / 2 + tailW, boxH / 2 + 4);
  ctx.lineTo(boxW / 2 - 8, boxH / 2 + 2);
  ctx.closePath();
  ctx.fill();

  // Badan pita utama dengan bayangan kertas
  ctx.shadowColor = "rgba(6, 5, 22, 0.55)";
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = bgColor;
  roundRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 6);
  ctx.fill();

  ctx.shadowColor = "transparent";
  ctx.fillStyle = textColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(clean, 0, 2, boxW - 24);
  ctx.restore();
}

function drawPaperCutoutCharacter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  options: {
    mouthLevel: number;
    mood: "happy" | "confused" | "speaking";
    walkCycle: number;
  },
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const bob = Math.abs(Math.sin(options.walkCycle)) * 4;
  ctx.translate(0, -bob);

  ctx.shadowColor = "rgba(8, 6, 24, 0.42)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 6;

  // Kaki celana gelap bergerak
  const stride = Math.sin(options.walkCycle) * 10;
  ctx.strokeStyle = "#2A2B4C";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-10, 40);
  ctx.lineTo(-10 - stride * 0.6, 84);
  ctx.moveTo(10, 40);
  ctx.lineTo(10 + stride * 0.6, 84);
  ctx.stroke();

  // Badan baju kemeja mustard hangat (khas Video 2!)
  ctx.fillStyle = "#E8B75A";
  roundRectPath(ctx, -28, -22, 56, 68, 22);
  ctx.fill();

  // Dasi merah bata
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#B83B3B";
  ctx.beginPath();
  ctx.moveTo(-5, -18);
  ctx.lineTo(5, -18);
  ctx.lineTo(7, 16);
  ctx.lineTo(0, 25);
  ctx.lineTo(-7, 16);
  ctx.closePath();
  ctx.fill();

  // Lengan mengayun halus
  const armSwing = Math.sin(options.walkCycle) * 8;
  ctx.strokeStyle = "#E8B75A";
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(-26, -8);
  ctx.lineTo(-34, 24 + armSwing);
  ctx.moveTo(26, -8);
  ctx.lineTo(34, 24 - armSwing);
  ctx.stroke();

  // Kepala bulat peach lembut
  ctx.shadowColor = "rgba(8, 6, 24, 0.35)";
  ctx.shadowBlur = 8;
  ctx.fillStyle = "#E5B595";
  ctx.beginPath();
  ctx.arc(0, -48, 28, 0, Math.PI * 2);
  ctx.fill();

  // Rambut coklat rapi bergaya kertas gunting
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#3E2723";
  ctx.beginPath();
  ctx.arc(0, -52, 29, Math.PI * 1.02, Math.PI * 1.98);
  ctx.quadraticCurveTo(10, -56, -8, -50);
  ctx.quadraticCurveTo(-22, -48, -29, -52);
  ctx.fill();

  // Mata
  ctx.fillStyle = "#1E1B3A";
  ctx.beginPath();
  ctx.arc(-10, -47, 3.2, 0, Math.PI * 2);
  ctx.arc(10, -47, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Mulut ekspresif
  ctx.strokeStyle = "#1E1B3A";
  ctx.lineWidth = 2.6;
  if (options.mouthLevel > 0.25 || options.mood === "speaking") {
    ctx.fillStyle = "#2E1A22";
    ctx.beginPath();
    ctx.ellipse(0, -34, 6.5, 3.5 + options.mouthLevel * 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (options.mood === "confused") {
    ctx.beginPath();
    ctx.moveTo(-7, -34);
    ctx.quadraticCurveTo(-3, -37, 0, -34);
    ctx.quadraticCurveTo(3, -31, 7, -34);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, -39, 9, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  }

  ctx.restore();
}

function drawStickyNote(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  color = "#F3C969",
  tiltRad = -0.06,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tiltRad);
  ctx.shadowColor = "rgba(8, 6, 24, 0.45)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = color;
  ctx.fillRect(-w / 2, -h / 2, w, h);

  // Selotip transparan di atas
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "rgba(255, 252, 235, 0.52)";
  ctx.fillRect(-w * 0.22, -h / 2 - 7, w * 0.44, 14);

  ctx.fillStyle = "#1E1B3A";
  ctx.font = `800 ${Math.max(12, Math.round(h * 0.28))}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const words = text.split(/\s+/).slice(0, 3);
  if (words.length <= 2) {
    ctx.fillText(words.join(" "), 0, 2, w - 12);
  } else {
    ctx.fillText(words.slice(0, 2).join(" "), 0, -h * 0.14, w - 12);
    ctx.fillText(words.slice(2).join(" "), 0, h * 0.18, w - 12);
  }
  ctx.restore();
}

function drawPaperTearWipe(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
): void {
  const p = clamp01(progress);
  if (p >= 1) return;

  const edgeX = width * (1 - easeOutCubic(p) * 1.15);
  ctx.save();
  ctx.shadowColor = "rgba(5, 4, 18, 0.55)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = -6;
  ctx.fillStyle = "#DDD4BD";
  ctx.beginPath();
  ctx.moveTo(width + 30, 0);
  ctx.lineTo(edgeX, 0);
  const teeth = 26;
  for (let i = 1; i <= teeth; i += 1) {
    const ty = (height * i) / teeth;
    const jag = (i % 2 === 0 ? 1 : -1) * (10 + ((i * 19) % 14));
    ctx.lineTo(edgeX + jag, ty);
  }
  ctx.lineTo(width + 30, height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Renderer Gaya Video 2: Paper-Cutout Motion Explainer (ala Gegara / Doorway Effect)
 * 100% prosedural 60fps Rp 0 di browser — cocok untuk Live Preview & Ekspor .webm!
 */
export function drawPaperCutoutScene(
  ctx: CanvasRenderingContext2D,
  opts: ProceduralExplainerDrawOptions,
): void {
  const {
    width,
    height,
    isPortrait,
    scene,
    sceneIndex,
    totalScenes,
    sceneProgress,
    sceneElapsedSec,
    mouthLevel,
    accentColor,
  } = opts;

  const kind = resolvePaperCutoutSceneKind(scene, sceneIndex, totalScenes);
  const headline = sanitizeOnScreenText(scene.onScreenText, scene.label, 4) || scene.label;
  const entrance = easeOutBack(Math.min(1, sceneElapsedSec / 0.55));
  const unit = Math.min(width, height) / 720;

  ctx.save();
  drawPaperBackground(ctx, width, height, sceneIndex);

  if (kind === "room_walkthrough" || kind === "solution_action") {
    const isSolution = kind === "solution_action";
    const roomY = height * (isPortrait ? 0.30 : 0.24);
    const roomH = height * (isPortrait ? 0.44 : 0.56);

    // Atap miring terakota di atas ruangan
    ctx.fillStyle = "#B85C43";
    ctx.fillRect(0, roomY - 52 * unit, width, 56 * unit);

    // Dinding kertas ruangan hangat
    ctx.fillStyle = isSolution ? "#786250" : "#5F5D78";
    ctx.fillRect(0, roomY, width, roomH);

    // Lantai kayu gelap + garis pembatas
    ctx.fillStyle = "#3E2D2C";
    ctx.fillRect(0, roomY + roomH - 22 * unit, width, 28 * unit);

    // Jendela senja di kiri
    const winX = width * 0.10;
    const winY = roomY + roomH * 0.18;
    const winW = 120 * unit;
    const winH = 110 * unit;
    const skyGrad = ctx.createLinearGradient(winX, winY, winX, winY + winH);
    skyGrad.addColorStop(0, "#7E6796");
    skyGrad.addColorStop(0.6, "#E3A377");
    skyGrad.addColorStop(1, "#F5D28A");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(winX, winY, winW, winH);
    ctx.strokeStyle = "#E5DCC5";
    ctx.lineWidth = 7 * unit;
    ctx.strokeRect(winX, winY, winW, winH);

    // Pintu besar + kusen kertas krem di tengah-kanan
    const doorW = 158 * unit;
    const doorH = roomH * 0.72;
    const doorX = width * (isPortrait ? 0.54 : 0.58);
    const doorY = roomY + roomH - doorH - 20 * unit;
    ctx.fillStyle = "#E5DCC5";
    ctx.fillRect(doorX - 10 * unit, doorY - 10 * unit, doorW + 20 * unit, doorH + 10 * unit);
    ctx.fillStyle = "#16132E";
    ctx.fillRect(doorX, doorY, doorW, doorH);
    // Daun pintu terbuka sebagian
    ctx.fillStyle = "#B98B63";
    ctx.fillRect(doorX, doorY, doorW * 0.28, doorH);

    // Jam dinding & sofa kertas di sisi kanan
    const clockX = width * 0.86;
    const clockY = roomY + roomH * 0.22;
    ctx.fillStyle = "#EFE6D0";
    ctx.beginPath();
    ctx.arc(clockX, clockY, 30 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#332E4A";
    ctx.lineWidth = 3 * unit;
    ctx.beginPath();
    ctx.moveTo(clockX, clockY);
    ctx.lineTo(clockX, clockY - 16 * unit);
    ctx.moveTo(clockX, clockY);
    ctx.lineTo(clockX + 12 * unit, clockY + 4 * unit);
    ctx.stroke();

    // Karakter berjalan melewati pintu
    const walkT = easeOutCubic(clamp01(sceneProgress * 1.15));
    const charStartX = isSolution ? width * 0.68 : width * 0.72;
    const charEndX = isSolution ? width * 0.36 : width * 0.28;
    const charX = charStartX + (charEndX - charStartX) * walkT;
    const charY = roomY + roomH - 86 * unit;
    const stillWalking = walkT < 0.92;

    drawPaperCutoutCharacter(ctx, charX, charY, 1.05 * unit, {
      mouthLevel,
      mood: isSolution ? "happy" : stillWalking ? "speaking" : "confused",
      walkCycle: stillWalking ? sceneElapsedSec * 9 : 0,
    });

    // Sticky note kuning menempel di pintu atau ikut karakter
    const noteText =
      scene.slidePoints?.[0] ||
      headline.split(/\s+/).slice(0, 2).join(" ") ||
      "fokus utama";
    drawStickyNote(
      ctx,
      isSolution ? charX + 42 * unit : doorX + doorW * 0.62,
      isSolution ? charY - 78 * unit : doorY + doorH * 0.25,
      104 * unit,
      68 * unit,
      noteText,
      "#F3C969",
      -0.08,
    );

    if (isSolution) {
      // Balon dialog + centang hijau saat solusi diterapkan
      const bubX = charX + 120 * unit;
      const bubY = charY - 110 * unit;
      ctx.save();
      ctx.fillStyle = "#F5EFE0";
      ctx.shadowColor = "rgba(8,6,24,0.4)";
      ctx.shadowBlur = 12;
      roundRectPath(ctx, bubX - 88 * unit, bubY - 28 * unit, 176 * unit, 52 * unit, 22 * unit);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "#1E1B3A";
      ctx.font = `800 ${Math.round(18 * unit)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Ingat tujuannya!", bubX, bubY);
      ctx.restore();

      // Badge centang hijau
      const chkScale = easeOutBack(clamp01((sceneProgress - 0.35) * 3));
      if (chkScale > 0.05) {
        ctx.save();
        ctx.translate(charX + 110 * unit, charY - 35 * unit);
        ctx.scale(chkScale, chkScale);
        ctx.fillStyle = "#34D399";
        ctx.beginPath();
        ctx.arc(0, 0, 22 * unit, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 4.5 * unit;
        ctx.beginPath();
        ctx.moveTo(-9 * unit, 0);
        ctx.lineTo(-2 * unit, 8 * unit);
        ctx.lineTo(10 * unit, -7 * unit);
        ctx.stroke();
        ctx.restore();
      }
    } else if (sceneProgress > 0.45) {
      // Tanda tanya "?" mengambang di atas kepala saat bingung
      const qScale = easeOutBack(clamp01((sceneProgress - 0.45) * 3.5));
      ctx.save();
      ctx.font = `900 ${Math.round(48 * unit)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#F3C969";
      ctx.strokeStyle = "#1E1B3A";
      ctx.lineWidth = 5 * unit;
      const qFloat = Math.sin(sceneElapsedSec * 4) * 5 * unit;
      ctx.translate(charX, charY - 122 * unit + qFloat);
      ctx.scale(qScale, qScale);
      ctx.strokeText("?", 0, 0);
      ctx.fillText("?", 0, 0);
      ctx.restore();
    }

    // Pita judul ribbon di atas
    drawPaperRibbonBanner(
      ctx,
      width * 0.5,
      height * (isPortrait ? 0.14 : 0.12),
      headline,
      width,
      isPortrait,
      "#E8E0CB",
      "#1B1839",
      entrance,
    );
    if (sceneProgress > 0.32 && !isSolution) {
      const subRibbonScale = easeOutBack(clamp01((sceneProgress - 0.32) * 3.2));
      drawPaperRibbonBanner(
        ctx,
        width * 0.5,
        height * (isPortrait ? 0.215 : 0.21),
        "KENAPA BISA BEGITU?",
        width,
        isPortrait,
        "#D87A62",
        "#FFFDF7",
        subRibbonScale,
      );
    }
  } else if (kind === "chapter_compare") {
    // Dua kartu babak kertas (Bab Lama -> Pintu -> Bab Baru)
    drawPaperRibbonBanner(
      ctx,
      width * 0.5,
      height * 0.12,
      headline,
      width,
      isPortrait,
      "#E8E0CB",
      "#1B1839",
      entrance,
    );

    const cardW = Math.min(width * 0.78, 520 * unit);
    const cardH = (isPortrait ? 195 : 155) * unit;
    const topY = height * 0.23;
    const botY = height * (isPortrait ? 0.56 : 0.55);
    const cx = width * 0.5;

    // Kartu Bab 1 (memudar menjadi "bab lama · selesai ✓" di paruh kedua scene)
    const fadedOld = sceneProgress > 0.58;
    ctx.save();
    ctx.shadowColor = "rgba(6,5,22,0.5)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = fadedOld ? "#393463" : "#776351";
    roundRectPath(ctx, cx - cardW / 2, topY, cardW, cardH, 12 * unit);
    ctx.fill();
    ctx.strokeStyle = "#E5DCC5";
    ctx.lineWidth = 4 * unit;
    ctx.stroke();
    ctx.restore();

    if (fadedOld) {
      ctx.fillStyle = "#F5EFE0";
      ctx.font = `800 ${Math.round(28 * unit)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("bab lama", cx, topY + cardH * 0.42);
      ctx.fillStyle = "#9EE6C0";
      ctx.font = `700 ${Math.round(18 * unit)}px Inter, system-ui, sans-serif`;
      ctx.fillText("selesai ✓", cx, topY + cardH * 0.65);
    } else {
      drawPaperCutoutCharacter(ctx, cx, topY + cardH * 0.66, 0.56 * unit, {
        mouthLevel,
        mood: "happy",
        walkCycle: 0,
      });
      drawStickyNote(ctx, cx - 95 * unit, topY + cardH * 0.34, 86 * unit, 32 * unit, "niat awal", "#F3C969", -0.04);
      drawStickyNote(ctx, cx + 95 * unit, topY + cardH * 0.36, 92 * unit, 32 * unit, "pikiran lain", "#94C5E8", 0.05);
    }

    // Ikon pintu penghubung di tengah
    const doorMidY = (topY + cardH + botY) / 2;
    ctx.save();
    ctx.fillStyle = "#E5DCC5";
    roundRectPath(ctx, cx - 28 * unit, doorMidY - 38 * unit, 56 * unit, 76 * unit, 6 * unit);
    ctx.fill();
    ctx.fillStyle = "#16132E";
    ctx.fillRect(cx - 21 * unit, doorMidY - 31 * unit, 42 * unit, 66 * unit);
    ctx.fillStyle = "#B98B63";
    ctx.fillRect(cx - 21 * unit, doorMidY - 31 * unit, 14 * unit, 66 * unit);
    ctx.restore();

    // Kartu Bab 2
    const botScale = easeOutBack(clamp01((sceneProgress - 0.18) * 3));
    if (botScale > 0.05) {
      ctx.save();
      ctx.translate(cx, botY + cardH / 2);
      ctx.scale(botScale, botScale);
      ctx.shadowColor = "rgba(6,5,22,0.5)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "#6B5749";
      roundRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 12 * unit);
      ctx.fill();
      ctx.strokeStyle = "#E5DCC5";
      ctx.lineWidth = 4 * unit;
      ctx.stroke();
      ctx.shadowColor = "transparent";
      drawPaperCutoutCharacter(ctx, 0, cardH * 0.16, 0.56 * unit, {
        mouthLevel,
        mood: "confused",
        walkCycle: 0,
      });
      ctx.restore();
    }
  } else if (kind === "research_floorplan") {
    // Diagram denah penelitian top-down 2 ruangan (ala Radvansky dkk.)
    drawPaperRibbonBanner(
      ctx,
      width * 0.5,
      height * 0.12,
      headline,
      width,
      isPortrait,
      "#E8E0CB",
      "#1B1839",
      entrance,
    );

    const planW = Math.min(width * 0.80, 540 * unit);
    const planH = (isPortrait ? 195 : 150) * unit;
    const cx = width * 0.5;
    const plan1Y = height * 0.25;
    const plan2Y = height * (isPortrait ? 0.54 : 0.54);
    const walkerT = easeOutCubic(clamp01(sceneProgress * 1.15));

    const drawPlanBox = (y: number, hasDoorWall: boolean, label: string, dimmed: boolean) => {
      ctx.save();
      ctx.globalAlpha = dimmed ? 0.45 : 1;
      ctx.shadowColor = "rgba(5,4,18,0.45)";
      ctx.shadowBlur = 14;
      ctx.fillStyle = "#DDD5BE";
      roundRectPath(ctx, cx - planW / 2, y, planW, planH, 8 * unit);
      ctx.fill();
      ctx.strokeStyle = "#2E2A5C";
      ctx.lineWidth = 4 * unit;
      ctx.strokeRect(cx - planW / 2 + 12 * unit, y + 12 * unit, planW - 24 * unit, planH - 24 * unit);

      // Meja kiri & kanan
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "#7D5441";
      ctx.fillRect(cx - planW / 2 + 28 * unit, y + planH * 0.34, 28 * unit, planH * 0.32);
      ctx.fillRect(cx + planW / 2 - 56 * unit, y + planH * 0.34, 28 * unit, planH * 0.32);

      // Dinding pemisah + busur pintu putus-putus
      if (hasDoorWall) {
        ctx.strokeStyle = "#2E2A5C";
        ctx.lineWidth = 4 * unit;
        ctx.beginPath();
        ctx.moveTo(cx, y + 12 * unit);
        ctx.lineTo(cx, y + planH * 0.38);
        ctx.moveTo(cx, y + planH * 0.68);
        ctx.lineTo(cx, y + planH - 12 * unit);
        ctx.stroke();

        ctx.setLineDash([5 * unit, 5 * unit]);
        ctx.beginPath();
        ctx.arc(cx, y + planH * 0.68, planH * 0.28, -Math.PI / 2, 0);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Garis lintasan berjalan merah putus-putus
      const startX = cx - planW / 2 + 74 * unit;
      const endX = cx + planW / 2 - 86 * unit;
      const curX = startX + (endX - startX) * walkerT;
      ctx.strokeStyle = "#D66B57";
      ctx.lineWidth = 3 * unit;
      ctx.setLineDash([7 * unit, 6 * unit]);
      ctx.beginPath();
      ctx.moveTo(startX, y + planH * 0.5);
      ctx.lineTo(curX, y + planH * 0.5);
      ctx.stroke();
      ctx.setLineDash([]);

      // Karakter top-down berjalan
      ctx.fillStyle = "#E8B75A";
      ctx.beginPath();
      ctx.ellipse(curX, y + planH * 0.5, 16 * unit, 22 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3E2723";
      ctx.beginPath();
      ctx.arc(curX, y + planH * 0.5, 11 * unit, 0, Math.PI * 2);
      ctx.fill();

      // Hasil di ujung lintasan
      if (walkerT > 0.78) {
        if (hasDoorWall) {
          ctx.fillStyle = "#F3C969";
          ctx.strokeStyle = "#1E1B3A";
          ctx.lineWidth = 3 * unit;
          ctx.font = `900 ${Math.round(30 * unit)}px Inter, system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.strokeText("?", curX, y + planH * 0.28);
          ctx.fillText("?", curX, y + planH * 0.28);
        } else {
          ctx.fillStyle = "#34D399";
          ctx.beginPath();
          ctx.arc(curX, y + planH * 0.26, 15 * unit, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#FFFFFF";
          ctx.font = `900 ${Math.round(18 * unit)}px Inter, system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("✓", curX, y + planH * 0.26);
        }
      }

      // Label pil bawah denah
      ctx.fillStyle = "#EFE7D2";
      roundRectPath(ctx, cx - 105 * unit, y + planH - 14 * unit, 210 * unit, 30 * unit, 8 * unit);
      ctx.fill();
      ctx.fillStyle = "#1E1B3A";
      ctx.font = `800 ${Math.round(15 * unit)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, cx, y + planH + 1 * unit);
      ctx.restore();
    };

    drawPlanBox(plan1Y, true, "lewat batas / pintu", false);
    drawPlanBox(plan2Y, false, "tetap satu konteks", sceneProgress > 0.45 && sceneProgress < 0.72);
  } else if (kind === "formula_polaroid") {
    // Rumus Polaroid Berselotip: [Pemicu] + [Kepala Penuh] + tag warna-warni
    drawPaperRibbonBanner(
      ctx,
      width * 0.5,
      height * 0.11,
      headline,
      width,
      isPortrait,
      "#E8E0CB",
      "#1B1839",
      entrance,
    );

    const cx = width * 0.5;
    const polW = 195 * unit;
    const polH = 215 * unit;

    const drawPolaroid = (y: number, caption: string, drawInner: (ix: number, iy: number, iw: number, ih: number) => void) => {
      ctx.save();
      ctx.shadowColor = "rgba(5,4,18,0.5)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "#ECE4CF";
      roundRectPath(ctx, cx - polW / 2, y, polW, polH, 8 * unit);
      ctx.fill();
      // Selotip atas
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "rgba(255,250,235,0.55)";
      ctx.fillRect(cx - 28 * unit, y - 10 * unit, 56 * unit, 18 * unit);

      const pad = 16 * unit;
      const innerH = polH - 56 * unit;
      ctx.fillStyle = "#2A2652";
      ctx.fillRect(cx - polW / 2 + pad, y + pad, polW - pad * 2, innerH);
      drawInner(cx - polW / 2 + pad, y + pad, polW - pad * 2, innerH);

      ctx.fillStyle = "#1E1B3A";
      ctx.font = `800 ${Math.round(18 * unit)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(caption, cx, y + polH - 22 * unit, polW - 20);
      ctx.restore();
    };

    const topPolY = height * 0.20;
    const botPolY = height * (isPortrait ? 0.51 : 0.52);

    drawPolaroid(topPolY, "pemicu fokus", (ix, iy, iw, ih) => {
      ctx.fillStyle = "#E5DCC5";
      ctx.fillRect(ix + iw * 0.25, iy + ih * 0.14, iw * 0.5, ih * 0.74);
      ctx.fillStyle = "#B98B63";
      ctx.fillRect(ix + iw * 0.30, iy + ih * 0.19, iw * 0.4, ih * 0.69);
    });

    // Tanda "+" emas di tengah
    ctx.fillStyle = "#F3C969";
    ctx.font = `900 ${Math.round(44 * unit)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("+", cx, (topPolY + polH + botPolY) / 2);

    drawPolaroid(botPolY, "kepala penuh", (ix, iy, iw, ih) => {
      drawPaperCutoutCharacter(ctx, ix + iw / 2, iy + ih * 0.85, 0.72 * unit, {
        mouthLevel: 0,
        mood: "confused",
        walkCycle: 0,
      });
    });

    // Tag pikiran warna-warni pop-in di sekitar polaroid bawah
    const tags = [
      { text: "deadline", col: "#F48B94", dx: 128, dy: 28 },
      { text: "chat kantor", col: "#7EC4E8", dx: -132, dy: 42 },
      { text: "tagihan", col: "#F3C969", dx: -125, dy: 112 },
      { text: "cucian", col: "#A5D6A7", dx: 124, dy: 108 },
    ];
    tags.forEach((t, idx) => {
      const pop = easeOutBack(clamp01((sceneProgress - (0.2 + idx * 0.12)) * 4));
      if (pop > 0.05) {
        ctx.save();
        ctx.translate(cx + t.dx * unit, botPolY + t.dy * unit);
        ctx.scale(pop, pop);
        drawStickyNote(ctx, 0, 0, 96 * unit, 34 * unit, t.text, t.col, idx % 2 === 0 ? 0.07 : -0.07);
        ctx.restore();
      }
    });
  } else {
    // poll_cta: 2 Kartu Pilihan Poling Interaktif di Komentar (persis penutup Video 2!)
    const cx = width * 0.5;
    ctx.save();
    ctx.fillStyle = "#3C3768";
    roundRectPath(ctx, cx - 210 * unit, height * 0.14, 420 * unit, 44 * unit, 22 * unit);
    ctx.fill();
    ctx.fillStyle = "#F5EFE0";
    ctx.font = `800 ${Math.round(20 * unit)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("kamu lebih sering yang mana?", cx, height * 0.14 + 22 * unit);
    ctx.restore();

    const cardW = Math.min(width * 0.72, 420 * unit);
    const cardH = 165 * unit;
    const drawPollCard = (y: number, label: string, icon: "door" | "lock", delay: number) => {
      const sc = easeOutBack(clamp01((sceneProgress - delay) * 3.5));
      if (sc <= 0.05) return;
      ctx.save();
      ctx.translate(cx, y + cardH / 2);
      ctx.scale(sc, sc);
      ctx.shadowColor = "rgba(5,4,18,0.5)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "#2D2958";
      roundRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 16 * unit);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.shadowColor = "transparent";

      // Ikon tengah
      if (icon === "door") {
        ctx.fillStyle = "#E5DCC5";
        ctx.fillRect(-26 * unit, -52 * unit, 52 * unit, 66 * unit);
        ctx.fillStyle = "#B98B63";
        ctx.fillRect(-20 * unit, -46 * unit, 40 * unit, 58 * unit);
      } else {
        ctx.strokeStyle = "#A5B4FC";
        ctx.lineWidth = 6 * unit;
        ctx.beginPath();
        ctx.arc(0, -34 * unit, 16 * unit, Math.PI, 0);
        ctx.stroke();
        ctx.fillStyle = "#7C6AE6";
        roundRectPath(ctx, -24 * unit, -32 * unit, 48 * unit, 40 * unit, 8 * unit);
        ctx.fill();
      }
      // Label putih di bawah ikon
      ctx.fillStyle = "#F5EFE0";
      roundRectPath(ctx, -cardW * 0.36, 26 * unit, cardW * 0.72, 34 * unit, 10 * unit);
      ctx.fill();
      ctx.fillStyle = "#1E1B3A";
      ctx.font = `800 ${Math.round(17 * unit)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 0, 43 * unit, cardW * 0.68);
      ctx.restore();
    };

    drawPollCard(height * 0.25, "tim A · sering kejadian!", "door", 0.08);
    drawPollCard(height * 0.49, "tim B · baru sadar sekarang", "lock", 0.32);

    // Pill "tulis di komentar"
    const ctaScale = easeOutBack(clamp01((sceneProgress - 0.55) * 3.5));
    if (ctaScale > 0.05) {
      ctx.save();
      ctx.translate(cx, height * 0.74);
      ctx.scale(ctaScale, ctaScale);
      ctx.fillStyle = accentColor || "#F3C969";
      roundRectPath(ctx, -135 * unit, -22 * unit, 270 * unit, 44 * unit, 22 * unit);
      ctx.fill();
      ctx.fillStyle = "#1E1B3A";
      ctx.font = `900 ${Math.round(18 * unit)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("tulis di komentar 👇", 0, 1);
      ctx.restore();
    }
  }

  // Transisi sobekan kertas saat masuk scene ke-2 dst
  if (sceneIndex > 0 && sceneElapsedSec < 0.45) {
    drawPaperTearWipe(ctx, width, height, sceneElapsedSec / 0.45);
  }

  ctx.restore();
}

function drawSparkleStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color = "#FFFFFF",
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.18, -r * 0.18, r, 0);
  ctx.quadraticCurveTo(r * 0.18, r * 0.18, 0, r);
  ctx.quadraticCurveTo(-r * 0.18, r * 0.18, -r, 0);
  ctx.quadraticCurveTo(-r * 0.18, -r * 0.18, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawFacetedLowPolyTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Batang kayu low-poly
  ctx.fillStyle = "#6D4C2F";
  ctx.fillRect(-10, -45, 20, 60);
  ctx.fillStyle = "#563A22";
  ctx.fillRect(0, -45, 10, 60);

  // Mahkota daun berfaset 3 sisi (ciri khas Low-Poly 3D!)
  ctx.fillStyle = "#3F9142";
  ctx.beginPath();
  ctx.moveTo(0, -135);
  ctx.lineTo(-48, -72);
  ctx.lineTo(-28, -32);
  ctx.lineTo(28, -32);
  ctx.lineTo(48, -72);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#5FB85B";
  ctx.beginPath();
  ctx.moveTo(0, -135);
  ctx.lineTo(-48, -72);
  ctx.lineTo(0, -60);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#2E6F32";
  ctx.beginPath();
  ctx.moveTo(0, -135);
  ctx.lineTo(48, -72);
  ctx.lineTo(28, -32);
  ctx.lineTo(0, -60);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawExpressiveStickman2D(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  options: {
    costume: StickmanCostumeKind;
    mouthLevel: number;
    emotion: VoiceEmotion;
    elapsedSec: number;
    propKind: "spoon" | "chili" | "bowl" | "spark";
  },
): void {
  ctx.save();
  ctx.translate(x, y);
  const floatY = Math.sin(options.elapsedSec * 3.2) * 4;
  ctx.translate(0, floatY);
  ctx.scale(scale, scale);

  const torsoColor =
    options.costume === "peci"
      ? "#9B30B8"
      : options.costume === "blangkon"
        ? "#E6B44C"
        : options.costume === "explorer"
          ? "#2563EB"
          : options.costume === "traditional_bun"
            ? "#4CAF50"
            : "#38BDF8";

  // Lengan kiri & kanan (kanan terangkat memegang properti!)
  ctx.strokeStyle = "#111827";
  ctx.lineWidth = 7.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-42, 48);
  ctx.quadraticCurveTo(-72, 74, -62, 110);
  ctx.stroke();

  const armLift = Math.sin(options.elapsedSec * 4.5) * 6;
  ctx.beginPath();
  ctx.moveTo(42, 48);
  ctx.quadraticCurveTo(96, 40, 108, -22 + armLift);
  ctx.stroke();

  // Properti di tangan kanan
  const propX = 108;
  const propY = -36 + armLift;
  if (options.propKind === "chili") {
    ctx.fillStyle = "#EF4444";
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(propX - 6, propY - 22);
    ctx.quadraticCurveTo(propX + 18, propY, propX - 4, propY + 26);
    ctx.quadraticCurveTo(propX - 18, propY, propX - 6, propY - 22);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#22C55E";
    ctx.fillRect(propX - 9, propY - 29, 8, 9);
  } else if (options.propKind === "bowl") {
    ctx.fillStyle = "#6B4423";
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(propX, propY, 26, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#DC2626";
    ctx.beginPath();
    ctx.ellipse(propX, propY, 24, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Sendok sambal / tongkat penunjuk
    ctx.fillStyle = "#E5E7EB";
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(propX, propY - 12, 12, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#DC2626";
    ctx.beginPath();
    ctx.ellipse(propX, propY - 10, 7, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Badan kaus / baju warna solid dengan garis tebal
  ctx.fillStyle = torsoColor;
  ctx.strokeStyle = "#111827";
  ctx.lineWidth = 6.5;
  roundRectPath(ctx, -46, 36, 92, 92, 34);
  ctx.fill();
  ctx.stroke();

  // Kepala bulat putih ikonik (gaya Video 1!)
  ctx.fillStyle = "#F8FAFC";
  ctx.beginPath();
  ctx.arc(0, -24, 68, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Penutup kepala / rambut sesuai tokoh cerita
  if (options.costume === "peci") {
    ctx.fillStyle = "#111827";
    roundRectPath(ctx, -58, -104, 116, 46, 10);
    ctx.fill();
    ctx.fillStyle = "#3E2723";
    ctx.beginPath();
    ctx.arc(0, -48, 66, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fill();
  } else if (options.costume === "blangkon") {
    ctx.fillStyle = "#7C3F19";
    ctx.beginPath();
    ctx.arc(0, -34, 70, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#F3E5AB";
    for (let dx = -44; dx <= 44; dx += 22) {
      ctx.beginPath();
      ctx.arc(dx, -64, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (options.costume === "explorer") {
    ctx.fillStyle = "#1F2937";
    ctx.beginPath();
    ctx.ellipse(0, -76, 86, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#FACC15";
    ctx.fillRect(-45, -80, 90, 6);
  } else if (options.costume === "traditional_bun") {
    ctx.fillStyle = "#3E2723";
    ctx.beginPath();
    ctx.arc(0, -98, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -36, 68, Math.PI * 1.08, Math.PI * 1.92);
    ctx.fill();
  }

  // Mata berkedip natural atau tersenyum ceria
  const blinkCycle = options.elapsedSec % 3.6;
  const isBlinking = blinkCycle > 3.45;
  ctx.fillStyle = "#111827";
  ctx.strokeStyle = "#111827";
  ctx.lineWidth = 5;
  if (options.emotion === "enthusiastic" && options.mouthLevel < 0.15) {
    // Mata lengkung senang ^_^
    ctx.beginPath();
    ctx.arc(-24, -26, 12, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(24, -26, 12, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  } else if (isBlinking) {
    ctx.beginPath();
    ctx.moveTo(-34, -28);
    ctx.lineTo(-14, -28);
    ctx.moveTo(14, -28);
    ctx.lineTo(34, -28);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(-24, -28, 7.5, 0, Math.PI * 2);
    ctx.arc(24, -28, 7.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mulut sinkron suara (oval merah gelap seperti Video 1!)
  if (options.mouthLevel > 0.18) {
    ctx.fillStyle = "#7F1D1D";
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.ellipse(0, 4, 12 + options.mouthLevel * 7, 8 + options.mouthLevel * 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    if (options.emotion === "enthusiastic" || options.emotion === "conversational") {
      ctx.arc(0, -2, 16, 0.15 * Math.PI, 0.85 * Math.PI);
    } else {
      ctx.moveTo(-14, 4);
      ctx.lineTo(14, 4);
    }
    ctx.stroke();
  }

  // Kilau sparkle 4-sudut berkedip di sekitar kepala!
  const sp = 0.65 + 0.35 * Math.sin(options.elapsedSec * 6);
  drawSparkleStar(ctx, -84, -46, 13 * sp, "#FEF08A");
  drawSparkleStar(ctx, 82, -62, 11 * sp, "#FFFFFF");

  ctx.restore();
}

/**
 * Renderer Gaya Video 1: Karakter 2D Stickman Ekspresif + Diorama 3D Low-Poly
 * (Warung makan, pasar bambu Nusantara, kapal samudra, meja racik, ladang luas).
 */
export function drawStickmanLowPoly3DScene(
  ctx: CanvasRenderingContext2D,
  opts: ProceduralExplainerDrawOptions,
): void {
  const {
    width,
    height,
    scene,
    sceneIndex,
    sceneProgress,
    sceneElapsedSec,
    totalElapsedSec,
    mouthLevel,
    emotion,
    hasCustomMedia = false,
  } = opts;

  const { stage, costume } = resolveLowPolyStageKind(scene, sceneIndex);
  const unit = Math.min(width, height) / 720;

  ctx.save();

  if (!hasCustomMedia) {
    if (stage === "ocean_voyage") {
      // Langit cerah & pegunungan kabut
      const sky = ctx.createLinearGradient(0, 0, 0, height * 0.45);
      sky.addColorStop(0, "#B9DDF5");
      sky.addColorStop(1, "#DCEBF2");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height * 0.48);

      // Siluet gunung low-poly
      ctx.fillStyle = "#9FB8C6";
      ctx.beginPath();
      ctx.moveTo(0, height * 0.44);
      ctx.lineTo(width * 0.28, height * 0.22);
      ctx.lineTo(width * 0.56, height * 0.44);
      ctx.lineTo(width * 0.82, height * 0.25);
      ctx.lineTo(width, height * 0.44);
      ctx.closePath();
      ctx.fill();

      // Samudra biru bergelombang animasi
      const sea = ctx.createLinearGradient(0, height * 0.42, 0, height);
      sea.addColorStop(0, "#0A8FC2");
      sea.addColorStop(1, "#066694");
      ctx.fillStyle = sea;
      ctx.fillRect(0, height * 0.42, width, height * 0.58);

      ctx.strokeStyle = "rgba(186, 230, 253, 0.26)";
      ctx.lineWidth = 4 * unit;
      for (let i = 0; i < 6; i += 1) {
        const wy = height * (0.49 + i * 0.085);
        const shift = Math.sin(totalElapsedSec * 2 + i) * 24 * unit;
        ctx.beginPath();
        ctx.moveTo(0, wy);
        ctx.quadraticCurveTo(width * 0.35 + shift, wy - 12 * unit, width * 0.7 + shift, wy + 8 * unit);
        ctx.lineTo(width, wy);
        ctx.stroke();
      }

      // Lambung kapal kayu 3D bergerak menyeberang
      const shipX = width * (0.25 + easeOutCubic(sceneProgress) * 0.42);
      const shipY = height * 0.62 + Math.sin(totalElapsedSec * 3) * 8 * unit;
      ctx.fillStyle = "#6F4324";
      ctx.beginPath();
      ctx.moveTo(shipX - 180 * unit, shipY - 25 * unit);
      ctx.lineTo(shipX + 195 * unit, shipY - 25 * unit);
      ctx.lineTo(shipX + 140 * unit, shipY + 55 * unit);
      ctx.lineTo(shipX - 145 * unit, shipY + 55 * unit);
      ctx.closePath();
      ctx.fill();

      // Tiang & layar putih berpalang
      ctx.fillStyle = "#4A2C16";
      ctx.fillRect(shipX - 8 * unit, shipY - 250 * unit, 16 * unit, 230 * unit);
      ctx.fillStyle = "#F5F1E6";
      ctx.fillRect(shipX - 95 * unit, shipY - 220 * unit, 190 * unit, 145 * unit);
      ctx.fillStyle = "#C62828";
      ctx.fillRect(shipX - 10 * unit, shipY - 195 * unit, 20 * unit, 95 * unit);
      ctx.fillRect(shipX - 42 * unit, shipY - 157 * unit, 84 * unit, 20 * unit);
    } else if (stage === "village_market" || stage === "hillside_field") {
      // Langit tropis hangat
      const sky = ctx.createLinearGradient(0, 0, 0, height * 0.55);
      sky.addColorStop(0, "#CBDCEB");
      sky.addColorStop(1, "#F2DFBD");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height * 0.55);

      // Tanah / ladang hijau low-poly
      ctx.fillStyle = stage === "hillside_field" ? "#3A6B29" : "#6B4423";
      ctx.fillRect(0, height * 0.52, width, height * 0.48);

      // Rumah bilik bambu low-poly di latar
      const hutX = width * 0.14;
      const hutY = height * 0.36;
      ctx.fillStyle = "#D4AE6E";
      ctx.fillRect(hutX, hutY + 52 * unit, 175 * unit, 118 * unit);
      ctx.fillStyle = "#9E7840";
      ctx.beginPath();
      ctx.moveTo(hutX - 24 * unit, hutY + 56 * unit);
      ctx.lineTo(hutX + 87 * unit, hutY - 18 * unit);
      ctx.lineTo(hutX + 200 * unit, hutY + 56 * unit);
      ctx.closePath();
      ctx.fill();

      drawFacetedLowPolyTree(ctx, width * 0.85, height * 0.55, 1.35 * unit);
      drawFacetedLowPolyTree(ctx, width * 0.10, height * 0.54, 1.05 * unit);
    } else {
      // warung_table / cooking_bowl: Dinding krem hangat + lantai kotak merah-putih + meja kayu!
      const wall = ctx.createLinearGradient(0, 0, 0, height * 0.65);
      wall.addColorStop(0, "#E7C582");
      wall.addColorStop(1, "#C9A160");
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, width, height * 0.65);

      // Papan nama warung kuning di atas
      ctx.fillStyle = "#EAB308";
      ctx.fillRect(width * 0.12, 0, width * 0.76, 52 * unit);

      // Lantai keramik catur merah-putih perspektif
      const tileStartY = height * 0.68;
      ctx.fillStyle = "#EDE6D6";
      ctx.fillRect(0, tileStartY, width, height - tileStartY);
      const cols = 6;
      const rows = 4;
      const cellW = width / cols;
      const cellH = (height - tileStartY) / rows;
      ctx.fillStyle = "#C43B2B";
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          if ((r + c) % 2 === 0) {
            ctx.fillRect(c * cellW, tileStartY + r * cellH, cellW, cellH);
          }
        }
      }
    }
  }

  // Karakter 2D Stickman Ekspresif di tengah panggung
  const charX = width * 0.5;
  const charY = height * (hasCustomMedia ? 0.54 : 0.49);
  drawExpressiveStickman2D(ctx, charX, charY, 1.12 * unit, {
    costume,
    mouthLevel,
    emotion,
    elapsedSec: sceneElapsedSec,
    propKind: stage === "cooking_bowl" ? "bowl" : stage === "hillside_field" ? "chili" : "spoon",
  });

  // Meja kayu depan + cobek/properti di foreground (menutupi pinggang bawah karakter persis Video 1!)
  if (!hasCustomMedia && (stage === "warung_table" || stage === "cooking_bowl")) {
    const tableY = height * 0.57;
    ctx.fillStyle = "#9C5B2A";
    ctx.fillRect(0, tableY, width, 115 * unit);
    ctx.fillStyle = "#6E3D1A";
    ctx.fillRect(0, tableY + 102 * unit, width, 24 * unit);

    // Cobek batu & sambal merah di atas meja kanan
    const cobekX = width * 0.72;
    const cobekY = tableY + 34 * unit;
    ctx.fillStyle = "#524338";
    ctx.beginPath();
    ctx.ellipse(cobekX, cobekY + 12 * unit, 76 * unit, 28 * unit, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#DC2626";
    ctx.beginPath();
    ctx.ellipse(cobekX, cobekY + 4 * unit, 62 * unit, 19 * unit, 0, 0, Math.PI * 2);
    ctx.fill();

    // Piring nasi di kiri
    ctx.fillStyle = "#F1ECE1";
    ctx.beginPath();
    ctx.ellipse(width * 0.16, tableY + 40 * unit, 68 * unit, 22 * unit, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
