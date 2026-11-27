export type ColorGradePreset =
  | "kodak_warm"
  | "cyber_neon"
  | "editorial_clean"
  | "documentary_matte"
  | "none";

export type SubtitleStylePreset =
  | "kinetic_marker"
  | "kinetic_glow"
  | "lower_third_clean"
  | "classic_pill";

export type SceneLayoutType =
  | "fullscreen"
  | "infographic_slide"
  | "chapter_bumper"
  | "notes_callout";

export type BgmPresetId =
  | "none"
  | "lofi_vinyl"
  | "cinematic_ambient"
  | "tech_pulse"
  | "tense_minimal"
  | "playful_acoustic"
  | "epic_orchestral";

export type FoleySfxType =
  | "none"
  | "sub_drop"
  | "whoosh"
  | "camera_shutter"
  | "marker_scribble"
  | "soft_pop"
  | "tape_stop"
  | "sparkle_chime"
  | "heartbeat_thud"
  | "news_sting";

export type PuppetPresetId =
  | "none"
  | "creator_hoodie"
  | "mentor_glasses"
  | "cute_bot";

export interface CinematicProductionConfig {
  colorGrade: ColorGradePreset;
  subtitleStyle: SubtitleStylePreset;
  handheldStrength: number;
  filmGrainStrength: number;
  chromaticImpact: boolean;
  showHookBanner: boolean;
  illustrationsEnabled: boolean;
  puppetPreset: PuppetPresetId;
  studioVoiceEq: boolean;
  foleySfxEnabled: boolean;
  sfxVolume: number;
  bgmPreset: BgmPresetId;
  bgmVolume: number;
  bgmAutoDucking: boolean;
  roomToneEnabled: boolean;
  jCutOverlapMs: number;
}

export interface PresetOption<T extends string> {
  id: T;
  label: string;
  shortLabel: string;
  description: string;
}

export const COLOR_GRADE_OPTIONS: readonly PresetOption<ColorGradePreset>[] = [
  {
    id: "kodak_warm",
    label: "Kodak Warm 35mm (Sinematik Hangat)",
    shortLabel: "Kodak Warm",
    description: "Nuansa film hangat dengan kontras bayangan lembut khas dokumenter modern.",
  },
  {
    id: "cyber_neon",
    label: "Cyber Neon (Kontras Futuristik)",
    shortLabel: "Cyber Neon",
    description: "Highlight cyan & ungu tajam untuk topik AI, teknologi, dan bisnis digital.",
  },
  {
    id: "editorial_clean",
    label: "Editorial Clean (Vox / Majalah)",
    shortLabel: "Editorial",
    description: "Warna netral jernih dengan keterbacaan tipografi maksimal.",
  },
  {
    id: "documentary_matte",
    label: "Documentary Matte (Film Pudar)",
    shortLabel: "Doc Matte",
    description: "Bayangan lifted matte bergaya film dokumenter investigatif.",
  },
  {
    id: "none",
    label: "Asli (Tanpa Color Grade)",
    shortLabel: "Asli",
    description: "Menampilkan visual B-Roll dan gradien apa adanya.",
  },
] as const;

export const SUBTITLE_STYLE_OPTIONS: readonly PresetOption<SubtitleStylePreset>[] =
  [
    {
      id: "kinetic_marker",
      label: "Kinetic Stabilo (Per Kata · Editorial)",
      shortLabel: "Kinetic Stabilo",
      description: "Menyorot kata aktif real-time dengan coretan stabilo kuning organik.",
    },
    {
      id: "kinetic_glow",
      label: "Kinetic Neon Glow (Per Kata · Viral)",
      shortLabel: "Kinetic Glow",
      description: "Kata aktif membesar dengan aksen neon cyan/violet berenergi tinggi.",
    },
    {
      id: "lower_third_clean",
      label: "Lower-Third Editorial (YouTube Rapi)",
      shortLabel: "Lower-Third",
      description: "Baris subtitle bersih bergaya dokumenter di bagian bawah layar.",
    },
    {
      id: "classic_pill",
      label: "Klasik Pil Gelap",
      shortLabel: "Klasik",
      description: "Kotak subtitle standar berlatar gelap kontras tinggi.",
    },
  ] as const;

export const SCENE_LAYOUT_OPTIONS: readonly PresetOption<SceneLayoutType>[] = [
  {
    id: "fullscreen",
    label: "Fullscreen B-Roll + Headline",
    shortLabel: "Fullscreen",
    description: "Visual layar penuh dengan kartu teks layar utama di tengah.",
  },
  {
    id: "infographic_slide",
    label: "Infographic Slide (Kartu Poin Beranimasi)",
    shortLabel: "Infografis",
    description: "Menampilkan 2–4 poin kunci dalam kartu beranimasi bertahap langsung di Canvas.",
  },
  {
    id: "chapter_bumper",
    label: "Chapter Bumper (Judul Bab Sinematik)",
    shortLabel: "Bab / Bumper",
    description: "Transisi judul bab tegas bergaya YouTube dokumenter.",
  },
  {
    id: "notes_callout",
    label: "Notes Callout (Catatan Editorial)",
    shortLabel: "Catatan",
    description: "Kartu catatan bergaya editorial dengan coretan stabilo tangan.",
  },
] as const;

export const BGM_PRESET_OPTIONS: readonly PresetOption<BgmPresetId>[] = [
  {
    id: "lofi_vinyl",
    label: "Lo-Fi Vinyl Hangat (Edukasi & Santai)",
    shortLabel: "Lo-Fi Vinyl",
    description: "Progresi akor hangat dengan tekstur vinyl halus, nyaman di telinga.",
  },
  {
    id: "cinematic_ambient",
    label: "Cinematic Ambient (Storytelling)",
    shortLabel: "Ambient",
    description: "Pad sinematik lebar dan bass lembut untuk narasi mendalam.",
  },
  {
    id: "tech_pulse",
    label: "Tech Pulse Modern (AI & Bisnis)",
    shortLabel: "Tech Pulse",
    description: "Arpeggio modern ritmis yang menjaga energi tetap naik.",
  },
  {
    id: "tense_minimal",
    label: "Tense Minimal (Horor / Investigasi)",
    shortLabel: "Tense Minimal",
    description: "Denyut bass minimalis & piano minor untuk membangun ketegangan.",
  },
  {
    id: "playful_acoustic",
    label: "Playful Acoustic (Dongeng / Komedi / UGC)",
    shortLabel: "Playful",
    description: "Petikan pizzicato & xylophone ceria ramah anak dan storytime santai.",
  },
  {
    id: "epic_orchestral",
    label: "Epic Orchestral (Sejarah / Motivasi)",
    shortLabel: "Orkestra Epik",
    description: "Harmoni strings & piano emosional yang membangun rasa megah.",
  },
  {
    id: "none",
    label: "Tanpa Musik Latar (BGM Mati)",
    shortLabel: "Tanpa BGM",
    description: "Hanya memutar voiceover dan efek suara.",
  },
] as const;

export const FOLEY_SFX_OPTIONS: readonly PresetOption<FoleySfxType>[] = [
  {
    id: "sub_drop",
    label: "Sub-Drop (Impact Hook)",
    shortLabel: "Sub-Drop",
    description: "Dentuman bass sinematik untuk pembuka dan momen klimaks.",
  },
  {
    id: "whoosh",
    label: "Whoosh (Transisi Cepat)",
    shortLabel: "Whoosh",
    description: "Desiran angin organik saat perpindahan adegan.",
  },
  {
    id: "marker_scribble",
    label: "Marker Scribble (Stabilo)",
    shortLabel: "Stabilo",
    description: "Suara goresan spidol/stabilo untuk catatan & poin sorotan.",
  },
  {
    id: "soft_pop",
    label: "Soft Pop (Kartu / Poin)",
    shortLabel: "Soft Pop",
    description: "Pop lembut saat poin infografis muncul.",
  },
  {
    id: "camera_shutter",
    label: "Camera Shutter (Jepretan)",
    shortLabel: "Shutter",
    description: "Klik rana kamera bergaya dokumenter & judul bab.",
  },
  {
    id: "tape_stop",
    label: "Tape-Stop (Punchline Komedi / Jeda)",
    shortLabel: "Tape-Stop",
    description: "Efek pita melambat untuk punchline komedi & penekanan dramatis.",
  },
  {
    id: "sparkle_chime",
    label: "Sparkle Chime (Dongeng / Sains / CTA)",
    shortLabel: "Sparkle",
    description: "Dentingan lonceng berkilau untuk fakta unik, pesan moral, & CTA sukses.",
  },
  {
    id: "heartbeat_thud",
    label: "Heartbeat Thud (Horor & Misteri)",
    shortLabel: "Detak Jantung",
    description: "Detak jantung rendah menegangkan (nyaman tanpa jumpscare keras).",
  },
  {
    id: "news_sting",
    label: "News Sting (Berita & Tech Update)",
    shortLabel: "News Sting",
    description: "Sinyal nada pembuka berita teknologi modern yang tajam.",
  },
  {
    id: "none",
    label: "Tanpa SFX",
    shortLabel: "Off",
    description: "Tidak memicu efek suara pada scene ini.",
  },
] as const;

export const PUPPET_PRESET_OPTIONS: readonly PresetOption<PuppetPresetId>[] = [
  {
    id: "none",
    label: "Tanpa Karakter 2D",
    shortLabel: "Off",
    description: "Fokus penuh pada visual B-Roll, ilustrasi animasi, dan teks.",
  },
  {
    id: "creator_hoodie",
    label: "Kreator Hoodie (Lip-Sync 2D)",
    shortLabel: "Kreator Hoodie",
    description: "Presenter kartun 2D bergaya kreator muda dengan gerak mulut sinkron suara.",
  },
  {
    id: "mentor_glasses",
    label: "Mentor Kacamata (Edukasi 2D)",
    shortLabel: "Mentor 2D",
    description: "Karakter mentor cerdas berkacamata cocok untuk konten edukasi & bisnis.",
  },
  {
    id: "cute_bot",
    label: "Albet Bot (Maskot AI 2D)",
    shortLabel: "Albet Bot",
    description: "Maskot robot neon ekspresif dengan mata LED & gelombang suara sinkron.",
  },
] as const;

export const DEFAULT_CINEMATIC_CONFIG: CinematicProductionConfig = {
  colorGrade: "kodak_warm",
  subtitleStyle: "kinetic_marker",
  handheldStrength: 0.55,
  filmGrainStrength: 0.3,
  chromaticImpact: true,
  showHookBanner: true,
  illustrationsEnabled: true,
  puppetPreset: "none",
  studioVoiceEq: true,
  foleySfxEnabled: true,
  sfxVolume: 0.55,
  bgmPreset: "lofi_vinyl",
  bgmVolume: 0.32,
  bgmAutoDucking: true,
  roomToneEnabled: true,
  jCutOverlapMs: 180,
};

export function isValidColorGradePreset(value: unknown): value is ColorGradePreset {
  return (
    value === "kodak_warm" ||
    value === "cyber_neon" ||
    value === "editorial_clean" ||
    value === "documentary_matte" ||
    value === "none"
  );
}

export function isValidSubtitleStylePreset(
  value: unknown,
): value is SubtitleStylePreset {
  return (
    value === "kinetic_marker" ||
    value === "kinetic_glow" ||
    value === "lower_third_clean" ||
    value === "classic_pill"
  );
}

export function isValidSceneLayoutType(value: unknown): value is SceneLayoutType {
  return (
    value === "fullscreen" ||
    value === "infographic_slide" ||
    value === "chapter_bumper" ||
    value === "notes_callout"
  );
}

export function isValidBgmPresetId(value: unknown): value is BgmPresetId {
  return (
    value === "none" ||
    value === "lofi_vinyl" ||
    value === "cinematic_ambient" ||
    value === "tech_pulse" ||
    value === "tense_minimal" ||
    value === "playful_acoustic" ||
    value === "epic_orchestral"
  );
}

export function isValidFoleySfxType(value: unknown): value is FoleySfxType {
  return (
    value === "none" ||
    value === "sub_drop" ||
    value === "whoosh" ||
    value === "camera_shutter" ||
    value === "marker_scribble" ||
    value === "soft_pop" ||
    value === "tape_stop" ||
    value === "sparkle_chime" ||
    value === "heartbeat_thud" ||
    value === "news_sting"
  );
}

export function isValidPuppetPresetId(value: unknown): value is PuppetPresetId {
  return (
    value === "none" ||
    value === "creator_hoodie" ||
    value === "mentor_glasses" ||
    value === "cute_bot"
  );
}

function clampUnit(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Number(Math.max(0, Math.min(1, value)).toFixed(2));
}

function clampJCutMs(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.round(Math.max(0, Math.min(300, value)));
}

export function normalizeCinematicConfig(
  raw?: Partial<CinematicProductionConfig> | null,
): CinematicProductionConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_CINEMATIC_CONFIG };
  }
  return {
    colorGrade: isValidColorGradePreset(raw.colorGrade)
      ? raw.colorGrade
      : DEFAULT_CINEMATIC_CONFIG.colorGrade,
    subtitleStyle: isValidSubtitleStylePreset(raw.subtitleStyle)
      ? raw.subtitleStyle
      : DEFAULT_CINEMATIC_CONFIG.subtitleStyle,
    handheldStrength: clampUnit(
      raw.handheldStrength,
      DEFAULT_CINEMATIC_CONFIG.handheldStrength,
    ),
    filmGrainStrength: clampUnit(
      raw.filmGrainStrength,
      DEFAULT_CINEMATIC_CONFIG.filmGrainStrength,
    ),
    chromaticImpact:
      typeof raw.chromaticImpact === "boolean"
        ? raw.chromaticImpact
        : DEFAULT_CINEMATIC_CONFIG.chromaticImpact,
    showHookBanner:
      typeof raw.showHookBanner === "boolean"
        ? raw.showHookBanner
        : DEFAULT_CINEMATIC_CONFIG.showHookBanner,
    illustrationsEnabled:
      typeof raw.illustrationsEnabled === "boolean"
        ? raw.illustrationsEnabled
        : DEFAULT_CINEMATIC_CONFIG.illustrationsEnabled,
    puppetPreset: isValidPuppetPresetId(raw.puppetPreset)
      ? raw.puppetPreset
      : DEFAULT_CINEMATIC_CONFIG.puppetPreset,
    studioVoiceEq:
      typeof raw.studioVoiceEq === "boolean"
        ? raw.studioVoiceEq
        : DEFAULT_CINEMATIC_CONFIG.studioVoiceEq,
    foleySfxEnabled:
      typeof raw.foleySfxEnabled === "boolean"
        ? raw.foleySfxEnabled
        : DEFAULT_CINEMATIC_CONFIG.foleySfxEnabled,
    sfxVolume: clampUnit(raw.sfxVolume, DEFAULT_CINEMATIC_CONFIG.sfxVolume),
    bgmPreset: isValidBgmPresetId(raw.bgmPreset)
      ? raw.bgmPreset
      : DEFAULT_CINEMATIC_CONFIG.bgmPreset,
    bgmVolume: clampUnit(raw.bgmVolume, DEFAULT_CINEMATIC_CONFIG.bgmVolume),
    bgmAutoDucking:
      typeof raw.bgmAutoDucking === "boolean"
        ? raw.bgmAutoDucking
        : DEFAULT_CINEMATIC_CONFIG.bgmAutoDucking,
    roomToneEnabled:
      typeof raw.roomToneEnabled === "boolean"
        ? raw.roomToneEnabled
        : DEFAULT_CINEMATIC_CONFIG.roomToneEnabled,
    jCutOverlapMs: clampJCutMs(
      raw.jCutOverlapMs,
      DEFAULT_CINEMATIC_CONFIG.jCutOverlapMs,
    ),
  };
}

export function getSceneLayoutLabel(layout: SceneLayoutType): string {
  return (
    SCENE_LAYOUT_OPTIONS.find((item) => item.id === layout)?.shortLabel ??
    "Fullscreen"
  );
}

export function getFoleySfxLabel(sfx: FoleySfxType): string {
  return (
    FOLEY_SFX_OPTIONS.find((item) => item.id === sfx)?.shortLabel ?? "Whoosh"
  );
}

export function getBgmPresetLabel(preset: BgmPresetId): string {
  return (
    BGM_PRESET_OPTIONS.find((item) => item.id === preset)?.shortLabel ??
    "Lo-Fi Vinyl"
  );
}
