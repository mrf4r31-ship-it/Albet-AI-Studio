import type {
  SceneVisualMedia,
  ScriptScene,
  VideoAspectRatio,
} from "./workers/scriptwriter.worker.ts";

export const GOOGLE_FLOW_STUDIO_URL = "https://labs.google/fx/tools/flow";

export type GoogleFlowStickmanStyleId =
  | "flow_whiteboard_ink"
  | "flow_dark_neon_chalk"
  | "flow_editorial_comic"
  | "flow_3d_clay_stickman";

export interface GoogleFlowStickmanStylePreset {
  id: GoogleFlowStickmanStyleId;
  label: string;
  shortLabel: string;
  description: string;
  characterAnchor: string;
  environmentStyle: string;
  cameraDirection: string;
}

export const GOOGLE_FLOW_STICKMAN_STYLES: readonly GoogleFlowStickmanStylePreset[] =
  [
    {
      id: "flow_whiteboard_ink",
      label: "Whiteboard Ink (Tinta Hitam & Stabilo · Explainer)",
      shortLabel: "Whiteboard Ink",
      description:
        "Stickman tinta hitam bersih di kertas sketsa hangat dengan aksen stabilo kuning/cyan ala explainer YouTube viral.",
      characterAnchor:
        "Consistent minimalist hand-drawn stickman character with a smooth round white head, crisp black ink outline, expressive dot eyes, curved eyebrows, simple expressive mouth, and clean black ink stick limbs with lively cartoon gestures",
      environmentStyle:
        "Clean warm off-white textured sketchbook paper background, subtle yellow and cyan highlighter accent props, zero clutter, crisp editorial illustration lighting",
      cameraDirection:
        "Steady medium-wide framing with gentle subtle hand-drawn camera feel",
    },
    {
      id: "flow_dark_neon_chalk",
      label: "Dark Neon Chalk (Kapur Putih & Glow · Dark Mode)",
      shortLabel: "Dark Neon Chalk",
      description:
        "Stickman garis putih bercahaya cyan/ungu di latar gelap studio — cocok untuk Shorts/Reels kontras tinggi.",
      characterAnchor:
        "Consistent minimalist stickman character drawn in crisp glowing white chalk strokes with subtle cyan rim glow, expressive round head, big readable cartoon eyes, expressive eyebrows, and dynamic white stick limbs",
      environmentStyle:
        "Deep dark navy-slate matte studio background with subtle volumetric spotlight, glowing cyan and amber simple sketch props, modern dark explainer aesthetic",
      cameraDirection:
        "Smooth slow push-in framing keeping character centered in upper-middle frame",
    },
    {
      id: "flow_editorial_comic",
      label: "Editorial Comic (Komik Cerita Pastel · Storytime)",
      shortLabel: "Editorial Comic",
      description:
        "Komik stickman ekspresif dengan latar pastel flat bergaya storytime/komedi YouTube & TikTok.",
      characterAnchor:
        "Consistent 2D comic-strip stickman character with thick clean black ink lines, pure white circular head, highly expressive cartoon face, and energetic stick-figure body poses",
      environmentStyle:
        "Clean flat pastel illustrated room or everyday scene with simple bold props, soft editorial comic shading, high contrast silhouette readability",
      cameraDirection:
        "Dynamic comic panel framing with clear foreground-background separation",
    },
    {
      id: "flow_3d_clay_stickman",
      label: "3D Matte Clay Stickman (Stylized 3D · Premium)",
      shortLabel: "3D Clay Stickman",
      description:
        "Karakter stickman 3D matte minimalis bergaya animasi studio modern dengan pencahayaan sinematik Google Flow.",
      characterAnchor:
        "Consistent stylized 3D matte white clay stickman figure with smooth spherical head, minimalist dark expressive eyes and eyebrows, sleek slender cylindrical limbs, charming Pixar-meets-minimalist proportions",
      environmentStyle:
        "Minimalist soft-lit miniature diorama stage with clean pastel or dark slate backdrop, tactile matte clay props, soft studio key light and subtle depth of field",
      cameraDirection:
        "Cinematic slow dolly-in shot, crisp focus on the stickman character",
    },
  ] as const;

export const DEFAULT_GOOGLE_FLOW_STYLE: GoogleFlowStickmanStyleId =
  "flow_whiteboard_ink";

export function isValidGoogleFlowStyleId(
  value: unknown,
): value is GoogleFlowStickmanStyleId {
  return (
    value === "flow_whiteboard_ink" ||
    value === "flow_dark_neon_chalk" ||
    value === "flow_editorial_comic" ||
    value === "flow_3d_clay_stickman"
  );
}

export function getGoogleFlowStylePreset(
  styleId?: GoogleFlowStickmanStyleId | string | null,
): GoogleFlowStickmanStylePreset {
  const found = GOOGLE_FLOW_STICKMAN_STYLES.find((item) => item.id === styleId);
  return found ?? GOOGLE_FLOW_STICKMAN_STYLES[0];
}

/**
 * Menyusun Master Character Anchor ("Ingredients") untuk ditempel sekali di Google Flow
 * agar karakter Stickman tetap 100% konsisten dari Scene 1 hingga Scene terakhir.
 */
export function buildGoogleFlowCharacterAnchor(
  styleId: GoogleFlowStickmanStyleId = DEFAULT_GOOGLE_FLOW_STYLE,
  topic?: string,
): string {
  const style = getGoogleFlowStylePreset(styleId);
  const topicNote = topic?.trim()
    ? `Story series theme: "${topic.trim()}".`
    : "";

  return [
    `[GOOGLE FLOW CHARACTER INGREDIENT — ${style.shortLabel.toUpperCase()}]`,
    `${style.characterAnchor}.`,
    `World & Palette: ${style.environmentStyle}.`,
    topicNote,
    "Consistency lock: Keep the exact same head-to-body ratio, line thickness, facial style, and color palette across every scene. Pure visual storytelling with NO text, NO letters, NO speech bubbles, and NO watermark.",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Menyusun prompt siap-tempel khusus Google Flow untuk satu scene tertentu.
 */
export function buildGoogleFlowScenePrompt(input: {
  scene: Pick<
    ScriptScene,
    | "sceneNumber"
    | "label"
    | "durationSeconds"
    | "narration"
    | "onScreenText"
    | "visualCue"
    | "voiceEmotion"
  >;
  topic?: string;
  styleId?: GoogleFlowStickmanStyleId;
  aspectRatio?: VideoAspectRatio;
}): string {
  const style = getGoogleFlowStylePreset(input.styleId);
  const ratio =
    input.aspectRatio === "16:9" ? "16:9 widescreen" : "9:16 vertical";
  const emotion = input.scene.voiceEmotion ?? "conversational";
  const topicClean = input.topic?.trim() ?? "";

  return [
    `(${ratio} frame)`,
    `${style.characterAnchor}.`,
    `Scene Action (${input.scene.label}): ${input.scene.visualCue.trim()}.`,
    topicClean ? `Topic context: ${topicClean}.` : "",
    `Narrative beat: ${input.scene.narration.trim()}.`,
    `Facial & Body Emotion: ${emotion}.`,
    `Environment & Lighting: ${style.environmentStyle}.`,
    `Camera: ${style.cameraDirection}.`,
    "Safe framing: Center the stickman and main prop in the upper-middle 65% of the frame, keeping the bottom 25% clean for subtitles.",
    "STRICT RULE: No text, no captions, no numbers, no letters, no watermark inside the image.",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Menyusun paket prompt Google Flow lengkap (Character Anchor + seluruh scene + panduan impor)
 * dalam format Markdown yang mudah disalin atau diunduh.
 */
export function buildGoogleFlowPromptPackMarkdown(input: {
  topic: string;
  scenes: readonly ScriptScene[];
  styleId?: GoogleFlowStickmanStyleId;
  aspectRatio?: VideoAspectRatio;
}): string {
  const style = getGoogleFlowStylePreset(input.styleId);
  const ratio = input.aspectRatio === "16:9" ? "16:9" : "9:16";
  const anchor = buildGoogleFlowCharacterAnchor(style.id, input.topic);

  const lines: string[] = [
    `# Paket Prompt Google Flow — ${input.topic.trim()}`,
    `- **Gaya Stickman:** ${style.label}`,
    `- **Rasio Layar:** ${ratio}`,
    `- **Jumlah Scene:** ${input.scenes.length} scene`,
    `- **Buka Google Flow:** ${GOOGLE_FLOW_STUDIO_URL}`,
    "",
    "## 1. Master Character Anchor (Tempel di Ingredients Google Flow agar Karakter Konsisten)",
    "```text",
    anchor,
    "```",
    "",
    "## 2. Prompt Per Scene (Urut Scene 1 -> Akhir)",
    "",
  ];

  for (const scene of input.scenes) {
    const scenePrompt = buildGoogleFlowScenePrompt({
      scene,
      topic: input.topic,
      styleId: style.id,
      aspectRatio: input.aspectRatio,
    });
    const filePrefix = `scene-${String(scene.sceneNumber).padStart(2, "0")}`;
    lines.push(
      `### Scene ${scene.sceneNumber} — ${scene.label} (${scene.durationSeconds}d) · Saran Nama File: \`${filePrefix}.png\` / \`${filePrefix}.mp4\``,
    );
    lines.push(`> Narasi: "${scene.narration}"`);
    lines.push("```text");
    lines.push(scenePrompt);
    lines.push("```");
    lines.push("");
  }

  lines.push("## 3. Cara Impor Cepat ke Albet AI Studio");
  lines.push(
    "1. Generate gambar (PNG/JPG) atau klip (MP4) tiap scene di Google Flow.",
  );
  lines.push(
    "2. Unduh semua hasilnya (opsional beri nama `scene-01.png`, `scene-02.png`, dst.).",
  );
  lines.push(
    "3. Di Storyboard Editor Albet AI Studio, klik **Impor Batch Google Flow** lalu pilih semua file sekaligus — otomatis terpasang ke Scene 1..N!",
  );

  return lines.join("\n");
}

export interface FlowImportFileLike {
  name: string;
  type: string;
}

/**
 * Mengekstrak nomor scene dari nama file Google Flow bila ada
 * (misal: `scene-02.png`, `scene_3.mp4`, `s04-stickman.jpg`, `01_hook.webp`).
 */
export function extractSceneNumberFromFilename(
  fileName: string,
  maxScenes: number,
): number | null {
  const clean = fileName.trim();
  const explicit = clean.match(
    /(?:^|[^a-z0-9])(?:scene|sc|adegan|s)[_\-\s]*0*(\d+)(?:[^0-9]|$)/i,
  );
  if (explicit) {
    const num = Number.parseInt(explicit[1], 10);
    if (Number.isFinite(num) && num >= 1 && num <= maxScenes) {
      return num;
    }
  }
  const leading = clean.match(/^0*(\d+)(?:[_\-\s.]|$)/);
  if (leading) {
    const num = Number.parseInt(leading[1], 10);
    if (Number.isFinite(num) && num >= 1 && num <= maxScenes) {
      return num;
    }
  }
  return null;
}

export interface MappedFlowFileAssignment<T extends FlowImportFileLike> {
  sceneIndex: number;
  sceneNumber: number;
  file: T;
  kind: "image" | "video";
}

/**
 * Memetakan kumpulan file gambar/video hasil unduhan Google Flow ke slot Scene 1..N secara deterministik:
 * 1) File yang punya penanda nomor scene (`scene-02.png`, `03_flow.mp4`) masuk ke slot scene terkait.
 * 2) Sisa file diurutkan natural (localeCompare numeric) lalu mengisi slot scene kosong secara berurutan.
 */
export function mapGoogleFlowFilesToScenes<T extends FlowImportFileLike>(
  files: readonly T[],
  sceneCount: number,
): MappedFlowFileAssignment<T>[] {
  const supported = files.filter((file) => {
    const mime = (file.type || "").toLowerCase();
    const ext = file.name.toLowerCase();
    return (
      mime.startsWith("image/") ||
      mime.startsWith("video/") ||
      /\.(png|jpe?g|webp|gif|mp4|webm|mov)$/i.test(ext)
    );
  });

  if (supported.length === 0 || sceneCount <= 0) {
    return [];
  }

  const resolveKind = (file: T): "image" | "video" => {
    const mime = (file.type || "").toLowerCase();
    if (mime.startsWith("video/") || /\.(mp4|webm|mov)$/i.test(file.name)) {
      return "video";
    }
    return "image";
  };

  const assigned = new Map<number, MappedFlowFileAssignment<T>>();
  const unmatched: T[] = [];

  for (const file of supported) {
    const detectedScene = extractSceneNumberFromFilename(file.name, sceneCount);
    if (detectedScene !== null && !assigned.has(detectedScene - 1)) {
      assigned.set(detectedScene - 1, {
        sceneIndex: detectedScene - 1,
        sceneNumber: detectedScene,
        file,
        kind: resolveKind(file),
      });
    } else {
      unmatched.push(file);
    }
  }

  unmatched.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
  );

  let nextSlot = 0;
  for (const file of unmatched) {
    while (nextSlot < sceneCount && assigned.has(nextSlot)) {
      nextSlot += 1;
    }
    if (nextSlot >= sceneCount) {
      break;
    }
    assigned.set(nextSlot, {
      sceneIndex: nextSlot,
      sceneNumber: nextSlot + 1,
      file,
      kind: resolveKind(file),
    });
    nextSlot += 1;
  }

  return Array.from(assigned.values()).sort(
    (a, b) => a.sceneIndex - b.sceneIndex,
  );
}

export function buildGoogleFlowSceneMedia(input: {
  objectUrl: string;
  kind: "image" | "video";
  fileName: string;
  aspectRatio: VideoAspectRatio;
  styleId?: GoogleFlowStickmanStyleId;
}): SceneVisualMedia {
  const style = getGoogleFlowStylePreset(input.styleId);
  return {
    kind: input.kind,
    source: "google_flow",
    url: input.objectUrl,
    ...(input.kind === "image" ? { previewImageUrl: input.objectUrl } : {}),
    orientation: input.aspectRatio === "16:9" ? "landscape" : "portrait",
    photographer: `Google Flow · ${style.shortLabel}`,
    fileName: input.fileName,
    aiStyle: style.id,
    aiModel: "google-flow",
  };
}
