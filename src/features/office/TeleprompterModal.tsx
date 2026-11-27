import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Mic,
  Square,
  X,
} from "lucide-react";
import { measureAudioBlobDuration } from "../../agents/audio-duration.ts";
import {
  getVoiceEmotionMeta,
  resolveSceneVoiceEmotion,
} from "../../agents/voice-emotion.ts";
import { humanVoiceAudioStore } from "../../agents/voice-engine-store.ts";
import type {
  ScriptScene,
  WorkerBriefTone,
} from "../../agents/workers/scriptwriter.worker.ts";
import { formatTimecode } from "./office-utils.ts";

export interface TeleprompterModalProps {
  open: boolean;
  projectId: string;
  scenes: readonly ScriptScene[];
  tone?: WorkerBriefTone;
  initialSceneIndex: number;
  onClose: () => void;
}

export function TeleprompterModal({
  open,
  projectId,
  scenes,
  tone,
  initialSceneIndex,
  onClose,
}: TeleprompterModalProps) {
  const [sceneIdx, setSceneIdx] = useState(initialSceneIndex);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [vuLevel, setVuLevel] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const vuCtxRef = useRef<AudioContext | null>(null);
  const vuRafRef = useRef<number | null>(null);

  const cleanup = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (vuRafRef.current !== null) {
      cancelAnimationFrame(vuRafRef.current);
      vuRafRef.current = null;
    }
    if (vuCtxRef.current) {
      void vuCtxRef.current.close().catch(() => {});
      vuCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) {
        t.stop();
      }
      streamRef.current = null;
    }
    recorderRef.current = null;
    setVuLevel(0);
  };

  useEffect(() => {
    return () => {
      cleanup();
    };
  }, []);

  if (!open || scenes.length === 0) {
    return null;
  }

  const safeIdx = Math.max(0, Math.min(scenes.length - 1, sceneIdx));
  const scene = scenes[safeIdx];
  const emotion = resolveSceneVoiceEmotion(scene, tone);
  const emotionMeta = getVoiceEmotionMeta(emotion);

  const handleToggleRecord = async () => {
    setErrorMessage(null);
    setStatusMessage(null);

    if (isRecording) {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      } else {
        cleanup();
        setIsRecording(false);
      }
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorMessage(
        "Browser belum mendukung perekaman mikrofon (MediaRecorder API).",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // VU Meter real-time berbasis AnalyserNode
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtor) {
        const ctx = new AudioCtor();
        vuCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const pumpVu = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) {
            const norm = (data[i] - 128) / 128;
            sum += norm * norm;
          }
          const rms = Math.sqrt(sum / data.length);
          setVuLevel(Math.min(100, Math.round(rms * 320)));
          vuRafRef.current = requestAnimationFrame(pumpVu);
        };
        vuRafRef.current = requestAnimationFrame(pumpVu);
      }

      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      startedAtRef.current = Date.now();
      setIsRecording(true);
      setElapsedSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const roughDur = Math.max(
          1,
          Math.round((Date.now() - startedAtRef.current) / 1000),
        );
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        chunksRef.current = [];
        cleanup();
        setIsRecording(false);
        setElapsedSec(0);

        if (blob.size === 0) {
          setErrorMessage("Rekaman kosong (0 byte). Pastikan mikrofon aktif.");
          return;
        }

        const saved = humanVoiceAudioStore.setForScene({
          projectId,
          sceneNumber: scene.sceneNumber,
          source: "recording",
          fileName: `teleprompter-scene-${scene.sceneNumber}.webm`,
          blob,
          durationSeconds: roughDur,
        });
        void measureAudioBlobDuration(blob, saved.objectUrl).then((exact) => {
          if (exact !== null && exact > 0) {
            humanVoiceAudioStore.updateDurationForScene(
              projectId,
              scene.sceneNumber,
              exact,
            );
          }
        });
        setStatusMessage(
          `Rekaman Scene ${scene.sceneNumber} tersimpan & durasi timeline otomatis tersinkronisasi!`,
        );
      };

      recorder.start(250);
      timerRef.current = setInterval(() => {
        setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }, 250);
    } catch (error) {
      cleanup();
      setIsRecording(false);
      setErrorMessage(
        error instanceof Error
          ? `Gagal mengakses mikrofon: ${error.message}`
          : "Izin mikrofon ditolak atau tidak tersedia.",
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Teleprompter Rekam Suara"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-violet-400/30 bg-[#090d18] p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.2em] text-amber-300">
              TELEPROMPTER STUDIO · REKAM SUARAKU
            </p>
            <h2 className="text-base font-semibold text-white">
              Scene {scene.sceneNumber}/{scenes.length} — {scene.label}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isRecording && recorderRef.current?.state !== "inactive") {
                recorderRef.current?.stop();
              } else {
                cleanup();
              }
              onClose();
            }}
            aria-label="Tutup Teleprompter"
            className="flex size-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 hover:text-white"
          >
            <X size={15} />
          </button>
        </div>

        {/* Arahan Emosi Akting */}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`rounded-md border px-2 py-0.5 font-semibold ${emotionMeta.badgeClass}`}
          >
            Arahan Emosi: {emotionMeta.label}
          </span>
          {scene.voiceDirection?.trim() && (
            <span className="rounded-md border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 text-indigo-200">
              Catatan Akting: {scene.voiceDirection.trim()}
            </span>
          )}
        </div>

        {/* Skrip Besar Mudah Dibaca */}
        <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#050811] p-6 text-center">
          <p className="text-lg font-bold leading-relaxed text-white sm:text-2xl">
            “{scene.narration}”
          </p>
          <p className="mt-3 text-xs text-slate-400">
            Teks Layar: <span className="text-cyan-200">{scene.onScreenText}</span>
          </p>
        </div>

        {/* VU Meter Real-Time */}
        <div className="mt-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>Level Mikrofon (VU Meter)</span>
            <span className="font-mono">
              {isRecording ? `Merekam ${formatTimecode(elapsedSec)}` : "Siap"}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 via-amber-300 to-rose-400 transition-[width] duration-75"
              style={{ width: `${vuLevel}%` }}
            />
          </div>
        </div>

        {statusMessage && (
          <p className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            <CheckCircle2 size={14} aria-hidden="true" />
            {statusMessage}
          </p>
        )}

        {errorMessage && (
          <p className="mt-3 rounded-lg border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {errorMessage}
          </p>
        )}

        {/* Kontrol Navigasi & Rekam */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={isRecording || safeIdx === 0}
            onClick={() => {
              setStatusMessage(null);
              setSceneIdx((prev) => Math.max(0, prev - 1));
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.08] disabled:opacity-35"
          >
            <ChevronLeft size={14} />
            Scene Sebelumnya
          </button>

          <button
            type="button"
            onClick={() => void handleToggleRecord()}
            className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-bold transition-colors ${
              isRecording
                ? "bg-rose-500 text-white hover:bg-rose-400"
                : "bg-amber-400 text-slate-950 hover:bg-amber-300"
            }`}
          >
            {isRecording ? (
              <>
                <Square size={13} aria-hidden="true" />
                Hentikan &amp; Simpan ({formatTimecode(elapsedSec)})
              </>
            ) : (
              <>
                <Mic size={14} aria-hidden="true" />
                Mulai Rekam Scene {scene.sceneNumber}
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isRecording || safeIdx >= scenes.length - 1}
            onClick={() => {
              setStatusMessage(null);
              setSceneIdx((prev) => Math.min(scenes.length - 1, prev + 1));
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.08] disabled:opacity-35"
          >
            Scene Berikutnya
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

export default TeleprompterModal;
