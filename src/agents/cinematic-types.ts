export type VisualStyleMode =
  | "ai_illustration"
  | "pexels_broll"
  | "motion_editorial"
  | "minimal_kinetic"
  | "paper_cutout"
  | "stickman_3d_lowpoly";

export type EditingStylePreset =
  | "clean_viral"
  | "story_illustration"
  | "cinematic_doc"
  | "vox_editorial"
  | "paper_cutout_gegara"
  | "stickman_pop_3d"
  | "comic_mascot";

export type ColorGradePreset =
  | "kodak_warm"
  | "golden_cinema"
  | "cyber_neon"
  | "vibrant_pop"
  | "editorial_clean"
  | "documentary_matte"
  | "noir_thriller"
  | "none";

export type SubtitleStylePreset =
  | "dynamic_shorts"
  | "clean_longform"
  | "kinetic_marker"
  | "kinetic_glow"
  | "lower_third_clean"
  | "classic_pill"
  | "word_pop_outline";

export type SubtitleAccentColor = "#FFD600" | "#00E5FF";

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
  | "riser_impact"
  | "whoosh"
  | "camera_shutter"
  | "marker_scribble"
  | "soft_pop"
  | "tape_stop"
  | "sparkle_chime"
  | "heartbeat_thud"
  | "news_sting"
  | "paper_tear";

export type PuppetPresetId =
  | "none"
  | "chibi_comic"
  | "stickman_sketch"
  | "creator_hoodie"
  | "mentor_glasses"
  | "cute_bot";

export type MascotCharacterId = "manhwa" | "classic";

export type MascotAccessoryId = "backpack" | "glasses" | "cap" | "none";

export interface BrandMascotConfig {
  /** Pilihan karakter maskot utama: "manhwa" (Karakter 1 - Default) atau "classic" (Karakter 2 - Lama) */
  characterId?: MascotCharacterId;
  /** Nama channel yang tercetak di kaos maskot & CTA YouTube */
  channelName: string;
  /** Warna kaos ciri khas maskot (hex) */
  shirtColor: string;
  /** Warna rambut maskot (hex) */
  hairColor: string;
  /** Aksesori ciri khas maskot */
  accessory: MascotAccessoryId;
  /** Bingkai Letterbox 9:16 (Atas Putih Judul Highlight Merah + Tengah 16:9 + Bawah PART & CTA YouTube) */
  viralLetterboxFrame: boolean;
  /** Frasa kunci highlight merah di judul atas (kosong = otomatis) */
  highlightPhrase?: string;
  /** Label bagian/episode di kiri bawah (mis. "PART 1") */
  partLabel?: string;
}

export const DEFAULT_BRAND_MASCOT_CONFIG: BrandMascotConfig = {
  characterId: "manhwa",
  channelName: "ALBET STUDIO",
  shirtColor: "#2563EB",
  hairColor: "#111827",
  accessory: "backpack",
  viralLetterboxFrame: false,
  highlightPhrase: "",
  partLabel: "PART 1",
};

export const MASCOT_CHARACTER_OPTIONS: readonly PresetOption<MascotCharacterId>[] = [
  {
    id: "manhwa",
    label: "Albet Manhwa (Baru)",
    shortLabel: "Karakter 1: Manhwa",
    description:
      "Maskot Korean Manhwa ALBET STUDIO (PNG transparan) di pojok kanan bawah dengan animasi napas, bounce bicara, & lip-sync halus.",
  },
  {
    id: "classic",
    label: "Albet Classic (Lama)",
    shortLabel: "Karakter 2: Classic",
    description:
      "Karakter maskot vektor klasik lama dengan animasi lip-sync 2D.",
  },
] as const;

/**
 * Konfigurasi Prompt AI Image & Video Maskot Korean Manhwa v4.0 (ALBET STUDIO).
 * Menjamin konsistensi anatomi pria muda Manhwa, teks dada "ALBET STUDIO" statis tajam,
 * motion strength terkunci di 30%–50%, dan latar chroma key bersih untuk komposisi video.
 */
export interface ManhwaMascotPromptConfig {
  readonly style: "korean_manhwa_v4";
  readonly baseImagePrompt: string;
  readonly negativePrompt: string;
  readonly motionPrompt: string;
  /** Motion strength terkalibrasi (0.30..0.50) agar wajah & teks hoodie tetap stabil */
  readonly motionStrength: number;
  readonly fps: 24;
  readonly chromaKeyHex: "#00B140";
}

export const MANHWA_MASCOT_PROMPT_CONFIG: ManhwaMascotPromptConfig = {
  style: "korean_manhwa_v4",
  baseImagePrompt:
    "High-end Korean manhwa webtoon character art, waist-up shot of a cool charismatic young man mascot facing slightly three-quarter toward the camera. Messy dark navy-black hair with a signature ahoge strand, sharp glowing sapphire blue eyes, confident subtle smirk, clean sharp jawline. Wearing a royal blue hoodie with crisp, flat, legible white bold text 'ALBET STUDIO' centered on the chest, layered under a stylish dark teal open jacket draped naturally over his shoulders. Anatomically accurate broad shoulders and detailed hands, one hand raised in a relaxed confident pointing gesture to the side, natural fabric folds. Clean bold lineart, polished cel-shading with subtle cinematic rim lighting, isolated on a solid flat chroma green background, masterpiece, ultra-detailed.",
  negativePrompt:
    "chibi, big head, childish, blush, kawaii, bad anatomy, deformed hands, extra fingers, fused fingers, messy text, misspelled text, warped letters, cluttered background, blurry, lowres, sketch, 3d render, watermark",
  motionPrompt:
    "Smooth 2D manhwa anime animation. The cool young man speaks confidently with subtle natural lip movement, expressive eyebrow raises, and smooth eye blinking. His messy dark hair and ahoge gently sway, and he makes a smooth, relaxed hand gesture pointing to the side while shifting his weight slightly. The 'ALBET STUDIO' text on his blue hoodie remains completely sharp, static, and undistorted. Locked-off camera, fluid 24fps motion, consistent lineart.",
  motionStrength: 0.4,
  fps: 24,
  chromaKeyHex: "#00B140",
} as const;

export function buildManhwaMascotPromptPack(
  channelName = "ALBET STUDIO",
  motionStrength = MANHWA_MASCOT_PROMPT_CONFIG.motionStrength,
): ManhwaMascotPromptConfig {
  const cleanBrand =
    (channelName || "ALBET STUDIO").trim().slice(0, 22).toUpperCase() ||
    "ALBET STUDIO";
  const clampedStrength = Number(
    Math.max(0.3, Math.min(0.5, Number.isFinite(motionStrength) ? motionStrength : 0.4)).toFixed(2),
  );
  return {
    ...MANHWA_MASCOT_PROMPT_CONFIG,
    baseImagePrompt: MANHWA_MASCOT_PROMPT_CONFIG.baseImagePrompt.replace(
      /ALBET STUDIO/g,
      cleanBrand,
    ),
    motionPrompt: MANHWA_MASCOT_PROMPT_CONFIG.motionPrompt.replace(
      /ALBET STUDIO/g,
      cleanBrand,
    ),
    motionStrength: clampedStrength,
  };
}

export interface CinematicProductionConfig {
  visualStyle: VisualStyleMode;
  editingStyle: EditingStylePreset;
  colorGrade: ColorGradePreset;
  subtitleStyle: SubtitleStylePreset;
  /** Warna aksen kata aktif subtitle (#FFD600 kuning cerah atau #00E5FF cyan ALBET STUDIO) */
  subtitleAccentColor?: SubtitleAccentColor;
  /** Tampilkan latar belakang kotak/pil di belakang subtitle (default true; false = teks bersih tanpa latar) */
  subtitleBackgroundEnabled?: boolean;
  /** Skala ukuran subtitle (0.65..1.5, default 1.0) untuk perkecil/perbesar */
  subtitleScale?: number;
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
  /** Garis progress bar waktu berjalan di tepi bawah video (default OFF) */
  showProgressBar?: boolean;
  /** Panduan Safe Zone 9:16 di Live Preview (15% atas, 25% bawah, 15% kanan) */
  safeZoneOverlay: boolean;
  /** Jeda hening BGM dramatis (~0.85s) tepat sebelum klimaks / scene penutup */
  silenceDropEnabled: boolean;
  /** Pergantian nuansa BGM otomatis antar babak untuk video > 45 detik */
  musicSwitchEnabled: boolean;
  /** Konfigurasi 1 Karakter Ciri Khas & Bingkai Letterbox Viral (Gaya Komik Opini / Ilmu Lidi) */
  brandMascot?: BrandMascotConfig;
}

export interface PresetOption<T extends string> {
  id: T;
  label: string;
  shortLabel: string;
  description: string;
}

export const VISUAL_STYLE_OPTIONS: readonly PresetOption<VisualStyleMode>[] = [
  {
    id: "ai_illustration",
    label: "Ilustrasi Gambar AI / Google Flow",
    shortLabel: "Ilustrasi AI / Flow",
    description:
      "Fokus penuh pada gambar ilustrasi AI / Stickman Google Flow dengan gerak kamera halus tanpa partikel pengganggu.",
  },
  {
    id: "pexels_broll",
    label: "Video & Foto B-Roll (Pexels / Pixabay)",
    shortLabel: "Video Pexels / B-Roll",
    description:
      "Footage video/foto HD layar penuh dengan gradasi bawah halus agar teks tajam tanpa kotak gelap.",
  },
  {
    id: "motion_editorial",
    label: "Infografis & Motion Editorial",
    shortLabel: "Motion Editorial",
    description:
      "Ilustrasi vektor kanvas progresif + kartu poin editorial bergaya explainer modern (Vox / Kok Bisa).",
  },
  {
    id: "minimal_kinetic",
    label: "Minimalis Tipografi Kinetik",
    shortLabel: "Minimalis Kinetik",
    description:
      "Latar gradien studio bersih yang menonjolkan tipografi kinetik besar dan ritme suara.",
  },
  {
    id: "paper_cutout",
    label: "Paper-Cutout Motion (Gaya Gegara)",
    shortLabel: "Paper-Cutout",
    description:
      "Diorama kertas berlapis 2D, pita judul ribbon, karakter flat berjalan, diagram perbandingan, polaroid selotip & transisi sobekan kertas.",
  },
  {
    id: "stickman_3d_lowpoly",
    label: "Stickman 2D + Diorama 3D Low-Poly",
    shortLabel: "Stickman 3D",
    description:
      "Karakter Stickman ekspresif (lip-sync, properti & sparkle) di atas panggung diorama 3D Low-Poly (warung, desa, laut, ladang) + subtitle 1-kata pop.",
  },
] as const;

export const EDITING_STYLE_OPTIONS: readonly PresetOption<EditingStylePreset>[] =
  [
    {
      id: "clean_viral",
      label: "Clean Viral (Gaya CapCut / Reels)",
      shortLabel: "Clean Viral",
      description:
        "Bersih tanpa HUD debug & tanpa kotak gelap bertumpuk — judul tajam di atas + subtitle kinetik outline di bawah.",
    },
    {
      id: "story_illustration",
      label: "Fokus Ilustrasi (Stickman / Cerita)",
      shortLabel: "Fokus Ilustrasi",
      description:
        "Menyisakan 80% area layar bersih untuk gambar AI/Google Flow; judul hanya di Hook & Penutup + subtitle rapi di bawah.",
    },
    {
      id: "cinematic_doc",
      label: "Sinematik Dokumenter (YouTube / Film)",
      shortLabel: "Sinematik Doc",
      description:
        "Nuansa film bersih dengan gradasi scrim lembut, subtitle lower-third rapi, dan tanpa overlay ramai.",
    },
    {
      id: "vox_editorial",
      label: "Editorial Majalah (Vox / Explainer)",
      shortLabel: "Editorial Vox",
      description:
        "Penanda bab tipis elegan di atas, kartu poin & catatan terstruktur, serta sorotan stabilo organik.",
    },
    {
      id: "paper_cutout_gegara",
      label: "Paper-Cutout Explainer (Gaya Gegara)",
      shortLabel: "Paper Gegara",
      description:
        "Pita ribbon judul terintegrasi di diorama kertas, transisi sobekan kertas & kartu CTA poling 2 pilihan tanpa overlay menumpuk.",
    },
    {
      id: "stickman_pop_3d",
      label: "Stickman 3D Storytelling (1-Kata Pop)",
      shortLabel: "Stickman Pop",
      description:
        "Layar penuh panggung 3D Low-Poly + karakter Stickman di tengah, tanpa headline menumpuk, fokus subtitle 1-kata bold outline.",
    },
    {
      id: "comic_mascot",
      label: "Komik Maskot 1 Karakter (Gaya Ilmu Lidi)",
      shortLabel: "Komik Maskot",
      description:
        "1 karakter ciri khas berkaos nama channel + panel ilustrasi komik 2D sinkron emosi & bingkai Letterbox 9:16 highlight merah.",
    },
  ] as const;

export interface EditingStyleRenderBehavior {
  showTopChapterTag: boolean;
  showTimecodeInVideo: boolean;
  showWatermarkInVideo: boolean;
  framelessHeadline: boolean;
  hideMiddleSceneHeadline: boolean;
  framelessSubtitle: boolean;
  suppressParticlesOnMedia: boolean;
  bottomScrimStrength: number;
}

/**
 * Satu sumber kebenaran perilaku visual untuk Live Preview & Export .webm
 * agar komposisi bersih, bebas tabrakan, dan sesuai pilihan Gaya Visual + Gaya Editing.
 */
export function resolveEditingStyleBehavior(
  editingStyle: EditingStylePreset,
  visualStyle: VisualStyleMode,
): EditingStyleRenderBehavior {
  const isMediaFocused =
    visualStyle === "ai_illustration" || visualStyle === "pexels_broll";

  switch (editingStyle) {
    case "story_illustration":
      return {
        showTopChapterTag: false,
        showTimecodeInVideo: false,
        showWatermarkInVideo: false,
        framelessHeadline: true,
        hideMiddleSceneHeadline: true,
        framelessSubtitle: true,
        suppressParticlesOnMedia: true,
        bottomScrimStrength: 0.62,
      };
    case "cinematic_doc":
      return {
        showTopChapterTag: false,
        showTimecodeInVideo: false,
        showWatermarkInVideo: false,
        framelessHeadline: true,
        hideMiddleSceneHeadline: false,
        framelessSubtitle: true,
        suppressParticlesOnMedia: true,
        bottomScrimStrength: 0.68,
      };
    case "paper_cutout_gegara":
      return {
        showTopChapterTag: false,
        showTimecodeInVideo: false,
        showWatermarkInVideo: false,
        framelessHeadline: true,
        hideMiddleSceneHeadline: true,
        framelessSubtitle: true,
        suppressParticlesOnMedia: true,
        bottomScrimStrength: 0.18,
      };
    case "stickman_pop_3d":
      return {
        showTopChapterTag: false,
        showTimecodeInVideo: false,
        showWatermarkInVideo: false,
        framelessHeadline: true,
        hideMiddleSceneHeadline: true,
        framelessSubtitle: true,
        suppressParticlesOnMedia: true,
        bottomScrimStrength: 0.32,
      };
    case "comic_mascot":
      return {
        showTopChapterTag: false,
        showTimecodeInVideo: false,
        showWatermarkInVideo: false,
        framelessHeadline: true,
        hideMiddleSceneHeadline: false,
        framelessSubtitle: true,
        suppressParticlesOnMedia: true,
        bottomScrimStrength: 0.28,
      };
    case "vox_editorial":
      return {
        showTopChapterTag: false,
        showTimecodeInVideo: false,
        showWatermarkInVideo: false,
        framelessHeadline: false,
        hideMiddleSceneHeadline: false,
        framelessSubtitle: false,
        suppressParticlesOnMedia: isMediaFocused,
        bottomScrimStrength: 0.52,
      };
    case "clean_viral":
    default:
      return {
        showTopChapterTag: false,
        showTimecodeInVideo: false,
        showWatermarkInVideo: false,
        framelessHeadline: true,
        hideMiddleSceneHeadline: false,
        framelessSubtitle: true,
        suppressParticlesOnMedia: true,
        bottomScrimStrength: 0.64,
      };
  }
}

export const COLOR_GRADE_OPTIONS: readonly PresetOption<ColorGradePreset>[] = [
  {
    id: "kodak_warm",
    label: "Kodak Warm 35mm (Sinematik Hangat)",
    shortLabel: "Kodak Warm",
    description: "Nuansa film hangat dengan kontras bayangan lembut khas dokumenter modern.",
  },
  {
    id: "golden_cinema",
    label: "Golden Cinema (Teal & Orange Epik)",
    shortLabel: "Golden Cinema",
    description: "Split-tone bayangan teal dalam dan highlight emas hangat untuk sejarah & storytelling.",
  },
  {
    id: "cyber_neon",
    label: "Cyber Neon (Kontras Futuristik)",
    shortLabel: "Cyber Neon",
    description: "Highlight cyan & ungu tajam untuk topik AI, teknologi, dan bisnis digital.",
  },
  {
    id: "vibrant_pop",
    label: "Vibrant Pop (Studio Cerah & Punchy)",
    shortLabel: "Vibrant Pop",
    description: "Warna hidup berenergi dengan kontras bersih untuk komedi, dongeng, & iklan UGC.",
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
    id: "noir_thriller",
    label: "Noir Thriller (Suspense Gelap & Vignette)",
    shortLabel: "Noir Thriller",
    description: "Atmosfer gelap ber-vignette tegas dengan aksen teal-crimson untuk horor & misteri.",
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
      id: "dynamic_shorts",
      label: "Dynamic Shorts (Hormozi · Kapital · 2–4 Kata)",
      shortLabel: "Dynamic Shorts",
      description:
        "Font tebal kapital (Montserrat/Poppins Black), posisi safe-zone tengah-bawah, pop-up halus & highlight kotak kata aktif.",
    },
    {
      id: "clean_longform",
      label: "Clean Longform (YouTube 16:9 · 5–8 Kata)",
      shortLabel: "Clean Longform",
      description:
        "Font bersih (Montserrat/Inter Bold) di bawah layar, putih tajam dengan highlight warna hanya pada kata aktif.",
    },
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
    {
      id: "word_pop_outline",
      label: "1-Kata Pop Outline (Gaya Stickman / TikTok)",
      shortLabel: "1-Kata Pop",
      description:
        "Menampilkan 1 kata tajam per ketukan suara dengan huruf putih tebal + garis tepi hitam kontras tinggi.",
    },
  ] as const;

export const SUBTITLE_ACCENT_OPTIONS: readonly {
  id: SubtitleAccentColor;
  label: string;
}[] = [
  { id: "#FFD600", label: "Kuning Viral (#FFD600)" },
  { id: "#00E5FF", label: "Cyan Albet (#00E5FF)" },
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
    id: "riser_impact",
    label: "Riser & Impact (Hook / Klimaks)",
    shortLabel: "Riser & Impact",
    description:
      "Swelling riser lembut menuju impact sinematik halus untuk Scene 1 (Hook) dan klimaks.",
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
    id: "paper_tear",
    label: "Paper Tear (Sobekan Kertas · Paper-Cutout)",
    shortLabel: "Sobek Kertas",
    description: "Suara robekan kertas organik untuk transisi antar babak gaya Gegara.",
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
    id: "chibi_comic",
    label: "Karakter 1: Albet Manhwa (Baru — Default)",
    shortLabel: "Karakter 1: Manhwa",
    description:
      "Pria muda Korean Manhwa/Webtoon waist-up (PNG transparan, hoodie ALBET STUDIO, jaket dark teal, animasi napas, bounce bicara, & lip-sync halus).",
  },
  {
    id: "creator_hoodie",
    label: "Karakter 2: Albet Classic (Lama — Creator Hoodie)",
    shortLabel: "Karakter 2: Classic",
    description: "Karakter presenter vektor klasik lama bergaya kreator hoodie dengan gerak mulut sinkron suara.",
  },
  {
    id: "mentor_glasses",
    label: "Karakter 2: Albet Classic (Mentor Kacamata)",
    shortLabel: "Classic Mentor",
    description: "Varian karakter klasik lama berkacamata cocok untuk konten edukasi & bisnis.",
  },
  {
    id: "stickman_sketch",
    label: "Stickman Sketsa (Lip-Sync 2D)",
    shortLabel: "Stickman 2D",
    description: "Karakter stickman ekspresif bergaya coretan tangan dengan gerak tangan & mulut sinkron suara.",
  },
  {
    id: "cute_bot",
    label: "Albet Bot (Maskot AI 2D)",
    shortLabel: "Albet Bot",
    description: "Maskot robot neon ekspresif dengan mata LED & gelombang suara sinkron.",
  },
] as const;

export const DEFAULT_CINEMATIC_CONFIG: CinematicProductionConfig = {
  visualStyle: "ai_illustration",
  editingStyle: "comic_mascot",
  colorGrade: "kodak_warm",
  subtitleStyle: "dynamic_shorts",
  subtitleAccentColor: "#FFD600",
  subtitleBackgroundEnabled: true,
  subtitleScale: 1.0,
  handheldStrength: 0.55,
  filmGrainStrength: 0.3,
  chromaticImpact: true,
  showHookBanner: true,
  illustrationsEnabled: true,
  puppetPreset: "chibi_comic",
  studioVoiceEq: true,
  foleySfxEnabled: true,
  sfxVolume: 0.55,
  bgmPreset: "lofi_vinyl",
  bgmVolume: 0.32,
  bgmAutoDucking: true,
  roomToneEnabled: true,
  jCutOverlapMs: 180,
  safeZoneOverlay: false,
  showProgressBar: false,
  silenceDropEnabled: true,
  musicSwitchEnabled: true,
};

export function isValidVisualStyleMode(value: unknown): value is VisualStyleMode {
  return (
    value === "ai_illustration" ||
    value === "pexels_broll" ||
    value === "motion_editorial" ||
    value === "minimal_kinetic" ||
    value === "paper_cutout" ||
    value === "stickman_3d_lowpoly"
  );
}

export function isValidEditingStylePreset(
  value: unknown,
): value is EditingStylePreset {
  return (
    value === "clean_viral" ||
    value === "story_illustration" ||
    value === "cinematic_doc" ||
    value === "vox_editorial" ||
    value === "paper_cutout_gegara" ||
    value === "stickman_pop_3d" ||
    value === "comic_mascot"
  );
}

export function isValidColorGradePreset(value: unknown): value is ColorGradePreset {
  return (
    value === "kodak_warm" ||
    value === "golden_cinema" ||
    value === "cyber_neon" ||
    value === "vibrant_pop" ||
    value === "editorial_clean" ||
    value === "documentary_matte" ||
    value === "noir_thriller" ||
    value === "none"
  );
}

export function isValidSubtitleStylePreset(
  value: unknown,
): value is SubtitleStylePreset {
  return (
    value === "dynamic_shorts" ||
    value === "clean_longform" ||
    value === "kinetic_marker" ||
    value === "kinetic_glow" ||
    value === "lower_third_clean" ||
    value === "classic_pill" ||
    value === "word_pop_outline"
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
    value === "riser_impact" ||
    value === "whoosh" ||
    value === "camera_shutter" ||
    value === "marker_scribble" ||
    value === "soft_pop" ||
    value === "tape_stop" ||
    value === "sparkle_chime" ||
    value === "heartbeat_thud" ||
    value === "news_sting" ||
    value === "paper_tear"
  );
}

export function isValidPuppetPresetId(value: unknown): value is PuppetPresetId {
  return (
    value === "none" ||
    value === "chibi_comic" ||
    value === "stickman_sketch" ||
    value === "creator_hoodie" ||
    value === "mentor_glasses" ||
    value === "cute_bot"
  );
}

export function isValidMascotCharacterId(
  value: unknown,
): value is MascotCharacterId {
  return value === "manhwa" || value === "classic";
}

export function resolveActiveMascotCharacter(
  cinematic?: Pick<CinematicProductionConfig, "puppetPreset" | "brandMascot"> | null,
): MascotCharacterId {
  if (!cinematic) {
    return "manhwa";
  }
  if (
    cinematic.puppetPreset === "creator_hoodie" ||
    cinematic.puppetPreset === "mentor_glasses" ||
    cinematic.puppetPreset === "cute_bot" ||
    cinematic.puppetPreset === "stickman_sketch"
  ) {
    return "classic";
  }
  return cinematic.brandMascot?.characterId === "classic" ? "classic" : "manhwa";
}

export function resolveMascotScreenSide(
  sceneIndex: number,
  _brandMascot?: Partial<BrandMascotConfig> | null,
): "left" | "right" {
  return sceneIndex % 3 === 1 ? "left" : "right";
}

export function isValidMascotAccessoryId(
  value: unknown,
): value is MascotAccessoryId {
  return (
    value === "backpack" ||
    value === "glasses" ||
    value === "cap" ||
    value === "none"
  );
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return value.trim();
  }
  return fallback;
}

export function normalizeBrandMascotConfig(
  raw?: Partial<BrandMascotConfig> | null,
): BrandMascotConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_BRAND_MASCOT_CONFIG };
  }
  const channelName =
    typeof raw.channelName === "string" && raw.channelName.trim().length > 0
      ? raw.channelName.trim().slice(0, 22).toUpperCase()
      : DEFAULT_BRAND_MASCOT_CONFIG.channelName;
  const partLabel =
    typeof raw.partLabel === "string" && raw.partLabel.trim().length > 0
      ? raw.partLabel.trim().slice(0, 14).toUpperCase()
      : DEFAULT_BRAND_MASCOT_CONFIG.partLabel;
  const highlightPhrase =
    typeof raw.highlightPhrase === "string"
      ? raw.highlightPhrase.trim().slice(0, 42)
      : "";
  return {
    characterId: isValidMascotCharacterId(raw.characterId)
      ? raw.characterId
      : DEFAULT_BRAND_MASCOT_CONFIG.characterId,
    channelName,
    shirtColor: sanitizeHexColor(
      raw.shirtColor,
      DEFAULT_BRAND_MASCOT_CONFIG.shirtColor,
    ),
    hairColor: sanitizeHexColor(
      raw.hairColor,
      DEFAULT_BRAND_MASCOT_CONFIG.hairColor,
    ),
    accessory: isValidMascotAccessoryId(raw.accessory)
      ? raw.accessory
      : DEFAULT_BRAND_MASCOT_CONFIG.accessory,
    viralLetterboxFrame:
      typeof raw.viralLetterboxFrame === "boolean"
        ? raw.viralLetterboxFrame
        : DEFAULT_BRAND_MASCOT_CONFIG.viralLetterboxFrame,
    highlightPhrase,
    partLabel,
  };
}

/**
 * Memecah judul menjadi [sebelum, highlightMerah, sesudah] untuk header Letterbox 9:16
 * agar otomatis memberi kotak highlight merah pada frasa kunci yang paling kuat.
 */
export function resolveLetterboxHighlightParts(
  title: string,
  customHighlight?: string,
): { before: string; highlight: string; after: string } {
  const cleanTitle = title.replace(/\s+/g, " ").trim();
  if (!cleanTitle) {
    return { before: "", highlight: "", after: "" };
  }
  const custom = (customHighlight ?? "").trim();
  if (custom) {
    const idx = cleanTitle.toLowerCase().indexOf(custom.toLowerCase());
    if (idx >= 0) {
      return {
        before: cleanTitle.slice(0, idx).trim(),
        highlight: cleanTitle.slice(idx, idx + custom.length).trim(),
        after: cleanTitle.slice(idx + custom.length).trim(),
      };
    }
  }
  const words = cleanTitle.split(" ");
  if (words.length <= 3) {
    return { before: "", highlight: cleanTitle, after: "" };
  }
  // Highlight 2-3 kata di tengah judul (zona fokus mata paling kuat seperti gaya Ilmu Lidi)
  const startIdx = Math.min(words.length - 2, Math.max(1, Math.floor(words.length * 0.35)));
  const span = words.length >= 7 ? 2 : 2;
  const endIdx = Math.min(words.length, startIdx + span);
  return {
    before: words.slice(0, startIdx).join(" "),
    highlight: words.slice(startIdx, endIdx).join(" "),
    after: words.slice(endIdx).join(" "),
  };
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
    visualStyle: isValidVisualStyleMode(raw.visualStyle)
      ? raw.visualStyle
      : DEFAULT_CINEMATIC_CONFIG.visualStyle,
    editingStyle: isValidEditingStylePreset(raw.editingStyle)
      ? raw.editingStyle
      : DEFAULT_CINEMATIC_CONFIG.editingStyle,
    colorGrade: isValidColorGradePreset(raw.colorGrade)
      ? raw.colorGrade
      : DEFAULT_CINEMATIC_CONFIG.colorGrade,
    subtitleStyle: isValidSubtitleStylePreset(raw.subtitleStyle)
      ? raw.subtitleStyle
      : DEFAULT_CINEMATIC_CONFIG.subtitleStyle,
    subtitleAccentColor:
      raw.subtitleAccentColor === "#00E5FF" || raw.subtitleAccentColor === "#FFD600"
        ? raw.subtitleAccentColor
        : DEFAULT_CINEMATIC_CONFIG.subtitleAccentColor,
    subtitleBackgroundEnabled:
      typeof raw.subtitleBackgroundEnabled === "boolean"
        ? raw.subtitleBackgroundEnabled
        : true,
    subtitleScale:
      typeof raw.subtitleScale === "number" && Number.isFinite(raw.subtitleScale)
        ? Number(Math.max(0.65, Math.min(1.5, raw.subtitleScale)).toFixed(2))
        : 1.0,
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
    safeZoneOverlay:
      typeof raw.safeZoneOverlay === "boolean"
        ? raw.safeZoneOverlay
        : DEFAULT_CINEMATIC_CONFIG.safeZoneOverlay,
    showProgressBar:
      typeof raw.showProgressBar === "boolean"
        ? raw.showProgressBar
        : DEFAULT_CINEMATIC_CONFIG.showProgressBar,
    silenceDropEnabled:
      typeof raw.silenceDropEnabled === "boolean"
        ? raw.silenceDropEnabled
        : DEFAULT_CINEMATIC_CONFIG.silenceDropEnabled,
    musicSwitchEnabled:
      typeof raw.musicSwitchEnabled === "boolean"
        ? raw.musicSwitchEnabled
        : DEFAULT_CINEMATIC_CONFIG.musicSwitchEnabled,
    ...(raw.brandMascot
      ? { brandMascot: normalizeBrandMascotConfig(raw.brandMascot) }
      : {}),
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
