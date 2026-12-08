import type {
  EmployeeRole,
  RoleAggregateStatus,
} from "../../agents/agent-types.ts";

export const ROLE_LABELS: Record<EmployeeRole, string> = {
  manager: "Manager Produksi",
  researcher: "Peneliti",
  scriptwriter: "Penulis Naskah",
  animator: "Animator AI",
  creative_director: "Creative Director",
  visual_designer: "Desainer Visual",
  voice_artist: "Pengisi Suara",
  video_editor: "Editor Video",
  thumbnail_designer: "Desainer Thumbnail",
  quality_control: "Quality Control",
  social_publisher: "Social Publisher",
};

export const AGGREGATE_STATUS_META: Record<
  RoleAggregateStatus,
  { label: string; badgeClass: string }
> = {
  running: {
    label: "Berjalan",
    badgeClass: "border-emerald-400/35 bg-emerald-400/12 text-emerald-200",
  },
  waiting_user: {
    label: "Perlu ACC",
    badgeClass: "border-amber-400/35 bg-amber-400/12 text-amber-200",
  },
  failed: {
    label: "Gagal",
    badgeClass: "border-rose-400/35 bg-rose-400/12 text-rose-200",
  },
  blocked: {
    label: "Terblokir",
    badgeClass: "border-rose-400/35 bg-rose-400/12 text-rose-200",
  },
  queued: {
    label: "Antrean",
    badgeClass: "border-slate-500/35 bg-slate-500/12 text-slate-300",
  },
  completed: {
    label: "Selesai",
    badgeClass: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  },
  idle: {
    label: "Standby",
    badgeClass: "border-slate-600/40 bg-slate-700/20 text-slate-400",
  },
};
