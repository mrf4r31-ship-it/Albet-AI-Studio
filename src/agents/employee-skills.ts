import type { EmployeeRole } from "./agent-types.ts";
import {
  getContentPresetById,
  type ContentPresetId,
} from "./content-presets.ts";

export interface EmployeeZeroCostSkill {
  name: string;
  level: "Master" | "Spesialis" | "Inti";
  zeroCostTool: string;
  impact: string;
}

export interface EmployeeSkillProfile {
  role: EmployeeRole;
  displayName: string;
  codename: string;
  specialtyTitle: string;
  summary: string;
  masteryRating: number;
  qualityBenchmarks: readonly string[];
  avatarPalette: {
    shirt: string;
    hair: string;
    skin: string;
    accent: string;
    accessory:
      | "headset"
      | "glasses"
      | "cap"
      | "tablet"
      | "clipboard"
      | "badge"
      | "spark"
      | "clapper"
      | "brush"
      | "shield";
  };
  coreSkills: readonly EmployeeZeroCostSkill[];
  collaborationPeers: readonly EmployeeRole[];
  handoffPackageLabel: string;
}

export const EMPLOYEE_SKILL_PROFILES: Record<EmployeeRole, EmployeeSkillProfile> =
  {
    manager: {
      role: "manager",
      displayName: "Manager Produksi",
      codename: "Albet Lead",
      specialtyTitle: "Orkestrator Brief & Strategi 13 Genre (Rp 0)",
      summary:
        "Memetakan brief CEO ke preset kategori konten MD, mengatur durasi, rasio layar, dan membagi tugas ke seluruh divisi.",
      masteryRating: 98,
      qualityBenchmarks: [
        "Menjamin 100% keselarasan rasio (9:16/16:9), tempo, & BGM sesuai jeniskonten.md",
        "Mengunci alur dependensi 10 divisi tanpa bottleneck",
      ],
      avatarPalette: {
        shirt: "#6366f1",
        hair: "#1e1b4b",
        skin: "#f4c7a1",
        accent: "#a78bfa",
        accessory: "clipboard",
      },
      coreSkills: [
        {
          name: "Pemetaan 13 Blueprint Genre",
          level: "Master",
          zeroCostTool: "Content Preset Engine Lokal",
          impact: "Otomatis menyelaraskan durasi, rasio, tone, dan ritme produksi.",
        },
        {
          name: "Orkestrasi Dependensi DAG",
          level: "Master",
          zeroCostTool: "TaskOrchestrator Deterministik",
          impact: "Menjaga alur kerja berurutan tanpa tabrakan antar divisi.",
        },
        {
          name: "Kontrol Anggaran Rp 0",
          level: "Inti",
          zeroCostTool: "Zero-Cost Stack Router",
          impact: "Memastikan seluruh produksi berjalan tanpa biaya API berbayar.",
        },
      ],
      collaborationPeers: ["researcher", "scriptwriter", "quality_control"],
      handoffPackageLabel: "Brief & Peta Produksi",
    },
    researcher: {
      role: "researcher",
      displayName: "Peneliti",
      codename: "Raka Data",
      specialtyTitle: "Riset Sudut Pandang, Hook & Struktur Fakta",
      summary:
        "Menyusun struktur alur khas genre (Dongeng, Bedah Kasus, Sains, Tech Update), angle hook kuat, dan kata kunci B-Roll gratis.",
      masteryRating: 95,
      qualityBenchmarks: [
        "Hook 3 detik pertama berbasis angka/misteri/konflik sesuai kategori",
        "Pemetaan kata kunci footage HD gratis (Pixabay/Pexels) bebas watermark",
      ],
      avatarPalette: {
        shirt: "#0284c7",
        hair: "#0f172a",
        skin: "#f1c29b",
        accent: "#38bdf8",
        accessory: "glasses",
      },
      coreSkills: [
        {
          name: "Riset Angle & Hook Retensi 3 Detik",
          level: "Master",
          zeroCostTool: "Formula 13 Genre MD + Gemini Free",
          impact: "Menemukan sudut pandang yang memancing rasa penasaran instan.",
        },
        {
          name: "Pemetaan Kata Kunci B-Roll Gratis",
          level: "Spesialis",
          zeroCostTool: "Pixabay & Pexels Free Query Builder",
          impact: "Menghasilkan kata kunci pencarian visual HD bebas hak cipta.",
        },
        {
          name: "Struktur Bab & Auto-Timestamp",
          level: "Inti",
          zeroCostTool: "Chapter Blueprint Deterministik",
          impact: "Menyusun kerangka poin jelas untuk video pendek & YouTube 3–5 menit.",
        },
      ],
      collaborationPeers: ["manager", "scriptwriter", "creative_director"],
      handoffPackageLabel: "Catatan Riset & Angle",
    },
    scriptwriter: {
      role: "scriptwriter",
      displayName: "Penulis Naskah",
      codename: "Sinta Skrip",
      specialtyTitle: "Naskah Anti-AI, Dialog & Emosi Suara per Genre",
      summary:
        "Menulis 3 alternatif hook + naskah scene bernapas alami, menyaring klise AI Indonesia, dan menandai emosi suara tiap adegan.",
      masteryRating: 97,
      qualityBenchmarks: [
        "Dialog hangat Dongeng, punchline Komedi, jeda dramatis (...) Horor, & langkah Tutorial",
        "0% frasa klise robotik AI + auto-ekstrak poin slide infografis",
      ],
      avatarPalette: {
        shirt: "#7c3aed",
        hair: "#312e81",
        skin: "#f6cfb0",
        accent: "#c084fc",
        accessory: "badge",
      },
      coreSkills: [
        {
          name: "Penulisan 13 Gaya Bahasa Genre",
          level: "Master",
          zeroCostTool: "Gemini Free Tier + Engine Offline Rp 0",
          impact: "Dari dongeng hangat, komedi punchline, hingga horor penuh jeda.",
        },
        {
          name: "Anti-AI Rules & Polish Lisan",
          level: "Master",
          zeroCostTool: "Anti-AI Filter Deterministik",
          impact: "Menghapus frasa robotik ('di era digital...') agar terdengar manusiawi.",
        },
        {
          name: "Poin Infografis & Tag Emosi Suara",
          level: "Spesialis",
          zeroCostTool: "Voice Emotion & Slide Extractor",
          impact: "Menyinkronkan teks layar, poin slide, dan intonasi voiceover.",
        },
      ],
      collaborationPeers: ["researcher", "creative_director", "animator", "voice_artist"],
      handoffPackageLabel: "Draft Naskah & Hook",
    },
    creative_director: {
      role: "creative_director",
      displayName: "Creative Director",
      codename: "Dira Konsep",
      specialtyTitle: "Arahan Gaya Visual, Layout & Human-Feel",
      summary:
        "Menjaga kesatuan rasa antar scene: memilih layout (Standard, Infographic Slide, Chapter Bumper, Notes Callout) dan Human-Feel Meter.",
      masteryRating: 96,
      qualityBenchmarks: [
        "Pemilihan 4 layout editorial & Color Grade (Kodak Warm, Cyber Neon, Doc Matte)",
        "Skor Human-Feel tinggi dengan grain 35mm & handheld drift organik",
      ],
      avatarPalette: {
        shirt: "#db2777",
        hair: "#4c0519",
        skin: "#f5c8a6",
        accent: "#f472b6",
        accessory: "spark",
      },
      coreSkills: [
        {
          name: "Kurasi 4 Layout Editorial Dinamis",
          level: "Master",
          zeroCostTool: "Scene Layout Resolver",
          impact: "Menghindari visual monoton dengan variasi slide, callout & bumper.",
        },
        {
          name: "Audit Human-Feel & Anti-Template",
          level: "Spesialis",
          zeroCostTool: "Human-Feel Meter Deterministik",
          impact: "Menjaga skor organik tinggi (grain 35mm, handheld drift, bebas klise).",
        },
        {
          name: "Arah Karakter 2D Puppet",
          level: "Inti",
          zeroCostTool: "Procedural Puppet Presets",
          impact: "Memilih persona host 2D yang sesuai genre (Komedi, Explainer, Dongeng).",
        },
      ],
      collaborationPeers: ["scriptwriter", "visual_designer", "thumbnail_designer"],
      handoffPackageLabel: "Panduan Gaya & Moodboard",
    },
    visual_designer: {
      role: "visual_designer",
      displayName: "Desainer Visual",
      codename: "Vino Grafis",
      specialtyTitle: "Ilustrasi Vektor 12 Tema Genre & B-Roll HD",
      summary:
        "Meracik 12 tema ilustrasi vektor animasi kontekstual (termasuk Dongeng, Horor, Komparasi A vs B, Berita Live) + B-Roll gratis.",
      masteryRating: 96,
      qualityBenchmarks: [
        "12 tema ilustrasi progresif sinkron narasi langsung di Canvas Rp 0",
        "Color grading & tekstur organik tanpa aset berbayar",
      ],
      avatarPalette: {
        shirt: "#059669",
        hair: "#064e3b",
        skin: "#eec19a",
        accent: "#34d399",
        accessory: "tablet",
      },
      coreSkills: [
        {
          name: "Ilustrasi Vektor Progresif 8 Tema",
          level: "Master",
          zeroCostTool: "HTML5 Canvas Editorial Engine (Rp 0)",
          impact: "Visual bergerak bertahap mengikuti narasi tanpa aset berbayar.",
        },
        {
          name: "Integrasi B-Roll HD Gratis",
          level: "Spesialis",
          zeroCostTool: "Pixabay/Pexels Free API + Upload Lokal",
          impact: "Mengisi footage HD nyata sesuai konteks tiap scene.",
        },
        {
          name: "Color Grading & 35mm Film FX",
          level: "Inti",
          zeroCostTool: "Organic FX Canvas Renderer",
          impact: "Memberi tekstur grain, vignette horor/dokumenter, dan kontras tajam.",
        },
      ],
      collaborationPeers: ["creative_director", "animator", "thumbnail_designer"],
      handoffPackageLabel: "Paket Visual & Palet Scene",
    },
    animator: {
      role: "animator",
      displayName: "Animator AI",
      codename: "Nino Motion",
      specialtyTitle: "Motion Graphics, Kamera, Transisi & 2D Lip-Sync",
      summary:
        "Mengatur gerak kamera (Ken Burns, Pan, Pulse), animasi teks, overlay motion, dan sinkronisasi bibir 2D Puppet dengan amplitudo suara.",
      masteryRating: 98,
      qualityBenchmarks: [
        "Koreografi kamera/transisi eksak sesuai Tabel Pemetaan Cepat jeniskonten.md",
        "Lip-sync 2D Puppet 4-fase mengikuti RMS audio + Kinetic Subtitle presisi",
      ],
      avatarPalette: {
        shirt: "#0891b2",
        hair: "#164e63",
        skin: "#f3c7a2",
        accent: "#22d3ee",
        accessory: "cap",
      },
      coreSkills: [
        {
          name: "Koreografi Kamera & Transisi per Genre",
          level: "Master",
          zeroCostTool: "Animator Worker (Gemini Free / Deterministik)",
          impact: "Slow zoom untuk horor/dongeng, flash-cut & pulse untuk komedi/UGC.",
        },
        {
          name: "2D Puppet Lip-Sync RMS Real-Time",
          level: "Master",
          zeroCostTool: "Web Audio Envelope + Canvas Puppet",
          impact: "Gerak mulut, kedip mata & ekspresi karakter sinkron dengan audio asli.",
        },
        {
          name: "Kinetic Subtitle Word-by-Word",
          level: "Spesialis",
          zeroCostTool: "Spring Overshoot Text Renderer",
          impact: "Sorotan kata demi kata presisi mengikuti durasi audio scene.",
        },
      ],
      collaborationPeers: ["scriptwriter", "visual_designer", "video_editor"],
      handoffPackageLabel: "Paket Motion & Keyframe",
    },
    voice_artist: {
      role: "voice_artist",
      displayName: "Pengisi Suara",
      codename: "Ayu Vokal",
      specialtyTitle: "Voiceover Multi-Emosi, 6 BGM & 9 Foley SFX Rp 0",
      summary:
        "Menghasilkan suara konsisten bebas potong via Edge Neural/Gemini/Teleprompter, Studio Mic EQ, 9 Foley SFX (Sparkle, Heartbeat, News Sting), & 6 BGM Auto-Ducking.",
      masteryRating: 98,
      qualityBenchmarks: [
        "6 BGM Prosedural (Playful, Orkestra Epik, Lo-Fi, Tech, Ambient, Tense) + Auto-Ducking",
        "9 Foley SFX kontekstual + 1 suara konsisten tanpa pernah terpotong",
      ],
      avatarPalette: {
        shirt: "#d97706",
        hair: "#451a03",
        skin: "#f5caa6",
        accent: "#fbbf24",
        accessory: "headset",
      },
      coreSkills: [
        {
          name: "Voiceover Konsisten Rp 0",
          level: "Master",
          zeroCostTool: "Edge Neural TTS / Gemini Free / Teleprompter",
          impact: "1 suara seragam per video + durasi scene auto-sinkron bebas potong.",
        },
        {
          name: "Mastering Studio Mic EQ & J-Cut",
          level: "Master",
          zeroCostTool: "Web Audio API Chain (HPF + Presence + Compressor)",
          impact: "Suara terdengar renyah hangat setara mikrofon kondensor studio.",
        },
        {
          name: "Procedural BGM & 6 Foley SFX",
          level: "Spesialis",
          zeroCostTool: "Cinematic Web Audio Synth Engine",
          impact: "Auto-ducking musik saat narator bicara + SFX transisi kontekstual.",
        },
      ],
      collaborationPeers: ["scriptwriter", "video_editor", "animator"],
      handoffPackageLabel: "Master Audio & Foley SFX",
    },
    video_editor: {
      role: "video_editor",
      displayName: "Editor Video",
      codename: "Bima Cut",
      specialtyTitle: "Perakitan Timeline Audio-Locked & Ekspor WebM",
      summary:
        "Merakit seluruh scene dengan Audio-Driven Clock Lock, menyinkronkan ilustrasi/poin/subtitle, dan merender .webm langsung di browser.",
      masteryRating: 97,
      qualityBenchmarks: [
        "Audio-Driven Clock Lock + End-of-Speech Gate (0% kalimat terpotong)",
        "Ekspor 1-klik Video Otomatis (.webm) 9:16 & 16:9 tanpa watermark",
      ],
      avatarPalette: {
        shirt: "#2563eb",
        hair: "#172554",
        skin: "#efc199",
        accent: "#60a5fa",
        accessory: "clapper",
      },
      coreSkills: [
        {
          name: "Audio-Driven Timeline & End-of-Speech Gate",
          level: "Master",
          zeroCostTool: "Audio Duration & Sync Engine",
          impact: "Kalimat narasi tidak pernah terpotong & tanpa jeda mati berlebih.",
        },
        {
          name: "Ekspor Video .webm Lokal Tanpa Watermark",
          level: "Master",
          zeroCostTool: "HTML5 Canvas + MediaRecorder + Web Audio",
          impact: "Render video 9:16 & 16:9 berkualitas tinggi 100% Rp 0 di browser.",
        },
        {
          name: "Pipeline 1-Klik Produksi Otomatis",
          level: "Spesialis",
          zeroCostTool: "Auto-Produce Video Pipeline",
          impact: "Menggabungkan Poles Anti-AI, B-Roll, Voiceover, dan Render 1 klik.",
        },
      ],
      collaborationPeers: ["animator", "voice_artist", "quality_control"],
      handoffPackageLabel: "Master Timeline & Video .webm",
    },
    thumbnail_designer: {
      role: "thumbnail_designer",
      displayName: "Desainer Thumbnail",
      codename: "Tia Klik",
      specialtyTitle: "Reference Thumbnail Cloner & Anti-AI High-CTR Lab",
      summary:
        "Mengkloning palet warna, mood, & arketipe thumbnail sesuai gambar/video referensi menjadi 3 variasi A/B ber-CTR tinggi & lulus Safe-Zone mobile.",
      masteryRating: 97,
      qualityBenchmarks: [
        "Ekstraksi palet warna & arketipe langsung dari gambar thumbnail referensi maupun DNA video referensi",
        "Lulus uji keterbacaan mobile 160x90 px & aman zona timestamp YouTube",
      ],
      avatarPalette: {
        shirt: "#ea580c",
        hair: "#431407",
        skin: "#f4c7a0",
        accent: "#fb923c",
        accessory: "brush",
      },
      coreSkills: [
        {
          name: "Reference Thumbnail Style Cloner",
          level: "Master",
          zeroCostTool: "Canvas Palette Analyzer + Gemini Visual Cloner",
          impact: "Meniru atmosfer warna, kontras & arketipe thumbnail referensi tanpa teks kaku AI.",
        },
        {
          name: "4 Arketipe Thumbnail Anti-AI & 3 Variasi A/B",
          level: "Master",
          zeroCostTool: "Modular Canvas Thumbnail Engine (Rp 0)",
          impact: "Garis sobekan kertas, panah bezier organik & aman zona timestamp YouTube.",
        },
        {
          name: "Ekspor Ringan < 2 MB (.JPG / .PNG)",
          level: "Inti",
          zeroCostTool: "Canvas Binary Exporter Lokal",
          impact: "Siap unggah langsung ke YouTube, Shorts, Reels, dan TikTok.",
        },
      ],
      collaborationPeers: ["creative_director", "visual_designer", "social_publisher"],
      handoffPackageLabel: "3 Variasi Thumbnail CTR Sesuai Referensi",
    },
    quality_control: {
      role: "quality_control",
      displayName: "Quality Control",
      codename: "Qila Audit",
      specialtyTitle: "Validasi Deterministik, Durasi & Anti-Klise",
      summary:
        "Memeriksa kelengkapan scene, akurasi durasi, kepatuhan persetujuan CEO, skor Human-Feel, dan kesiapan publikasi sebelum dirilis.",
      masteryRating: 99,
      qualityBenchmarks: [
        "Verifikasi 0 scene kosong, durasi total tepat, & konsistensi gender/mesin suara",
        "Validasi kelengkapan Viral Publishing Kit & YouTube Auto-Timestamps",
      ],
      avatarPalette: {
        shirt: "#16a34a",
        hair: "#14532d",
        skin: "#f3c7a2",
        accent: "#4ade80",
        accessory: "shield",
      },
      coreSkills: [
        {
          name: "Audit Kelengkapan & Durasi Deterministik",
          level: "Master",
          zeroCostTool: "QC Worker Rules Engine",
          impact: "Memastikan 0 scene kosong, durasi presisi, dan naskah disetujui CEO.",
        },
        {
          name: "Validasi Konsistensi Suara & Sync",
          level: "Spesialis",
          zeroCostTool: "Voice Engine Consistency Guard",
          impact: "Mencegah suara beda gender/mesin tercampur dalam 1 video.",
        },
        {
          name: "Checklist Viral Publishing Kit",
          level: "Inti",
          zeroCostTool: "YouTube Auto-Timestamp & Metadata Checker",
          impact: "Memastikan judul, caption, hashtag, dan timestamp siap publikasi.",
        },
      ],
      collaborationPeers: ["video_editor", "social_publisher", "manager"],
      handoffPackageLabel: "Sertifikat Lolos QC",
    },
    social_publisher: {
      role: "social_publisher",
      displayName: "Social Publisher",
      codename: "Sora Reach",
      specialtyTitle: "Auto-Caption AI Multi-Model, SEO Hashtag & Jadwal WIB",
      summary:
        "Meracik judul SEO, caption organik bebas klise AI, hashtag terukur, dan komentar pin otomatis untuk YouTube, TikTok & Instagram Reels langsung dari naskah video.",
      masteryRating: 98,
      qualityBenchmarks: [
        "Sinkronisasi 1-klik metadata & caption anti-AI dari proyek Studio/Editor ke 3 platform",
        "Penjadwalan prime-time WIB + salin cepat judul, caption, hashtag, & pinned comment",
      ],
      avatarPalette: {
        shirt: "#0284c7",
        hair: "#0c4a6e",
        skin: "#f4c8a6",
        accent: "#38bdf8",
        accessory: "spark",
      },
      coreSkills: [
        {
          name: "Auto-Caption & Hook Copywriter (Gemini / Claude / OpenRouter)",
          level: "Master",
          zeroCostTool: "Social Caption AI + Fallback Lokal Rp 0",
          impact: "Menulis caption natural bahasa Indonesia sesuai gaya video tanpa bahasa robot.",
        },
        {
          name: "Riset Hashtag Niche & Judul CTR Multi-Platform",
          level: "Master",
          zeroCostTool: "SEO Metadata Builder YT/TikTok/Reels",
          impact: "Menyesuaikan panjang judul, jumlah hashtag, & CTA tiap algoritma sosmed.",
        },
        {
          name: "Distribusi Terjadwal & Antrean Auto-Publish WIB",
          level: "Spesialis",
          zeroCostTool: "Auto-Publish Hub + Webhook / API",
          impact: "Siap unggah otomatis atau 1-klik salin langsung saat jadwal tayang tiba.",
        },
      ],
      collaborationPeers: ["quality_control", "thumbnail_designer", "scriptwriter"],
      handoffPackageLabel: "Paket Caption, Hashtag & Jadwal Sosmed",
    },
  };

export function getEmployeeSkillProfile(
  role: EmployeeRole,
): EmployeeSkillProfile {
  return EMPLOYEE_SKILL_PROFILES[role];
}

export function getEmployeePresetDirective(
  role: EmployeeRole,
  presetId?: ContentPresetId | null,
): string {
  const preset = getContentPresetById(presetId);
  if (!preset) {
    return EMPLOYEE_SKILL_PROFILES[role].summary;
  }

  switch (role) {
    case "manager":
      return `Mengorkestrasi preset "${preset.label}" (${preset.recommendedAspectRatio}, target ${preset.recommendedDurationSeconds}d, alur: ${preset.storyStructure.join(" → ")}).`;
    case "researcher":
      return `Menyiapkan struktur ${preset.storyStructure.length} babak (${preset.storyStructure.join(" / ")}) & kata kunci B-Roll gratis sesuai genre ${preset.shortLabel}.`;
    case "scriptwriter":
      return `Menulis gaya bahasa "${preset.shortLabel}": ${preset.languageStyle}`;
    case "creative_director":
      return `Menetapkan layout utama "${preset.preferredLayout}", gaya visual: ${preset.visualSignature}`;
    case "visual_designer":
      return `Mengatur palet "${preset.gradientPresetId}", ilustrasi vektor kontekstual, & komposisi: ${preset.visualSignature}`;
    case "animator":
      return `Menerapkan kamera ${preset.animatorDefaults.cameraMotion}, teks ${preset.animatorDefaults.textAnimation}, transisi ${preset.animatorDefaults.transitionOut}, overlay ${preset.animatorDefaults.motionOverlay}.`;
    case "voice_artist":
      return `Mengatur emosi [${preset.voiceEmotions.join(", ")}], tempo ${preset.recommendedTtsRate.toFixed(2)}x, BGM ${preset.bgmDescription}, SFX ${preset.sfxDescription}.`;
    case "video_editor":
      return `Merakit timeline ${preset.recommendedAspectRatio} audio-locked agar voiceover ${preset.recommendedTtsRate.toFixed(2)}x utuh tanpa terpotong + ekspor .webm Rp 0.`;
    case "thumbnail_designer":
      return `Menyiapkan 3 variasi thumbnail arketipe "${preset.thumbnailArchetype}" rasio ${preset.recommendedAspectRatio} yang diselaraskan dengan referensi & uji keterbacaan mobile.`;
    case "quality_control":
      return `Memvalidasi kelengkapan ${preset.storyStructure.length} tahap alur ${preset.shortLabel}, konsistensi suara, dan skor Human-Feel sebelum rilis.`;
    case "social_publisher":
      return `Menyiapkan judul SEO, caption anti-AI, hashtag niche ${preset.shortLabel}, dan jadwal prime-time WIB untuk YouTube, TikTok & Instagram Reels.`;
  }
}

export interface TeamRoleBriefingItem {
  role: EmployeeRole;
  displayName: string;
  directive: string;
  zeroCostTool: string;
}

export function buildTeamBriefingForPreset(
  presetId?: ContentPresetId | null,
): readonly TeamRoleBriefingItem[] {
  const roles = Object.keys(EMPLOYEE_SKILL_PROFILES) as EmployeeRole[];
  return roles.map((role) => {
    const profile = EMPLOYEE_SKILL_PROFILES[role];
    return {
      role,
      displayName: profile.displayName,
      directive: getEmployeePresetDirective(role, presetId),
      zeroCostTool: profile.coreSkills[0]?.zeroCostTool ?? "Modul Lokal Rp 0",
    };
  });
}
