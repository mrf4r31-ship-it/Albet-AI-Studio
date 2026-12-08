import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  CheckCircle2,
  Cpu,
  Image as ImageIcon,
  KeyRound,
  Mic,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import {
  countAiImageKeyPool,
  getAiHordeApiKey,
  getCloudflareApiToken,
  getCustomAiImageConfig,
  getHuggingFaceToken,
  getPollinationsApiKey,
  hasCloudflareWorkersAiCredentials,
  hasCustomAiImageEndpoint,
  hasHuggingFaceToken,
  hasPollinationsApiKey,
  isAiHordeEnabled,
  setAiHordeApiKey,
  setAiHordeEnabled,
  setCloudflareAccountId,
  setCloudflareApiToken,
  setCustomAiImageConfig,
  setHuggingFaceToken,
  setPollinationsApiKey,
  subscribeAiImageApiKeys,
} from "../../agents/ai-image-client.ts";
import {
  PRIME_TIME_SLOT_OPTIONS,
  RAW_ASSET_SOURCE_OPTIONS,
  getAutoPilotDefaultsSnapshot,
  getRawAssetSourceLabel,
  resetAutoPilotDefaults,
  saveAutoPilotDefaults,
  subscribeAutoPilotDefaults,
  type AutoPilotPrimeTimeSlot,
  type AutoPilotRawAssetSource,
} from "../../agents/autopilot-defaults.ts";
import {
  ELEVENLABS_MODELS,
  ELEVENLABS_VOICE_PRESETS,
  clearElevenLabsApiKey,
  hasElevenLabsApiKey,
  setElevenLabsApiKey,
  subscribeElevenLabsApiKey,
  type ElevenLabsModelId,
} from "../../agents/elevenlabs-client.ts";
import {
  clearGeminiApiKey,
  hasGeminiApiKey,
  setGeminiApiKey,
  subscribeGeminiApiKey,
} from "../../agents/gemini-client.ts";
import {
  GEMINI_TTS_VOICE_PRESETS,
  type GeminiTtsVoiceName,
} from "../../agents/gemini-tts-client.ts";
import {
  DEFAULT_CLAUDE_MODEL,
  DEFAULT_OPENAI_COMPAT_BASE_URL,
  DEFAULT_OPENAI_COMPAT_MODEL,
  LLM_PROVIDER_OPTIONS,
  getMultiLlmStatusSnapshot,
  setActiveLlmProvider,
  setClaudeApiKey,
  setClaudeModel,
  setOpenAiCompatApiKey,
  setOpenAiCompatBaseUrl,
  setOpenAiCompatModel,
  subscribeMultiLlmConfig,
  type LlmProviderId,
} from "../../agents/multi-llm-client.ts";
import {
  NEURAL_VOICE_PRESETS,
  type NeuralVoiceId,
} from "../../agents/neural-tts-client.ts";
import {
  clearPexelsApiKey,
  hasPexelsApiKey,
  setPexelsApiKey,
  subscribePexelsApiKey,
} from "../../agents/pexels-client.ts";
import {
  clearPixabayApiKey,
  hasPixabayApiKey,
  setPixabayApiKey,
  subscribePixabayApiKey,
} from "../../agents/pixabay-client.ts";
import { VIDEO_STYLE_CATEGORIES } from "../../agents/reference-style-dna.ts";
import type { DeliveryChannel } from "../../agents/studio-api-client.ts";
import {
  BRIEF_DURATIONS,
  BRIEF_TONES,
  formatDurationShort,
  type BriefDurationSeconds,
  type BriefTone,
} from "../../agents/task-orchestrator.ts";
import {
  VOICE_ENGINE_OPTIONS,
  getLastUsedVoicePreferencesSnapshot,
  saveLastUsedVoicePreferences,
  subscribeLastUsedVoicePreferences,
  type VoiceEngineId,
} from "../../agents/voice-engine-store.ts";
import {
  TTS_RATE_PRESETS,
  clampTtsRate,
  isTtsSupported,
  listTtsVoices,
  subscribeTtsVoices,
  type TtsVoiceOption,
} from "./tts-player.ts";

export type SettingsTabId = "ai" | "voice" | "autopilot" | "system";

export interface StudioSettingsViewProps {
  activeTab: SettingsTabId;
  onTabChange: (tab: SettingsTabId) => void;
  reducedMotion: boolean;
  onToggleReducedMotion: () => void;
  projectCount: number;
  taskCount: number;
  eventCount: number;
  onResetStudio: () => void;
}

const SETTINGS_TABS: readonly {
  id: SettingsTabId;
  label: string;
  description: string;
  icon: typeof Cpu;
}[] = [
  {
    id: "ai",
    label: "Otak AI & Gambar",
    description: "LLM (Gemini/Claude/OpenRouter) & generator gambar AI",
    icon: Cpu,
  },
  {
    id: "voice",
    label: "Suara & Voiceover",
    description: "Edge Neural Ardi, Gemini Voice, ElevenLabs & tempo",
    icon: Mic,
  },
  {
    id: "autopilot",
    label: "Auto-Pilot & B-Roll",
    description: "Default produksi otomatis & kunci API Pixabay/Pexels",
    icon: Zap,
  },
  {
    id: "system",
    label: "Sistem & Data",
    description: "Aksesibilitas animasi, penyimpanan lokal & reset",
    icon: SlidersHorizontal,
  },
];

export function StudioSettingsView({
  activeTab,
  onTabChange,
  reducedMotion,
  onToggleReducedMotion,
  projectCount,
  taskCount,
  eventCount,
  onResetStudio,
}: StudioSettingsViewProps) {
  // External store subscriptions
  const isGeminiKeyActive = useSyncExternalStore(
    (cb) => subscribeGeminiApiKey(cb),
    () => hasGeminiApiKey(),
    () => false,
  );
  const llmStatus = useSyncExternalStore(
    (cb) => subscribeMultiLlmConfig(cb),
    () => getMultiLlmStatusSnapshot(),
    () => getMultiLlmStatusSnapshot(),
  );
  const isCloudflareImageActive = useSyncExternalStore(
    (cb) => subscribeAiImageApiKeys(cb),
    () => hasCloudflareWorkersAiCredentials(),
    () => false,
  );
  const isPollinationsKeyActive = useSyncExternalStore(
    (cb) => subscribeAiImageApiKeys(cb),
    () => hasPollinationsApiKey(),
    () => false,
  );
  const isHuggingFaceActive = useSyncExternalStore(
    (cb) => subscribeAiImageApiKeys(cb),
    () => hasHuggingFaceToken(),
    () => false,
  );
  const aiHordeActive = useSyncExternalStore(
    (cb) => subscribeAiImageApiKeys(cb),
    () => isAiHordeEnabled(),
    () => true,
  );
  const isCustomImageActive = useSyncExternalStore(
    (cb) => subscribeAiImageApiKeys(cb),
    () => hasCustomAiImageEndpoint(),
    () => false,
  );
  const isPixabayActive = useSyncExternalStore(
    (cb) => subscribePixabayApiKey(cb),
    () => hasPixabayApiKey(),
    () => false,
  );
  const isPexelsActive = useSyncExternalStore(
    (cb) => subscribePexelsApiKey(cb),
    () => hasPexelsApiKey(),
    () => false,
  );
  const isElevenLabsActive = useSyncExternalStore(
    (cb) => subscribeElevenLabsApiKey(cb),
    () => hasElevenLabsApiKey(),
    () => false,
  );
  const lastVoicePrefs = useSyncExternalStore(
    (cb) => subscribeLastUsedVoicePreferences(cb),
    () => getLastUsedVoicePreferencesSnapshot(),
    () => getLastUsedVoicePreferencesSnapshot(),
  );
  const autoPilotDefaults = useSyncExternalStore(
    (cb) => subscribeAutoPilotDefaults(cb),
    () => getAutoPilotDefaultsSnapshot(),
    () => getAutoPilotDefaultsSnapshot(),
  );

  // Local form states
  const [geminiInput, setGeminiInput] = useState("");
  const [geminiFeedback, setGeminiFeedback] = useState<string | null>(null);

  const [claudeInput, setClaudeInput] = useState("");
  const [claudeFeedback, setClaudeFeedback] = useState<string | null>(null);

  const [openAiKeyInput, setOpenAiKeyInput] = useState("");
  const [openAiBaseUrlInput, setOpenAiBaseUrlInput] = useState(
    () =>
      getMultiLlmStatusSnapshot().openAiCompatBaseUrl ||
      DEFAULT_OPENAI_COMPAT_BASE_URL,
  );
  const [openAiModelInput, setOpenAiModelInput] = useState(
    () =>
      getMultiLlmStatusSnapshot().openAiCompatModel ||
      DEFAULT_OPENAI_COMPAT_MODEL,
  );
  const [openAiFeedback, setOpenAiFeedback] = useState<string | null>(null);

  const [cloudflareAccountIdInput, setCloudflareAccountIdInput] = useState("");
  const [cloudflareTokenInput, setCloudflareTokenInput] = useState("");
  const [pollinationsKeyInput, setPollinationsKeyInput] = useState("");
  const [huggingFaceTokenInput, setHuggingFaceTokenInput] = useState("");
  const [aiHordeKeyInput, setAiHordeKeyInput] = useState("");
  const [customImageUrlInput, setCustomImageUrlInput] = useState(
    () => getCustomAiImageConfig()?.endpointUrl ?? "",
  );
  const [customImageModelInput, setCustomImageModelInput] = useState(
    () => getCustomAiImageConfig()?.model ?? "",
  );
  const [customImageKeyInput, setCustomImageKeyInput] = useState("");
  const [aiImageFeedback, setAiImageFeedback] = useState<string | null>(null);

  const [pixabayInput, setPixabayInput] = useState("");
  const [pixabayFeedback, setPixabayFeedback] = useState<string | null>(null);
  const [pexelsInput, setPexelsInput] = useState("");
  const [pexelsFeedback, setPexelsFeedback] = useState<string | null>(null);

  const [elevenLabsInput, setElevenLabsInput] = useState("");
  const [elevenLabsFeedback, setElevenLabsFeedback] = useState<string | null>(null);
  const [autoPilotFeedback, setAutoPilotFeedback] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [browserTtsVoices, setBrowserTtsVoices] = useState<TtsVoiceOption[]>(() =>
    listTtsVoices(),
  );
  useEffect(() => {
    return subscribeTtsVoices(() => setBrowserTtsVoices(listTtsVoices()));
  }, []);

  const isAiActive = isGeminiKeyActive || llmStatus.isAnyAiReady;
  const cfPoolCount = countAiImageKeyPool(getCloudflareApiToken());
  const pollinationsPoolCount = countAiImageKeyPool(getPollinationsApiKey());
  const hfPoolCount = countAiImageKeyPool(getHuggingFaceToken());
  const aiHordePoolCount = countAiImageKeyPool(getAiHordeApiKey());

  const handleSaveGemini = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = geminiInput.trim();
    if (!trimmed) {
      setGeminiFeedback("Masukkan Gemini API Key terlebih dahulu.");
      return;
    }
    if (setGeminiApiKey(trimmed)) {
      setGeminiInput("");
      setGeminiFeedback("Gemini API Key tersimpan lokal. Scriptwriter & Gemini Voice aktif.");
    } else {
      setGeminiFeedback("Gagal mengakses localStorage browser.");
    }
  };

  const handleSaveClaude = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = claudeInput.trim();
    if (!trimmed) {
      setClaudeFeedback("Masukkan Anthropic Claude API Key terlebih dahulu.");
      return;
    }
    if (setClaudeApiKey(trimmed)) {
      setActiveLlmProvider("claude");
      setClaudeInput("");
      setClaudeFeedback("Claude API Key tersimpan lokal & diaktifkan.");
    } else {
      setClaudeFeedback("Gagal mengakses localStorage browser.");
    }
  };

  const handleSaveOpenAi = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setOpenAiCompatBaseUrl(openAiBaseUrlInput || DEFAULT_OPENAI_COMPAT_BASE_URL);
    setOpenAiCompatModel(openAiModelInput || DEFAULT_OPENAI_COMPAT_MODEL);
    if (openAiKeyInput.trim()) {
      setOpenAiCompatApiKey(openAiKeyInput.trim());
      setOpenAiKeyInput("");
    }
    setActiveLlmProvider("openai_compatible");
    setOpenAiFeedback("Konfigurasi OpenAI / OpenRouter / Custom tersimpan & aktif.");
  };

  const handleSavePixabay = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = pixabayInput.trim();
    if (!trimmed) {
      setPixabayFeedback("Masukkan Pixabay API Key terlebih dahulu.");
      return;
    }
    if (setPixabayApiKey(trimmed)) {
      setPixabayInput("");
      setPixabayFeedback("Pixabay API Key tersimpan lokal. B-Roll HD otomatis aktif.");
    } else {
      setPixabayFeedback("Gagal mengakses localStorage browser.");
    }
  };

  const handleSavePexels = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = pexelsInput.trim();
    if (!trimmed) {
      setPexelsFeedback("Masukkan Pexels API Key terlebih dahulu.");
      return;
    }
    if (setPexelsApiKey(trimmed)) {
      setPexelsInput("");
      setPexelsFeedback("Pexels API Key tersimpan lokal.");
    } else {
      setPexelsFeedback("Gagal mengakses localStorage browser.");
    }
  };

  const handleSaveElevenLabs = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = elevenLabsInput.trim();
    if (!trimmed) {
      setElevenLabsFeedback("Masukkan ElevenLabs API Key terlebih dahulu.");
      return;
    }
    if (setElevenLabsApiKey(trimmed)) {
      setElevenLabsInput("");
      setElevenLabsFeedback("ElevenLabs API Key tersimpan lokal.");
    } else {
      setElevenLabsFeedback("Gagal mengakses localStorage browser.");
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.2em] text-violet-300">
            PENGATURAN STUDIO
          </p>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-white">
            Konfigurasi Albet AI Studio
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Semua API key disimpan lokal di browser Anda dan tidak pernah ditampilkan kembali.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
              isAiActive
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                : "border-amber-400/40 bg-amber-500/15 text-amber-200"
            }`}
          >
            <CheckCircle2 size={12} aria-hidden="true" />
            {isAiActive ? llmStatus.resolvedLabel : "Mode DEMO"}
          </span>
          <span className="rounded-full border border-[#252D54] bg-[#13182B] px-2.5 py-1 text-slate-300">
            Suara:{" "}
            {VOICE_ENGINE_OPTIONS.find((v) => v.id === lastVoicePrefs.voiceEngine)
              ?.label.split("(")[0]
              .trim() ?? lastVoicePrefs.voiceEngine}
          </span>
        </div>
      </header>

      {/* Clean 4-Tab Bar */}
      <div
        role="tablist"
        aria-label="Kategori pengaturan"
        className="grid grid-cols-2 gap-2 rounded-2xl border border-[#252D54] bg-[#13182B] p-1.5 sm:grid-cols-4"
      >
        {SETTINGS_TABS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(id)}
              className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                isActive
                  ? "bg-violet-600 text-white shadow-[0_0_16px_rgba(124,58,237,0.4)]"
                  : "text-slate-400 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              <Icon size={14} aria-hidden="true" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OTAK AI & GAMBAR */}
      {activeTab === "ai" && (
        <div className="space-y-4">
          {/* Provider LLM Utama */}
          <section className="space-y-4 rounded-2xl border border-[#252D54] bg-[#13182B] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                  <KeyRound size={15} className="text-violet-300" aria-hidden="true" />
                  Otak AI Penulis Naskah (LLM)
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Pilih provider utama. Jika kosong, studio berjalan otomatis di Mode DEMO lokal.
                </p>
              </div>
              <span className="rounded-full border border-white/10 bg-[#0B0E1A] px-2.5 py-1 text-[11px] font-semibold text-cyan-200">
                Aktif: {llmStatus.resolvedLabel}
              </span>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {LLM_PROVIDER_OPTIONS.map((opt) => {
                const selected = llmStatus.activeProvider === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setActiveLlmProvider(opt.id as LlmProviderId)}
                    className={`rounded-xl border p-3 text-left transition ${
                      selected
                        ? "border-violet-400/70 bg-violet-500/15 text-white"
                        : "border-[#252D54] bg-[#0B0E1A] text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    <p className="text-xs font-bold">{opt.shortLabel}</p>
                    <p className="mt-0.5 line-clamp-2 text-[10.5px] text-slate-400">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Gemini API Key (Primary) */}
            <form
              onSubmit={handleSaveGemini}
              className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="settings-gemini-key"
                  className="text-xs font-bold text-white"
                >
                  Google Gemini API Key (Rekomendasi · Gratis di AI Studio)
                </label>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                    isGeminiKeyActive
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-slate-700/60 text-slate-400"
                  }`}
                >
                  {isGeminiKeyActive ? "TERSIMPAN" : "BELUM DIISI"}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  id="settings-gemini-key"
                  type="password"
                  value={geminiInput}
                  onChange={(e) => setGeminiInput(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={
                    isGeminiKeyActive
                      ? "Key tersimpan (ketik key baru untuk mengganti)"
                      : "Tempel AIza... dari Google AI Studio"
                  }
                  className="min-w-[220px] flex-1 rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400/70 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-violet-500"
                >
                  Simpan Gemini
                </button>
                {isGeminiKeyActive && (
                  <button
                    type="button"
                    onClick={() => {
                      clearGeminiApiKey();
                      setGeminiInput("");
                      setGeminiFeedback("Gemini API Key dihapus.");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    Hapus
                  </button>
                )}
              </div>
              {geminiFeedback && (
                <p role="status" className="text-[11px] text-cyan-200">
                  {geminiFeedback}
                </p>
              )}
            </form>

            {/* Secondary LLM providers collapsed cleanly */}
            <details className="rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-4">
              <summary className="cursor-pointer text-xs font-semibold text-slate-200">
                Provider LLM Alternatif (Anthropic Claude &amp; OpenRouter / OpenAI-Compatible)
              </summary>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <form onSubmit={handleSaveClaude} className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">Anthropic Claude</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {llmStatus.hasClaudeKey ? "TERSIMPAN" : "OPSIONAL"}
                    </span>
                  </div>
                  <input
                    type="password"
                    value={claudeInput}
                    onChange={(e) => setClaudeInput(e.target.value)}
                    placeholder={llmStatus.hasClaudeKey ? "Key tersimpan" : "sk-ant-..."}
                    className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none"
                  />
                  <input
                    type="text"
                    defaultValue={llmStatus.claudeModel || DEFAULT_CLAUDE_MODEL}
                    onChange={(e) => setClaudeModel(e.target.value)}
                    placeholder={DEFAULT_CLAUDE_MODEL}
                    className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 font-mono text-[11px] text-slate-200 focus:border-violet-400/60 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 rounded-lg bg-violet-600/85 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
                    >
                      Simpan Claude
                    </button>
                    {llmStatus.hasClaudeKey && (
                      <button
                        type="button"
                        onClick={() => {
                          setClaudeApiKey("");
                          setClaudeInput("");
                          setClaudeFeedback("Claude API Key dihapus.");
                        }}
                        className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                  {claudeFeedback && (
                    <p className="text-[11px] text-cyan-200">{claudeFeedback}</p>
                  )}
                </form>

                <form onSubmit={handleSaveOpenAi} className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">
                      OpenRouter / OpenAI / Groq
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {llmStatus.hasOpenAiCompatKey ? "TERSIMPAN" : "OPSIONAL"}
                    </span>
                  </div>
                  <input
                    type="url"
                    value={openAiBaseUrlInput}
                    onChange={(e) => setOpenAiBaseUrlInput(e.target.value)}
                    placeholder={DEFAULT_OPENAI_COMPAT_BASE_URL}
                    className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 font-mono text-[11px] text-slate-200"
                  />
                  <input
                    type="text"
                    value={openAiModelInput}
                    onChange={(e) => setOpenAiModelInput(e.target.value)}
                    placeholder={DEFAULT_OPENAI_COMPAT_MODEL}
                    className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 font-mono text-[11px] text-slate-200"
                  />
                  <input
                    type="password"
                    value={openAiKeyInput}
                    onChange={(e) => setOpenAiKeyInput(e.target.value)}
                    placeholder={llmStatus.hasOpenAiCompatKey ? "Key tersimpan" : "sk-..."}
                    className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
                    >
                      Simpan OpenAI-Compat
                    </button>
                    {llmStatus.hasOpenAiCompatKey && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenAiCompatApiKey("");
                          setOpenAiKeyInput("");
                          setOpenAiFeedback("API Key OpenAI-Compatible dihapus.");
                        }}
                        className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                  {openAiFeedback && (
                    <p className="text-[11px] text-cyan-200">{openAiFeedback}</p>
                  )}
                </form>
              </div>
            </details>
          </section>

          {/* Generator Gambar AI Multi-Provider */}
          <section className="space-y-4 rounded-2xl border border-[#252D54] bg-[#13182B] p-5">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <ImageIcon size={15} className="text-cyan-300" aria-hidden="true" />
                Generator Gambar AI (Tanpa Batas · Multi-Provider)
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Secara default Pollinations &amp; AI Horde gratis sudah aktif. Isi Cloudflare FLUX.1-schnell untuk hasil paling tajam dan cepat.
              </p>
            </div>

            {aiImageFeedback && (
              <p
                role="status"
                className="rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100"
              >
                {aiImageFeedback}
              </p>
            )}

            {/* Cloudflare Workers AI (Primary recommended) */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const acc = cloudflareAccountIdInput.trim();
                const tok = cloudflareTokenInput.trim();
                if (!tok) {
                  setAiImageFeedback("Masukkan Cloudflare API Token terlebih dahulu.");
                  return;
                }
                const okAcc = acc ? setCloudflareAccountId(acc) : true;
                const okTok = setCloudflareApiToken(tok);
                if (okAcc && okTok) {
                  setCloudflareAccountIdInput("");
                  setCloudflareTokenInput("");
                  setAiImageFeedback(
                    "Cloudflare Workers AI (FLUX.1-schnell) tersimpan & menjadi prioritas gambar utama.",
                  );
                }
              }}
              className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">
                  Cloudflare Workers AI (FLUX.1-schnell · 10.000 neuron/hari gratis)
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                    isCloudflareImageActive
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-slate-700/60 text-slate-400"
                  }`}
                >
                  {isCloudflareImageActive ? `AKTIF (${cfPoolCount} key)` : "OPSIONAL"}
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={cloudflareAccountIdInput}
                  onChange={(e) => setCloudflareAccountIdInput(e.target.value)}
                  placeholder="Account ID (opsional jika format accountId:token)"
                  className="rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 font-mono text-[11px] text-white placeholder:text-slate-500"
                />
                <input
                  type="password"
                  value={cloudflareTokenInput}
                  onChange={(e) => setCloudflareTokenInput(e.target.value)}
                  placeholder="Cloudflare API Token (pisah koma untuk multi-key)"
                  className="rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="rounded-lg bg-cyan-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-cyan-500"
                >
                  Simpan Cloudflare
                </button>
                {isCloudflareImageActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setCloudflareAccountId("");
                      setCloudflareApiToken("");
                      setAiImageFeedback("Kredensial Cloudflare dihapus.");
                    }}
                    className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </form>

            {/* Provider gambar cadangan dalam accordion agar layar rapi */}
            <details className="rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-4">
              <summary className="cursor-pointer text-xs font-semibold text-slate-200">
                Provider Gambar Cadangan (Pollinations, HuggingFace, AI Horde, Custom Endpoint)
              </summary>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {/* Pollinations */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = pollinationsKeyInput.trim();
                    if (!trimmed) return;
                    if (setPollinationsApiKey(trimmed)) {
                      setPollinationsKeyInput("");
                      setAiImageFeedback("Pollinations API Key tersimpan.");
                    }
                  }}
                  className="space-y-2 rounded-lg border border-white/[0.06] bg-[#070b14] p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">Pollinations.ai</span>
                    <span className="font-mono text-[10px] text-emerald-300">
                      {isPollinationsKeyActive
                        ? `KEY (${pollinationsPoolCount})`
                        : "GRATIS AKTIF"}
                    </span>
                  </div>
                  <input
                    type="password"
                    value={pollinationsKeyInput}
                    onChange={(e) => setPollinationsKeyInput(e.target.value)}
                    placeholder="API key opsional untuk kuota prioritas"
                    className="w-full rounded-lg border border-white/12 bg-[#0B0E1A] px-2.5 py-1.5 text-xs text-white"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 rounded-lg bg-violet-600/80 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Simpan
                    </button>
                    {isPollinationsKeyActive && (
                      <button
                        type="button"
                        onClick={() => {
                          setPollinationsApiKey("");
                          setAiImageFeedback("Key Pollinations dihapus.");
                        }}
                        className="rounded-lg border border-rose-400/30 px-2 py-1 text-[11px] text-rose-200"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </form>

                {/* HuggingFace */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = huggingFaceTokenInput.trim();
                    if (!trimmed) return;
                    if (setHuggingFaceToken(trimmed)) {
                      setHuggingFaceTokenInput("");
                      setAiImageFeedback("HuggingFace Token tersimpan.");
                    }
                  }}
                  className="space-y-2 rounded-lg border border-white/[0.06] bg-[#070b14] p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">HuggingFace Inference</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {isHuggingFaceActive ? `AKTIF (${hfPoolCount})` : "OPSIONAL"}
                    </span>
                  </div>
                  <input
                    type="password"
                    value={huggingFaceTokenInput}
                    onChange={(e) => setHuggingFaceTokenInput(e.target.value)}
                    placeholder="hf_..."
                    className="w-full rounded-lg border border-white/12 bg-[#0B0E1A] px-2.5 py-1.5 text-xs text-white"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 rounded-lg bg-violet-600/80 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Simpan
                    </button>
                    {isHuggingFaceActive && (
                      <button
                        type="button"
                        onClick={() => {
                          setHuggingFaceToken("");
                          setAiImageFeedback("HuggingFace Token dihapus.");
                        }}
                        className="rounded-lg border border-rose-400/30 px-2 py-1 text-[11px] text-rose-200"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </form>

                {/* AI Horde */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = aiHordeKeyInput.trim();
                    if (!trimmed) return;
                    if (setAiHordeApiKey(trimmed)) {
                      setAiHordeKeyInput("");
                      setAiImageFeedback("AI Horde API Key tersimpan.");
                    }
                  }}
                  className="space-y-2 rounded-lg border border-white/[0.06] bg-[#070b14] p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">AI Horde (Komunitas)</span>
                    <button
                      type="button"
                      onClick={() => setAiHordeEnabled(!aiHordeActive)}
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        aiHordeActive
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-slate-700/60 text-slate-400"
                      }`}
                    >
                      {aiHordeActive
                        ? aiHordePoolCount > 0
                          ? `ON (${aiHordePoolCount} key)`
                          : "ON (Anonim)"
                        : "OFF"}
                    </button>
                  </div>
                  <input
                    type="password"
                    value={aiHordeKeyInput}
                    onChange={(e) => setAiHordeKeyInput(e.target.value)}
                    placeholder="API key AI Horde (opsional)"
                    className="w-full rounded-lg border border-white/12 bg-[#0B0E1A] px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-violet-600/80 px-2.5 py-1 text-[11px] font-semibold text-white"
                  >
                    Simpan Key AI Horde
                  </button>
                </form>

                {/* Custom Image Endpoint */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!customImageUrlInput.trim()) {
                      setAiImageFeedback("Isi URL endpoint gambar kustom terlebih dahulu.");
                      return;
                    }
                    setCustomAiImageConfig({
                      endpointUrl: customImageUrlInput.trim(),
                      model: customImageModelInput.trim(),
                      apiKey: customImageKeyInput.trim() || undefined,
                    });
                    setCustomImageKeyInput("");
                    setAiImageFeedback("Custom AI Image endpoint tersimpan.");
                  }}
                  className="space-y-2 rounded-lg border border-white/[0.06] bg-[#070b14] p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">Custom OpenAI-Image API</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {isCustomImageActive ? "AKTIF" : "OPSIONAL"}
                    </span>
                  </div>
                  <input
                    type="url"
                    value={customImageUrlInput}
                    onChange={(e) => setCustomImageUrlInput(e.target.value)}
                    placeholder="https://.../v1/images/generations"
                    className="w-full rounded-lg border border-white/12 bg-[#0B0E1A] px-2.5 py-1.5 font-mono text-[11px] text-white"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={customImageModelInput}
                      onChange={(e) => setCustomImageModelInput(e.target.value)}
                      placeholder="Model (opsional)"
                      className="rounded-lg border border-white/12 bg-[#0B0E1A] px-2 py-1 text-[11px] text-white"
                    />
                    <input
                      type="password"
                      value={customImageKeyInput}
                      onChange={(e) => setCustomImageKeyInput(e.target.value)}
                      placeholder="API Key"
                      className="rounded-lg border border-white/12 bg-[#0B0E1A] px-2 py-1 text-[11px] text-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 rounded-lg bg-cyan-600/85 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Simpan
                    </button>
                    {isCustomImageActive && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomAiImageConfig(null);
                          setCustomImageUrlInput("");
                          setCustomImageModelInput("");
                          setAiImageFeedback("Custom endpoint dihapus.");
                        }}
                        className="rounded-lg border border-rose-400/30 px-2 py-1 text-[11px] text-rose-200"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </form>
              </div>
            </details>
          </section>
        </div>
      )}

      {/* TAB 2: SUARA & VOICEOVER */}
      {activeTab === "voice" && (
        <section className="space-y-5 rounded-2xl border border-[#252D54] bg-[#13182B] p-5">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <Mic size={15} className="text-cyan-300" aria-hidden="true" />
              Mesin Suara &amp; Karakter Default
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Otomatis dipakai oleh Editor Video &amp; Auto-Pilot. Edge Neural (Ardi/Gadis) gratis tanpa API key.
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {VOICE_ENGINE_OPTIONS.map((opt) => {
              const selected = lastVoicePrefs.voiceEngine === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    saveLastUsedVoicePreferences({
                      voiceEngine: opt.id as VoiceEngineId,
                    })
                  }
                  className={`rounded-xl border p-3 text-left transition ${
                    selected
                      ? "border-cyan-400/70 bg-cyan-500/15 text-white"
                      : "border-[#252D54] bg-[#0B0E1A] text-slate-300 hover:border-slate-500"
                  }`}
                >
                  <p className="text-xs font-bold">{opt.shortLabel}</p>
                  <p className="mt-0.5 line-clamp-2 text-[10.5px] text-slate-400">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {/* Edge Neural Character */}
            <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3.5">
              <label
                htmlFor="settings-edge-voice"
                className="block text-xs font-semibold text-white"
              >
                Karakter Edge Neural (Gratis)
              </label>
              <select
                id="settings-edge-voice"
                value={lastVoicePrefs.edgeVoice}
                onChange={(e) =>
                  saveLastUsedVoicePreferences({
                    edgeVoice: e.target.value as NeuralVoiceId,
                  })
                }
                className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white"
              >
                {NEURAL_VOICE_PRESETS.map((v) => (
                  <option key={v.voiceId} value={v.voiceId}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Gemini Native TTS Character */}
            <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3.5">
              <label
                htmlFor="settings-gemini-voice"
                className="block text-xs font-semibold text-white"
              >
                Karakter Gemini AI Voice
              </label>
              <select
                id="settings-gemini-voice"
                value={lastVoicePrefs.geminiVoice}
                onChange={(e) =>
                  saveLastUsedVoicePreferences({
                    geminiVoice: e.target.value as GeminiTtsVoiceName,
                  })
                }
                className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white"
              >
                {GEMINI_TTS_VOICE_PRESETS.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.label} — {v.style}
                  </option>
                ))}
              </select>
            </div>

            {/* Speed / Rate */}
            <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">Tempo Bicara Default</span>
                <span className="font-mono font-bold text-cyan-300">
                  {lastVoicePrefs.ttsRate.toFixed(2)}x
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TTS_RATE_PRESETS.map((rate) => {
                  const active = Math.abs(lastVoicePrefs.ttsRate - rate) < 0.01;
                  return (
                    <button
                      key={rate}
                      type="button"
                      onClick={() =>
                        saveLastUsedVoicePreferences({ ttsRate: clampTtsRate(rate) })
                      }
                      className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                        active
                          ? "border-cyan-400 bg-cyan-500/20 text-cyan-100"
                          : "border-white/10 bg-[#070b14] text-slate-400 hover:text-white"
                      }`}
                    >
                      {rate.toFixed(2)}x
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Browser TTS fallback */}
            <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3.5">
              <label
                htmlFor="settings-browser-voice"
                className="block text-xs font-semibold text-white"
              >
                Suara Web Speech Browser (Fallback Offline)
              </label>
              <select
                id="settings-browser-voice"
                disabled={!isTtsSupported() || browserTtsVoices.length === 0}
                value={lastVoicePrefs.webSpeechVoiceURI ?? ""}
                onChange={(e) =>
                  saveLastUsedVoicePreferences({
                    webSpeechVoiceURI: e.target.value || undefined,
                  })
                }
                className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white disabled:opacity-50"
              >
                <option value="">Otomatis (Indonesia prioritas)</option>
                {browserTtsVoices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* ElevenLabs Optional */}
          <details className="rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-4">
            <summary className="cursor-pointer text-xs font-semibold text-slate-200">
              ElevenLabs Premium Voice ({isElevenLabsActive ? "Key Tersimpan" : "Opsional"})
            </summary>
            <div className="mt-3 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  value={lastVoicePrefs.elevenLabsVoice}
                  onChange={(e) =>
                    saveLastUsedVoicePreferences({ elevenLabsVoice: e.target.value })
                  }
                  className="rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white"
                >
                  {ELEVENLABS_VOICE_PRESETS.map((v) => (
                    <option key={v.voiceId} value={v.voiceId}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <select
                  value={lastVoicePrefs.elevenLabsModel}
                  onChange={(e) =>
                    saveLastUsedVoicePreferences({
                      elevenLabsModel: e.target.value as ElevenLabsModelId,
                    })
                  }
                  className="rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white"
                >
                  {ELEVENLABS_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <form onSubmit={handleSaveElevenLabs} className="flex flex-wrap gap-2">
                <input
                  type="password"
                  value={elevenLabsInput}
                  onChange={(e) => setElevenLabsInput(e.target.value)}
                  placeholder={
                    isElevenLabsActive
                      ? "Key tersimpan (ketik key baru untuk mengganti)"
                      : "Tempel ElevenLabs API Key..."
                  }
                  className="min-w-[200px] flex-1 rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-violet-500"
                >
                  Simpan Key
                </button>
                {isElevenLabsActive && (
                  <button
                    type="button"
                    onClick={() => {
                      clearElevenLabsApiKey();
                      setElevenLabsFeedback("ElevenLabs API Key dihapus.");
                    }}
                    className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
                  >
                    Hapus
                  </button>
                )}
              </form>
              {elevenLabsFeedback && (
                <p className="text-[11px] text-cyan-200">{elevenLabsFeedback}</p>
              )}
            </div>
          </details>
        </section>
      )}

      {/* TAB 3: AUTO-PILOT & B-ROLL */}
      {activeTab === "autopilot" && (
        <div className="space-y-4">
          <section className="space-y-4 rounded-2xl border border-[#252D54] bg-[#13182B] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Sparkles size={15} className="text-emerald-300" aria-hidden="true" />
                  Default Produksi Auto-Pilot
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Sumber aset saat ini: <strong>{getRawAssetSourceLabel(autoPilotDefaults.rawAssetSource)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetAutoPilotDefaults();
                  setAutoPilotFeedback("Default Auto-Pilot dikembalikan ke rekomendasi awal.");
                }}
                className="rounded-lg border border-white/10 bg-[#0B0E1A] px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:text-white"
              >
                Reset Rekomendasi
              </button>
            </div>

            {autoPilotFeedback && (
              <p role="status" className="text-xs text-emerald-300">
                {autoPilotFeedback}
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {/* Rasio */}
              <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3">
                <span className="text-[11px] font-semibold text-slate-300">Rasio Default</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(["9:16", "16:9"] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => saveAutoPilotDefaults({ aspectRatio: ratio })}
                      className={`rounded-lg border py-1.5 text-xs font-bold ${
                        autoPilotDefaults.aspectRatio === ratio
                          ? "border-violet-400 bg-violet-500/20 text-white"
                          : "border-white/10 bg-[#070b14] text-slate-400"
                      }`}
                    >
                      {ratio === "9:16" ? "9:16 Shorts" : "16:9 YouTube"}
                    </button>
                  ))}
                </div>
              </div>

              {/* Durasi */}
              <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3">
                <label
                  htmlFor="settings-ap-duration"
                  className="block text-[11px] font-semibold text-slate-300"
                >
                  Durasi Default
                </label>
                <select
                  id="settings-ap-duration"
                  value={autoPilotDefaults.durationSeconds}
                  onChange={(e) =>
                    saveAutoPilotDefaults({
                      durationSeconds: Number(e.target.value) as BriefDurationSeconds,
                    })
                  }
                  className="w-full rounded-lg border border-white/12 bg-[#070b14] px-2.5 py-1.5 text-xs text-white"
                >
                  {BRIEF_DURATIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {formatDurationShort(sec)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Nada */}
              <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3">
                <label
                  htmlFor="settings-ap-tone"
                  className="block text-[11px] font-semibold text-slate-300"
                >
                  Nada Narasi
                </label>
                <select
                  id="settings-ap-tone"
                  value={autoPilotDefaults.tone}
                  onChange={(e) =>
                    saveAutoPilotDefaults({ tone: e.target.value as BriefTone })
                  }
                  className="w-full rounded-lg border border-white/12 bg-[#070b14] px-2.5 py-1.5 text-xs text-white"
                >
                  {BRIEF_TONES.map((tone) => (
                    <option key={tone} value={tone}>
                      {tone}
                    </option>
                  ))}
                </select>
              </div>

              {/* Sumber Aset */}
              <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3">
                <label
                  htmlFor="settings-ap-source"
                  className="block text-[11px] font-semibold text-slate-300"
                >
                  Sumber Visual Utama
                </label>
                <select
                  id="settings-ap-source"
                  value={autoPilotDefaults.rawAssetSource}
                  onChange={(e) =>
                    saveAutoPilotDefaults({
                      rawAssetSource: e.target.value as AutoPilotRawAssetSource,
                    })
                  }
                  className="w-full rounded-lg border border-white/12 bg-[#070b14] px-2.5 py-1.5 text-xs text-white"
                >
                  {RAW_ASSET_SOURCE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Gaya Video */}
              <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3">
                <label
                  htmlFor="settings-ap-style"
                  className="block text-[11px] font-semibold text-slate-300"
                >
                  Kategori Gaya Video
                </label>
                <select
                  id="settings-ap-style"
                  value={autoPilotDefaults.videoStyleCategory}
                  onChange={(e) =>
                    saveAutoPilotDefaults({
                      videoStyleCategory:
                        e.target.value as typeof autoPilotDefaults.videoStyleCategory,
                    })
                  }
                  className="w-full rounded-lg border border-white/12 bg-[#070b14] px-2.5 py-1.5 text-xs text-white"
                >
                  {VIDEO_STYLE_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Jam Prime Time WIB */}
              <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-3">
                <label
                  htmlFor="settings-ap-slot"
                  className="block text-[11px] font-semibold text-slate-300"
                >
                  Slot Tayang Prime-Time WIB
                </label>
                <select
                  id="settings-ap-slot"
                  value={autoPilotDefaults.primeTimeSlot}
                  onChange={(e) =>
                    saveAutoPilotDefaults({
                      primeTimeSlot: e.target.value as AutoPilotPrimeTimeSlot,
                    })
                  }
                  className="w-full rounded-lg border border-white/12 bg-[#070b14] px-2.5 py-1.5 text-xs text-white"
                >
                  {PRIME_TIME_SLOT_OPTIONS.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {slot.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0B0E1A] px-3 py-2.5 text-xs text-slate-200">
                <span>Tunggu ACC CEO sebelum publish</span>
                <input
                  type="checkbox"
                  checked={autoPilotDefaults.holdForReviewBeforePublish}
                  onChange={(e) =>
                    saveAutoPilotDefaults({
                      holdForReviewBeforePublish: e.target.checked,
                    })
                  }
                  className="accent-violet-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0B0E1A] px-3 py-2.5 text-xs text-slate-200">
                <span>Otomatis Render .webm</span>
                <input
                  type="checkbox"
                  checked={autoPilotDefaults.autoRenderWebm}
                  onChange={(e) =>
                    saveAutoPilotDefaults({ autoRenderWebm: e.target.checked })
                  }
                  className="accent-violet-500"
                />
              </label>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0B0E1A] px-3 py-2 text-xs text-slate-200">
                <span>Saluran Publish</span>
                <select
                  value={autoPilotDefaults.deliveryChannel}
                  onChange={(e) =>
                    saveAutoPilotDefaults({
                      deliveryChannel: e.target.value as DeliveryChannel,
                    })
                  }
                  className="rounded border border-white/10 bg-[#070b14] px-2 py-1 text-[11px] text-white"
                >
                  <option value="local_queue">Antrean Lokal</option>
                  <option value="webhook">Webhook</option>
                  <option value="official_api">API Resmi</option>
                </select>
              </div>
            </div>
          </section>

          {/* B-Roll Stock API Keys */}
          <section className="grid gap-4 rounded-2xl border border-[#252D54] bg-[#13182B] p-5 md:grid-cols-2">
            <form onSubmit={handleSavePixabay} className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="settings-pixabay-key" className="text-xs font-bold text-white">
                  Pixabay API Key (B-Roll Utama)
                </label>
                <span className="font-mono text-[10px] text-emerald-300">
                  {isPixabayActive ? "AKTIF" : "OPSIONAL"}
                </span>
              </div>
              <input
                id="settings-pixabay-key"
                type="password"
                value={pixabayInput}
                onChange={(e) => setPixabayInput(e.target.value)}
                placeholder={isPixabayActive ? "Key tersimpan" : "Masukkan Pixabay API Key..."}
                className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  Simpan Pixabay
                </button>
                {isPixabayActive && (
                  <button
                    type="button"
                    onClick={() => {
                      clearPixabayApiKey();
                      setPixabayFeedback("Pixabay API Key dihapus.");
                    }}
                    className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200"
                  >
                    Hapus
                  </button>
                )}
              </div>
              {pixabayFeedback && (
                <p className="text-[11px] text-cyan-200">{pixabayFeedback}</p>
              )}
            </form>

            <form onSubmit={handleSavePexels} className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="settings-pexels-key" className="text-xs font-bold text-white">
                  Pexels API Key (B-Roll Cadangan)
                </label>
                <span className="font-mono text-[10px] text-cyan-300">
                  {isPexelsActive ? "AKTIF" : "OPSIONAL"}
                </span>
              </div>
              <input
                id="settings-pexels-key"
                type="password"
                value={pexelsInput}
                onChange={(e) => setPexelsInput(e.target.value)}
                placeholder={isPexelsActive ? "Key tersimpan" : "Masukkan Pexels API Key..."}
                className="w-full rounded-lg border border-white/12 bg-[#070b14] px-3 py-2 text-xs text-white"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
                >
                  Simpan Pexels
                </button>
                {isPexelsActive && (
                  <button
                    type="button"
                    onClick={() => {
                      clearPexelsApiKey();
                      setPexelsFeedback("Pexels API Key dihapus.");
                    }}
                    className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200"
                  >
                    Hapus
                  </button>
                )}
              </div>
              {pexelsFeedback && (
                <p className="text-[11px] text-cyan-200">{pexelsFeedback}</p>
              )}
            </form>
          </section>
        </div>
      )}

      {/* TAB 4: SISTEM & DATA */}
      {activeTab === "system" && (
        <section className="space-y-4 rounded-2xl border border-[#252D54] bg-[#13182B] p-5">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-4">
            <div>
              <p className="text-xs font-bold text-white">Kurangi Animasi Antarmuka</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Menghormati prefers-reduced-motion sistem dan menonaktifkan animasi kantor virtual.
              </p>
            </div>
            <button
              type="button"
              aria-pressed={reducedMotion}
              onClick={onToggleReducedMotion}
              className={`shrink-0 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition ${
                reducedMotion
                  ? "border-violet-400/50 bg-violet-500/20 text-violet-100"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:text-white"
              }`}
            >
              {reducedMotion ? "Aktif" : "Nonaktif"}
            </button>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#0B0E1A] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-white">Penyimpanan Lokal Browser</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {projectCount} proyek · {taskCount} tugas · {eventCount} log aktivitas tersimpan di localStorage.
                </p>
              </div>
              {confirmReset ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onResetStudio();
                      setConfirmReset(false);
                    }}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500"
                  >
                    Ya, Hapus Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/10 px-3.5 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  Reset Studio
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export default StudioSettingsView;
