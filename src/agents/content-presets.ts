import type {
  BgmPresetId,
  ColorGradePreset,
  FoleySfxType,
  PuppetPresetId,
  SceneLayoutType,
  SubtitleStylePreset,
} from "./cinematic-types.ts";
import type { AiIllustrationStyleId } from "./gemini-image-client.ts";
import type { GeminiTtsVoiceName } from "./gemini-tts-client.ts";
import type { NeuralVoiceId } from "./neural-tts-client.ts";
import type { VoiceEmotion } from "./voice-emotion.ts";
import type {
  CameraMotionPreset,
  MotionOverlayPreset,
  TextAnimationPreset,
  TransitionOutPreset,
} from "./workers/animator.worker.ts";

export type ContentPresetCategoryId =
  | "animated_storytelling"
  | "education_info"
  | "narration_faceless"
  | "trend_commercial";

export type ContentPresetId =
  | "stickman_ai"
  | "paper_cutout_explainer"
  | "stickman_lowpoly_story"
  | "dongeng_anak"
  | "komedi_storytime"
  | "animasi_edukasi"
  | "horor_misteri"
  | "listicle"
  | "tutorial_howto"
  | "bedah_kasus"
  | "sejarah_biografi"
  | "fakta_sains"
  | "motivasi_filosofi"
  | "berita_tech"
  | "review_komparasi"
  | "iklan_ugc";

export type PresetThumbnailArchetype =
  | "editorial_cutout"
  | "depth_text_behind"
  | "split_vs"
  | "proof_magnifier";

export interface PresetVisualFxProfile {
  handheldStrength: number;
  filmGrainStrength: number;
  chromaticImpact: boolean;
  bgmVolume: number;
  sfxVolume: number;
  jCutOverlapMs: number;
}

export interface ContentPresetDefinition {
  id: ContentPresetId;
  category: ContentPresetCategoryId;
  categoryLabel: string;
  label: string;
  shortLabel: string;
  description: string;
  storyStructure: readonly string[];
  recommendedAspectRatio: "16:9" | "9:16";
  recommendedDurationSeconds: 15 | 30 | 45 | 60 | 180 | 300;
  recommendedTone:
    | "edukatif"
    | "santai"
    | "profesional"
    | "energik"
    | "storytelling";
  voiceEmotions: readonly VoiceEmotion[];
  recommendedTtsRate: number;
  recommendedGeminiVoice: GeminiTtsVoiceName;
  recommendedNeuralVoice: NeuralVoiceId;
  recommendedSubtitleStyle: SubtitleStylePreset;
  preferredAiImageStyle?: AiIllustrationStyleId;
  visualFxProfile: PresetVisualFxProfile;
  languageStyle: string;
  visualSignature: string;
  bgmDescription: string;
  sfxDescription: string;
  bgmPreset: BgmPresetId;
  colorGrade: ColorGradePreset;
  defaultSfx: FoleySfxType;
  preferredLayout: SceneLayoutType;
  puppetPreset: PuppetPresetId;
  gradientPresetId: string;
  thumbnailArchetype: PresetThumbnailArchetype;
  animatorDefaults: {
    cameraMotion: CameraMotionPreset;
    textAnimation: TextAnimationPreset;
    transitionOut: TransitionOutPreset;
    motionOverlay: MotionOverlayPreset;
  };
  zeroCostWorkflow: readonly string[];
  exampleTopic: string;
}

export const CONTENT_PRESET_CATEGORIES: readonly {
  id: ContentPresetCategoryId;
  label: string;
  shortLabel: string;
}[] = [
  {
    id: "animated_storytelling",
    label: "1. Cerita Animasi & Kartun",
    shortLabel: "Animasi & Cerita",
  },
  {
    id: "education_info",
    label: "2. Edukasi & Informasi",
    shortLabel: "Edukasi & Info",
  },
  {
    id: "narration_faceless",
    label: "3. Narasi & Faceless",
    shortLabel: "Narasi Faceless",
  },
  {
    id: "trend_commercial",
    label: "4. Tren, Hiburan & Komersial",
    shortLabel: "Tren & Komersial",
  },
] as const;

export const CONTENT_PRESETS: readonly ContentPresetDefinition[] = [
  {
    id: "stickman_ai",
    category: "animated_storytelling",
    categoryLabel: "Cerita Animasi & Kartun",
    label: "Animasi Stickman (Google Flow + AI)",
    shortLabel: "Stickman Flow",
    description:
      "Konten karakter stickman ekspresif dengan paket prompt konsisten siap-tempel untuk Google Flow (gambar/klip) + impor batch 1-klik ke timeline.",
    storyStructure: [
      "Hook Situasi Stickman",
      "Konflik & Reaksi Ekspresif",
      "Analogi Visual Stickman",
      "Solusi & Punchline Penutup",
    ],
    recommendedAspectRatio: "9:16",
    recommendedDurationSeconds: 45,
    recommendedTone: "santai",
    voiceEmotions: ["curious", "conversational", "enthusiastic"],
    recommendedTtsRate: 1.05,
    recommendedGeminiVoice: "Puck",
    recommendedNeuralVoice: "id-ID-ArdiNeural",
    recommendedSubtitleStyle: "kinetic_marker",
    preferredAiImageStyle: "stickman_whiteboard",
    visualFxProfile: {
      handheldStrength: 0.42,
      filmGrainStrength: 0.20,
      chromaticImpact: true,
      bgmVolume: 0.28,
      sfxVolume: 0.56,
      jCutOverlapMs: 190,
    },
    languageStyle:
      "Santai, lincah, penuh analogi visual yang lucu & mudah dibayangkan, dengan jeda kecil sebelum punchline.",
    visualSignature:
      "Aset gambar/video Stickman konsisten buatan Google Flow (Character Anchor + prompt per scene tanpa teks) + SFX goresan spidol.",
    bgmDescription: "Playful acoustic / lo-fi ritmis ringan",
    sfxDescription: "Marker scribble spidol, soft pop ide, tape stop punchline",
    bgmPreset: "playful_acoustic",
    colorGrade: "editorial_clean",
    defaultSfx: "marker_scribble",
    preferredLayout: "fullscreen",
    puppetPreset: "stickman_sketch",
    gradientPresetId: "sketch-paper",
    thumbnailArchetype: "editorial_cutout",
    animatorDefaults: {
      cameraMotion: "ken-burns-in",
      textAnimation: "pop-bounce",
      transitionOut: "slide-left",
      motionOverlay: "floating-particles",
    },
    zeroCostWorkflow: [
      "Salin Master Character Anchor & Prompt Scene siap-tempel ke Google Flow (labs.google/fx/tools/flow)",
      "Impor Batch gambar/klip hasil Google Flow sekali klik -> otomatis terpasang ke Scene 1..N",
      "Otomatis dipadukan dengan Voiceover, Subtitle Kinetik, BGM Auto-Ducking, & Ekspor .webm",
    ],
    exampleTopic: "Kenapa Otak Selalu Minta Scroll 5 Menit Lagi Padahal Sudah Ngantuk?",
  },
  {
    id: "dongeng_anak",
    category: "animated_storytelling",
    categoryLabel: "Cerita Animasi & Kartun",
    label: "Dongeng & Cerita Anak",
    shortLabel: "Dongeng Anak",
    description:
      "Kisah fabel, cerita rakyat, atau petualangan edukatif bermoral dengan warna hangat dan artikulasi jelas.",
    storyStructure: [
      "Perkenalan Tokoh",
      "Masalah Ringan",
      "Usaha & Petualangan",
      "Penyelesaian & Pesan Moral",
    ],
    recommendedAspectRatio: "16:9",
    recommendedDurationSeconds: 60,
    recommendedTone: "storytelling",
    voiceEmotions: ["enthusiastic", "curious", "empathetic"],
    recommendedTtsRate: 0.95,
    recommendedGeminiVoice: "Aoede",
    recommendedNeuralVoice: "id-ID-GadisNeural",
    recommendedSubtitleStyle: "kinetic_marker",
    visualFxProfile: {
      handheldStrength: 0.35,
      filmGrainStrength: 0.22,
      chromaticImpact: false,
      bgmVolume: 0.30,
      sfxVolume: 0.50,
      jCutOverlapMs: 140,
    },
    languageStyle:
      "Kalimat pendek, hangat, ramah anak, menyertakan dialog singkat & pesan moral lembut.",
    visualSignature:
      "Warna cerah hangat, ilustrasi karakter ekspresif, tipografi bulat dengan animasi Pop Bounce.",
    bgmDescription: "Playful / orkestra ringan akustik ceria",
    sfxDescription: "Sparkle chime, pop lembut, lonceng pesan moral",
    bgmPreset: "playful_acoustic",
    colorGrade: "vibrant_pop",
    defaultSfx: "sparkle_chime",
    preferredLayout: "fullscreen",
    puppetPreset: "cute_bot",
    gradientPresetId: "studio-coral",
    thumbnailArchetype: "editorial_cutout",
    animatorDefaults: {
      cameraMotion: "ken-burns-in",
      textAnimation: "pop-bounce",
      transitionOut: "crossfade",
      motionOverlay: "floating-particles",
    },
    zeroCostWorkflow: [
      "Naskah fabel via Gemini Free / Template MD Rp 0",
      "Karakter 2D Puppet Lip-Sync + Ilustrasi Kanvas Lokal",
      "Suara Edge Neural TTS 0.95x + BGM & SFX Web Audio",
    ],
    exampleTopic: "Kisah Kancil Kecil dan Jembatan Pelangi yang Jujur",
  },
  {
    id: "komedi_storytime",
    category: "animated_storytelling",
    categoryLabel: "Cerita Animasi & Kartun",
    label: "Animasi Komedi / Storytime Relatable",
    shortLabel: "Komedi Storytime",
    description:
      "Cerita lucu keseharian (anak kos, kerja, sekolah) dengan ritme cepat, reaksi ekspresif, dan punchline tajam.",
    storyStructure: [
      "Hook Kejadian Absurd",
      "Eskalasi Masalah",
      "Momen Panik / Salah Paham",
      "Plot Twist & Punchline",
    ],
    recommendedAspectRatio: "9:16",
    recommendedDurationSeconds: 45,
    recommendedTone: "santai",
    voiceEmotions: ["conversational", "enthusiastic", "curious"],
    recommendedTtsRate: 1.1,
    recommendedGeminiVoice: "Puck",
    recommendedNeuralVoice: "id-ID-ArdiNeural",
    recommendedSubtitleStyle: "kinetic_glow",
    visualFxProfile: {
      handheldStrength: 0.62,
      filmGrainStrength: 0.20,
      chromaticImpact: true,
      bgmVolume: 0.32,
      sfxVolume: 0.62,
      jCutOverlapMs: 210,
    },
    languageStyle:
      "Bahasa percakapan kasual natural, retoris, spontan, dengan jeda sepersekian detik sebelum punchline.",
    visualSignature:
      "Ilustrasi karakter 2D ekspresif, hard-cut & zoom cepat ke reaksi, teks punchline mencolok.",
    bgmDescription: "Upbeat santai / quirky akustik",
    sfxDescription: "Tape stop punchline, whoosh cepat, pop komedi",
    bgmPreset: "playful_acoustic",
    colorGrade: "vibrant_pop",
    defaultSfx: "tape_stop",
    preferredLayout: "fullscreen",
    puppetPreset: "creator_hoodie",
    gradientPresetId: "studio-coral",
    thumbnailArchetype: "editorial_cutout",
    animatorDefaults: {
      cameraMotion: "pulse",
      textAnimation: "pop-bounce",
      transitionOut: "flash-cut",
      motionOverlay: "spotlight-glow",
    },
    zeroCostWorkflow: [
      "Naskah storytime anti-kaku via Gemini Free / Rp 0",
      "Creator Hoodie 2D Puppet dengan Lip-Sync RMS otomatis",
      "Kinetic Subtitle Word-by-Word + SFX Web Audio lokal",
    ],
    exampleTopic: "Tragedi Anak Kos Masak Mie Jam 2 Pagi Tapi Gas Habis",
  },
  {
    id: "animasi_edukasi",
    category: "animated_storytelling",
    categoryLabel: "Cerita Animasi & Kartun",
    label: "Animasi Edukasi (Explainer)",
    shortLabel: "Explainer",
    description:
      "Menjelaskan konsep sains, teknologi, ekonomi, atau psikologi secara visual bergaya Kurzgesagt / Kok Bisa.",
    storyStructure: [
      "Pertanyaan Besar",
      "Analogi Sederhana",
      "Penjelasan Bertahap (Infografis)",
      "Kesimpulan Utama",
    ],
    recommendedAspectRatio: "16:9",
    recommendedDurationSeconds: 180,
    recommendedTone: "edukatif",
    voiceEmotions: ["curious", "conversational", "authoritative"],
    recommendedTtsRate: 1.0,
    recommendedGeminiVoice: "Kore",
    recommendedNeuralVoice: "id-ID-GadisNeural",
    recommendedSubtitleStyle: "kinetic_marker",
    visualFxProfile: {
      handheldStrength: 0.40,
      filmGrainStrength: 0.22,
      chromaticImpact: false,
      bgmVolume: 0.26,
      sfxVolume: 0.50,
      jCutOverlapMs: 160,
    },
    languageStyle:
      "Informatif, ramah, terstruktur, menggunakan analogi kehidupan nyata yang mudah dibayangkan.",
    visualSignature:
      "Flat vector modern, ilustrasi konseptual sinkron, Infographic Slide bertahap & kinetic typography.",
    bgmDescription: "Ambient electronic / synth minimal fokus",
    sfxDescription: "Soft pop ikon, whoosh pindah topik, marker sorotan",
    bgmPreset: "tech_pulse",
    colorGrade: "editorial_clean",
    defaultSfx: "soft_pop",
    preferredLayout: "infographic_slide",
    puppetPreset: "mentor_glasses",
    gradientPresetId: "cyber-ocean",
    thumbnailArchetype: "depth_text_behind",
    animatorDefaults: {
      cameraMotion: "pan-right",
      textAnimation: "typewriter",
      transitionOut: "slide-left",
      motionOverlay: "tech-grid",
    },
    zeroCostWorkflow: [
      "Peta konsep & poin infografis sinkron otomatis",
      "Ilustrasi Vektor Kanvas Progresif (8 tema) + Mentor Puppet",
      "Render WebM 16:9 Full Audio Web Audio API (Rp 0)",
    ],
    exampleTopic: "Kenapa Otak Kita Susah Fokus Saat Scroll Media Sosial?",
  },
  {
    id: "horor_misteri",
    category: "animated_storytelling",
    categoryLabel: "Cerita Animasi & Kartun",
    label: "Cerita Pendek Horor & Misteri Animasi",
    shortLabel: "Horor & Misteri",
    description:
      "Kisah urban legend atau misteri menegangkan dengan nuansa gelap, tempo lambat, dan ketegangan bertahap.",
    storyStructure: [
      "Suasana Normal yang Tenang",
      "Kejanggalan Pertama",
      "Teror & Eskalasi Misteri",
      "Klimaks / Ending Menggantung",
    ],
    recommendedAspectRatio: "9:16",
    recommendedDurationSeconds: 60,
    recommendedTone: "storytelling",
    voiceEmotions: ["empathetic", "curious", "authoritative"],
    recommendedTtsRate: 0.9,
    recommendedGeminiVoice: "Charon",
    recommendedNeuralVoice: "id-ID-ArdiNeural",
    recommendedSubtitleStyle: "lower_third_clean",
    visualFxProfile: {
      handheldStrength: 0.45,
      filmGrainStrength: 0.48,
      chromaticImpact: true,
      bgmVolume: 0.34,
      sfxVolume: 0.58,
      jCutOverlapMs: 120,
    },
    languageStyle:
      "Deskriptif pancaindra (suara, suhu dingin, bayangan), jeda dramatis (...), ritme lambat meresap.",
    visualSignature:
      "Dominasi gelap, vignette tebal, grain 35mm, slow zoom mencekam, sorotan spotlight dramatis.",
    bgmDescription: "Dark ambient / piano minor menegangkan",
    sfxDescription: "Heartbeat thud halus & sub drop (tanpa jumpscare keras)",
    bgmPreset: "tense_minimal",
    colorGrade: "noir_thriller",
    defaultSfx: "heartbeat_thud",
    preferredLayout: "chapter_bumper",
    puppetPreset: "none",
    gradientPresetId: "crimson-noir",
    thumbnailArchetype: "depth_text_behind",
    animatorDefaults: {
      cameraMotion: "ken-burns-in",
      textAnimation: "fade-scale",
      transitionOut: "crossfade",
      motionOverlay: "spotlight-glow",
    },
    zeroCostWorkflow: [
      "Film grain 35mm + Vignette + Handheld Drift lokal Rp 0",
      "Cinematic Dark Drone BGM + Deep Boom SFX Web Audio",
      "Suara tempo 0.9x penuh jeda dramatis",
    ],
    exampleTopic: "Misteri Ketukan Pintu Jam 3 Pagi di Kamar Kos Nomor 13",
  },
  {
    id: "listicle",
    category: "education_info",
    categoryLabel: "Edukasi & Informasi",
    label: 'Listicle ("3 Cara...", "5 Fakta...")',
    shortLabel: "Listicle",
    description:
      "Format padat retensi tinggi untuk Shorts/Reels dengan penanda angka jelas dan tempo enerjik.",
    storyStructure: [
      "Hook Angka & Janji Manfaat",
      "Poin 01 — Langsung Inti",
      "Poin 02 — Bukti & Contoh",
      "Poin 03 — Langkah Praktis & CTA",
    ],
    recommendedAspectRatio: "9:16",
    recommendedDurationSeconds: 30,
    recommendedTone: "energik",
    voiceEmotions: ["enthusiastic", "conversational", "authoritative"],
    recommendedTtsRate: 1.1,
    recommendedGeminiVoice: "Puck",
    recommendedNeuralVoice: "id-ID-ArdiNeural",
    recommendedSubtitleStyle: "kinetic_glow",
    visualFxProfile: {
      handheldStrength: 0.58,
      filmGrainStrength: 0.24,
      chromaticImpact: true,
      bgmVolume: 0.30,
      sfxVolume: 0.58,
      jCutOverlapMs: 220,
    },
    languageStyle:
      "To the point, kalimat singkat padat, tanpa basa-basi pembuka, langsung angka dan manfaat.",
    visualSignature:
      "B-Roll/Ilustrasi dinamis cepat, angka poin besar (01, 02, 03), Pop Bounce & Slide Left.",
    bgmDescription: "Upbeat lo-fi / pop ritmis stabil",
    sfxDescription: "Whoosh transisi nomor, soft pop tiap poin, shutter penekanan",
    bgmPreset: "tech_pulse",
    colorGrade: "cyber_neon",
    defaultSfx: "soft_pop",
    preferredLayout: "infographic_slide",
    puppetPreset: "none",
    gradientPresetId: "aurora-emerald",
    thumbnailArchetype: "editorial_cutout",
    animatorDefaults: {
      cameraMotion: "pan-right",
      textAnimation: "pop-bounce",
      transitionOut: "slide-left",
      motionOverlay: "floating-particles",
    },
    zeroCostWorkflow: [
      "Auto-pecah poin bernomor ke Infographic Slide sinkron",
      "B-Roll gratis Pixabay/Pexels atau Ilustrasi Vektor Rp 0",
      "Kinetic Subtitle tebal + Auto-Ducking BGM",
    ],
    exampleTopic: "3 Kebiasaan 5 Menit Pagi yang Bikin Fokus Kerja Naik 2 Kali Lipat",
  },
  {
    id: "tutorial_howto",
    category: "education_info",
    categoryLabel: "Edukasi & Informasi",
    label: "Tutorial & How-To",
    shortLabel: "Tutorial How-To",
    description:
      "Panduan praktis langkah demi langkah (coding, desain, aplikasi, tips) dengan kejelasan instruksi maksimal.",
    storyStructure: [
      "Preview Hasil Akhir",
      "Persiapan / Syarat Utama",
      "Langkah 1–2–3 Terstruktur",
      "Tips Tambahan & Evaluasi Hasil",
    ],
    recommendedAspectRatio: "16:9",
    recommendedDurationSeconds: 180,
    recommendedTone: "edukatif",
    voiceEmotions: ["conversational", "authoritative"],
    recommendedTtsRate: 1.0,
    recommendedGeminiVoice: "Kore",
    recommendedNeuralVoice: "id-ID-GadisNeural",
    recommendedSubtitleStyle: "lower_third_clean",
    visualFxProfile: {
      handheldStrength: 0.30,
      filmGrainStrength: 0.18,
      chromaticImpact: false,
      bgmVolume: 0.22,
      sfxVolume: 0.48,
      jCutOverlapMs: 140,
    },
    languageStyle:
      "Sistematis, sabar, instruktif ('Langkah pertama...', 'Pastikan kamu...'), jelas tanpa jargon rumit.",
    visualSignature:
      "Layout bersih terang, kartu daftar langkah terstruktur, Tech Grid & Typewriter rapi.",
    bgmDescription: "Chill lo-fi beats bervolume rendah (-22dB)",
    sfxDescription: "Marker scribble langkah, soft pop tips penting",
    bgmPreset: "lofi_vinyl",
    colorGrade: "editorial_clean",
    defaultSfx: "marker_scribble",
    preferredLayout: "infographic_slide",
    puppetPreset: "mentor_glasses",
    gradientPresetId: "cyber-ocean",
    thumbnailArchetype: "proof_magnifier",
    animatorDefaults: {
      cameraMotion: "ken-burns-in",
      textAnimation: "typewriter",
      transitionOut: "slide-left",
      motionOverlay: "tech-grid",
    },
    zeroCostWorkflow: [
      "Checklist langkah otomatis + Notes Callout di layar",
      "Teleprompter rekaman suara sendiri / Edge Neural 1.0x",
      "Auto-Timestamp Bab YouTube otomatis",
    ],
    exampleTopic: "Cara Membuat Website Portofolio Profesional Gratis dalam 10 Menit",
  },
  {
    id: "bedah_kasus",
    category: "education_info",
    categoryLabel: "Edukasi & Informasi",
    label: "Bedah Kasus (Case Study) & Analisis",
    shortLabel: "Bedah Kasus",
    description:
      "Mengupas tuntas kesuksesan atau kegagalan bisnis, teknologi, dan fenomena sosial berbasis data & pelajaran nyata.",
    storyStructure: [
      "Fakta Mengejutkan",
      "Latar Belakang & Konteks",
      "Akar Penyebab & Data Kunci",
      "Pelajaran Strategis yang Bisa Diambil",
    ],
    recommendedAspectRatio: "16:9",
    recommendedDurationSeconds: 180,
    recommendedTone: "profesional",
    voiceEmotions: ["curious", "authoritative"],
    recommendedTtsRate: 0.95,
    recommendedGeminiVoice: "Charon",
    recommendedNeuralVoice: "id-ID-ArdiNeural",
    recommendedSubtitleStyle: "kinetic_marker",
    visualFxProfile: {
      handheldStrength: 0.42,
      filmGrainStrength: 0.36,
      chromaticImpact: true,
      bgmVolume: 0.28,
      sfxVolume: 0.54,
      jCutOverlapMs: 170,
    },
    languageStyle:
      "Analitis, tajam, berbasis bukti sebab-akibat ('Namun di balik itu...', 'Akibatnya...').",
    visualSignature:
      "Nuansa editorial gelap elegan, highlighter kutipan, grafik naik-turun, Ken Burns & Spotlight.",
    bgmDescription: "Investigative minimal / cinematic pulse",
    sfxDescription: "Camera shutter bukti, marker highlight, sub drop fakta utama",
    bgmPreset: "tense_minimal",
    colorGrade: "documentary_matte",
    defaultSfx: "camera_shutter",
    preferredLayout: "notes_callout",
    puppetPreset: "none",
    gradientPresetId: "midnight-indigo",
    thumbnailArchetype: "proof_magnifier",
    animatorDefaults: {
      cameraMotion: "ken-burns-in",
      textAnimation: "slide-up",
      transitionOut: "crossfade",
      motionOverlay: "spotlight-glow",
    },
    zeroCostWorkflow: [
      "Kartu Notes Callout & bukti data terhighlight",
      "Thumbnail Archetype Proof Magnifier (kaca pembesar bukti)",
      "Anti-AI Rules membersihkan bahasa kaku robotik",
    ],
    exampleTopic: "Kenapa Startup Besar Bisa Bangkrut Padahal Punya Jutaan Pengguna?",
  },
  {
    id: "sejarah_biografi",
    category: "narration_faceless",
    categoryLabel: "Narasi & Faceless",
    label: "Sejarah & Biografi Singkat",
    shortLabel: "Sejarah & Biografi",
    description:
      "Kisah peristiwa besar atau tokoh dunia bergaya dokumenter bercerita yang hangat dan mendalam.",
    storyStructure: [
      "Momen Puncak Dramatis",
      "Kilas Balik Awal Perjalanan",
      "Konflik & Perjuangan",
      "Warisan Sejarah",
    ],
    recommendedAspectRatio: "16:9",
    recommendedDurationSeconds: 180,
    recommendedTone: "storytelling",
    voiceEmotions: ["authoritative", "empathetic"],
    recommendedTtsRate: 0.9,
    recommendedGeminiVoice: "Charon",
    recommendedNeuralVoice: "id-ID-ArdiNeural",
    recommendedSubtitleStyle: "lower_third_clean",
    visualFxProfile: {
      handheldStrength: 0.36,
      filmGrainStrength: 0.42,
      chromaticImpact: false,
      bgmVolume: 0.32,
      sfxVolume: 0.48,
      jCutOverlapMs: 150,
    },
    languageStyle:
      "Puitis namun tetap lugas dan jelas, bergaya narator dokumenter sejarah yang berwibawa.",
    visualSignature:
      "Nuansa hangat klasik, film grain 35mm, slow pan sinematik, chapter bumper tiap era.",
    bgmDescription: "Orkestra sinematik emosional lembut",
    sfxDescription: "Sub drop pergantian era, camera shutter arsip",
    bgmPreset: "epic_orchestral",
    colorGrade: "golden_cinema",
    defaultSfx: "sub_drop",
    preferredLayout: "chapter_bumper",
    puppetPreset: "none",
    gradientPresetId: "golden-archive",
    thumbnailArchetype: "depth_text_behind",
    animatorDefaults: {
      cameraMotion: "pan-left",
      textAnimation: "fade-scale",
      transitionOut: "crossfade",
      motionOverlay: "floating-particles",
    },
    zeroCostWorkflow: [
      "Chapter Bumper pembuka era + 35mm Film Grain",
      "Tempo suara 0.9x berwibawa (Edge Neural / Gemini Free)",
      "Auto-Chapter Timestamp YouTube",
    ],
    exampleTopic: "Kisah Penemuan Mesin Cetak yang Mengubah Peradaban Dunia",
  },
  {
    id: "fakta_sains",
    category: "narration_faceless",
    categoryLabel: "Narasi & Faceless",
    label: "Fakta Unik & Sains Populer",
    shortLabel: "Fakta & Sains",
    description:
      "Konten singkat 'Tahukah kamu?' yang memicu rasa takjub dan penasaran dalam 30–60 detik.",
    storyStructure: [
      "Pertanyaan / Fakta Mustahil",
      "Penjelasan Ilmiah Ringkas",
      "Analogi Visual Menakjubkan",
      "Fakta Penutup yang Bikin Mikir",
    ],
    recommendedAspectRatio: "9:16",
    recommendedDurationSeconds: 45,
    recommendedTone: "edukatif",
    voiceEmotions: ["curious", "enthusiastic"],
    recommendedTtsRate: 1.05,
    recommendedGeminiVoice: "Puck",
    recommendedNeuralVoice: "id-ID-ArdiNeural",
    recommendedSubtitleStyle: "kinetic_glow",
    visualFxProfile: {
      handheldStrength: 0.54,
      filmGrainStrength: 0.25,
      chromaticImpact: true,
      bgmVolume: 0.30,
      sfxVolume: 0.55,
      jCutOverlapMs: 200,
    },
    languageStyle:
      "Penuh rasa ingin tahu, mengajak penonton berpikir ('Pernah nggak sih kamu mikir...').",
    visualSignature:
      "Kontras warna tajam, efek Typewriter & Tech Grid futuristik, pemotongan visual ritmis.",
    bgmDescription: "Tech electronic ringan / curious pulse",
    sfxDescription: "Soft pop fakta, whoosh futuristik",
    bgmPreset: "tech_pulse",
    colorGrade: "cyber_neon",
    defaultSfx: "soft_pop",
    preferredLayout: "fullscreen",
    puppetPreset: "none",
    gradientPresetId: "cyber-ocean",
    thumbnailArchetype: "depth_text_behind",
    animatorDefaults: {
      cameraMotion: "ken-burns-in",
      textAnimation: "typewriter",
      transitionOut: "zoom-blur",
      motionOverlay: "tech-grid",
    },
    zeroCostWorkflow: [
      "Ilustrasi Sains/Otak/Roket Kanvas Progresif Rp 0",
      "Keyword Highlight Subtitle + SFX Web Audio",
      "Render Shorts 9:16 siap upload tanpa watermark",
    ],
    exampleTopic: "Kenapa Langit Berwarna Biru Padahal Cahaya Matahari Putih?",
  },
  {
    id: "motivasi_filosofi",
    category: "narration_faceless",
    categoryLabel: "Narasi & Faceless",
    label: "Motivasi, Filosofi & Self-Improvement",
    shortLabel: "Motivasi & Filosofi",
    description:
      "Pesan mendalam tentang disiplin, ketenangan hidup, dan mentalitas dengan atmosfer sinematik.",
    storyStructure: [
      "Realita Pahit / Tamparan Halus",
      "Empati & Refleksi Diri",
      "Pergeseran Sudut Pandang",
      "Kalimat Penutup yang Mengena",
    ],
    recommendedAspectRatio: "9:16",
    recommendedDurationSeconds: 45,
    recommendedTone: "storytelling",
    voiceEmotions: ["empathetic", "authoritative"],
    recommendedTtsRate: 0.9,
    recommendedGeminiVoice: "Aoede",
    recommendedNeuralVoice: "id-ID-GadisNeural",
    recommendedSubtitleStyle: "kinetic_marker",
    visualFxProfile: {
      handheldStrength: 0.38,
      filmGrainStrength: 0.40,
      chromaticImpact: false,
      bgmVolume: 0.34,
      sfxVolume: 0.42,
      jCutOverlapMs: 140,
    },
    languageStyle:
      "Kalimat pendek, padat, retoris, penuh jeda bernapas dan penekanan emosi yang tulus.",
    visualSignature:
      "Nuansa gelap moody kontras tinggi, Slow Zoom Out, subtitle minimalis halus di tengah.",
    bgmDescription: "Piano emosional berkembang jadi orkestra epik",
    sfxDescription: "Minim SFX — cukup sub drop halus di titik balik cerita",
    bgmPreset: "epic_orchestral",
    colorGrade: "golden_cinema",
    defaultSfx: "sub_drop",
    preferredLayout: "notes_callout",
    puppetPreset: "none",
    gradientPresetId: "golden-archive",
    thumbnailArchetype: "depth_text_behind",
    animatorDefaults: {
      cameraMotion: "ken-burns-out",
      textAnimation: "fade-scale",
      transitionOut: "crossfade",
      motionOverlay: "spotlight-glow",
    },
    zeroCostWorkflow: [
      "Studio Mic EQ Warmth + Room Tone + J-Cut Voice",
      "Cinematic Subtitle + Vignette & Film Grain 35mm",
      "100% gratis tanpa langganan bulanan",
    ],
    exampleTopic: "Berhenti Menunggu Motivasi Datang, Bangun Sistem Kecil Hari Ini",
  },
  {
    id: "berita_tech",
    category: "trend_commercial",
    categoryLabel: "Tren, Hiburan & Komersial",
    label: "Berita Singkat & Tech Update",
    shortLabel: "Berita & Tech",
    description:
      "Rangkuman perkembangan AI, gadget, atau berita viral terbaru dalam 45–60 detik bergaya siaran modern.",
    storyStructure: [
      "Headline Utama",
      "Apa yang Sebenarnya Terjadi",
      "Dampaknya untuk Penonton",
      "Pertanyaan Diskusi Komentar",
    ],
    recommendedAspectRatio: "9:16",
    recommendedDurationSeconds: 60,
    recommendedTone: "profesional",
    voiceEmotions: ["authoritative", "curious"],
    recommendedTtsRate: 1.05,
    recommendedGeminiVoice: "Kore",
    recommendedNeuralVoice: "id-ID-GadisNeural",
    recommendedSubtitleStyle: "kinetic_glow",
    visualFxProfile: {
      handheldStrength: 0.48,
      filmGrainStrength: 0.20,
      chromaticImpact: true,
      bgmVolume: 0.28,
      sfxVolume: 0.56,
      jCutOverlapMs: 200,
    },
    languageStyle:
      "Lugas, objektif, aktual, ritmis seperti pembawa berita teknologi modern.",
    visualSignature:
      "Biru gelap tegas, Tech Grid & Typewriter, kartu sorotan headline & dampak.",
    bgmDescription: "Tech pulse berita modern berirama konsisten",
    sfxDescription: "News sting pembuka, whoosh tajam ganti berita",
    bgmPreset: "tech_pulse",
    colorGrade: "cyber_neon",
    defaultSfx: "news_sting",
    preferredLayout: "infographic_slide",
    puppetPreset: "none",
    gradientPresetId: "cyber-ocean",
    thumbnailArchetype: "proof_magnifier",
    animatorDefaults: {
      cameraMotion: "pan-left",
      textAnimation: "typewriter",
      transitionOut: "slide-left",
      motionOverlay: "tech-grid",
    },
    zeroCostWorkflow: [
      "Format berita terstruktur + Viral Publishing Kit otomatis",
      "Tech Grid + Typewriter + Auto-Ducking BGM",
      "Siap produksi harian Rp 0",
    ],
    exampleTopic: "Update AI Terbaru Minggu Ini yang Mengubah Cara Kerja Kreator",
  },
  {
    id: "review_komparasi",
    category: "trend_commercial",
    categoryLabel: "Tren, Hiburan & Komersial",
    label: "Review & Komparasi Produk",
    shortLabel: "Review & VS",
    description:
      "Membandingkan dua opsi (A vs B) atau mengulas kelebihan & kekurangan produk/aplikasi secara jujur.",
    storyStructure: [
      "Dilema Pembeli",
      "Kelebihan Utama",
      "Kekurangan & Perbandingan A vs B",
      "Vonis & Rekomendasi Sesuai Kebutuhan",
    ],
    recommendedAspectRatio: "16:9",
    recommendedDurationSeconds: 60,
    recommendedTone: "santai",
    voiceEmotions: ["conversational", "authoritative"],
    recommendedTtsRate: 1.0,
    recommendedGeminiVoice: "Kore",
    recommendedNeuralVoice: "id-ID-GadisNeural",
    recommendedSubtitleStyle: "kinetic_marker",
    visualFxProfile: {
      handheldStrength: 0.42,
      filmGrainStrength: 0.20,
      chromaticImpact: false,
      bgmVolume: 0.24,
      sfxVolume: 0.52,
      jCutOverlapMs: 170,
    },
    languageStyle:
      "Jujur, seimbang, praktis, membantu penonton mengambil keputusan sesuai budget.",
    visualSignature:
      "Perbandingan terstruktur, ikon poin pro/kontra, Pop Bounce & Thumbnail Split VS.",
    bgmDescription: "Chill tech / lo-fi ringan",
    sfxDescription: "Soft pop kelebihan, whoosh pindah sisi A vs B",
    bgmPreset: "lofi_vinyl",
    colorGrade: "editorial_clean",
    defaultSfx: "soft_pop",
    preferredLayout: "infographic_slide",
    puppetPreset: "creator_hoodie",
    gradientPresetId: "aurora-emerald",
    thumbnailArchetype: "split_vs",
    animatorDefaults: {
      cameraMotion: "pan-right",
      textAnimation: "pop-bounce",
      transitionOut: "slide-left",
      motionOverlay: "audio-wave",
    },
    zeroCostWorkflow: [
      "Thumbnail Archetype Split VS (A lawan B) siap klik",
      "Infografis Pro & Kontra sinkron narasi",
      "Teleprompter / Edge Neural untuk gaya review natural",
    ],
    exampleTopic: "Laptop Tipis vs Tablet untuk Kerja dan Editing Video Pemula",
  },
  {
    id: "iklan_ugc",
    category: "trend_commercial",
    categoryLabel: "Tren, Hiburan & Komersial",
    label: "Iklan Pendek / Micro-Commercial (UGC Style)",
    shortLabel: "Iklan UGC",
    description:
      "Video promosi 15–45 detik bergaya rekomendasi teman yang organik dengan alur Hook-Agitasi-Solusi-CTA.",
    storyStructure: [
      "Hook Masalah (3 Detik Pertama)",
      "Agitasi Singkat",
      "Solusi & Bukti Manfaat",
      "CTA Jelas & Ajakan Cepat",
    ],
    recommendedAspectRatio: "9:16",
    recommendedDurationSeconds: 30,
    recommendedTone: "energik",
    voiceEmotions: ["empathetic", "enthusiastic"],
    recommendedTtsRate: 1.1,
    recommendedGeminiVoice: "Aoede",
    recommendedNeuralVoice: "id-ID-GadisNeural",
    recommendedSubtitleStyle: "kinetic_glow",
    visualFxProfile: {
      handheldStrength: 0.60,
      filmGrainStrength: 0.20,
      chromaticImpact: true,
      bgmVolume: 0.32,
      sfxVolume: 0.60,
      jCutOverlapMs: 210,
    },
    languageStyle:
      "Persuasif namun terasa seperti rekomendasi teman akrab, hindari bahasa sales kaku.",
    visualSignature:
      "Cerah, dinamis, pergantian cepat, subtitle besar highlight manfaat & badge CTA jelas.",
    bgmDescription: "Playful commercial upbeat enerjik",
    sfxDescription: "Sparkle chime fitur unggulan, whoosh cepat di CTA",
    bgmPreset: "playful_acoustic",
    colorGrade: "vibrant_pop",
    defaultSfx: "sparkle_chime",
    preferredLayout: "fullscreen",
    puppetPreset: "creator_hoodie",
    gradientPresetId: "studio-coral",
    thumbnailArchetype: "editorial_cutout",
    animatorDefaults: {
      cameraMotion: "pulse",
      textAnimation: "pop-bounce",
      transitionOut: "flash-cut",
      motionOverlay: "spotlight-glow",
    },
    zeroCostWorkflow: [
      "Struktur UGC Hook-Agitasi-Solusi-CTA terverifikasi",
      "Subtitle Kinetic highlight kata manfaat + Auto-Render WebM",
      "Biaya produksi Rp 0 langsung dari browser",
    ],
    exampleTopic: "Cara Praktis Catat Keuangan Harian Anti Ribet Cuma 1 Menit",
  },
  {
    id: "paper_cutout_explainer",
    category: "education_info",
    categoryLabel: "2. Edukasi & Informasi",
    label: "Paper-Cutout Motion Explainer (Gaya Gegara)",
    shortLabel: "Paper-Cutout",
    description:
      "Diorama kertas berlapis ala Gegara: pita judul ribbon, karakter flat berjalan, diagram perbandingan penelitian, polaroid selotip, sobekan kertas & CTA poling 2 kubu.",
    storyStructure: [
      "Hook Relatable Keseharian",
      "Biang Kerok / Konsep Inti",
      "Analogi Ganti Bab",
      "Bukti Penelitian / Perbandingan",
      "Syarat Pemicu / Rumus Visual",
      "Solusi Praktis 1 Kalimat",
      "CTA Poling 2 Kubu Komentar",
    ],
    recommendedAspectRatio: "9:16",
    recommendedDurationSeconds: 60,
    recommendedTone: "santai",
    voiceEmotions: ["curious", "conversational", "empathetic"],
    recommendedTtsRate: 0.96,
    recommendedGeminiVoice: "Charon",
    recommendedNeuralVoice: "id-ID-ArdiNeural",
    recommendedSubtitleStyle: "lower_third_clean",
    visualFxProfile: {
      handheldStrength: 0.25,
      filmGrainStrength: 0.34,
      chromaticImpact: false,
      bgmVolume: 0.24,
      sfxVolume: 0.56,
      jCutOverlapMs: 140,
    },
    languageStyle:
      "Bahasa obrolan cerdas dan tenang ala kanal Gegara: buka dengan pertanyaan keseharian ('Kenapa begitu ... kita langsung lupa?'), ungkap 'biang keroknya', jelaskan analogi sederhana + bukti studi, lalu tutup dengan CTA poling 2 kubu ('Kamu tim A atau tim B? Tulis di komentar'). Tanpa bahasa kaku/robot.",
    visualSignature:
      "Diorama kertas berlapis latar navy gelap (#1E1A3E), pita judul ribbon krem, karakter flat 2D berjalan + sticky note, transisi sobekan kertas, diagram denah perbandingan, kartu polaroid berselotip, dan CTA poling 2 kartu.",
    bgmDescription: "Lo-Fi vinyl hangat minimalis & tenang",
    sfxDescription: "Sobekan kertas antar babak, lonceng halus, pop sticky note",
    bgmPreset: "lofi_vinyl",
    colorGrade: "editorial_clean",
    defaultSfx: "paper_tear",
    preferredLayout: "fullscreen",
    puppetPreset: "none",
    gradientPresetId: "studio-violet",
    thumbnailArchetype: "editorial_cutout",
    animatorDefaults: {
      cameraMotion: "ken-burns-in",
      textAnimation: "slide-up",
      transitionOut: "slide-left",
      motionOverlay: "none",
    },
    zeroCostWorkflow: [
      "Paper-Cutout Procedural Diorama Engine 60fps Rp 0 di browser",
      "Transisi sobekan kertas + SFX Paper Tear Web Audio prosedural",
      "Voiceover tenang conversational + CTA Poling 2 Kubu otomatis",
    ],
    exampleTopic: "Kenapa Begitu Masuk Kamar Kita Langsung Lupa Mau Ngapain",
  },
  {
    id: "stickman_lowpoly_story",
    category: "animated_storytelling",
    categoryLabel: "1. Cerita Animasi & Kartun",
    label: "Stickman 2D + 3D Low-Poly (Sejarah & Fakta)",
    shortLabel: "Stickman 3D",
    description:
      "Karakter 2D Stickman ekspresif di atas panggung diorama 3D Low-Poly (warung, desa, laut, ladang) dengan alur plot-twist sejarah/fakta & subtitle 1-kata pop tebal.",
    storyStructure: [
      "Hook Klaim Kontras",
      "Fakta Mengejutkan / Plot Twist",
      "Asal-Usul & Perjalanan Sejarah",
      "Pertanyaan Balik Penonton",
      "Pengungkapan Rahasia Lama",
      "Pertarungan / Transformasi",
      "Fakta Masa Kini & Punchline Penutup",
    ],
    recommendedAspectRatio: "9:16",
    recommendedDurationSeconds: 60,
    recommendedTone: "storytelling",
    voiceEmotions: ["enthusiastic", "curious", "conversational"],
    recommendedTtsRate: 1.03,
    recommendedGeminiVoice: "Puck",
    recommendedNeuralVoice: "id-ID-ArdiNeural",
    recommendedSubtitleStyle: "word_pop_outline",
    preferredAiImageStyle: "stickman_comic",
    visualFxProfile: {
      handheldStrength: 0.42,
      filmGrainStrength: 0.18,
      chromaticImpact: true,
      bgmVolume: 0.28,
      sfxVolume: 0.62,
      jCutOverlapMs: 170,
    },
    languageStyle:
      "Bahasa cerita lisan Indonesia yang renyah, akrab, dan penuh rasa penasaran: mulai dengan kebiasaan sehari-hari lalu balikkan faktanya ('Serius, ... bukan asli sini!'), pakai kata lisan alami ('nemu', 'nampol', 'makanya', 'terus sebelum itu gimana?'), dan akhiri dengan kalimat pemungkas berkesan ('Dan itu, bukan cerita biasa.').",
    visualSignature:
      "Panggung diorama 3D Low-Poly berwarna hangat (interior warung, pasar desa bambu, samudra kapal layar, ladang) + karakter 2D Stickman ekspresif berkepala bulat lip-sync dengan properti & sparkle + subtitle 1-kata pop bold outline.",
    bgmDescription: "Akustik storytelling hangat & ceria dengan ritme petualangan",
    sfxDescription: "Pop ekspresi karakter, sparkle fakta unik, whoosh pindah era",
    bgmPreset: "playful_acoustic",
    colorGrade: "vibrant_pop",
    defaultSfx: "soft_pop",
    preferredLayout: "fullscreen",
    puppetPreset: "none",
    gradientPresetId: "studio-amber",
    thumbnailArchetype: "depth_text_behind",
    animatorDefaults: {
      cameraMotion: "ken-burns-in",
      textAnimation: "pop-bounce",
      transitionOut: "zoom-blur",
      motionOverlay: "none",
    },
    zeroCostWorkflow: [
      "Low-Poly 3D Diorama + 2D Expressive Stickman Puppet Engine Rp 0",
      "Subtitle 1-Kata Pop Bold Outline sinkron suku kata suara",
      "Naskah plot-twist sejarah/fakta + intonasi storytelling natural",
    ],
    exampleTopic: "Asal Usul Sambal Nusantara Ternyata Cabai Bukan Asli Indonesia",
  },
] as const;

const PRESET_MAP = new Map<ContentPresetId, ContentPresetDefinition>(
  CONTENT_PRESETS.map((preset) => [preset.id, preset]),
);

export function isValidContentPresetId(value: unknown): value is ContentPresetId {
  return typeof value === "string" && PRESET_MAP.has(value as ContentPresetId);
}

export function getContentPresetById(
  id?: ContentPresetId | string | null,
): ContentPresetDefinition | undefined {
  if (!id || !isValidContentPresetId(id)) {
    return undefined;
  }
  return PRESET_MAP.get(id);
}

export function getPresetsByCategory(
  category: ContentPresetCategoryId,
): readonly ContentPresetDefinition[] {
  return CONTENT_PRESETS.filter((preset) => preset.category === category);
}
