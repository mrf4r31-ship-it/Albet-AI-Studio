import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clapperboard,
  Clock3,
  Command,
  Film,
  FolderOpen,
  HelpCircle,
  History,
  Image as ImageIcon,
  Keyboard,
  LayoutDashboard,
  Monitor,
  Scissors,
  Search,
  Send,
  Settings,
  Smartphone,
  Sparkles,
  UsersRound,
  X,
  Zap,
} from "lucide-react";
import type { EmployeeRole } from "../../agents/agent-types.ts";
import type {
  StudioStepId,
  StudioWorkflowStep,
} from "./studio-workflow.ts";

export interface StudioWorkflowBarProps {
  steps: readonly StudioWorkflowStep[];
  activeProjectTopic?: string;
  onSelectStep: (stepId: StudioStepId) => void;
  onOpenGuide: () => void;
}

export function StudioWorkflowBar({
  steps,
  activeProjectTopic,
  onSelectStep,
  onOpenGuide,
}: StudioWorkflowBarProps) {
  return (
    <section
      aria-label="Alur kerja produksi 4 langkah"
      className="rounded-2xl border border-[#252D54] bg-[#13182B] p-3.5 shadow-lg"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/15 text-cyan-300">
            <Sparkles size={13} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xs font-bold text-white sm:text-sm">
              Alur Produksi 4 Langkah
            </h2>
            <p className="truncate text-[11px] text-slate-400">
              {activeProjectTopic
                ? `Proyek aktif: ${activeProjectTopic}`
                : "Ikuti 4 langkah mudah dari ide hingga jadwal tayang otomatis"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenGuide}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0E1A] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-cyan-400/40 hover:text-cyan-100"
        >
          <HelpCircle size={13} aria-hidden="true" className="text-cyan-300" />
          Panduan Singkat
        </button>
      </div>

      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step) => {
          const isDone = step.state === "done";
          const isWaiting = step.state === "waiting_user";
          const isActive = step.state === "active";

          const cardClass = isWaiting
            ? "border-amber-400/60 bg-amber-500/10 hover:bg-amber-500/15"
            : isActive
              ? "border-violet-400/60 bg-gradient-to-br from-violet-600/20 to-indigo-900/35 hover:border-violet-300/80"
              : isDone
                ? "border-emerald-400/35 bg-emerald-500/[0.07] hover:border-emerald-400/55"
                : "border-[#252D54] bg-[#0B0E1A] hover:border-slate-500/60";

          const badgeClass = isWaiting
            ? "border-amber-400/45 bg-amber-500/20 text-amber-200"
            : isActive
              ? "border-cyan-400/45 bg-cyan-500/15 text-cyan-200"
              : isDone
                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                : "border-white/10 bg-white/[0.04] text-slate-400";

          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => onSelectStep(step.id)}
                className={`group flex h-full w-full flex-col justify-between rounded-xl border p-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${cardClass}`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                      {isDone ? (
                        <CheckCircle2
                          size={13}
                          aria-hidden="true"
                          className="shrink-0 text-emerald-300"
                        />
                      ) : isWaiting ? (
                        <Clock3
                          size={13}
                          aria-hidden="true"
                          className="shrink-0 text-amber-300"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`flex size-4 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                            isActive
                              ? "bg-violet-500 text-white"
                              : "bg-white/10 text-slate-300"
                          }`}
                        >
                          {step.stepNumber}
                        </span>
                      )}
                      <span className="truncate">{step.title}</span>
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9.5px] font-semibold ${badgeClass}`}
                    >
                      {step.badgeText}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[11px] leading-4 text-slate-300">
                    {step.subtitle}
                  </p>
                </div>

                <div className="mt-2 flex items-center justify-between border-t border-white/[0.06] pt-1.5 text-[10.5px] font-semibold text-cyan-300 group-hover:text-cyan-200">
                  <span>{step.actionLabel}</span>
                  <ArrowRight
                    size={12}
                    aria-hidden="true"
                    className="transition-transform group-hover:translate-x-0.5"
                  />
                </div>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export interface CommandPaletteAction {
  id: string;
  group: "Navigasi" | "Aksi Cepat" | "Proyek Aktif" | "Tim AI";
  label: string;
  description: string;
  keywords: string;
  badge?: string;
  icon:
    | "studio"
    | "production"
    | "editor"
    | "thumbnail"
    | "autopublish"
    | "assets"
    | "history"
    | "settings"
    | "ratio"
    | "mode"
    | "render"
    | "guide"
    | "team";
  onRun: () => void;
}

function renderActionIcon(icon: CommandPaletteAction["icon"]) {
  switch (icon) {
    case "studio":
      return <LayoutDashboard size={14} className="text-violet-300" />;
    case "production":
      return <Clapperboard size={14} className="text-sky-300" />;
    case "editor":
      return <Film size={14} className="text-cyan-300" />;
    case "thumbnail":
      return <ImageIcon size={14} className="text-fuchsia-300" />;
    case "autopublish":
      return <Send size={14} className="text-emerald-300" />;
    case "assets":
      return <FolderOpen size={14} className="text-amber-300" />;
    case "history":
      return <History size={14} className="text-slate-300" />;
    case "settings":
      return <Settings size={14} className="text-violet-200" />;
    case "ratio":
      return <Smartphone size={14} className="text-cyan-300" />;
    case "mode":
      return <Scissors size={14} className="text-amber-300" />;
    case "render":
      return <Zap size={14} className="text-emerald-300" />;
    case "guide":
      return <BookOpen size={14} className="text-cyan-300" />;
    case "team":
      return <UsersRound size={14} className="text-violet-300" />;
  }
}

export interface StudioCommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  actions: readonly CommandPaletteAction[];
}

export function StudioCommandPaletteModal({
  open,
  onClose,
  actions,
}: StudioCommandPaletteModalProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q),
    );
  }, [actions, query]);

  const grouped = useMemo(() => {
    const map = new Map<CommandPaletteAction["group"], CommandPaletteAction[]>();
    for (const item of filtered) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian cepat fitur Albet AI Studio"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-16 backdrop-blur-xs sm:pt-24"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-violet-400/40 bg-[#111629] shadow-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-3">
          <Search size={16} className="shrink-0 text-cyan-300" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari fitur, halaman, aksi cepat, atau karyawan AI..."
            aria-label="Ketik nama fitur atau aksi"
            className="w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
          <kbd className="hidden rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pencarian cepat"
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X size={15} />
          </button>
        </div>

        <div className="office-scrollbar max-h-[60vh] overflow-y-auto p-3 space-y-3">
          {grouped.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Tidak ada fitur yang cocok dengan "{query}".
            </p>
          ) : (
            grouped.map(([groupName, groupItems]) => (
              <div key={groupName}>
                <p className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {groupName}
                </p>
                <div className="space-y-1">
                  {groupItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        item.onRun();
                        onClose();
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-transparent px-3 py-2 text-left transition hover:border-violet-400/35 hover:bg-violet-500/15"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#0B0E1A]">
                          {renderActionIcon(item.icon)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">
                            {item.label}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">
                            {item.description}
                          </p>
                        </div>
                      </div>
                      {item.badge && (
                        <span className="shrink-0 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 font-mono text-[9.5px] text-cyan-200">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/10 bg-[#0B0E1A] px-4 py-2 text-[10.5px] text-slate-400">
          <span className="flex items-center gap-1.5">
            <Command size={11} className="text-violet-300" />
            <span>Tekan Ctrl+K kapan saja untuk membuka menu ini</span>
          </span>
          <span>{filtered.length} aksi tersedia</span>
        </div>
      </div>
    </div>
  );
}

export interface StudioQuickGuideModalProps {
  open: boolean;
  onClose: () => void;
  aiLabel: string;
  isAiActive: boolean;
  isBrollActive: boolean;
  aspectRatio: "9:16" | "16:9";
  productionMode: "hybrid" | "full_ai";
  onOpenSettings: () => void;
  onInspectRole?: (role: EmployeeRole) => void;
}

export function StudioQuickGuideModal({
  open,
  onClose,
  aiLabel,
  isAiActive,
  isBrollActive,
  aspectRatio,
  productionMode,
  onOpenSettings,
}: StudioQuickGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Panduan singkat Albet AI Studio"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-cyan-400/35 bg-[#111629] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BookOpen size={17} className="text-cyan-300" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-white">
                Panduan Cepat Albet AI Studio
              </h2>
              <p className="text-[11px] text-slate-400">
                Pahami seluruh fitur &amp; cara tercepat menghasilkan video siap tayang
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <div className="office-scrollbar max-h-[68vh] space-y-4 overflow-y-auto p-5 text-xs">
          {/* Status Kesiapan */}
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-[#0B0E1A] p-3">
              <p className="text-[10px] font-semibold text-slate-400">Otak AI Naskah</p>
              <p className={`mt-1 font-bold ${isAiActive ? "text-emerald-300" : "text-amber-300"}`}>
                {isAiActive ? aiLabel : "Mode DEMO (Gratis)"}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                {isAiActive
                  ? "Siap menulis naskah AI nyata"
                  : "Tambahkan API Key di Pengaturan untuk AI penuh"}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#0B0E1A] p-3">
              <p className="text-[10px] font-semibold text-slate-400">B-Roll HD &amp; Ilustrasi</p>
              <p className={`mt-1 font-bold ${isBrollActive ? "text-cyan-300" : "text-violet-300"}`}>
                {isBrollActive ? "B-Roll API Aktif" : "Studio Lokal + Upload"}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Mendukung Pixabay, Pexels, Ilustrasi AI &amp; upload lokal
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#0B0E1A] p-3">
              <p className="text-[10px] font-semibold text-slate-400">Format &amp; Mode Aktif</p>
              <p className="mt-1 flex items-center gap-1.5 font-bold text-white">
                {aspectRatio === "9:16" ? (
                  <Smartphone size={12} className="text-cyan-300" />
                ) : (
                  <Monitor size={12} className="text-rose-300" />
                )}
                {aspectRatio} · {productionMode === "hybrid" ? "Hybrid" : "Full AI"}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Bisa diubah 1-klik di bar atas kapan saja
              </p>
            </div>
          </div>

          {/* 4 Langkah Kerja */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-white">
              Cara Tercepat Membuat Video (4 Langkah)
            </h3>
            <ol className="space-y-2">
              {[
                {
                  n: "1",
                  title: "Masukkan Topik di CEO Command Center",
                  desc: "Ketik topik video Anda atau klik Quick Prompt, pilih 1 dari 6 Gaya Video, lalu aktifkan Auto-Pilot bila ingin langsung memproses sampai Editor.",
                },
                {
                  n: "2",
                  title: "Review Naskah, Pasang Visual & Suara di Editor",
                  desc: "Setujui draf naskah (Gate 1), lalu gunakan 1-Klik Hasilkan Video Otomatis atau atur B-Roll, Ilustrasi AI, Voiceover (Gemini / Edge Neural gratis / ElevenLabs / Rekam Mic), dan Teleprompter.",
                },
                {
                  n: "3",
                  title: "Render .webm & Buat Thumbnail High-CTR",
                  desc: "Putar Video Preview Player (dukung subtitle karaoke, BGM ducking, SFX momen), render langsung ke berkas .webm di browser, lalu buat 3 variasi Thumbnail A/B di Thumbnail Lab.",
                },
                {
                  n: "4",
                  title: "Auto-Publish & Jadwal Sosmed (WIB)",
                  desc: "Buka Auto-Publish Sosmed, klik Sinkron Studio & Isi Caption agar Social Publisher AI meracik judul SEO, caption bebas klise AI, hashtag, dan jadwal tayang WIB.",
                },
              ].map((item) => (
                <li
                  key={item.n}
                  className="flex gap-3 rounded-xl border border-white/[0.07] bg-[#0B0E1A] p-3"
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-violet-600/30 font-mono text-xs font-bold text-violet-200">
                    {item.n}
                  </span>
                  <div>
                    <p className="font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 leading-4 text-slate-400">{item.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {/* Keyboard Shortcuts */}
          <div className="rounded-xl border border-white/[0.07] bg-[#0B0E1A] p-3.5">
            <div className="mb-2 flex items-center gap-1.5 font-semibold text-white">
              <Keyboard size={14} className="text-violet-300" />
              Shortcut Keyboard Produktif
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {[
                { key: "Ctrl + K", desc: "Buka Pencarian Fitur & Aksi Cepat" },
                { key: "Space", desc: "Putar / Jeda Video Preview (di Editor)" },
                { key: "← / →", desc: "Pindah Scene Sebelumnya / Berikutnya" },
                { key: "M / S", desc: "Toggle Suara (Bisu) / Subtitle di Preview" },
              ].map((sc) => (
                <div
                  key={sc.key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-[#13182B] px-2.5 py-1.5"
                >
                  <span className="text-[11px] text-slate-300">{sc.desc}</span>
                  <kbd className="shrink-0 rounded border border-white/15 bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                    {sc.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0B0E1A] px-5 py-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/40 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold text-violet-100 hover:bg-violet-500/25"
          >
            <Settings size={13} />
            Buka Pengaturan API &amp; Suara
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
          >
            Mengerti, Mulai Berkarya
          </button>
        </div>
      </div>
    </div>
  );
}
