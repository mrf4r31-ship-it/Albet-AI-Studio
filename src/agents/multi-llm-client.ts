import type { TaskError } from "./agent-types.ts";
import {
  buildScriptPrompt,
  generateScriptWithGemini,
  getGeminiApiKey,
  parseStructuredScriptJson,
  toGeminiTaskError,
  type GeminiScriptResult,
  type GeminiStorageLike,
  type GenerateScriptWithGeminiOptions,
} from "./gemini-client.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import type { WorkerBriefInput } from "./workers/scriptwriter.worker.ts";

export type LlmProviderId = "gemini" | "claude" | "openai_compatible";

export interface LlmProviderMeta {
  id: LlmProviderId;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
  defaultModel: string;
  modelPresets: readonly { id: string; label: string }[];
}

export const CLAUDE_API_URL = "https://api.anthropic.com/v1/messages";
export const DEFAULT_CLAUDE_MODEL = "claude-sonnet-4-5-20250929";
export const DEFAULT_OPENAI_COMPAT_BASE_URL = "https://openrouter.ai/api/v1";
export const DEFAULT_OPENAI_COMPAT_MODEL = "anthropic/claude-3.7-sonnet";

export const LLM_PROVIDER_OPTIONS: readonly LlmProviderMeta[] = [
  {
    id: "gemini",
    label: "Google Gemini (Auto-Discovery Flash)",
    shortLabel: "Gemini",
    badge: "Default",
    description:
      "Cepat & hemat kuota via Google AI Studio (otomatis mendeteksi model Flash aktif).",
    defaultModel: "gemini-2.5-flash",
    modelPresets: [
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash (Auto)" },
      { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash Lite" },
    ],
  },
  {
    id: "claude",
    label: "Anthropic Claude (Sonnet / Haiku)",
    shortLabel: "Claude",
    badge: "Storytelling Pro",
    description:
      "Naskah viral super natural, anti-klise AI, & struktur narasi tajam via Anthropic Messages API.",
    defaultModel: DEFAULT_CLAUDE_MODEL,
    modelPresets: [
      { id: "claude-sonnet-4-5-20250929", label: "Claude Sonnet 4.5 (Rekomendasi)" },
      { id: "claude-3-7-sonnet-latest", label: "Claude 3.7 Sonnet" },
      { id: "claude-3-5-haiku-latest", label: "Claude 3.5 Haiku (Cepat)" },
    ],
  },
  {
    id: "openai_compatible",
    label: "OpenAI / OpenRouter / DeepSeek / Ollama",
    shortLabel: "OpenAI / Router",
    badge: "Multi-Model",
    description:
      "Hubungkan GPT-4.1, Claude via OpenRouter, DeepSeek, Groq, atau model lokal Ollama melalui endpoint OpenAI-compatible.",
    defaultModel: DEFAULT_OPENAI_COMPAT_MODEL,
    modelPresets: [
      { id: "anthropic/claude-3.7-sonnet", label: "OpenRouter · Claude 3.7 Sonnet" },
      { id: "google/gemini-2.5-flash", label: "OpenRouter · Gemini 2.5 Flash" },
      { id: "gpt-4.1-mini", label: "OpenAI · GPT-4.1 Mini" },
      { id: "gpt-4o", label: "OpenAI · GPT-4o" },
      { id: "deepseek-chat", label: "DeepSeek · DeepSeek Chat" },
    ],
  },
] as const;

export const ACTIVE_LLM_PROVIDER_STORAGE_KEY = "albet_ai_studio_active_llm_provider";
export const CLAUDE_API_KEY_STORAGE_KEY = "albet_ai_studio_claude_api_key";
export const CLAUDE_MODEL_STORAGE_KEY = "albet_ai_studio_claude_model";
export const OPENAI_COMPAT_API_KEY_STORAGE_KEY = "albet_ai_studio_openai_compat_api_key";
export const OPENAI_COMPAT_BASE_URL_STORAGE_KEY = "albet_ai_studio_openai_compat_base_url";
export const OPENAI_COMPAT_MODEL_STORAGE_KEY = "albet_ai_studio_openai_compat_model";

type LlmConfigListener = () => void;
const listeners = new Set<LlmConfigListener>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeMultiLlmConfig(listener: LlmConfigListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getDefaultStorage(): GeminiStorageLike | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      const storage = globalThis.localStorage;
      if (
        storage &&
        typeof storage.getItem === "function" &&
        typeof storage.setItem === "function" &&
        typeof storage.removeItem === "function"
      ) {
        return storage;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function resolveStorage(storage?: GeminiStorageLike | null): GeminiStorageLike | null {
  return storage !== undefined ? storage : getDefaultStorage();
}

export function isValidLlmProviderId(value: unknown): value is LlmProviderId {
  return value === "gemini" || value === "claude" || value === "openai_compatible";
}

export function getActiveLlmProvider(storage?: GeminiStorageLike | null): LlmProviderId {
  const target = resolveStorage(storage);
  if (!target) return "gemini";
  try {
    const raw = target.getItem(ACTIVE_LLM_PROVIDER_STORAGE_KEY);
    return isValidLlmProviderId(raw) ? raw : "gemini";
  } catch {
    return "gemini";
  }
}

export function setActiveLlmProvider(
  provider: LlmProviderId,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    target.setItem(ACTIVE_LLM_PROVIDER_STORAGE_KEY, provider);
    emitChange();
    return true;
  } catch {
    return false;
  }
}

export function getClaudeApiKey(storage?: GeminiStorageLike | null): string | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(CLAUDE_API_KEY_STORAGE_KEY)?.trim() ?? "";
    return raw.length > 0 ? raw : null;
  } catch {
    return null;
  }
}

export function setClaudeApiKey(
  apiKey: string,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      target.removeItem(CLAUDE_API_KEY_STORAGE_KEY);
    } else {
      target.setItem(CLAUDE_API_KEY_STORAGE_KEY, trimmed);
    }
    emitChange();
    return true;
  } catch {
    return false;
  }
}

export function getClaudeModel(storage?: GeminiStorageLike | null): string {
  const target = resolveStorage(storage);
  if (!target) return DEFAULT_CLAUDE_MODEL;
  try {
    const raw = target.getItem(CLAUDE_MODEL_STORAGE_KEY)?.trim() ?? "";
    return raw.length > 0 ? raw : DEFAULT_CLAUDE_MODEL;
  } catch {
    return DEFAULT_CLAUDE_MODEL;
  }
}

export function setClaudeModel(
  model: string,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    const trimmed = model.trim() || DEFAULT_CLAUDE_MODEL;
    target.setItem(CLAUDE_MODEL_STORAGE_KEY, trimmed);
    emitChange();
    return true;
  } catch {
    return false;
  }
}

export function getOpenAiCompatApiKey(storage?: GeminiStorageLike | null): string | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(OPENAI_COMPAT_API_KEY_STORAGE_KEY)?.trim() ?? "";
    return raw.length > 0 ? raw : null;
  } catch {
    return null;
  }
}

export function setOpenAiCompatApiKey(
  apiKey: string,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      target.removeItem(OPENAI_COMPAT_API_KEY_STORAGE_KEY);
    } else {
      target.setItem(OPENAI_COMPAT_API_KEY_STORAGE_KEY, trimmed);
    }
    emitChange();
    return true;
  } catch {
    return false;
  }
}

export function getOpenAiCompatBaseUrl(storage?: GeminiStorageLike | null): string {
  const target = resolveStorage(storage);
  if (!target) return DEFAULT_OPENAI_COMPAT_BASE_URL;
  try {
    const raw = target.getItem(OPENAI_COMPAT_BASE_URL_STORAGE_KEY)?.trim() ?? "";
    return raw.length > 0 ? raw.replace(/\/+$/, "") : DEFAULT_OPENAI_COMPAT_BASE_URL;
  } catch {
    return DEFAULT_OPENAI_COMPAT_BASE_URL;
  }
}

export function setOpenAiCompatBaseUrl(
  baseUrl: string,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    const trimmed = baseUrl.trim().replace(/\/+$/, "") || DEFAULT_OPENAI_COMPAT_BASE_URL;
    target.setItem(OPENAI_COMPAT_BASE_URL_STORAGE_KEY, trimmed);
    emitChange();
    return true;
  } catch {
    return false;
  }
}

export function getOpenAiCompatModel(storage?: GeminiStorageLike | null): string {
  const target = resolveStorage(storage);
  if (!target) return DEFAULT_OPENAI_COMPAT_MODEL;
  try {
    const raw = target.getItem(OPENAI_COMPAT_MODEL_STORAGE_KEY)?.trim() ?? "";
    return raw.length > 0 ? raw : DEFAULT_OPENAI_COMPAT_MODEL;
  } catch {
    return DEFAULT_OPENAI_COMPAT_MODEL;
  }
}

export function setOpenAiCompatModel(
  model: string,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    const trimmed = model.trim() || DEFAULT_OPENAI_COMPAT_MODEL;
    target.setItem(OPENAI_COMPAT_MODEL_STORAGE_KEY, trimmed);
    emitChange();
    return true;
  } catch {
    return false;
  }
}

export interface MultiLlmStatusSnapshot {
  activeProvider: LlmProviderId;
  hasGeminiKey: boolean;
  hasClaudeKey: boolean;
  hasOpenAiCompatKey: boolean;
  claudeModel: string;
  openAiCompatBaseUrl: string;
  openAiCompatModel: string;
  isAnyAiReady: boolean;
  resolvedProvider: LlmProviderId | null;
  resolvedLabel: string;
}

let cachedSnapshotKey = "";
let cachedSnapshot: MultiLlmStatusSnapshot | null = null;

export function getMultiLlmStatusSnapshot(
  storage?: GeminiStorageLike | null,
): MultiLlmStatusSnapshot {
  const activeProvider = getActiveLlmProvider(storage);
  const hasGeminiKey = Boolean(getGeminiApiKey(storage));
  const hasClaudeKey = Boolean(getClaudeApiKey(storage));
  const hasOpenAiCompatKey = Boolean(getOpenAiCompatApiKey(storage));
  const claudeModel = getClaudeModel(storage);
  const openAiCompatBaseUrl = getOpenAiCompatBaseUrl(storage);
  const openAiCompatModel = getOpenAiCompatModel(storage);

  const isLocalOllama = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(
    openAiCompatBaseUrl,
  );
  const openAiReady = hasOpenAiCompatKey || isLocalOllama;

  let resolvedProvider: LlmProviderId | null = null;
  if (activeProvider === "claude" && hasClaudeKey) {
    resolvedProvider = "claude";
  } else if (activeProvider === "openai_compatible" && openAiReady) {
    resolvedProvider = "openai_compatible";
  } else if (activeProvider === "gemini" && hasGeminiKey) {
    resolvedProvider = "gemini";
  } else if (hasClaudeKey) {
    resolvedProvider = "claude";
  } else if (hasGeminiKey) {
    resolvedProvider = "gemini";
  } else if (openAiReady) {
    resolvedProvider = "openai_compatible";
  }

  const resolvedLabel =
    resolvedProvider === "claude"
      ? `Claude (${claudeModel})`
      : resolvedProvider === "openai_compatible"
        ? `${openAiCompatModel}`
        : resolvedProvider === "gemini"
          ? "Gemini Flash"
          : "Mode DEMO";

  const key = `${activeProvider}|${hasGeminiKey}|${hasClaudeKey}|${hasOpenAiCompatKey}|${claudeModel}|${openAiCompatBaseUrl}|${openAiCompatModel}|${resolvedProvider}`;
  if (storage === undefined && cachedSnapshot && cachedSnapshotKey === key) {
    return cachedSnapshot;
  }

  const snap: MultiLlmStatusSnapshot = {
    activeProvider,
    hasGeminiKey,
    hasClaudeKey,
    hasOpenAiCompatKey: openAiReady,
    claudeModel,
    openAiCompatBaseUrl,
    openAiCompatModel,
    isAnyAiReady: resolvedProvider !== null,
    resolvedProvider,
    resolvedLabel,
  };

  if (storage === undefined) {
    cachedSnapshotKey = key;
    cachedSnapshot = snap;
  }
  return snap;
}

const SENSITIVE_KEY_PATTERN =
  /\b(AIza[0-9A-Za-z_-]{10,}|sk-ant-[a-zA-Z0-9_-]{8,}|sk-or-[a-zA-Z0-9_-]{8,}|sk-[a-zA-Z0-9_-]{8,}|Bearer\s+[a-zA-Z0-9._-]+)\b/g;

function sanitizeLlmErrorText(text: string, apiKey?: string): string {
  let clean = text.replace(SENSITIVE_KEY_PATTERN, "[REDACTED]");
  if (apiKey && apiKey.length >= 6) {
    clean = clean.split(apiKey).join("[REDACTED]");
  }
  return clean;
}

export class MultiLlmClientError extends Error {
  readonly taskError: TaskError;

  constructor(taskError: TaskError) {
    super(taskError.message);
    this.name = "MultiLlmClientError";
    this.taskError = taskError;
  }
}

export function toMultiLlmTaskError(error: unknown, apiKey?: string): TaskError {
  if (error instanceof MultiLlmClientError) {
    return {
      ...error.taskError,
      message: sanitizeLlmErrorText(error.taskError.message, apiKey),
    };
  }
  return toGeminiTaskError(error, apiKey);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function canUseLocalLlmProxy(): boolean {
  const maybeWindow = (
    globalThis as unknown as {
      window?: { location?: { hostname?: string } };
    }
  ).window;
  const host = maybeWindow?.location?.hostname ?? "";
  return host === "localhost" || host === "127.0.0.1";
}

function parseProviderErrorMessage(bodyText: string, apiKey?: string): string {
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (isPlainRecord(parsed)) {
      if (isPlainRecord(parsed.error) && typeof parsed.error.message === "string") {
        return sanitizeLlmErrorText(parsed.error.message, apiKey).slice(0, 180);
      }
      if (typeof parsed.message === "string") {
        return sanitizeLlmErrorText(parsed.message, apiKey).slice(0, 180);
      }
    }
  } catch {
    // Non-JSON error body
  }
  if (bodyText.trim().startsWith("{")) {
    return "";
  }
  return sanitizeLlmErrorText(bodyText.trim(), apiKey).slice(0, 160);
}

export interface GenerateScriptWithMultiLlmOptions
  extends GenerateScriptWithGeminiOptions {
  provider?: LlmProviderId;
  claudeApiKey?: string;
  claudeModel?: string;
  openAiCompatApiKey?: string;
  openAiCompatBaseUrl?: string;
  openAiCompatModel?: string;
  useProxy?: boolean;
}

export async function generateScriptWithClaude(
  brief: WorkerBriefInput,
  options: GenerateScriptWithMultiLlmOptions = {},
): Promise<GeminiScriptResult> {
  const apiKey = options.claudeApiKey?.trim() || getClaudeApiKey(options.storage) || "";
  if (!apiKey) {
    throw new MultiLlmClientError({
      code: "CLAUDE_API_KEY_MISSING",
      message:
        "Claude (Anthropic) API Key belum diatur. Simpan API Key di Pengaturan untuk menggunakan Claude.",
      retryable: false,
    });
  }

  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    throw new MultiLlmClientError({
      code: "CLAUDE_FETCH_UNAVAILABLE",
      message: "API fetch tidak tersedia untuk menghubungi Claude API.",
      retryable: false,
    });
  }

  const model = options.claudeModel?.trim() || getClaudeModel(options.storage);
  const prompt = buildScriptPrompt(brief);
  const useProxy = options.useProxy ?? (!options.fetchImpl && canUseLocalLlmProxy());
  const timeoutMs = options.timeoutMs ?? (brief.durationSeconds >= 180 ? 55_000 : 35_000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onAbort, { once: true });

  const claudePayload = {
    model,
    max_tokens: brief.durationSeconds >= 180 ? 4096 : 2048,
    temperature: 0.7,
    system:
      "Anda adalah Scriptwriter video viral profesional Bahasa Indonesia untuk Albet AI Studio. Kembalikan HANYA JSON valid sesuai format diminta tanpa markdown fence.",
    messages: [{ role: "user", content: prompt }],
  };

  try {
    const response = useProxy
      ? await fetchImpl("/api/llm-proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetUrl: CLAUDE_API_URL,
            headers: {
              "Content-Type": "application/json",
              "x-api-key": apiKey,
              "anthropic-version": "2023-06-01",
            },
            body: claudePayload,
          }),
          signal: controller.signal,
        })
      : await fetchImpl(CLAUDE_API_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true",
          },
          body: JSON.stringify(claudePayload),
          signal: controller.signal,
        });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      const detail = parseProviderErrorMessage(errBody, apiKey);
      const suffix = detail ? ` (${detail})` : "";
      if (response.status === 401 || response.status === 403) {
        throw new MultiLlmClientError({
          code: "CLAUDE_INVALID_API_KEY",
          message: `Claude API Key tidak valid atau akses ditolak (HTTP ${response.status})${suffix}.`,
          retryable: false,
        });
      }
      if (response.status === 429) {
        throw new MultiLlmClientError({
          code: "CLAUDE_RATE_LIMIT",
          message: `Kuota / rate limit Claude (${model}) tercapai (HTTP 429)${suffix}.`,
          retryable: true,
        });
      }
      throw new MultiLlmClientError({
        code: "CLAUDE_HTTP_ERROR",
        message: `Claude API gagal (HTTP ${response.status})${suffix}.`,
        retryable: response.status >= 500,
      });
    }

    const payload: unknown = await response.json().catch(() => null);
    let rawText = "";
    if (isPlainRecord(payload) && Array.isArray(payload.content)) {
      rawText = payload.content
        .filter((part): part is Record<string, unknown> => isPlainRecord(part))
        .map((part) => (typeof part.text === "string" ? part.text : ""))
        .join("\n")
        .trim();
    }

    if (!rawText) {
      throw new MultiLlmClientError({
        code: "CLAUDE_EMPTY_RESPONSE",
        message: "Claude API tidak mengembalikan teks naskah.",
        retryable: true,
      });
    }

    const parsed = parseStructuredScriptJson(rawText, brief);
    return {
      model: `claude/${model}`,
      modelUsed: `claude/${model}`,
      hooks: parsed.hooks,
      scenes: parsed.scenes,
      totalDurationSeconds: parsed.totalDurationSeconds,
    };
  } catch (error) {
    if (error instanceof MultiLlmClientError) {
      throw error;
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw new MultiLlmClientError({
        code: "CLAUDE_TIMEOUT",
        message: "Permintaan ke Claude API melebihi batas waktu. Coba lagi.",
        retryable: true,
      });
    }
    throw new MultiLlmClientError({
      code: "CLAUDE_NETWORK_ERROR",
      message: sanitizeLlmErrorText(
        `Gagal menghubungi Claude API: ${error instanceof Error ? error.message : "gangguan jaringan"}.`,
        apiKey,
      ),
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

export async function generateScriptWithOpenAiCompat(
  brief: WorkerBriefInput,
  options: GenerateScriptWithMultiLlmOptions = {},
): Promise<GeminiScriptResult> {
  const baseUrl =
    options.openAiCompatBaseUrl?.trim().replace(/\/+$/, "") ||
    getOpenAiCompatBaseUrl(options.storage);
  const apiKey =
    options.openAiCompatApiKey?.trim() || getOpenAiCompatApiKey(options.storage) || "";
  const isLocalEndpoint = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(baseUrl);

  if (!apiKey && !isLocalEndpoint) {
    throw new MultiLlmClientError({
      code: "OPENAI_COMPAT_API_KEY_MISSING",
      message:
        "API Key OpenAI / OpenRouter belum diatur. Simpan API Key di Pengaturan terlebih dahulu.",
      retryable: false,
    });
  }

  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    throw new MultiLlmClientError({
      code: "OPENAI_COMPAT_FETCH_UNAVAILABLE",
      message: "API fetch tidak tersedia untuk menghubungi endpoint OpenAI-compatible.",
      retryable: false,
    });
  }

  const model =
    options.openAiCompatModel?.trim() || getOpenAiCompatModel(options.storage);
  const targetUrl = baseUrl.endsWith("/chat/completions")
    ? baseUrl
    : `${baseUrl}/chat/completions`;
  const prompt = buildScriptPrompt(brief);
  const useProxy = options.useProxy ?? (!options.fetchImpl && canUseLocalLlmProxy());
  const timeoutMs = options.timeoutMs ?? (brief.durationSeconds >= 180 ? 55_000 : 35_000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onAbort, { once: true });

  const reqHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    ...(baseUrl.includes("openrouter.ai")
      ? { "X-Title": "Albet AI Studio" }
      : {}),
  };

  const reqBody = {
    model,
    temperature: 0.7,
    messages: [
      {
        role: "system",
        content:
          "Anda adalah Scriptwriter video viral profesional Bahasa Indonesia untuk Albet AI Studio. Kembalikan HANYA 1 objek JSON valid tanpa markdown fence.",
      },
      { role: "user", content: prompt },
    ],
  };

  try {
    const response = useProxy
      ? await fetchImpl("/api/llm-proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetUrl,
            headers: reqHeaders,
            body: reqBody,
          }),
          signal: controller.signal,
        })
      : await fetchImpl(targetUrl, {
          method: "POST",
          headers: reqHeaders,
          body: JSON.stringify(reqBody),
          signal: controller.signal,
        });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      const detail = parseProviderErrorMessage(errBody, apiKey);
      const suffix = detail ? ` (${detail})` : "";
      if (response.status === 401 || response.status === 403) {
        throw new MultiLlmClientError({
          code: "OPENAI_COMPAT_INVALID_API_KEY",
          message: `API Key provider tidak valid atau akses ditolak (HTTP ${response.status})${suffix}.`,
          retryable: false,
        });
      }
      if (response.status === 429) {
        throw new MultiLlmClientError({
          code: "OPENAI_COMPAT_RATE_LIMIT",
          message: `Kuota / rate limit model ${model} tercapai (HTTP 429)${suffix}.`,
          retryable: true,
        });
      }
      throw new MultiLlmClientError({
        code: "OPENAI_COMPAT_HTTP_ERROR",
        message: `Endpoint AI (${model}) mengembalikan HTTP ${response.status}${suffix}.`,
        retryable: response.status >= 500,
      });
    }

    const payload: unknown = await response.json().catch(() => null);
    let rawText = "";
    if (isPlainRecord(payload) && Array.isArray(payload.choices)) {
      const first = payload.choices[0];
      if (isPlainRecord(first) && isPlainRecord(first.message)) {
        if (typeof first.message.content === "string") {
          rawText = first.message.content.trim();
        }
      }
    }

    if (!rawText) {
      throw new MultiLlmClientError({
        code: "OPENAI_COMPAT_EMPTY_RESPONSE",
        message: `Model ${model} tidak mengembalikan teks naskah.`,
        retryable: true,
      });
    }

    const parsed = parseStructuredScriptJson(rawText, brief);
    return {
      model,
      modelUsed: model,
      hooks: parsed.hooks,
      scenes: parsed.scenes,
      totalDurationSeconds: parsed.totalDurationSeconds,
    };
  } catch (error) {
    if (error instanceof MultiLlmClientError) {
      throw error;
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw new MultiLlmClientError({
        code: "OPENAI_COMPAT_TIMEOUT",
        message: `Permintaan ke model ${model} melebihi batas waktu.`,
        retryable: true,
      });
    }
    throw new MultiLlmClientError({
      code: "OPENAI_COMPAT_NETWORK_ERROR",
      message: sanitizeLlmErrorText(
        `Gagal menghubungi endpoint AI (${model}): ${error instanceof Error ? error.message : "gangguan jaringan"}.`,
        apiKey,
      ),
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

export async function generateScriptWithActiveLlm(
  brief: WorkerBriefInput,
  options: GenerateScriptWithMultiLlmOptions = {},
): Promise<GeminiScriptResult> {
  const provider =
    options.provider ?? brief.llmProvider ?? getActiveLlmProvider(options.storage);

  if (provider === "claude") {
    return generateScriptWithClaude(brief, options);
  }
  if (provider === "openai_compatible") {
    return generateScriptWithOpenAiCompat(brief, options);
  }
  return generateScriptWithGemini(brief, options);
}
