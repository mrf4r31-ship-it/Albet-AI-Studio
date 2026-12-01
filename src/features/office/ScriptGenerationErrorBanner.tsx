import { useState } from "react";
import { AlertTriangle, KeyRound, RotateCcw } from "lucide-react";
import type { WorkTask } from "../../agents/agent-types.ts";
import type { TaskOrchestrator } from "../../agents/task-orchestrator.ts";

/** Kode error Gemini yang perlu tindakan di Pengaturan (API Key). */
const API_KEY_ERROR_CODES = new Set([
  "GEMINI_API_KEY_MISSING",
  "GEMINI_INVALID_API_KEY",
]);

/**
 * Mengambil task Scriptwriter terbaru (proyek paling baru) dan mengembalikannya hanya jika gagal.
 * Setelah "Coba Generate Ulang" membuat proyek baru, banner otomatis hilang karena task terbaru berubah.
 */
function findLatestFailedScriptTask(
  tasks: readonly WorkTask[],
): WorkTask | undefined {
  let latest: WorkTask | undefined;
  for (const task of tasks) {
    if (task.role !== "scriptwriter") {
      continue;
    }
    if (!latest || task.createdAt >= latest.createdAt) {
      latest = task;
    }
  }
  return latest?.status === "failed" && latest.error ? latest : undefined;
}

export interface ScriptGenerationErrorBannerProps {
  tasks: readonly WorkTask[];
  orchestrator: TaskOrchestrator;
  stepDelayMs?: number;
  onOpenSettings?: () => void;
  onRegenerated?: (projectId: string) => void;
}

/**
 * Menampilkan error asli Gemini (API Key kosong, 401/403, 429, jaringan) secara jujur —
 * tidak pernah mengganti naskah dengan template DEMO diam-diam.
 */
export function ScriptGenerationErrorBanner({
  tasks,
  orchestrator,
  stepDelayMs = 600,
  onOpenSettings,
  onRegenerated,
}: ScriptGenerationErrorBannerProps) {
  const [actionError, setActionError] = useState<string | null>(null);
  const failedTask = findLatestFailedScriptTask(tasks);

  if (!failedTask?.error) {
    return null;
  }

  const { code, message } = failedTask.error;
  const needsApiKey = API_KEY_ERROR_CODES.has(code);

  const handleRegenerate = () => {
    try {
      setActionError(null);
      const result = orchestrator.regenerateFailedProduction(
        failedTask.projectId,
        { stepDelayMs },
      );
      onRegenerated?.(result.projectId);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal memulai ulang generate naskah.",
      );
    }
  };

  return (
    <section
      role="alert"
      className="rounded-xl border border-rose-400/40 bg-rose-500/[0.08] p-4 text-left"
    >
      <div className="flex flex-wrap items-start gap-3">
        <AlertTriangle
          size={18}
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-rose-300"
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-rose-100">
            Naskah gagal dibuat oleh Gemini AI
          </h2>
          <p className="mt-1 text-xs leading-5 text-rose-100/90">{message}</p>
          <p className="mt-1 font-mono text-[10px] text-rose-200/70">
            Kode: {code} · Tugas: {failedTask.title}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Tidak ada naskah template yang dibuat. Perbaiki penyebabnya lalu klik
            "Coba Generate Ulang".
          </p>
          {actionError && (
            <p className="mt-1 text-[11px] text-amber-200">{actionError}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {needsApiKey && onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:border-violet-400/50 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
            >
              <KeyRound size={13} aria-hidden="true" />
              Buka Pengaturan
            </button>
          )}
          <button
            type="button"
            onClick={handleRegenerate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-300/60"
          >
            <RotateCcw size={13} aria-hidden="true" />
            Coba Generate Ulang
          </button>
        </div>
      </div>
    </section>
  );
}
