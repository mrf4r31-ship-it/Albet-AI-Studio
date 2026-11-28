import type { ScriptScene } from "../../agents/workers/scriptwriter.worker.ts";

export type SceneIllustrationTheme =
  | "security_shield"
  | "brain_focus"
  | "growth_chart"
  | "workflow_pipeline"
  | "time_clock"
  | "warning_alert"
  | "video_studio"
  | "rocket_cta"
  | "storybook_magic"
  | "horror_mystery"
  | "compare_vs"
  | "news_broadcast"
  | "stickman_story";

export interface SyncedInfographicStep {
  activeIndex: number;
  revealedCount: number;
  getPointReveal: (pointIndex: number) => number;
}

/**
 * Mensinkronisasi kemunculan & sorotan setiap poin penjelasan dengan progres narasi (`sceneProgress` 0..1),
 * sehingga Poin 1 muncul saat narator membahas Poin 1, Poin 2 saat masuk Poin 2, dst.
 */
export function computeSyncedInfographicStep(
  pointCount: number,
  sceneProgress: number,
): SyncedInfographicStep {
  const safeCount = Math.max(1, pointCount);
  const p = Math.max(0, Math.min(1, Number.isFinite(sceneProgress) ? sceneProgress : 0));
  const speechSpan = 0.86;
  const activeIndex = Math.min(
    safeCount - 1,
    Math.floor((p / speechSpan) * safeCount),
  );
  const revealedCount = Math.min(safeCount, activeIndex + 1);

  return {
    activeIndex,
    revealedCount,
    getPointReveal: (pointIndex: number) => {
      if (pointIndex === 0) {
        return Math.min(1, Math.max(0.25, p * safeCount * 3.2));
      }
      const startRatio = (pointIndex / safeCount) * speechSpan * 0.92;
      if (p < startRatio) {
        return 0;
      }
      const revealSpan = Math.max(0.08, (speechSpan / safeCount) * 0.45);
      return Math.max(0, Math.min(1, (p - startRatio) / revealSpan));
    },
  };
}

/**
 * Memilih tema ilustrasi editorial otomatis dari konten scene (bahasa Indonesia & Inggris).
 */
export function detectSceneIllustrationTheme(
  scene: Pick<ScriptScene, "label" | "narration" | "onScreenText" | "visualCue">,
  sceneIndex = 0,
  totalScenes = 4,
): SceneIllustrationTheme {
  const combined =
    `${scene.label} ${scene.onScreenText} ${scene.visualCue} ${scene.narration}`.toLowerCase();

  if (
    /\b(stickman|stikmen|stick figure|doodle|sketsa tangan|whiteboard sketch|kartun garis)\b/.test(
      combined,
    )
  ) {
    return "stickman_story";
  }
  if (
    /\b(dongeng|fabel|kancil|pelangi|peri|hutan|petualangan|pesan moral|anak|cerita rakyat|ajaib)\b/.test(
      combined,
    )
  ) {
    return "storybook_magic";
  }
  if (
    /\b(horor|misteri|seram|teror|ketukan|hantu|kamar kos|jam 3|urban legend|bayangan|mencekam|gelap)\b/.test(
      combined,
    )
  ) {
    return "horror_mystery";
  }
  if (
    /\b(vs|komparasi|perbandingan|kelebihan|kekurangan|review|rating|pilih mana|pro kontra)\b/.test(
      combined,
    )
  ) {
    return "compare_vs";
  }
  if (
    /\b(berita|headline|update|breaking|rilis terbaru|siaran|gadget|viral minggu)\b/.test(
      combined,
    )
  ) {
    return "news_broadcast";
  }
  if (
    /\b(vpn|wi-?fi|aman|keamanan|privasi|hacker|proteksi|sandi|password|enkripsi|bocor|seluler|sinyal|perisai|shield)\b/.test(
      combined,
    )
  ) {
    return "security_shield";
  }
  if (
    /\b(stop|jangan|bahaya|salah|gagal|jebakan|masalah|kesalahan|risiko|waspada|hindari|awas)\b/.test(
      combined,
    )
  ) {
    return "warning_alert";
  }
  if (
    /\b(otak|fokus|belajar|tidur|begadang|lupa|memori|ai|kecerdasan|ide|kreatif|pikiran|mindset)\b/.test(
      combined,
    )
  ) {
    return "brain_focus";
  }
  if (
    /\b(uang|bisnis|profit|omzet|jualan|metrik|naik|viral|views|retensi|grafik|pertumbuhan|investasi|cuan)\b/.test(
      combined,
    )
  ) {
    return "growth_chart";
  }
  if (
    /\b(waktu|detik|menit|jam|cepat|jadwal|hari|timer|hemat|produktif|rutinitas)\b/.test(
      combined,
    )
  ) {
    return "time_clock";
  }
  if (
    /\b(langkah|sistem|alur|proses|otomatis|produksi|kerja|modular|timeline|pilar|checklist|tahap)\b/.test(
      combined,
    )
  ) {
    return "workflow_pipeline";
  }
  if (
    /\b(video|konten|youtube|tiktok|kamera|suara|audio|thumbnail|kreator|editing|storyboard)\b/.test(
      combined,
    )
  ) {
    return "video_studio";
  }
  if (
    sceneIndex === totalScenes - 1 ||
    /\b(cta|simpan|bagikan|subscribe|komentar|ikuti|mulai|terapkan|sekarang)\b/.test(
      combined,
    )
  ) {
    return "rocket_cta";
  }

  const cycle: readonly SceneIllustrationTheme[] = [
    "brain_focus",
    "workflow_pipeline",
    "growth_chart",
    "rocket_cta",
  ];
  return cycle[Math.abs(sceneIndex) % cycle.length];
}

export function getIllustrationThemeLabel(theme: SceneIllustrationTheme): string {
  switch (theme) {
    case "security_shield":
      return "Perisai Keamanan";
    case "brain_focus":
      return "Jaringan Fokus AI";
    case "growth_chart":
      return "Grafik Pertumbuhan";
    case "workflow_pipeline":
      return "Alur Sistem";
    case "time_clock":
      return "Ritme Waktu";
    case "warning_alert":
      return "Radar Peringatan";
    case "video_studio":
      return "Studio Konten";
    case "rocket_cta":
      return "Aksi & Peluncuran";
    case "storybook_magic":
      return "Dongeng & Bintang";
    case "horror_mystery":
      return "Misteri & Siluet";
    case "compare_vs":
      return "Komparasi A vs B";
    case "news_broadcast":
      return "Siaran Berita Tech";
    case "stickman_story":
      return "Animasi Stickman";
  }
}

/**
 * Menggambar ilustrasi vektor editorial yang beranimasi progresif mengikuti `sceneProgress` (0..1)
 * langsung di HTML5 Canvas agar visual, ilustrasi, dan penjelasan benar-benar sinkron.
 */
export function drawContextualSceneIllustration(
  ctx: CanvasRenderingContext2D,
  params: {
    width: number;
    height: number;
    theme: SceneIllustrationTheme;
    sceneProgress: number;
    sceneElapsedSec: number;
    accentColor: string;
    isPortrait: boolean;
    opacity?: number;
  },
): void {
  const {
    width,
    height,
    theme,
    sceneProgress,
    sceneElapsedSec,
    accentColor,
    isPortrait,
    opacity = 0.88,
  } = params;

  const p = Math.max(0, Math.min(1, sceneProgress));
  const cx = width * 0.5;
  const cy = isPortrait ? height * 0.22 : height * 0.23;
  const radius = isPortrait ? Math.min(width * 0.16, 110) : Math.min(height * 0.16, 108);

  ctx.save();
  ctx.globalAlpha = opacity;

  // Halo lembut di belakang ilustrasi
  const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius * 1.65);
  halo.addColorStop(0, `${accentColor}38`);
  halo.addColorStop(0.6, `${accentColor}12`);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.65, 0, Math.PI * 2);
  ctx.fill();

  if (theme === "security_shield") {
    // Cincin radar berputar
    ctx.strokeStyle = `${accentColor}55`;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.12, sceneElapsedSec * 0.7, sceneElapsedSec * 0.7 + Math.PI * 1.7);
    ctx.stroke();
    ctx.setLineDash([]);

    // Perisai proteksi progresif
    const s = radius * (0.85 + Math.sin(sceneElapsedSec * 2.4) * 0.03);
    ctx.beginPath();
    ctx.moveTo(cx, cy - s);
    ctx.lineTo(cx + s * 0.78, cy - s * 0.55);
    ctx.quadraticCurveTo(cx + s * 0.72, cy + s * 0.45, cx, cy + s);
    ctx.quadraticCurveTo(cx - s * 0.72, cy + s * 0.45, cx - s * 0.78, cy - s * 0.55);
    ctx.closePath();
    ctx.fillStyle = "rgba(8, 15, 30, 0.72)";
    ctx.fill();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // Centang proteksi digambar progresif sesuai p
    const checkP = Math.min(1, p * 2.2);
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    const x1 = cx - s * 0.28;
    const y1 = cy + s * 0.02;
    const x2 = cx - s * 0.05;
    const y2 = cy + s * 0.26;
    const x3 = cx + s * 0.34;
    const y3 = cy - s * 0.22;
    ctx.moveTo(x1, y1);
    if (checkP <= 0.45) {
      const t = checkP / 0.45;
      ctx.lineTo(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
    } else {
      const t = (checkP - 0.45) / 0.55;
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2 + (x3 - x2) * t, y2 + (y3 - y2) * t);
    }
    ctx.stroke();
  } else if (theme === "growth_chart") {
    const w = radius * 2.1;
    const h = radius * 1.4;
    const left = cx - w / 2;
    const bottom = cy + h * 0.45;

    // Sumbu dasar
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, bottom);
    ctx.lineTo(left + w, bottom);
    ctx.stroke();

    // 4 batang grafik tumbuh bertahap sesuai sceneProgress
    const heights = [0.28, 0.48, 0.72, 0.96];
    const barW = w / 6.2;
    const gap = barW * 0.52;
    heights.forEach((ratio, idx) => {
      const barP = Math.max(0, Math.min(1, (p - idx * 0.14) / 0.32));
      const bh = h * ratio * barP;
      const bx = left + gap * 0.6 + idx * (barW + gap);
      const by = bottom - bh;
      ctx.fillStyle = idx === 3 ? "#34d399" : `${accentColor}${idx === 2 ? "cc" : "88"}`;
      ctx.fillRect(bx, by, barW, bh);
    });

    // Garis tren naik bersinar
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    const endX = left + w * Math.min(1, 0.15 + p * 0.85);
    const endY = bottom - h * (0.18 + Math.min(1, p) * 0.86);
    ctx.moveTo(left + 8, bottom - h * 0.16);
    ctx.quadraticCurveTo(cx, bottom - h * 0.42, endX, endY);
    ctx.stroke();

    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.arc(endX, endY, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (theme === "workflow_pipeline") {
    const span = radius * 2.3;
    const nodes = [
      { x: cx - span * 0.44, y: cy },
      { x: cx, y: cy - radius * 0.22 },
      { x: cx + span * 0.44, y: cy },
    ];

    // Garis koneksi
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y);
    ctx.lineTo(nodes[1].x, nodes[1].y);
    ctx.lineTo(nodes[2].x, nodes[2].y);
    ctx.stroke();

    // Aliran energi progresif dari node 0 -> 1 -> 2
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y);
    if (p < 0.5) {
      const t = p / 0.5;
      ctx.lineTo(
        nodes[0].x + (nodes[1].x - nodes[0].x) * t,
        nodes[0].y + (nodes[1].y - nodes[0].y) * t,
      );
    } else {
      const t = (p - 0.5) / 0.5;
      ctx.lineTo(nodes[1].x, nodes[1].y);
      ctx.lineTo(
        nodes[1].x + (nodes[2].x - nodes[1].x) * t,
        nodes[1].y + (nodes[2].y - nodes[1].y) * t,
      );
    }
    ctx.stroke();

    nodes.forEach((node, idx) => {
      const active = p >= idx * 0.32;
      ctx.beginPath();
      ctx.arc(node.x, node.y, active ? 22 : 17, 0, Math.PI * 2);
      ctx.fillStyle = active ? accentColor : "rgba(15,23,42,0.85)";
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.fillStyle = active ? "#090c12" : "#cbd5e1";
      ctx.font = "900 16px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(idx + 1), node.x, node.y + 1);
    });
  } else if (theme === "time_clock") {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8, 13, 24, 0.72)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 4;
    ctx.stroke();

    // Busur progres waktu mengikuti sceneProgress
    ctx.beginPath();
    ctx.arc(
      cx,
      cy,
      radius * 0.9,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * Math.max(0.06, p),
    );
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.stroke();

    // Jarum jam bergerak sinkron
    const angle = -Math.PI / 2 + p * Math.PI * 2;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(
      cx + Math.cos(angle) * radius * 0.56,
      cy + Math.sin(angle) * radius * 0.56,
    );
    ctx.stroke();
  } else if (theme === "warning_alert") {
    // Riak peringatan berdenyut
    const pulse = (sceneElapsedSec * 0.9) % 1;
    ctx.strokeStyle = `rgba(244, 63, 94, ${(1 - pulse) * 0.6})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * (0.7 + pulse * 0.65), 0, Math.PI * 2);
    ctx.stroke();

    // Segitiga alert editorial
    const r = radius * 0.88;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.92, cy + r * 0.7);
    ctx.lineTo(cx - r * 0.92, cy + r * 0.7);
    ctx.closePath();
    ctx.fillStyle = "rgba(244, 63, 94, 0.22)";
    ctx.fill();
    ctx.strokeStyle = "#fb7185";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(r * 0.9)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", cx, cy + r * 0.12);
  } else if (theme === "video_studio") {
    const fw = radius * 2.0;
    const fh = radius * 1.25;
    ctx.fillStyle = "rgba(8, 13, 24, 0.78)";
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3;
    ctx.fillRect(cx - fw / 2, cy - fh / 2, fw, fh);
    ctx.strokeRect(cx - fw / 2, cy - fh / 2, fw, fh);

    // Equalizer bar audio hidup di dalam frame studio
    const bars = 9;
    const bw = fw / 15;
    const startX = cx - ((bars - 1) * bw * 1.5) / 2;
    for (let i = 0; i < bars; i += 1) {
      const amp =
        0.25 +
        0.75 * Math.abs(Math.sin(sceneElapsedSec * 5.2 + i * 0.7));
      const bh = fh * 0.56 * amp;
      ctx.fillStyle = i % 2 === 0 ? accentColor : "#22d3ee";
      ctx.fillRect(startX + i * bw * 1.5 - bw / 2, cy - bh / 2, bw, bh);
    }
  } else if (theme === "rocket_cta") {
    const lift = Math.sin(p * Math.PI * 0.5) * radius * 0.35;
    const ry = cy + radius * 0.15 - lift;

    // Cincin target CTA
    ctx.strokeStyle = `${accentColor}66`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * (0.7 + p * 0.35), 0, Math.PI * 2);
    ctx.stroke();

    // Roket minimalis meluncur
    ctx.beginPath();
    ctx.moveTo(cx, ry - radius * 0.7);
    ctx.quadraticCurveTo(cx + radius * 0.34, ry - radius * 0.1, cx + radius * 0.24, ry + radius * 0.45);
    ctx.lineTo(cx - radius * 0.24, ry + radius * 0.45);
    ctx.quadraticCurveTo(cx - radius * 0.34, ry - radius * 0.1, cx, ry - radius * 0.7);
    ctx.closePath();
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Api pendorong berdenyut
    const flameH = radius * (0.35 + Math.abs(Math.sin(sceneElapsedSec * 14)) * 0.25);
    ctx.beginPath();
    ctx.moveTo(cx - radius * 0.14, ry + radius * 0.48);
    ctx.lineTo(cx, ry + radius * 0.48 + flameH);
    ctx.lineTo(cx + radius * 0.14, ry + radius * 0.48);
    ctx.closePath();
    ctx.fillStyle = "#facc15";
    ctx.fill();
  } else if (theme === "storybook_magic") {
    // Pelangi pastel progresif + bintang berkelip untuk Dongeng & Cerita Anak
    const rainbowColors = ["#f472b6", "#fbbf24", "#34d399", "#38bdf8"];
    rainbowColors.forEach((col, idx) => {
      const r = radius * (0.95 - idx * 0.14);
      ctx.beginPath();
      ctx.arc(cx, cy + radius * 0.25, r, Math.PI, Math.PI + Math.PI * Math.min(1, p * 1.35));
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(4, radius * 0.08);
      ctx.lineCap = "round";
      ctx.stroke();
    });
    const stars = Math.max(1, Math.ceil(p * 5));
    for (let i = 0; i < stars; i += 1) {
      const sx = cx + Math.cos(i * 1.25 + 0.4) * radius * 0.9;
      const sy = cy - radius * 0.25 + Math.sin(i * 2.1) * radius * 0.45;
      const pulse = 5 + Math.sin(sceneElapsedSec * 5 + i) * 2.2;
      ctx.beginPath();
      ctx.arc(sx, sy, pulse, 0, Math.PI * 2);
      ctx.fillStyle = "#fef08a";
      ctx.fill();
    }
  } else if (theme === "horror_mystery") {
    // Bulan purnama bercahaya dingin + kabut melayang + siluet pintu misterius yang terbuka perlahan
    const moonR = radius * 0.62;
    const moonY = cy - radius * 0.24;
    const moonGlow = ctx.createRadialGradient(cx, moonY, moonR * 0.25, cx, moonY, moonR * 1.9);
    moonGlow.addColorStop(0, "rgba(226,232,240,0.48)");
    moonGlow.addColorStop(0.5, "rgba(129,140,248,0.22)");
    moonGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = moonGlow;
    ctx.beginPath();
    ctx.arc(cx, moonY, moonR * 1.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, moonY, moonR, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(226,232,240,0.42)";
    ctx.fill();
    ctx.strokeStyle = "rgba(226,232,240,0.75)";
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Siluet kusen & pintu + celah cahaya merah-ungu membesar sesuai progres narasi
    const doorW = radius * 0.64;
    const doorH = radius * 1.04;
    const doorX = cx - doorW / 2;
    const doorY = cy - doorH * 0.34;
    ctx.fillStyle = "rgba(6,10,28,0.92)";
    ctx.fillRect(doorX, doorY, doorW, doorH);
    ctx.strokeStyle = "rgba(148,163,184,0.72)";
    ctx.lineWidth = 2.4;
    ctx.strokeRect(doorX, doorY, doorW, doorH);

    const crackW = doorW * (0.14 + p * 0.4);
    const flicker = 0.68 + Math.sin(sceneElapsedSec * 6.5) * 0.16;
    const crackGrad = ctx.createLinearGradient(
      doorX + doorW - crackW,
      doorY,
      doorX + doorW,
      doorY,
    );
    crackGrad.addColorStop(0, `rgba(251,113,133,${flicker.toFixed(2)})`);
    crackGrad.addColorStop(1, `rgba(254,205,211,${Math.min(1, flicker + 0.2).toFixed(2)})`);
    ctx.fillStyle = crackGrad;
    ctx.fillRect(doorX + doorW - crackW, doorY + 2, crackW - 2, doorH - 4);

    // Kabut melayang tipis di bawah pintu
    const mistShift = Math.sin(sceneElapsedSec * 1.1) * radius * 0.18;
    ctx.fillStyle = "rgba(148,163,184,0.22)";
    ctx.beginPath();
    ctx.ellipse(cx + mistShift, doorY + doorH + 6, radius * 1.1, radius * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (theme === "compare_vs") {
    // Dua kartu A vs B muncul bergantian + tanda ✓ dan ✕
    const cardW = radius * 0.78;
    const cardH = radius * 0.95;
    ctx.fillStyle = "rgba(16,185,129,0.22)";
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(cx - cardW - 14, cy - cardH / 2, cardW, cardH, 12);
    ctx.fill();
    ctx.stroke();

    if (p > 0.3) {
      ctx.fillStyle = "rgba(244,63,94,0.22)";
      ctx.strokeStyle = "#fb7185";
      ctx.beginPath();
      ctx.roundRect(cx + 14, cy - cardH / 2, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(radius * 0.34)}px Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("A", cx - cardW / 2 - 14, cy);
    if (p > 0.3) {
      ctx.fillText("B", cx + cardW / 2 + 14, cy);
    }
    ctx.fillStyle = "#fbbf24";
    ctx.font = `900 ${Math.round(radius * 0.24)}px Inter, sans-serif`;
    ctx.fillText("VS", cx, cy);
  } else if (theme === "stickman_story") {
    // Adegan Stickman Sketsa Beranimasi Progresif (karakter stickman + lampu ide + papan sketsa)
    const walkWave = Math.sin(sceneElapsedSec * 5.2);
    const armLift = Math.sin(sceneElapsedSec * 3.8) * radius * 0.14;
    const figX = cx - radius * 0.22;
    const figBaseY = cy + radius * 0.56;

    // Papan sketsa kecil di sisi kanan stickman
    const boardW = radius * 0.78;
    const boardH = radius * 0.62;
    const boardX = cx + radius * 0.14;
    const boardY = cy - radius * 0.34;
    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(boardX, boardY, boardW, boardH, 10);
    ctx.fill();
    ctx.stroke();

    // Grafik coretan progresif di atas papan sketsa
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(boardX + 12, boardY + boardH - 14);
    if (p > 0.2) {
      ctx.lineTo(boardX + boardW * 0.4, boardY + boardH * 0.52);
    }
    if (p > 0.5) {
      ctx.lineTo(boardX + boardW * 0.64, boardY + boardH * 0.66);
    }
    if (p > 0.75) {
      ctx.lineTo(boardX + boardW - 12, boardY + 14);
    }
    ctx.stroke();

    // Karakter Stickman
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 4.5;
    // Kepala
    ctx.beginPath();
    ctx.arc(figX, cy - radius * 0.24, radius * 0.2, 0, Math.PI * 2);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
    ctx.stroke();
    // Mata ekspresif
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.arc(figX - 6, cy - radius * 0.27, 2.5, 0, Math.PI * 2);
    ctx.arc(figX + 6, cy - radius * 0.27, 2.5, 0, Math.PI * 2);
    ctx.fill();
    // Badan
    ctx.beginPath();
    ctx.moveTo(figX, cy - radius * 0.04);
    ctx.lineTo(figX, cy + radius * 0.3);
    // Lengan menunjuk papan & lengan ekspresif
    ctx.moveTo(figX, cy + radius * 0.06);
    ctx.lineTo(figX + radius * 0.34, cy - radius * 0.04 + armLift);
    ctx.moveTo(figX, cy + radius * 0.06);
    ctx.lineTo(figX - radius * 0.26, cy + radius * 0.16 - armLift * 0.6);
    // Kaki
    ctx.moveTo(figX, cy + radius * 0.3);
    ctx.lineTo(figX - radius * 0.18 + walkWave * 4, figBaseY);
    ctx.moveTo(figX, cy + radius * 0.3);
    ctx.lineTo(figX + radius * 0.18 - walkWave * 4, figBaseY);
    ctx.stroke();

    // Bola lampu ide menyala di atas kepala saat progres > 0.3
    if (p > 0.25) {
      const bulbY = cy - radius * 0.62;
      ctx.beginPath();
      ctx.arc(figX, bulbY, 10 + Math.sin(sceneElapsedSec * 5) * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = "#fde047";
      ctx.fill();
    }
  } else if (theme === "news_broadcast") {
    // Radar gelombang sinyal berita + titik siaran LIVE
    for (let rIdx = 1; rIdx <= 3; rIdx += 1) {
      const rr = radius * (0.28 * rIdx + ((sceneElapsedSec * 0.35) % 0.25));
      ctx.beginPath();
      ctx.arc(cx, cy, rr, -Math.PI * 0.75, Math.PI * 0.75);
      ctx.strokeStyle = `rgba(56,189,248,${Math.max(0.15, 0.8 - rIdx * 0.2).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = "#ef4444";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round(radius * 0.16)}px Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("LIVE", cx, cy);
  } else {
    // brain_focus: Jaringan node neural menyala berurutan mengikuti p
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2 + sceneElapsedSec * 0.22;
      return {
        x: cx + Math.cos(a) * radius * 0.85,
        y: cy + Math.sin(a) * radius * 0.65,
      };
    });
    ctx.strokeStyle = `${accentColor}66`;
    ctx.lineWidth = 2;
    for (let i = 0; i < pts.length; i += 1) {
      const next = pts[(i + 1) % pts.length];
      ctx.beginPath();
      ctx.moveTo(pts[i].x, pts[i].y);
      ctx.lineTo(next.x, next.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }

    const litNodes = Math.max(1, Math.ceil(p * pts.length));
    pts.forEach((pt, idx) => {
      const lit = idx < litNodes;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, lit ? 10 : 6, 0, Math.PI * 2);
      ctx.fillStyle = lit ? accentColor : "rgba(255,255,255,0.28)";
      ctx.fill();
    });

    ctx.beginPath();
    ctx.arc(cx, cy, 18 + Math.sin(sceneElapsedSec * 3.2) * 2.5, 0, Math.PI * 2);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  ctx.restore();
}
