import { detectAiCliches, sanitizeNarration } from "./anti-ai-rules.ts";

export const STUDIO_BACKEND_BASE_URL = "http://localhost:8000";

export type BlueprintFormat = "reels" | "youtube";
export type BlueprintVideoStyle =
  | "motion_graph"
  | "cartoon_2d"
  | "illustration_3d"
  | "hybrid_talking_head"
  | "cinematic_storytelling"
  | "whiteboard_doodle";
export type RenderEngineId = "hyperframes" | "remotion";
export type ProductionMode = "hybrid_personal" | "full_ai";
export type RevisionTarget =
  | "script"
  | "personal_cut"
  | "visual_motion"
  | "audio_sfx";
export type DeliveryChannel = "local_queue" | "webhook_aggregator" | "official_api";
export type SocialPlatformKey = "youtube" | "tiktok" | "instagram_reels";

export interface VideoStyleOption {
  id: BlueprintVideoStyle;
  label: string;
  shortDesc: string;
  defaultEngine: RenderEngineId;
}

export const VIDEO_STYLE_OPTIONS: readonly VideoStyleOption[] = [
  {
    id: "motion_graph",
    label: "Motion Graph & Infografis",
    shortDesc: "Grafik angka, kinetic typography & kartu data presisi",
    defaultEngine: "hyperframes",
  },
  {
    id: "cartoon_2d",
    label: "Animasi Kartun 2D",
    shortDesc: "Karakter 2D ekspresif dengan pacing cepat",
    defaultEngine: "remotion",
  },
  {
    id: "illustration_3d",
    label: "Ilustrasi 3D & Isometric",
    shortDesc: "Diorama 3D/isometrik modern berdimensi",
    defaultEngine: "remotion",
  },
  {
    id: "hybrid_talking_head",
    label: "Hybrid Talking-Head",
    shortDesc: "Footage pribadi auto-cut hening + overlay motion",
    defaultEngine: "remotion",
  },
  {
    id: "cinematic_storytelling",
    label: "Cinematic Storytelling",
    shortDesc: "Penceritaan atmosfer sinematik & transisi dramatis",
    defaultEngine: "hyperframes",
  },
  {
    id: "whiteboard_doodle",
    label: "Whiteboard Doodle",
    shortDesc: "Sketsa papan tulis explainer tajam & mudah dicerna",
    defaultEngine: "hyperframes",
  },
] as const;

export const DEFAULT_RENDER_ENGINE_BY_STYLE: Record<
  BlueprintVideoStyle,
  RenderEngineId
> = {
  motion_graph: "hyperframes",
  whiteboard_doodle: "hyperframes",
  cinematic_storytelling: "hyperframes",
  illustration_3d: "remotion",
  cartoon_2d: "remotion",
  hybrid_talking_head: "remotion",
};

export interface BlueprintSceneItem {
  scene_id: string;
  phase: string;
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

export interface SocialPlatformConfig {
  enabled: boolean;
  visibility: "public" | "unlisted" | "private" | "draft";
  title: string;
  caption: string;
  hashtags: string[];
  status?: "idle" | "queued" | "scheduled" | "uploading" | "published" | "failed";
  external_url?: string | null;
}

export interface PublishScheduleConfig {
  mode: "immediate" | "scheduled";
  scheduled_at_wib: string | null;
  delivery_channel?: DeliveryChannel;
  platforms: Record<SocialPlatformKey, SocialPlatformConfig>;
}

export interface StudioBlueprint {
  studio_name: string;
  project_id: string;
  version: string;
  status:
    | "researching"
    | "scripting"
    | "waiting_script_approval"
    | "producing_audio"
    | "assembling"
    | "qc_review"
    | "waiting_video_approval"
    | "revising"
    | "scheduled_publish"
    | "published";
  created_at?: string;
  updated_at?: string;
  research_notes?: {
    viral_angle?: string;
    hook_formula?: string;
    contrast_metrics?: {
      label: string;
      value: number;
      unit: string;
      context?: string;
    }[];
  };
  config: {
    theme: string;
    format: BlueprintFormat;
    aspect_ratio?: "9:16" | "16:9";
    resolution?: { width: number; height: number; fps: number };
    video_style: BlueprintVideoStyle;
    render_engine: RenderEngineId;
    production_mode: ProductionMode;
    raw_asset_source?: "broll" | "ai_illustration" | "personal";
    auto_pilot?: boolean;
    reference_video_path?: string | null;
    personal_video_path?: string | null;
  };
  style_dna: {
    source: string;
    avg_cut_duration_sec: number;
    typography: { display_font: string; body_font: string; max_words_per_screen: number };
    color_palette: Record<string, string>;
    motion_skills_profile: {
      easing: string;
      stagger_ms: number;
      overshoot_scale: number;
      safe_zone_pct: { top: number; bottom: number; left: number; right: number };
    };
    sfx_mapping: Record<string, string>;
  };
  scenes: BlueprintSceneItem[];
  audio: {
    voice_id: string;
    vo_path: string | null;
    bgm_path: string | null;
    bgm_ducking_db: number;
    target_lufs: number;
    word_timestamps: { word: string; start: number; end: number }[];
  };
  thumbnails?: {
    variant_id: string;
    hook_text: string;
    archetype?: string;
    path: string;
  }[];
  master_video_path?: string | null;
  qc_report: {
    score: number;
    passed: boolean;
    anti_cliche_passed?: boolean;
    safe_zone_passed?: boolean;
    checked_frames: string[];
    issues: string[];
  };
  publish_schedule: PublishScheduleConfig;
  revision_history: {
    version: string;
    target: RevisionTarget;
    note: string;
    timestamp: string;
    affected_roles: string[];
  }[];
}

export interface BackendCapabilities {
  ffmpeg: boolean;
  ffprobe: boolean;
  npx: boolean;
  edge_tts: boolean;
  faster_whisper: boolean;
  scenedetect: boolean;
  fastapi: boolean;
  gemini_configured: boolean;
  youtube_configured: boolean;
  instagram_configured: boolean;
  tiktok_configured: boolean;
  webhook_configured: boolean;
}

export interface BackendEmployeeSkill {
  id: string;
  name: string;
  workstation: string;
  status: string;
  skill_path: string;
  skill_markdown: string;
}

export interface PublishQueueJob {
  job_id: string;
  project_id: string;
  version: string;
  theme: string;
  video_path: string | null;
  mode: "immediate" | "scheduled";
  delivery_channel: DeliveryChannel;
  scheduled_at_wib: string;
  created_at: string;
  status: string;
  platforms: Record<string, SocialPlatformConfig>;
  results?: Record<string, { ok: boolean; message: string; url?: string | null }>;
}

export interface StudioBackendStatus {
  mode: "backend" | "local_demo";
  studio_name: string;
  api_version: string;
  server_time_wib: string;
  capabilities: BackendCapabilities;
  blueprint: StudioBlueprint | null;
  employees: BackendEmployeeSkill[];
  publish_queue: PublishQueueJob[];
  activity_log: {
    id: string;
    timestamp: string;
    role: string;
    type: string;
    message: string;
  }[];
}

export interface StartProjectPayload {
  theme: string;
  format: BlueprintFormat;
  video_style: BlueprintVideoStyle;
  render_engine?: RenderEngineId;
  production_mode: ProductionMode;
  voice_id?: string;
  auto_pilot?: boolean;
  /** Default true saat auto_pilot: simpan hasil & tahan di Pos Review CEO (Gate 2) sebelum Up Otomatis */
  hold_for_review?: boolean;
  /** Default "broll": aset mentahan konten diambil dari B-Roll HD */
  raw_asset_source?: "broll" | "ai_illustration" | "personal";
}

const REVISION_ROLE_MAP: Record<RevisionTarget, string[]> = {
  script: ["viral-researcher", "retention-script", "qc-inspector"],
  personal_cut: ["video-assembler", "qc-inspector"],
  visual_motion: ["visual-director", "video-assembler", "qc-inspector"],
  audio_sfx: ["audio-engineer", "video-assembler", "qc-inspector"],
};

const LOCAL_EMPLOYEES: readonly {
  id: string;
  name: string;
  workstation: string;
  summary: string;
}[] = [
  {
    id: "creative-director",
    name: "AI Creative Director",
    workstation: "Central Pedestal",
    summary: "Mengelola kontrak tunggal blueprint.json, 2-Gate CEO Approval, dan Targeted Revision.",
  },
  {
    id: "viral-researcher",
    name: "Viral Researcher",
    workstation: "Research",
    summary: "Meriset sudut pandang viral spesifik topik + mengekstrak minimal 2 angka kontras.",
  },
  {
    id: "retention-script",
    name: "Retention Scriptwriter",
    workstation: "Scriptwriting",
    summary: "Menulis naskah Hook -> Retention -> Payoff -> CTA bebas klise antitesis AI.",
  },
  {
    id: "style-cloner",
    name: "Reference Style Analyst",
    workstation: "Creative Studio",
    summary: "Membedah video referensi (PySceneDetect) menjadi style_dna.json.",
  },
  {
    id: "visual-director",
    name: "Multi-Style Visual Director",
    workstation: "Visual Design",
    summary: "Menerapkan koreografi motion-skills (stagger 55ms, overshoot) ke HyperFrames / Remotion.",
  },
  {
    id: "thumbnail-maker",
    name: "Thumbnail Designer",
    workstation: "Thumbnail Lab",
    summary: "Merender 3 variasi cover A/B/C kontras tinggi maksimal 4 kata hook.",
  },
  {
    id: "audio-engineer",
    name: "Voice & Sound Engineer",
    workstation: "Audio Studio",
    summary: "Sintesis Edge-TTS + word timestamps + SFX lokal + BGM ducking -18dB & -14 LUFS.",
  },
  {
    id: "video-assembler",
    name: "Auto-Cut & Video Assembler",
    workstation: "Video Editing",
    summary: "Auto-cut hening >0.35d + punch-in zoom 108% dan ekspor master MP4.",
  },
  {
    id: "qc-inspector",
    name: "QC Vision Inspector",
    workstation: "Quality Control",
    summary: "Audit 5 keyframe PNG, safe-zone UI sosmed, dan validasi anti-klise AI.",
  },
  {
    id: "social-publisher",
    name: "Social Publisher",
    workstation: "Social Publisher",
    summary: "Mengelola jadwal WIB, caption ekspresif & auto-publish YouTube, TikTok, IG Reels.",
  },
];

export function formatWibIso(date: Date = new Date()): string {
  const utcMs = date.getTime() + date.getTimezoneOffset() * 60_000;
  const wib = new Date(utcMs + 7 * 3600_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${wib.getFullYear()}-${pad(wib.getMonth() + 1)}-${pad(wib.getDate())}T${pad(
    wib.getHours(),
  )}:${pad(wib.getMinutes())}:${pad(wib.getSeconds())}+07:00`;
}

export function buildPrimeTimeWibIso(hour: number, minute: number): string {
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
  const wib = new Date(utcMs + 7 * 3600_000);
  const target = new Date(wib);
  target.setHours(hour, minute, 0, 0);
  if (target.getTime() <= wib.getTime() + 10 * 60_000) {
    target.setDate(target.getDate() + 1);
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(
    target.getDate(),
  )}T${pad(target.getHours())}:${pad(target.getMinutes())}:00+07:00`;
}

export function resolveDefaultRenderEngine(style: BlueprintVideoStyle): RenderEngineId {
  return DEFAULT_RENDER_ENGINE_BY_STYLE[style] ?? "hyperframes";
}

export function bumpBlueprintVersion(version: string): string {
  const match = /^v(\d+)\.(\d+)$/.exec(version);
  if (!match) return "v1.1";
  return `v${Number(match[1])}.${Number(match[2]) + 1}`;
}

export function buildLocalFallbackBlueprint(
  payload: StartProjectPayload,
  uploadedRef: string | null = null,
  uploadedPersonal: string | null = null,
): StudioBlueprint {
  const theme = sanitizeNarration(payload.theme.trim() || "Strategi Fokus Kerja 45 Menit");
  const engine = payload.render_engine ?? resolveDefaultRenderEngine(payload.video_style);
  const now = formatWibIso();
  const shortTag = payload.format === "reels" ? "#shorts" : "#youtubeindonesia";

  const scenes: BlueprintSceneItem[] = [
    {
      scene_id: "scene-01",
      phase: "hook",
      start_sec: 0,
      end_sec: 3.5,
      narration: sanitizeNarration(
        `Satu perubahan kecil pada ${theme} langsung melipatgandakan hasilmu minggu ini!`,
      ),
      on_screen_text: `KUNCI CEPAT ${theme.split(" ").slice(0, 3).join(" ").toUpperCase()}`,
      highlight_words: ["perubahan", "hasilmu", "minggu"],
      visual_component: "StatCounterBurst",
      visual_payload: { headline: "87% LEBIH CEPAT", sublabel: theme },
      motion_preset: "pop_overshoot",
      sfx_cue: "assets/sfx/bass_impact.wav",
    },
    {
      scene_id: "scene-02",
      phase: "data_proof",
      start_sec: 3.5,
      end_sec: 10.2,
      narration: sanitizeNarration(
        `Cara acak cuma menyentuh efektivitas 32 persen, sedangkan alur terukur menembus 87 persen konsisten setiap hari.`,
      ),
      on_screen_text: "32% VS 87% EFEKTIVITAS",
      highlight_words: ["32", "87", "persen", "konsisten"],
      visual_component: "ComparisonBarChart",
      visual_payload: {
        bars: [
          { label: "Cara Acak", value: 32, unit: "%" },
          { label: "Alur Terukur", value: 87, unit: "%" },
        ],
      },
      motion_preset: "stagger_rise",
      sfx_cue: "assets/sfx/pop_chart.wav",
    },
    {
      scene_id: "scene-03",
      phase: "payoff",
      start_sec: 10.2,
      end_sec: 16.8,
      narration: sanitizeNarration(
        `Kunci satu target harian untuk ${theme}, matikan notifikasi selama 30 menit, lalu evaluasi hasilmu setiap malam.`,
      ),
      on_screen_text: "3 LANGKAH LANGSUNG PRAKTIK",
      highlight_words: ["target", "30", "menit", "evaluasi"],
      visual_component: "ChecklistCards",
      visual_payload: {
        items: ["Kunci 1 Target Harian", "Blok 30 Menit Tanpa Gangguan", "Evaluasi Cepat Tiap Malam"],
      },
      motion_preset: "slide_snap",
      sfx_cue: "assets/sfx/whoosh_fast.wav",
    },
    {
      scene_id: "scene-04",
      phase: "cta",
      start_sec: 16.8,
      end_sec: 20.5,
      narration: sanitizeNarration(
        `Simpan video ini sekarang dan langsung terapkan langkah pertamamu hari ini!`,
      ),
      on_screen_text: "SIMPAN & MULAI HARI INI",
      highlight_words: ["simpan", "terapkan", "hari"],
      visual_component: "KineticCtaCard",
      visual_payload: { cta: "Simpan & Praktik Hari Ini" },
      motion_preset: "pop_overshoot",
      sfx_cue: "assets/sfx/marker_draw.wav",
    },
  ];

  const holdForReview = payload.hold_for_review !== false;
  const blueprint: StudioBlueprint = {
    studio_name: "Albet AI Studio",
    project_id: `proj-local-${Date.now().toString().slice(-6)}`,
    version: "v1.0",
    status: payload.auto_pilot
      ? holdForReview
        ? "waiting_video_approval"
        : "scheduled_publish"
      : "waiting_script_approval",
    created_at: now,
    updated_at: now,
    research_notes: {
      viral_angle: `Praktik langsung ${theme} yang terasa hasilnya dalam 7 hari`,
      hook_formula: "Kontras angka langsung di 3 detik pertama",
      contrast_metrics: [
        { label: "Metode acak tanpa jadwal", value: 32, unit: "%" },
        { label: "Alur terukur & fokus", value: 87, unit: "%" },
      ],
    },
    config: {
      theme,
      format: payload.format,
      aspect_ratio: payload.format === "reels" ? "9:16" : "16:9",
      resolution:
        payload.format === "reels"
          ? { width: 1080, height: 1920, fps: 30 }
          : { width: 1920, height: 1080, fps: 30 },
      video_style: payload.video_style,
      render_engine: engine,
      production_mode: payload.production_mode,
      raw_asset_source: payload.raw_asset_source ?? "broll",
      auto_pilot: Boolean(payload.auto_pilot),
      reference_video_path: uploadedRef,
      personal_video_path: uploadedPersonal,
    },
    style_dna: {
      source: uploadedRef ? `${uploadedRef} (DEMO lokal)` : "default_albet_motion_dna",
      avg_cut_duration_sec: 2.8,
      typography: { display_font: "Plus Jakarta Sans", body_font: "Inter", max_words_per_screen: 6 },
      color_palette: {
        background: "#0B0E1A",
        surface: "#13182B",
        primary: "#7C3AED",
        accent: "#22D3EE",
        text: "#F8FAFC",
      },
      motion_skills_profile: {
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        stagger_ms: 55,
        overshoot_scale: 1.04,
        safe_zone_pct: { top: 15, bottom: 25, left: 8, right: 15 },
      },
      sfx_mapping: {
        transition: "assets/sfx/whoosh_fast.wav",
        chart_pop: "assets/sfx/pop_chart.wav",
        impact: "assets/sfx/bass_impact.wav",
        tension: "assets/sfx/riser_tension.wav",
        sketch: "assets/sfx/marker_draw.wav",
      },
    },
    scenes,
    audio: {
      voice_id: payload.voice_id ?? "id-ID-ArdiNeural",
      vo_path: null,
      bgm_path: "assets/bgm/ambient_pulse.wav",
      bgm_ducking_db: -18,
      target_lufs: -14,
      word_timestamps: [],
    },
    thumbnails: [
      { variant_id: "thumb-a", hook_text: "87% LEBIH CEPAT!", archetype: "data_shock", path: "output/thumb_a_v1_0.png" },
      { variant_id: "thumb-b", hook_text: "STOP CARA LAMA!", archetype: "bold_warning", path: "output/thumb_b_v1_0.png" },
      { variant_id: "thumb-c", hook_text: "3 LANGKAH FOKUS", archetype: "clean_promise", path: "output/thumb_c_v1_0.png" },
    ],
    master_video_path: null,
    qc_report: {
      score: 9.2,
      passed: true,
      anti_cliche_passed: scenes.every((s) => detectAiCliches(s.narration).length === 0),
      safe_zone_passed: true,
      checked_frames: [
        "workspace/qc_frame_01.png (DEMO)",
        "workspace/qc_frame_02.png (DEMO)",
        "workspace/qc_frame_03.png (DEMO)",
        "workspace/qc_frame_04.png (DEMO)",
        "workspace/qc_frame_05.png (DEMO)",
      ],
      issues: ["Mode Fallback Lokal (DEMO): nyalakan backend Python untuk ekspor MP4 & Auto-Publish otomatis."],
    },
    publish_schedule: {
      mode: "scheduled",
      scheduled_at_wib: buildPrimeTimeWibIso(18, 30),
      delivery_channel: "local_queue",
      platforms: {
        youtube: {
          enabled: true,
          visibility: "public",
          title: `${theme.slice(0, 72)} ${payload.format === "reels" ? "#Shorts" : ""}`.trim(),
          caption: sanitizeNarration(
            `Tonton sampai selesai untuk langsung mempraktikkan ${theme}. Mulai langkah pertamamu hari ini!`,
          ),
          hashtags: ["#albetaistudio", shortTag, "#tipsproduktif"],
          status: payload.auto_pilot ? "scheduled" : "idle",
          external_url: null,
        },
        tiktok: {
          enabled: true,
          visibility: "public",
          title: theme.slice(0, 60),
          caption: sanitizeNarration(
            `Satu trik langsung untuk ${theme} yang hasilnya cepat terasa! Simpan biar gampang dipraktikkan.`,
          ),
          hashtags: ["#fyp", "#tipskonten", "#belajarcepat"],
          status: payload.auto_pilot ? "scheduled" : "idle",
          external_url: null,
        },
        instagram_reels: {
          enabled: true,
          visibility: "public",
          title: theme.slice(0, 60),
          caption: sanitizeNarration(
            `Praktikkan 3 langkah simpel ${theme} ini hari ini juga. Kirim ke temanmu yang lagi butuh trik ini!`,
          ),
          hashtags: ["#reelsindonesia", "#edukasisingkat"],
          status: payload.auto_pilot ? "scheduled" : "idle",
          external_url: null,
        },
      },
    },
    revision_history: [],
  };
  return blueprint;
}

export class LocalFallbackStudioController {
  private blueprint: StudioBlueprint | null = null;
  private queue: PublishQueueJob[] = [];
  private uploadedRef: string | null = null;
  private uploadedPersonal: string | null = null;
  private log: StudioBackendStatus["activity_log"] = [];

  private addLog(role: string, message: string, type = "status") {
    this.log.unshift({
      id: `local-evt-${this.log.length + 1}`,
      timestamp: formatWibIso(),
      role,
      type,
      message,
    });
    this.log = this.log.slice(0, 30);
  }

  getStatus(): StudioBackendStatus {
    const bp = this.blueprint;
    const employees: BackendEmployeeSkill[] = LOCAL_EMPLOYEES.map((e) => ({
      id: e.id,
      name: e.name,
      workstation: e.workstation,
      status: !bp
        ? "Idle"
        : bp.status === "waiting_script_approval"
          ? e.id === "retention-script" || e.id === "creative-director"
            ? "Reviewing"
            : "Idle"
          : bp.status === "waiting_video_approval"
            ? e.id === "qc-inspector" || e.id === "creative-director"
              ? "Reviewing"
              : "Completed"
            : bp.status === "scheduled_publish"
              ? e.id === "social-publisher"
                ? "Scheduled"
                : "Completed"
              : "Completed",
      skill_path: `.agents/skills/${e.id}/SKILL.md`,
      skill_markdown: `# ${e.name}\n\n${e.summary}\n\n*(Mode DEMO lokal — nyalakan backend Python di localhost:8000 untuk membaca file SKILL.md penuh dari disk.)*`,
    }));

    return {
      mode: "local_demo",
      studio_name: "Albet AI Studio",
      api_version: "v1.1-local",
      server_time_wib: formatWibIso(),
      capabilities: {
        ffmpeg: false,
        ffprobe: false,
        npx: false,
        edge_tts: false,
        faster_whisper: false,
        scenedetect: false,
        fastapi: false,
        gemini_configured: false,
        youtube_configured: false,
        instagram_configured: false,
        tiktok_configured: false,
        webhook_configured: false,
      },
      blueprint: bp,
      employees,
      publish_queue: this.queue,
      activity_log: this.log,
    };
  }

  setUploadedReference(name: string) {
    this.uploadedRef = `input/${name}`;
    this.addLog("style-cloner", `Video referensi dipilih (DEMO lokal): ${name}`, "output");
  }

  setUploadedPersonal(name: string) {
    this.uploadedPersonal = `input/${name}`;
    this.addLog("video-assembler", `Video pribadi dipilih (DEMO lokal): ${name}`, "output");
  }

  startProject(payload: StartProjectPayload): StudioBackendStatus {
    this.blueprint = buildLocalFallbackBlueprint(payload, this.uploadedRef, this.uploadedPersonal);
    this.addLog("viral-researcher", `Menyusun riset & draf v1.0 untuk '${this.blueprint.config.theme}'.`);
    if (payload.auto_pilot && payload.hold_for_review === false) {
      this.enqueuePublish();
    } else if (payload.auto_pilot) {
      this.addLog(
        "creative-director",
        "Auto-produksi selesai & tersimpan — menunggu cek CEO sebelum Up Otomatis.",
        "approval",
      );
    }
    return this.getStatus();
  }

  saveRenderedMedia(params: {
    fileName: string;
    theme: string;
    format: BlueprintFormat;
    voiceId?: string;
    projectId?: string;
  }): StudioBackendStatus {
    if (!this.blueprint || (params.projectId && this.blueprint.project_id !== params.projectId)) {
      this.blueprint = buildLocalFallbackBlueprint(
        {
          theme: params.theme,
          format: params.format,
          video_style: "cinematic_storytelling",
          production_mode: "full_ai",
          voice_id: params.voiceId ?? "id-ID-ArdiNeural",
          auto_pilot: true,
          hold_for_review: true,
          raw_asset_source: "broll",
        },
        this.uploadedRef,
        this.uploadedPersonal,
      );
      if (params.projectId) {
        this.blueprint.project_id = params.projectId;
      }
    }
    this.blueprint = {
      ...this.blueprint,
      status: "waiting_video_approval",
      master_video_path: `output/${params.fileName}`,
      updated_at: formatWibIso(),
    };
    this.addLog(
      "video-assembler",
      `Video "${params.fileName}" tersimpan lokal — menunggu cek CEO sebelum Up Otomatis.`,
      "approval",
    );
    return this.getStatus();
  }

  approveScript(): StudioBackendStatus {
    if (!this.blueprint) throw new Error("Belum ada proyek aktif.");
    this.blueprint = {
      ...this.blueprint,
      status: "waiting_video_approval",
      updated_at: formatWibIso(),
    };
    this.addLog("qc-inspector", "Gate 1 ACC: Audio, visual & audit QC selesai. Siap Gate 2 CEO Approval.", "approval");
    return this.getStatus();
  }

  revise(target: RevisionTarget, note: string): StudioBackendStatus {
    if (!this.blueprint) throw new Error("Belum ada proyek aktif.");
    const nextVersion = bumpBlueprintVersion(this.blueprint.version);
    const affected = REVISION_ROLE_MAP[target];
    const cleanNote = sanitizeNarration(note || "Revisi spesifik CEO");
    const updatedScenes =
      target === "script"
        ? this.blueprint.scenes.map((scene, idx) =>
            idx === 1
              ? {
                  ...scene,
                  narration: sanitizeNarration(`${scene.narration} Catatan fokus: ${cleanNote}.`),
                }
              : scene,
          )
        : this.blueprint.scenes;

    this.blueprint = {
      ...this.blueprint,
      version: nextVersion,
      status: target === "script" ? "waiting_script_approval" : "waiting_video_approval",
      scenes: updatedScenes,
      updated_at: formatWibIso(),
      revision_history: [
        ...this.blueprint.revision_history,
        {
          version: nextVersion,
          target,
          note: cleanNote,
          timestamp: formatWibIso(),
          affected_roles: affected,
        },
      ],
    };
    this.addLog(
      "creative-director",
      `Targeted Revision ${nextVersion} (${target}) hanya menjalankan: ${affected.join(", ")}.`,
      "warning",
    );
    return this.getStatus();
  }

  updatePublishSettings(settings: Partial<PublishScheduleConfig>): StudioBackendStatus {
    if (!this.blueprint) throw new Error("Belum ada proyek aktif.");
    this.blueprint = {
      ...this.blueprint,
      publish_schedule: {
        ...this.blueprint.publish_schedule,
        ...settings,
        platforms: {
          ...this.blueprint.publish_schedule.platforms,
          ...(settings.platforms ?? {}),
        },
      },
      updated_at: formatWibIso(),
    };
    this.addLog("social-publisher", "Pengaturan Auto-Publish & jadwal WIB diperbarui.", "output");
    return this.getStatus();
  }

  enqueuePublish(): StudioBackendStatus {
    if (!this.blueprint) throw new Error("Belum ada proyek aktif.");
    const sched = this.blueprint.publish_schedule;
    const job: PublishQueueJob = {
      job_id: `pub-${this.blueprint.project_id}-${this.blueprint.version.replace(".", "_")}`,
      project_id: this.blueprint.project_id,
      version: this.blueprint.version,
      theme: this.blueprint.config.theme,
      video_path: this.blueprint.master_video_path ?? null,
      mode: sched.mode,
      delivery_channel: sched.delivery_channel ?? "local_queue",
      scheduled_at_wib: sched.scheduled_at_wib ?? formatWibIso(),
      created_at: formatWibIso(),
      status: sched.mode === "immediate" ? "queued" : "scheduled",
      platforms: sched.platforms,
    };
    this.queue = [job, ...this.queue.filter((item) => item.job_id !== job.job_id)];
    this.blueprint = {
      ...this.blueprint,
      status: "scheduled_publish",
      updated_at: formatWibIso(),
    };
    this.addLog("social-publisher", `Job Auto-Publish (${sched.mode}) masuk antrean lokal (DEMO).`, "output");
    return this.getStatus();
  }
}

export const localFallbackController = new LocalFallbackStudioController();

async function requestBackendJson<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = 3500,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${STUDIO_BACKEND_BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`HTTP ${resp.status}: ${errText || resp.statusText}`);
    }
    return (await resp.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchStudioBackendStatus(): Promise<StudioBackendStatus> {
  try {
    const data = await requestBackendJson<Omit<StudioBackendStatus, "mode">>("/api/status");
    return { ...data, mode: "backend" };
  } catch {
    return localFallbackController.getStatus();
  }
}

export async function uploadReferenceVideo(file: File): Promise<{ ok: boolean; mode: "backend" | "local_demo"; path: string }> {
  try {
    const form = new FormData();
    form.append("file", file);
    const data = await requestBackendJson<{ ok: boolean; path: string }>(
      "/api/upload/reference",
      { method: "POST", body: form },
      15_000,
    );
    return { ok: data.ok, mode: "backend", path: data.path };
  } catch {
    localFallbackController.setUploadedReference(file.name);
    return { ok: true, mode: "local_demo", path: `input/${file.name}` };
  }
}

export async function uploadPersonalVideo(file: File): Promise<{ ok: boolean; mode: "backend" | "local_demo"; path: string }> {
  try {
    const form = new FormData();
    form.append("file", file);
    const data = await requestBackendJson<{ ok: boolean; path: string }>(
      "/api/upload/personal",
      { method: "POST", body: form },
      15_000,
    );
    return { ok: data.ok, mode: "backend", path: data.path };
  } catch {
    localFallbackController.setUploadedPersonal(file.name);
    return { ok: true, mode: "local_demo", path: `input/${file.name}` };
  }
}

export async function startStudioProject(payload: StartProjectPayload): Promise<StudioBackendStatus> {
  try {
    const data = await requestBackendJson<Omit<StudioBackendStatus, "mode">>(
      "/api/project/start",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      25_000,
    );
    return { ...data, mode: "backend" };
  } catch {
    return localFallbackController.startProject(payload);
  }
}

export async function approveStudioScript(): Promise<StudioBackendStatus> {
  try {
    const data = await requestBackendJson<Omit<StudioBackendStatus, "mode">>(
      "/api/approve/script",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
      60_000,
    );
    return { ...data, mode: "backend" };
  } catch {
    return localFallbackController.approveScript();
  }
}

export async function reviseStudioProject(
  target: RevisionTarget,
  note: string,
): Promise<StudioBackendStatus> {
  try {
    const data = await requestBackendJson<Omit<StudioBackendStatus, "mode">>(
      "/api/revise",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target, note }),
      },
      60_000,
    );
    return { ...data, mode: "backend" };
  } catch {
    return localFallbackController.revise(target, note);
  }
}

export async function updateStudioPublishSettings(
  settings: Partial<PublishScheduleConfig>,
): Promise<StudioBackendStatus> {
  try {
    const data = await requestBackendJson<Omit<StudioBackendStatus, "mode">>(
      "/api/publish/settings",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      },
      10_000,
    );
    return { ...data, mode: "backend" };
  } catch {
    return localFallbackController.updatePublishSettings(settings);
  }
}

export async function approveStudioVideoAndPublish(): Promise<StudioBackendStatus> {
  try {
    const data = await requestBackendJson<Omit<StudioBackendStatus, "mode">>(
      "/api/approve/video",
      { method: "POST" },
      30_000,
    );
    return { ...data, mode: "backend" };
  } catch {
    return localFallbackController.enqueuePublish();
  }
}

export async function runDueStudioPublishJobs(): Promise<StudioBackendStatus> {
  try {
    const data = await requestBackendJson<Omit<StudioBackendStatus, "mode">>(
      "/api/publish/run-due",
      { method: "POST" },
      30_000,
    );
    return { ...data, mode: "backend" };
  } catch {
    return localFallbackController.getStatus();
  }
}

export function buildBackendMediaUrl(relPath?: string | null): string | null {
  if (!relPath) return null;
  const clean = relPath.trim().replace(/^\/+/, "");
  if (!clean || clean.includes("(simulasi") || clean.includes("(DEMO")) {
    return null;
  }
  return `${STUDIO_BACKEND_BASE_URL}/api/media/${encodeURI(clean)}`;
}

export async function saveRenderedVideoToBackend(params: {
  blob: Blob;
  fileName: string;
  projectId: string;
  theme: string;
  format: BlueprintFormat;
  voiceId?: string;
  rawAssetSource?: "broll" | "ai_illustration" | "personal";
  scenes?: BlueprintSceneItem[];
}): Promise<{
  ok: boolean;
  mode: "backend" | "local_demo";
  path: string;
  status: StudioBackendStatus;
}> {
  try {
    const form = new FormData();
    form.append("file", params.blob, params.fileName);
    form.append(
      "metadata",
      JSON.stringify({
        project_id: params.projectId,
        theme: params.theme,
        format: params.format,
        voice_id: params.voiceId ?? "id-ID-ArdiNeural",
        raw_asset_source: params.rawAssetSource ?? "broll",
        ...(params.scenes ? { scenes: params.scenes } : {}),
      }),
    );
    const data = await requestBackendJson<{
      ok: boolean;
      path: string;
      status: Omit<StudioBackendStatus, "mode">;
    }>(
      `/api/media/save-rendered?filename=${encodeURIComponent(params.fileName)}`,
      { method: "POST", body: form },
      30_000,
    );
    return {
      ok: data.ok,
      mode: "backend",
      path: data.path,
      status: { ...data.status, mode: "backend" },
    };
  } catch {
    const fallbackStatus = localFallbackController.saveRenderedMedia({
      fileName: params.fileName,
      theme: params.theme,
      format: params.format,
      voiceId: params.voiceId,
      projectId: params.projectId,
    });
    return {
      ok: true,
      mode: "local_demo",
      path: `output/${params.fileName}`,
      status: fallbackStatus,
    };
  }
}
