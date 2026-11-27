import type { CSSProperties } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  Bell,
  Check,
  ChevronDown,
  CircleDot,
  Clapperboard,
  Clock3,
  Film,
  FolderOpen,
  Gauge,
  History,
  Image,
  LayoutDashboard,
  ListChecks,
  Settings,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Wifi,
  Zap,
} from 'lucide-react'

const navigation: { label: string; icon: LucideIcon; active?: boolean }[] = [
  { label: 'Kantor', icon: LayoutDashboard, active: true },
  { label: 'Produksi', icon: Clapperboard },
  { label: 'Editor', icon: Film },
  { label: 'Thumbnail Lab', icon: Image },
  { label: 'Aset Saya', icon: FolderOpen },
  { label: 'Riwayat', icon: History },
  { label: 'Pengaturan', icon: Settings },
]

const metrics: {
  label: string
  value: string
  note: string
  icon: LucideIcon
  accent: string
}[] = [
  {
    label: 'Proyek aktif',
    value: '12',
    note: '+3 dari minggu lalu',
    icon: Clapperboard,
    accent: 'text-cyan-300 bg-cyan-400/10',
  },
  {
    label: 'Tim AI',
    value: '08',
    note: '8 workstation tersedia',
    icon: UsersRound,
    accent: 'text-violet-300 bg-violet-400/10',
  },
  {
    label: 'Menunggu review',
    value: '04',
    note: 'Perlu perhatian Anda',
    icon: ListChecks,
    accent: 'text-amber-300 bg-amber-400/10',
  },
  {
    label: 'Skor QC',
    value: '96.8%',
    note: 'Rata-rata kualitas',
    icon: ShieldCheck,
    accent: 'text-emerald-300 bg-emerald-400/10',
  },
]

const seats: {
  role: string
  status: string
  tone: 'active' | 'waiting' | 'idle'
  position: CSSProperties
}[] = [
  {
    role: 'Riset',
    status: 'Aktif',
    tone: 'active',
    position: { left: '17%', top: '18%' },
  },
  {
    role: 'Penulisan',
    status: 'Aktif',
    tone: 'active',
    position: { left: '45%', top: '15%' },
  },
  {
    role: 'Creative',
    status: 'Aktif',
    tone: 'active',
    position: { left: '72%', top: '25%' },
  },
  {
    role: 'Desain visual',
    status: 'Aktif',
    tone: 'active',
    position: { left: '13%', top: '49%' },
  },
  {
    role: 'Thumbnail',
    status: 'Siaga',
    tone: 'idle',
    position: { left: '28%', top: '70%' },
  },
  {
    role: 'Audio',
    status: 'Aktif',
    tone: 'active',
    position: { left: '49%', top: '78%' },
  },
  {
    role: 'Video',
    status: 'Menunggu',
    tone: 'waiting',
    position: { left: '67%', top: '51%' },
  },
  {
    role: 'Quality control',
    status: 'Review',
    tone: 'active',
    position: { left: '82%', top: '64%' },
  },
]

const statusStyles = {
  active: 'bg-emerald-300',
  waiting: 'bg-amber-300',
  idle: 'bg-slate-400',
}

function DemoLabel() {
  return (
    <span className="rounded border border-violet-400/20 bg-violet-400/10 px-1.5 py-0.5 text-[9px] font-bold tracking-[0.14em] text-violet-200">
      DEMO
    </span>
  )
}

function OfficeDashboard() {
  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 lg:flex">
      <aside className="hidden w-[228px] shrink-0 flex-col border-r border-white/[0.07] bg-[#0a0f1b] px-4 py-5 lg:flex">
        <div className="mb-9 flex items-center gap-3 px-2">
          <div className="flex size-10 items-center justify-center rounded-xl border border-violet-300/20 bg-violet-400/10 text-violet-200">
            <Sparkles size={20} />
          </div>
          <div>
            <p className="text-[13px] font-semibold leading-4 text-white">
              Albet AI Studio
            </p>
            <p className="mt-1 text-[10px] tracking-wide text-slate-500">
              CREATIVE WORKSPACE
            </p>
          </div>
        </div>

        <p className="mb-3 px-3 text-[10px] font-semibold tracking-[0.18em] text-slate-600">
          WORKSPACE
        </p>
        <nav aria-label="Navigasi utama" className="space-y-1">
          {navigation.map(({ label, icon: Icon, active }) => (
            <a
              key={label}
              href="#"
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition-colors ${
                active
                  ? 'border border-violet-300/10 bg-violet-400/10 font-medium text-violet-100'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
              }`}
            >
              <Icon size={16} strokeWidth={1.8} />
              {label}
              {active && <span className="ml-auto size-1.5 rounded-full bg-violet-300" />}
            </a>
          ))}
        </nav>

        <div className="mt-auto rounded-xl border border-white/[0.07] bg-white/[0.025] p-3.5">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-medium text-slate-300">
            <Zap size={14} className="text-violet-300" />
            Studio workspace
          </div>
          <p className="text-[10px] leading-4 text-slate-500">
            Dashboard operasional Albet AI Studio.
          </p>
          <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
            <span className="text-[10px] text-slate-500">Prototype</span>
            <DemoLabel />
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="border-b border-white/[0.07] bg-[#0a0f1b]/90">
          <div className="flex min-h-[72px] items-center justify-between gap-4 px-4 sm:px-6 xl:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-violet-300/20 bg-violet-400/10 text-violet-200 lg:hidden">
                <Sparkles size={18} />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">
                  Albet AI Studio
                  <span className="hidden font-normal text-slate-500 sm:inline">
                    {' '}
                    / Kantor
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Workspace utama
                </p>
              </div>
              <ChevronDown size={14} className="hidden text-slate-500 sm:block" />
            </div>

            <div className="flex items-center gap-2 sm:gap-4">
              <div className="hidden items-center gap-2 rounded-full border border-emerald-400/15 bg-emerald-400/[0.06] px-3 py-1.5 sm:flex">
                <Wifi size={13} className="text-emerald-300" />
                <span className="text-[11px] font-medium text-emerald-200">
                  Online
                </span>
                <span className="text-slate-700">/</span>
                <span className="text-[11px] text-slate-400">Provider Demo</span>
              </div>
              <span className="sm:hidden rounded-full border border-emerald-400/15 px-2.5 py-1 text-[10px] text-emerald-200">
                Online · DEMO
              </span>
              <div className="relative flex size-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.025] text-slate-400">
                <Bell size={16} />
                <span className="absolute right-2 top-2 size-1.5 rounded-full bg-violet-300" />
                <span className="sr-only">Notifikasi demo</span>
              </div>
              <div className="hidden size-9 items-center justify-center rounded-full bg-gradient-to-br from-violet-400 to-cyan-400 text-xs font-bold text-[#101321] sm:flex">
                A
              </div>
            </div>
          </div>

          <nav
            aria-label="Navigasi workspace"
            className="flex gap-1 overflow-x-auto border-t border-white/[0.05] px-4 py-2 lg:hidden"
          >
            {navigation.map(({ label, icon: Icon, active }) => (
              <a
                key={label}
                href="#"
                aria-current={active ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-xs ${
                  active
                    ? 'bg-violet-400/10 text-violet-100'
                    : 'text-slate-500'
                }`}
              >
                <Icon size={14} />
                {label}
              </a>
            ))}
          </nav>
        </header>

        <main className="mx-auto max-w-[1740px] space-y-5 px-4 py-5 sm:px-6 xl:px-8 xl:py-7">
          <section className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="mb-1.5 flex items-center gap-2">
                <p className="text-[10px] font-semibold tracking-[0.2em] text-violet-300">
                  OVERVIEW
                </p>
                <DemoLabel />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
                Selamat datang di kantor
              </h1>
              <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                Pantau ruang kerja dan aktivitas tim kreatif Anda.
              </p>
            </div>
            <div className="hidden items-center gap-2 text-[11px] text-slate-500 sm:flex">
              <CircleDot size={13} className="text-emerald-300" />
              Data contoh statis
            </div>
          </section>

          <section
            aria-label="Ringkasan KPI demo"
            className="grid grid-cols-2 gap-3 xl:grid-cols-4"
          >
            {metrics.map(({ label, value, note, icon: Icon, accent }) => (
              <article
                key={label}
                className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4 sm:p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className={`rounded-lg p-2 ${accent}`}>
                    <Icon size={17} />
                  </div>
                  <DemoLabel />
                </div>
                <p className="mt-4 text-2xl font-semibold tracking-tight text-white">
                  {value}
                </p>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
                  <span className="text-xs font-medium text-slate-300">
                    {label}
                  </span>
                  <span className="hidden text-[10px] text-slate-500 sm:inline">
                    {note}
                  </span>
                </div>
              </article>
            ))}
          </section>

          <section className="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_320px]">
            <section
              aria-labelledby="office-title"
              className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#0c1220]"
            >
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3.5 sm:px-5">
                <div>
                  <h2 id="office-title" className="text-sm font-semibold text-white">
                    Office floor
                  </h2>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Status workstation · seluruh indikator bertanda DEMO
                  </p>
                </div>
                <span className="hidden items-center gap-1.5 rounded-md border border-white/[0.07] px-2 py-1 text-[10px] text-slate-400 sm:flex">
                  <Gauge size={12} />
                  Tampilan statis
                </span>
              </div>
              <div className="relative isolate aspect-[16/9] min-h-[240px] overflow-hidden bg-[#10182a] sm:min-h-[300px]">
                <img
                  src="/assets/office-bg.png"
                  alt="Ilustrasi kantor isometrik Albet AI Studio"
                  className="absolute inset-0 size-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#080d18]/50 via-transparent to-[#080d18]/10" />
                {seats.map(({ role, status, tone, position }) => (
                  <div
                    key={role}
                    className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-md border border-white/15 bg-[#090e1b]/90 px-1.5 py-1 shadow-lg shadow-black/30 backdrop-blur-sm sm:gap-2 sm:px-2 sm:py-1.5"
                    style={position}
                    title={`${role}: ${status} · DEMO`}
                  >
                    <span
                      className={`size-1.5 shrink-0 rounded-full sm:size-2 ${statusStyles[tone]}`}
                    />
                    <span className="whitespace-nowrap text-[8px] font-medium leading-none text-white sm:text-[10px]">
                      {status}
                    </span>
                    <span className="hidden text-[8px] text-slate-500 sm:inline">
                      DEMO
                    </span>
                    <span className="sr-only">{role}</span>
                  </div>
                ))}
                <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-md border border-white/10 bg-[#080d18]/80 px-2 py-1 text-[9px] text-slate-300 backdrop-blur-sm sm:bottom-3 sm:left-3 sm:text-[10px]">
                  <span className="size-1.5 rounded-full bg-violet-300" />
                  8 workstation
                  <span className="text-slate-600">·</span>
                  mode simulasi
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/[0.06] px-4 py-3 text-[10px] text-slate-500 sm:px-5">
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-emerald-300" />
                  Aktif
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-amber-300" />
                  Menunggu
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-slate-400" />
                  Siaga
                </span>
                <span className="ml-auto">Status contoh · DEMO</span>
              </div>
            </section>

            <section
              aria-labelledby="workforce-title"
              className="rounded-xl border border-white/[0.07] bg-[#0c1220]"
            >
              <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-4">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-cyan-400/10 p-2 text-cyan-200">
                    <UsersRound size={16} />
                  </div>
                  <div>
                    <h2 id="workforce-title" className="text-sm font-semibold text-white">
                      AI Workforce Monitor
                    </h2>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      Ringkasan tim kerja
                    </p>
                  </div>
                </div>
                <DemoLabel />
              </div>
              <div className="space-y-3 p-4">
                <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-400/10 text-emerald-200">
                      <Activity size={14} />
                    </span>
                    <span className="text-xs text-slate-300">Sedang bekerja</span>
                  </div>
                  <span className="text-sm font-semibold text-white">05</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-amber-400/10 text-amber-200">
                      <Clock3 size={14} />
                    </span>
                    <span className="text-xs text-slate-300">Menunggu input</span>
                  </div>
                  <span className="text-sm font-semibold text-white">01</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-slate-400/10 text-slate-300">
                      <Check size={14} />
                    </span>
                    <span className="text-xs text-slate-300">Siaga</span>
                  </div>
                  <span className="text-sm font-semibold text-white">02</span>
                </div>
                <div className="rounded-lg border border-dashed border-white/[0.09] px-3 py-3.5 text-center">
                  <p className="text-[11px] font-medium text-slate-400">
                    Monitor workforce
                  </p>
                  <p className="mt-1 text-[10px] leading-4 text-slate-600">
                    Data real-time akan tampil saat integrasi task aktif.
                  </p>
                </div>
              </div>
            </section>
          </section>

          <section className="grid gap-5 xl:grid-cols-2">
            <section
              aria-labelledby="command-title"
              className="min-h-[192px] rounded-xl border border-white/[0.07] bg-[#0c1220]"
            >
              <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-4 sm:px-5">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-violet-400/10 p-2 text-violet-200">
                    <Sparkles size={16} />
                  </div>
                  <div>
                    <h2 id="command-title" className="text-sm font-semibold text-white">
                      CEO Command Center
                    </h2>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      Ruang kendali dan brief
                    </p>
                  </div>
                </div>
                <DemoLabel />
              </div>
              <div className="flex min-h-[119px] flex-col items-center justify-center px-5 py-5 text-center">
                <div className="mb-2 flex size-8 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.025] text-slate-500">
                  <Zap size={14} />
                </div>
                <p className="text-xs font-medium text-slate-300">
                  Command center siap disambungkan
                </p>
                <p className="mt-1 max-w-sm text-[10px] leading-4 text-slate-600">
                  Form brief dan kontrol produksi akan tersedia setelah integrasi
                  modul inti.
                </p>
              </div>
            </section>

            <section
              aria-labelledby="activity-title"
              className="min-h-[192px] rounded-xl border border-white/[0.07] bg-[#0c1220]"
            >
              <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-4 sm:px-5">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-cyan-400/10 p-2 text-cyan-200">
                    <Activity size={16} />
                  </div>
                  <div>
                    <h2 id="activity-title" className="text-sm font-semibold text-white">
                      Activity Feed
                    </h2>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      Aktivitas workspace terbaru
                    </p>
                  </div>
                </div>
                <DemoLabel />
              </div>
              <div className="flex min-h-[119px] flex-col items-center justify-center px-5 py-5 text-center">
                <div className="mb-2 flex size-8 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.025] text-slate-500">
                  <History size={14} />
                </div>
                <p className="text-xs font-medium text-slate-300">
                  Belum ada aktivitas untuk ditampilkan
                </p>
                <p className="mt-1 max-w-sm text-[10px] leading-4 text-slate-600">
                  Feed akan mengambil event dari task log setelah integrasi
                  diaktifkan.
                </p>
              </div>
            </section>
          </section>
        </main>
      </div>
    </div>
  )
}

export default OfficeDashboard
