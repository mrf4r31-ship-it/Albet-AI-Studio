import React from "react";

export type RemotionVideoStyle =
  | "motion_graph"
  | "cartoon_2d"
  | "illustration_3d"
  | "hybrid_talking_head"
  | "cinematic_storytelling"
  | "whiteboard_doodle";

export interface BlueprintScene {
  scene_id: string;
  start_sec: number;
  end_sec: number;
  narration: string;
  on_screen_text?: string;
  highlight_words: string[];
  visual_component: string;
  visual_payload: Record<string, unknown>;
  motion_preset: string;
  sfx_cue: string | null;
}

export interface DynamicCompositionProps {
  studioName: string;
  theme: string;
  format: "reels" | "youtube";
  videoStyle: RemotionVideoStyle;
  scenes: BlueprintScene[];
  fps?: number;
  frame?: number;
}

const STYLE_THEME_MAP: Record<
  RemotionVideoStyle,
  { bg: string; cardBg: string; accent: string; label: string }
> = {
  motion_graph: {
    bg: "#0B0E1A",
    cardBg: "#13182B",
    accent: "#22D3EE",
    label: "Motion Graph & Infografis",
  },
  cartoon_2d: {
    bg: "#17142B",
    cardBg: "#231E40",
    accent: "#FACC15",
    label: "Animasi Kartun 2D",
  },
  illustration_3d: {
    bg: "#0D1224",
    cardBg: "#18203B",
    accent: "#A855F7",
    label: "Ilustrasi 3D & Isometric",
  },
  hybrid_talking_head: {
    bg: "#090D16",
    cardBg: "rgba(19, 24, 43, 0.88)",
    accent: "#34D399",
    label: "Hybrid Talking-Head",
  },
  cinematic_storytelling: {
    bg: "#090A0F",
    cardBg: "#141622",
    accent: "#FB923C",
    label: "Cinematic Storytelling",
  },
  whiteboard_doodle: {
    bg: "#F8FAFC",
    cardBg: "#FFFFFF",
    accent: "#7C3AED",
    label: "Whiteboard Doodle",
  },
};

/**
 * Komposisi React Remotion Dinamis Albet AI Studio v1.1.
 * Mendukung 6 kategori style video serta rasio 9:16 (Reels/Shorts) dan 16:9 (YouTube).
 */
export const DynamicComposition: React.FC<DynamicCompositionProps> = ({
  studioName = "Albet AI Studio",
  theme,
  format = "reels",
  videoStyle = "illustration_3d",
  scenes = [],
  fps = 30,
  frame = 0,
}) => {
  const sec = frame / Math.max(1, fps);
  const activeScene =
    scenes.find((s) => sec >= s.start_sec && sec < s.end_sec) ?? scenes[0];
  const palette = STYLE_THEME_MAP[videoStyle] ?? STYLE_THEME_MAP.motion_graph;
  const isLight = videoStyle === "whiteboard_doodle";
  const textColor = isLight ? "#0F172A" : "#F8FAFC";
  const localProgress = activeScene
    ? Math.min(1, Math.max(0, (sec - activeScene.start_sec) / 0.45))
    : 1;
  const eased = localProgress === 1 ? 1 : 1 - Math.pow(2, -10 * localProgress);

  return (
    <div
      style={{
        width: format === "reels" ? 1080 : 1920,
        height: format === "reels" ? 1920 : 1080,
        background: palette.bg,
        color: textColor,
        fontFamily: "Plus Jakarta Sans, Inter, sans-serif",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: format === "reels" ? "15% 15% 25% 8%" : "10% 8% 12% 8%",
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          display: "inline-flex",
          alignSelf: "flex-start",
          padding: "10px 20px",
          borderRadius: 999,
          border: `1px solid ${palette.accent}`,
          color: palette.accent,
          fontSize: 22,
          fontWeight: 700,
          marginBottom: 28,
        }}
      >
        {studioName} · {palette.label}
      </div>

      <h1
        style={{
          fontSize: format === "reels" ? 72 : 64,
          lineHeight: 1.08,
          fontWeight: 800,
          margin: "0 0 28px 0",
          opacity: eased,
          transform: `translateY(${(1 - eased) * 24}px)`,
        }}
      >
        {activeScene?.on_screen_text || theme}
      </h1>

      <div
        style={{
          background: palette.cardBg,
          borderRadius: 24,
          padding: 36,
          border: `1px solid ${isLight ? "#CBD5E1" : "rgba(255,255,255,0.14)"}`,
          opacity: eased,
        }}
      >
        <p style={{ fontSize: 36, lineHeight: 1.4, margin: 0, fontWeight: 600 }}>
          {activeScene?.narration || theme}
        </p>
      </div>
    </div>
  );
};
