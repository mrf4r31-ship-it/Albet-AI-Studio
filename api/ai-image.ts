import type { IncomingMessage, ServerResponse } from "node:http";

export const POLLINATIONS_GEN_IMAGE_BASE_URL = "https://gen.pollinations.ai/image";
export const POLLINATIONS_PUBLIC_IMAGE_BASE_URL = "https://image.pollinations.ai/prompt";
export const HUGGINGFACE_ROUTER_BASE_URL = "https://router.huggingface.co/hf-inference/models";
export const CLOUDFLARE_AI_API_BASE_URL = "https://api.cloudflare.com/client/v4/accounts";
export const AI_HORDE_API_BASE_URL = "https://aihorde.net/api/v2";
export const AI_HORDE_ANONYMOUS_KEY = "0000000000";

export const DEFAULT_HF_IMAGE_MODELS: readonly string[] = [
  "black-forest-labs/FLUX.1-schnell",
  "stabilityai/stable-diffusion-xl-base-1.0",
] as const;

export const DEFAULT_CLOUDFLARE_IMAGE_MODELS: readonly string[] = [
  "@cf/black-forest-labs/flux-2-klein-4b",
  "@cf/leonardo/lucid-origin",
  "@cf/black-forest-labs/flux-1-schnell",
] as const;

/**
 * Memilih urutan model Cloudflare Workers AI yang tepat sesuai rasio gambar.
 * Model `flux-1-schnell` di Cloudflare tidak mendukung parameter width/height (selalu 1:1 1024x1024),
 * sehingga untuk rasio 16:9 / 9:16 kita prioritaskan FLUX.2 Klein 4B & Leonardo Lucid Origin agar
 * gambar benar-benar full pas sesuai ukuran video, dengan flux-1-schnell tetap sebagai cadangan aman.
 */
export function resolveCloudflareModelCandidates(
  requestedModel: string | undefined,
  width: number,
  height: number,
): string[] {
  const safeRequested =
    requestedModel && SAFE_CF_MODEL_ID_PATTERN.test(requestedModel)
      ? requestedModel
      : undefined;
  const isNonSquare = Math.abs(width - height) >= 64;

  if (!safeRequested) {
    return [...DEFAULT_CLOUDFLARE_IMAGE_MODELS];
  }
  if (isNonSquare && safeRequested.includes("flux-1-schnell")) {
    return [...DEFAULT_CLOUDFLARE_IMAGE_MODELS];
  }
  return [
    safeRequested,
    ...DEFAULT_CLOUDFLARE_IMAGE_MODELS.filter((m) => m !== safeRequested),
  ];
}

const MAX_BODY_BYTES = 32 * 1024;
const UPSTREAM_TIMEOUT_MS = 22_000;
const POLLINATIONS_ATTEMPT_TIMEOUT_MS = 18_000;
const AI_HORDE_MAX_WAIT_MS = 46_000;
const AI_HORDE_POLL_INTERVAL_MS = 1_800;
const SAFE_MODEL_ID_PATTERN = /^[a-zA-Z0-9._/-]{2,120}$/;
const SAFE_CF_MODEL_ID_PATTERN = /^@cf\/[a-zA-Z0-9._/-]{3,120}$/;
const SAFE_CF_ACCOUNT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

// Suffix kualitas netral (jangan paksa gaya manhwa/dark moody agar pilihan dropdown style user selalu dihormati)
export const GLOBAL_STYLE_SUFFIX =
  ", clean composition, high detail, no text, no watermark";

export const GLOBAL_NEGATIVE_PROMPT =
  "text, letters, numbers, watermark, signature, logo, gibberish text, deformed hands, extra fingers, mutated anatomy, extra limbs, distorted face, blurry, lowres, cluttered composition, split screen, collage, bad perspective";

export const DEFAULT_NEGATIVE_PROMPT = GLOBAL_NEGATIVE_PROMPT;

export function sanitizeUpstreamImagePrompt(rawPrompt: string, maxChars = 1020): string {
  const existingLegacyManhwaTail =
    /,?\s*modern\s+korean\s+manhwa\s+webtoon\s+background\s+art\s+style[\s\S]*$/i;
  let body = (rawPrompt || "")
    .replace(existingLegacyManhwaTail, "")
    .replace(/["'`“”‘’«»]+/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;.]+|[\s,;.]+$/g, "");
  const hasNoText = /\bno\s+text\b/i.test(body);
  const suffix = hasNoText ? "" : GLOBAL_STYLE_SUFFIX;
  const bodyBudget = Math.max(100, maxChars - suffix.length);
  if (body.length > bodyBudget) {
    body = body.slice(0, bodyBudget).replace(/\s+\S*$/, "").replace(/[\s,;.]+$/g, "");
  }
  return `${body}${suffix}`;
}

export function isValidRasterImageBuffer(buf: Buffer): boolean {
  if (!buf || buf.byteLength < 8) {
    return false;
  }
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return true;
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return true;
  }
  // WebP: RIFF....WEBP
  if (
    buf.byteLength >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return true;
  }
  // GIF: GIF8
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return true;
  }
  return false;
}

type AiImageProxyProvider =
  | "pollinations"
  | "huggingface"
  | "cloudflare"
  | "aihorde"
  | "custom";

interface AiImageProxyPayload {
  provider?: unknown;
  prompt?: unknown;
  negativePrompt?: unknown;
  width?: unknown;
  height?: unknown;
  seed?: unknown;
  model?: unknown;
  apiKey?: unknown;
  accountId?: unknown;
  endpointUrl?: unknown;
}

export function splitKeyPool(raw: string): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const part of raw.split(/[\n,;]+/)) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      keys.push(trimmed);
    }
  }
  return keys;
}

function rotatePool<T>(items: readonly T[], seed: number): T[] {
  if (items.length <= 1) {
    return [...items];
  }
  const offset = Math.abs(Math.floor(seed)) % items.length;
  return [...items.slice(offset), ...items.slice(0, offset)];
}

export function parseCloudflareCredentialPool(
  rawAccountIds: string,
  rawTokens: string,
): Array<{ accountId: string; apiToken: string }> {
  const pairs: Array<{ accountId: string; apiToken: string }> = [];
  const seen = new Set<string>();
  const addPair = (accountId: string, apiToken: string) => {
    const acc = accountId.trim();
    const tok = apiToken.trim();
    if (!acc || !tok || !SAFE_CF_ACCOUNT_ID_PATTERN.test(acc)) {
      return;
    }
    const sig = `${acc}::${tok}`;
    if (!seen.has(sig)) {
      seen.add(sig);
      pairs.push({ accountId: acc, apiToken: tok });
    }
  };

  // Dukung format "accountId:token" pada input token atau accountId
  const tokenLines = splitKeyPool(rawTokens);
  const inlineAccountLines = splitKeyPool(rawAccountIds);
  const standaloneTokens: string[] = [];
  const standaloneAccounts: string[] = [];

  for (const item of tokenLines) {
    const colonIdx = item.indexOf(":");
    if (colonIdx > 4 && colonIdx < item.length - 4) {
      addPair(item.slice(0, colonIdx), item.slice(colonIdx + 1));
    } else {
      standaloneTokens.push(item);
    }
  }

  for (const item of inlineAccountLines) {
    const colonIdx = item.indexOf(":");
    if (colonIdx > 4 && colonIdx < item.length - 4) {
      addPair(item.slice(0, colonIdx), item.slice(colonIdx + 1));
    } else {
      standaloneAccounts.push(item);
    }
  }

  if (standaloneAccounts.length > 0 && standaloneTokens.length > 0) {
    const maxLen = Math.max(standaloneAccounts.length, standaloneTokens.length);
    for (let i = 0; i < maxLen; i += 1) {
      const acc = standaloneAccounts[i] ?? standaloneAccounts[0];
      const tok = standaloneTokens[i] ?? standaloneTokens[0];
      addPair(acc, tok);
    }
  }

  return pairs;
}

function isBlockedSsrfHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (
    !lower ||
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower === "::1" ||
    lower === "[::1]" ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80")
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  return false;
}

type NodeRequestWithOptionalBody = IncomingMessage & {
  body?: unknown;
};

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: Record<string, unknown>,
): void {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function clampDim(value: unknown, fallback: number): number {
  const num = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.max(256, Math.min(1024, Math.round(num / 8) * 8));
}

function fitUpstreamDimensions(
  rawWidth: unknown,
  rawHeight: unknown,
): { width: number; height: number } {
  const w0 =
    typeof rawWidth === "number" && Number.isFinite(rawWidth) && rawWidth > 0
      ? rawWidth
      : 1024;
  const h0 =
    typeof rawHeight === "number" && Number.isFinite(rawHeight) && rawHeight > 0
      ? rawHeight
      : 576;
  const maxSide = 1024;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  return {
    width: clampDim(w0 * scale, 1024),
    height: clampDim(h0 * scale, 576),
  };
}

function compactPollinationsPrompt(prompt: string, maxChars = 1050): string {
  return sanitizeUpstreamImagePrompt(prompt, maxChars);
}

async function readJsonBody(
  req: NodeRequestWithOptionalBody,
): Promise<AiImageProxyPayload | null> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") {
      try {
        const parsed: unknown = JSON.parse(req.body);
        return parsed && typeof parsed === "object"
          ? (parsed as AiImageProxyPayload)
          : null;
      } catch {
        return null;
      }
    }
    if (typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
      return req.body as AiImageProxyPayload;
    }
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on("data", (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8").trim();
        if (!raw) {
          resolve(null);
          return;
        }
        const parsed: unknown = JSON.parse(raw);
        resolve(
          parsed && typeof parsed === "object"
            ? (parsed as AiImageProxyPayload)
            : null,
        );
      } catch {
        resolve(null);
      }
    });

    req.on("error", (err) => reject(err));
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = UPSTREAM_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function proxyPollinationsImage(params: {
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  model: string;
  apiKey: string;
}): Promise<{ bytes: Buffer; contentType: string; modelUsed: string }> {
  const safeModel = SAFE_MODEL_ID_PATTERN.test(params.model)
    ? params.model
    : "flux";
  const safePrompt = compactPollinationsPrompt(params.prompt, 1020);
  const encodedPrompt = encodeURIComponent(safePrompt);
  const keyPool = rotatePool(splitKeyPool(params.apiKey), params.seed);

  // Coba berurutan:
  // 1) Rotasi seluruh API Key di gen.pollinations.ai (model diminta -> turbo)
  // 2) Jalur publik gratis image.pollinations.ai (flux -> turbo) tanpa saldo Pollen
  const attempts: Array<{
    baseUrl: string;
    model: string;
    key?: string;
    label: string;
  }> = [];

  for (const key of keyPool) {
    attempts.push({
      baseUrl: POLLINATIONS_GEN_IMAGE_BASE_URL,
      model: safeModel,
      key,
      label: `pollinations/${safeModel}`,
    });
    if (safeModel !== "turbo") {
      attempts.push({
        baseUrl: POLLINATIONS_GEN_IMAGE_BASE_URL,
        model: "turbo",
        key,
        label: "pollinations/turbo",
      });
    }
  }

  // Jalur publik gratis Pollinations: coba model pilihan (`flux` jauh lebih patuh pada gaya 2D/Anime/Stickman/Pixel Art),
  // lalu fallback otomatis ke `turbo` bila dibatasi HTTP 402/rate-limit
  if (safeModel !== "turbo") {
    attempts.push({
      baseUrl: POLLINATIONS_PUBLIC_IMAGE_BASE_URL,
      model: safeModel,
      label: `pollinations-free/${safeModel}`,
    });
  }
  attempts.push({
    baseUrl: POLLINATIONS_PUBLIC_IMAGE_BASE_URL,
    model: "turbo",
    label: "pollinations-free/turbo",
  });

  let lastError: Error | null = null;
  const exhaustedKeys = new Set<string>();

  for (const attempt of attempts) {
    if (attempt.key && exhaustedKeys.has(attempt.key)) {
      continue;
    }
    const isPublicFree = attempt.baseUrl === POLLINATIONS_PUBLIC_IMAGE_BASE_URL;
    const reqWidth = isPublicFree
      ? Math.min(1024, params.width)
      : params.width;
    const reqHeight = isPublicFree
      ? Math.min(1024, params.height)
      : params.height;
    const attemptPrompt = isPublicFree
      ? encodeURIComponent(compactPollinationsPrompt(params.prompt, 880))
      : encodedPrompt;
    const query = new URLSearchParams({
      width: String(reqWidth),
      height: String(reqHeight),
      seed: String(params.seed),
      model: attempt.model,
      nologo: "true",
      enhance: "false",
      negative_prompt: (params.negativePrompt || GLOBAL_NEGATIVE_PROMPT).trim(),
    });
    const url = `${attempt.baseUrl}/${attemptPrompt}?${query.toString()}`;
    const headers: Record<string, string> = {
      Accept: "image/*,*/*;q=0.8",
      "User-Agent": "AlbetAIStudio/5.0",
    };
    if (attempt.key) {
      headers.Authorization = `Bearer ${attempt.key}`;
    }

    try {
      const upstream = await fetchWithTimeout(
        url,
        { method: "GET", headers },
        POLLINATIONS_ATTEMPT_TIMEOUT_MS,
      );
      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => "");
        const status = upstream.status;
        if (status === 401 || status === 403) {
          if (attempt.key) exhaustedKeys.add(attempt.key);
          lastError = new Error(
            `POLLINATIONS_AUTH:${status}:API Key Pollinations.ai tidak valid. Sistem otomatis memakai jalur gratis/cadangan.`,
          );
          continue;
        }
        if (status === 402) {
          if (attempt.key) exhaustedKeys.add(attempt.key);
          lastError = new Error(
            `POLLINATIONS_QUOTA:402:Kuota gratis Pollinations sedang penuh. Pasang Cloudflare Workers AI (gratis 10.000 neurons/hari) di Pengaturan untuk hasil 2 detik/gambar tanpa limit.`,
          );
          continue;
        }
        if (status === 429) {
          lastError = new Error(
            `POLLINATIONS_RATE_LIMIT:429:Pollinations.ai terkena batas kecepatan sementara (HTTP 429). Sistem akan jeda sebentar atau rotasi provider.`,
          );
          continue;
        }
        lastError = new Error(
          `POLLINATIONS_HTTP:${status}:Pollinations.ai mengembalikan HTTP ${status}${errText ? ` (${errText.slice(0, 120)})` : ""}.`,
        );
        continue;
      }

      const contentType =
        upstream.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
      if (
        !contentType.toLowerCase().startsWith("image/") &&
        !contentType.toLowerCase().includes("octet-stream")
      ) {
        lastError = new Error(
          `POLLINATIONS_NON_IMAGE:502:Pollinations.ai mengembalikan tipe non-gambar (${contentType}).`,
        );
        continue;
      }

      const arr = await upstream.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.byteLength === 0 || !isValidRasterImageBuffer(buf)) {
        lastError = new Error(
          "POLLINATIONS_CORRUPT:502:Pollinations.ai mengembalikan respons gambar tidak valid/kosong.",
        );
        continue;
      }

      return {
        bytes: buf,
        contentType: contentType.startsWith("image/") ? contentType : "image/jpeg",
        modelUsed: attempt.label,
      };
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw (
    lastError ??
    new Error(
      "POLLINATIONS_RATE_LIMIT:429:Layanan Pollinations.ai sedang sibuk. Sistem otomatis beralih ke provider cadangan.",
    )
  );
}

async function proxyHuggingFaceImage(params: {
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  model?: string;
  apiKey: string;
}): Promise<{ bytes: Buffer; contentType: string; modelUsed: string }> {
  const tokenPool = rotatePool(splitKeyPool(params.apiKey), params.seed);
  if (tokenPool.length === 0) {
    throw new Error(
      "HF_AUTH:401:Hugging Face Access Token (hf_...) belum diisi. Buat token gratis di huggingface.co/settings/tokens.",
    );
  }

  const candidates =
    params.model && SAFE_MODEL_ID_PATTERN.test(params.model)
      ? [
          params.model,
          ...DEFAULT_HF_IMAGE_MODELS.filter((m) => m !== params.model),
        ]
      : [...DEFAULT_HF_IMAGE_MODELS];

  let lastError: Error | null = null;

  for (const token of tokenPool) {
    for (const modelId of candidates) {
      const url = `${HUGGINGFACE_ROUTER_BASE_URL}/${modelId}`;
      try {
        const upstream = await fetchWithTimeout(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "image/jpeg,image/png,*/*;q=0.8",
          },
          body: JSON.stringify({
            inputs: params.prompt,
            parameters: {
              width: params.width,
              height: params.height,
              ...(modelId.toLowerCase().includes("stable-diffusion")
                ? {
                    negative_prompt:
                      params.negativePrompt || DEFAULT_NEGATIVE_PROMPT,
                    num_inference_steps: 24,
                    guidance_scale: 7.5,
                  }
                : {}),
            },
          }),
        });

        if (!upstream.ok) {
          const errText = await upstream.text().catch(() => "");
          const status = upstream.status;
          if (status === 401) {
            lastError = new Error(
              "HF_AUTH:401:Hugging Face Token tidak valid. Pastikan memakai token Read/Inference (hf_...).",
            );
            break; // Coba token berikutnya di pool
          }
          if (status === 402) {
            lastError = new Error(
              "HF_QUOTA:402:Kuota gratis Hugging Face Inference pada token ini telah habis.",
            );
            break; // Coba token berikutnya di pool
          }
          if (status === 429) {
            lastError = new Error(
              "HF_RATE_LIMIT:429:Hugging Face Inference terkena rate-limit sementara (HTTP 429).",
            );
            break; // Coba token berikutnya di pool
          }
          lastError = new Error(
            `HF_HTTP:${status}:Model ${modelId} gagal (HTTP ${status}${errText ? ` · ${errText.slice(0, 120)}` : ""}).`,
          );
          continue;
        }

        const contentType =
          upstream.headers.get("content-type")?.split(";")[0]?.trim() ||
          "image/jpeg";
        if (
          !contentType.toLowerCase().startsWith("image/") &&
          !contentType.toLowerCase().includes("octet-stream")
        ) {
          lastError = new Error(
            `HF_NON_IMAGE:502:Model ${modelId} mengembalikan tipe non-gambar (${contentType}).`,
          );
          continue;
        }

        const arr = await upstream.arrayBuffer();
        const buf = Buffer.from(arr);
        if (buf.byteLength === 0 || !isValidRasterImageBuffer(buf)) {
          lastError = new Error(
            `HF_CORRUPT:502:Model ${modelId} mengembalikan berkas gambar tidak valid/kosong.`,
          );
          continue;
        }

        return {
          bytes: buf,
          contentType: contentType.startsWith("image/") ? contentType : "image/jpeg",
          modelUsed: `hf/${modelId}`,
        };
      } catch (error) {
        lastError =
          error instanceof Error ? error : new Error("Gagal menghubungi Hugging Face.");
      }
    }
  }

  throw (
    lastError ??
    new Error("HF_FAILED:502:Seluruh model kandidat Hugging Face gagal merespons.")
  );
}

async function proxyCloudflareWorkersAiImage(params: {
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  model?: string;
  accountId: string;
  apiToken: string;
}): Promise<{ bytes: Buffer; contentType: string; modelUsed: string }> {
  const credentialPool = rotatePool(
    parseCloudflareCredentialPool(params.accountId, params.apiToken),
    params.seed,
  );
  if (credentialPool.length === 0) {
    throw new Error(
      "CF_AUTH:401:Cloudflare Account ID atau Workers AI API Token belum diisi / tidak valid. Salin dari dash.cloudflare.com.",
    );
  }

  const candidates = resolveCloudflareModelCandidates(
    params.model,
    params.width,
    params.height,
  );

  let lastError: Error | null = null;

  for (const cred of credentialPool) {
    for (const modelId of candidates) {
      const url = `${CLOUDFLARE_AI_API_BASE_URL}/${encodeURIComponent(cred.accountId)}/ai/run/${modelId}`;
      const isFlux1 = modelId.includes("flux-1-schnell");
      const isFlux2 = modelId.includes("flux-2");
      const isLeonardo = modelId.includes("leonardo/");

      let fetchHeaders: Record<string, string>;
      let fetchBody: RequestInit["body"];

      if (isFlux2) {
        // Cloudflare FLUX.2 menerima multipart/form-data dengan dukungan width & height native (1024x576 / 576x1024)
        const form = new FormData();
        form.append("prompt", params.prompt);
        form.append("width", String(params.width));
        form.append("height", String(params.height));
        form.append("steps", "4");
        form.append("seed", String(params.seed));
        fetchHeaders = {
          Authorization: `Bearer ${cred.apiToken}`,
          Accept: "application/json,image/png,image/jpeg,*/*;q=0.8",
        };
        fetchBody = form;
      } else {
        const requestPayload = isFlux1
          ? {
              prompt: params.prompt,
              steps: 4,
              seed: params.seed,
            }
          : isLeonardo
            ? {
                prompt: params.prompt,
                negative_prompt:
                  params.negativePrompt || GLOBAL_NEGATIVE_PROMPT,
                width: params.width,
                height: params.height,
                num_steps: 20,
                seed: params.seed,
              }
            : {
                prompt: params.prompt,
                negative_prompt:
                  params.negativePrompt || GLOBAL_NEGATIVE_PROMPT,
                width: params.width,
                height: params.height,
                num_steps: 20,
                guidance: 7.5,
                seed: params.seed,
              };
        fetchHeaders = {
          Authorization: `Bearer ${cred.apiToken}`,
          "Content-Type": "application/json",
          Accept: "application/json,image/png,image/jpeg,*/*;q=0.8",
        };
        fetchBody = JSON.stringify(requestPayload);
      }

      try {
        const upstream = await fetchWithTimeout(url, {
          method: "POST",
          headers: fetchHeaders,
          body: fetchBody,
        });

        if (!upstream.ok) {
          const errText = await upstream.text().catch(() => "");
          const status = upstream.status;
          if (status === 401 || status === 403) {
            lastError = new Error(
              "CF_AUTH:401:Cloudflare Account ID atau API Token tidak valid (pastikan izin Workers AI aktif).",
            );
            break; // Coba akun/token berikutnya
          }
          if (status === 402) {
            lastError = new Error(
              "CF_QUOTA:402:Kuota harian Cloudflare Workers AI (10.000 neurons/hari) akun ini tercapai.",
            );
            break; // Coba akun/token berikutnya
          }
          if (status === 429) {
            lastError = new Error(
              "CF_RATE_LIMIT:429:Cloudflare Workers AI terkena batas kecepatan sementara (HTTP 429).",
            );
            break; // Coba akun/token berikutnya
          }
          lastError = new Error(
            `CF_HTTP:${status}:Model ${modelId} gagal (HTTP ${status}${errText ? ` · ${errText.slice(0, 120)}` : ""}).`,
          );
          continue;
        }

        const contentType =
          upstream.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ||
          "application/json";

        if (contentType.includes("json")) {
          const parsed = (await upstream.json().catch(() => null)) as
            | {
                success?: boolean;
                image?: string;
                result?: { image?: string };
                errors?: Array<{ message?: string }>;
              }
            | null;
          const b64 =
            typeof parsed?.result?.image === "string"
              ? parsed.result.image
              : typeof parsed?.image === "string"
                ? parsed.image
                : "";
          if (!b64) {
            const cfErr = parsed?.errors?.[0]?.message;
            lastError = new Error(
              `CF_EMPTY:502:Cloudflare (${modelId}) tidak mengembalikan data gambar${cfErr ? ` (${cfErr.slice(0, 100)})` : ""}.`,
            );
            continue;
          }
          const bytes = Buffer.from(b64, "base64");
          if (bytes.byteLength === 0 || !isValidRasterImageBuffer(bytes)) {
            lastError = new Error(`CF_CORRUPT:502:Gambar dari ${modelId} tidak valid/kosong.`);
            continue;
          }
          return {
            bytes,
            contentType: "image/jpeg",
            modelUsed: `cloudflare/${modelId.split("/").pop() ?? "flux"}`,
          };
        }

        if (
          contentType.startsWith("image/") ||
          contentType.includes("octet-stream")
        ) {
          const arr = await upstream.arrayBuffer();
          const buf = Buffer.from(arr);
          if (buf.byteLength === 0 || !isValidRasterImageBuffer(buf)) {
            lastError = new Error(`CF_CORRUPT:502:Gambar dari ${modelId} tidak valid/kosong.`);
            continue;
          }
          return {
            bytes: buf,
            contentType: contentType.startsWith("image/")
              ? contentType
              : "image/png",
            modelUsed: `cloudflare/${modelId.split("/").pop() ?? "sdxl"}`,
          };
        }

        lastError = new Error(
          `CF_NON_IMAGE:502:Cloudflare mengembalikan tipe non-gambar (${contentType}).`,
        );
      } catch (error) {
        lastError =
          error instanceof Error
            ? error
            : new Error("Gagal menghubungi Cloudflare Workers AI.");
      }
    }
  }

  throw (
    lastError ??
    new Error(
      "CF_FAILED:502:Seluruh akun/model kandidat Cloudflare Workers AI gagal merespons.",
    )
  );
}

/**
 * Menghitung dimensi aman kelipatan 64 untuk AI Horde.
 * Akun anonim gratis (`0000000000`, 0 kudos) wajib berada di <= 512x512 (262.144 px)
 * seperti 576x384 / 384x576 agar TIDAK ditolak HTTP 403 KudosValidationError!
 */
export function resolveAiHordeDimensions(
  width: number,
  height: number,
  isAnonymous: boolean,
): { width: number; height: number } {
  if (width === height) {
    return { width: 512, height: 512 };
  }
  const isLandscape = width > height;
  if (isAnonymous) {
    return isLandscape ? { width: 576, height: 384 } : { width: 384, height: 576 };
  }
  return isLandscape ? { width: 768, height: 512 } : { width: 512, height: 768 };
}

/**
 * AI Horde / Stable Horde (https://aihorde.net/api/v2):
 * Jaringan GPU komunitas open-source 100% gratis tanpa kuota harian (anonymous key resmi 0000000000).
 */
async function proxyAiHordeImage(params: {
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  apiKey: string;
}): Promise<{ bytes: Buffer; contentType: string; modelUsed: string }> {
  const keys = rotatePool(splitKeyPool(params.apiKey), params.seed);
  const activeKey = keys[0] || AI_HORDE_ANONYMOUS_KEY;
  const isAnonymous = activeKey === AI_HORDE_ANONYMOUS_KEY;
  const primaryDim = resolveAiHordeDimensions(params.width, params.height, isAnonymous);
  const safePrompt = sanitizeUpstreamImagePrompt(params.prompt, 820);

  const dimensionAttempts: Array<{ width: number; height: number; steps: number }> = [
    { ...primaryDim, steps: isAnonymous ? 16 : 20 },
  ];
  // Jika pakai key pribadi dengan saldo kudos rendah (403 KudosValidationError),
  // otomatis turun ke ukuran 0-kudos (576x384 / 384x576) agar tetap dapat gambar AI nyata!
  if (!isAnonymous) {
    dimensionAttempts.push({
      ...resolveAiHordeDimensions(params.width, params.height, true),
      steps: 16,
    });
  }

  let submitRes: Response | null = null;
  let lastSubmitErrText = "";
  for (let i = 0; i < dimensionAttempts.length; i += 1) {
    const dim = dimensionAttempts[i];
    const res = await fetchWithTimeout(
      `${AI_HORDE_API_BASE_URL}/generate/async`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          apikey: activeKey,
          "Client-Agent": "AlbetAIStudio:5.0:https://albet-ai-studio.vercel.app",
          "User-Agent": "AlbetAIStudio/5.0",
        },
        body: JSON.stringify({
          prompt: `${safePrompt} ### ${(params.negativePrompt || DEFAULT_NEGATIVE_PROMPT).slice(0, 420)}`,
          params: {
            width: dim.width,
            height: dim.height,
            steps: dim.steps,
            cfg_scale: 7,
            sampler_name: "k_euler_a",
            karras: true,
            seed: String(params.seed),
            n: 1,
          },
          nsfw: false,
          censor_nsfw: true,
          trusted_workers: false,
          slow_workers: true,
          r2: true,
        }),
      },
      15_000,
    );
    if (res.ok) {
      submitRes = res;
      break;
    }
    lastSubmitErrText = await res.text().catch(() => "");
    submitRes = res;
    const isKudosErr =
      res.status === 403 && /kudos/i.test(lastSubmitErrText);
    if (isKudosErr && i + 1 < dimensionAttempts.length) {
      continue;
    }
    break;
  }

  if (!submitRes || !submitRes.ok) {
    const status = submitRes?.status ?? 502;
    if (status === 401) {
      throw new Error(
        `AIHORDE_AUTH:401:API Key AI Horde tidak valid. Kosongkan untuk memakai mode gratis anonim (0000000000).`,
      );
    }
    if (status === 403) {
      const isKudos = /kudos/i.test(lastSubmitErrText);
      if (isKudos) {
        throw new Error(
          `AIHORDE_KUDOS:403:Antrean AI Horde sedang meminta kudos sementara (${lastSubmitErrText.slice(0, 100)}).`,
        );
      }
      throw new Error(
        `AIHORDE_AUTH:403:Akses AI Horde ditolak (${lastSubmitErrText.slice(0, 100) || "HTTP 403"}).`,
      );
    }
    if (status === 429) {
      throw new Error(
        "AIHORDE_RATE_LIMIT:429:Antrean AI Horde sedang padat sementara (HTTP 429).",
      );
    }
    throw new Error(
      `AIHORDE_HTTP:${status}:AI Horde gagal menerima permintaan (HTTP ${status}${lastSubmitErrText ? ` · ${lastSubmitErrText.slice(0, 120)}` : ""}).`,
    );
  }

  const submitted = (await submitRes.json().catch(() => null)) as
    | { id?: string; message?: string }
    | null;
  const jobId = submitted?.id?.trim();
  if (!jobId) {
    throw new Error(
      `AIHORDE_EMPTY:502:AI Horde tidak mengembalikan ID antrean (${submitted?.message ?? "kosong"}).`,
    );
  }

  const deadline = Date.now() + AI_HORDE_MAX_WAIT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, AI_HORDE_POLL_INTERVAL_MS));
    const checkRes = await fetchWithTimeout(
      `${AI_HORDE_API_BASE_URL}/generate/check/${encodeURIComponent(jobId)}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          "Client-Agent": "AlbetAIStudio:5.0:https://albet-ai-studio.vercel.app",
          "User-Agent": "AlbetAIStudio/5.0",
        },
      },
      10_000,
    );
    if (!checkRes.ok) {
      continue;
    }
    const checkJson = (await checkRes.json().catch(() => null)) as
      | {
          done?: boolean;
          faulted?: boolean;
          is_possible?: boolean;
          wait_time?: number;
          processing?: number;
        }
      | null;
    if (checkJson?.faulted || checkJson?.is_possible === false) {
      throw new Error("AIHORDE_FAULTED:502:Worker AI Horde gagal memproses gambar ini.");
    }
    // Fail-fast hanya jika antrean benar-benar macet > 75 detik tanpa worker yang memproses
    if (
      !checkJson?.done &&
      (checkJson?.processing ?? 0) === 0 &&
      typeof checkJson?.wait_time === "number" &&
      checkJson.wait_time > 75
    ) {
      throw new Error(
        `AIHORDE_BUSY:503:Antrean gratis AI Horde sedang padat (~${checkJson.wait_time} dtk).`,
      );
    }
    if (checkJson?.done) {
      const statusRes = await fetchWithTimeout(
        `${AI_HORDE_API_BASE_URL}/generate/status/${encodeURIComponent(jobId)}`,
        {
          method: "GET",
          headers: {
            Accept: "application/json",
            "Client-Agent": "AlbetAIStudio:5.0:https://albet-ai-studio.vercel.app",
            "User-Agent": "AlbetAIStudio/5.0",
          },
        },
        12_000,
      );
      if (!statusRes.ok) {
        throw new Error(
          `AIHORDE_STATUS:502:Gagal mengambil hasil AI Horde (HTTP ${statusRes.status}).`,
        );
      }
      const statusJson = (await statusRes.json().catch(() => null)) as
        | {
            generations?: Array<{
              img?: string;
              model?: string;
              censored?: boolean;
            }>;
          }
        | null;
      const gen = statusJson?.generations?.[0];
      const imgRef = gen?.img?.trim();
      if (!imgRef) {
        throw new Error("AIHORDE_EMPTY:502:AI Horde selesai tetapi hasil gambar kosong.");
      }

      if (/^https?:\/\//i.test(imgRef)) {
        const imgRes = await fetchWithTimeout(imgRef, { method: "GET" }, 15_000);
        if (!imgRes.ok) {
          throw new Error(
            `AIHORDE_DOWNLOAD:502:Gagal mengunduh berkas gambar AI Horde (HTTP ${imgRes.status}).`,
          );
        }
        const ct =
          imgRes.headers.get("content-type")?.split(";")[0]?.trim() || "image/webp";
        const arr = await imgRes.arrayBuffer();
        if (arr.byteLength === 0) {
          throw new Error("AIHORDE_EMPTY:502:Berkas gambar AI Horde 0 byte.");
        }
        return {
          bytes: Buffer.from(arr),
          contentType: ct.startsWith("image/") ? ct : "image/webp",
          modelUsed: `aihorde/${gen?.model || "community-sd"}`,
        };
      }

      const bytes = Buffer.from(imgRef, "base64");
      if (bytes.byteLength === 0) {
        throw new Error("AIHORDE_EMPTY:502:Base64 gambar AI Horde kosong.");
      }
      return {
        bytes,
        contentType: "image/webp",
        modelUsed: `aihorde/${gen?.model || "community-sd"}`,
      };
    }
  }

  throw new Error(
    "AIHORDE_TIMEOUT:504:Antrean gratis AI Horde melebihi batas tunggu (42 detik). Tambahkan API Key gratis aihorde.net atau Cloudflare Workers AI untuk hasil instan.",
  );
}

/**
 * Provider Custom OpenAI-Compatible Images API (mis. Together AI FLUX.1-schnell-Free,
 * SiliconFlow, DeepInfra, Fireworks, atau server GPU HTTPS milik pengguna).
 */
async function proxyCustomOpenAiCompatibleImage(params: {
  endpointUrl: string;
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  model: string;
  apiKey: string;
}): Promise<{ bytes: Buffer; contentType: string; modelUsed: string }> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(params.endpointUrl);
  } catch {
    throw new Error(
      "CUSTOM_URL:400:URL Endpoint Gambar AI kustom tidak valid (harus diawali https://).",
    );
  }
  if (parsedUrl.protocol !== "https:" || isBlockedSsrfHostname(parsedUrl.hostname)) {
    throw new Error(
      "CUSTOM_URL:403:Proxy server hanya mengizinkan endpoint HTTPS publik. Untuk server lokal (127.0.0.1/localhost), sistem akan memanggil langsung dari browser.",
    );
  }

  const keys = rotatePool(splitKeyPool(params.apiKey), params.seed);
  const keyCandidates = keys.length > 0 ? keys : [""];
  const modelName = params.model.trim() || "black-forest-labs/FLUX.1-schnell-Free";
  let lastError: Error | null = null;

  for (const key of keyCandidates) {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json,image/*;q=0.8",
      };
      if (key) {
        headers.Authorization = `Bearer ${key}`;
      }
      const upstream = await fetchWithTimeout(parsedUrl.toString(), {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: modelName,
          prompt: params.prompt,
          negative_prompt: params.negativePrompt || GLOBAL_NEGATIVE_PROMPT,
          width: params.width,
          height: params.height,
          size: `${params.width}x${params.height}`,
          n: 1,
          response_format: "b64_json",
          seed: params.seed,
        }),
      });

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => "");
        const status = upstream.status;
        if (status === 401 || status === 403) {
          lastError = new Error(
            `CUSTOM_AUTH:${status}:API Key endpoint kustom tidak valid (HTTP ${status}).`,
          );
          continue;
        }
        if (status === 429) {
          lastError = new Error(
            "CUSTOM_RATE_LIMIT:429:Endpoint kustom terkena batas kecepatan sementara (HTTP 429).",
          );
          continue;
        }
        if (status === 402) {
          lastError = new Error(
            "CUSTOM_QUOTA:402:Kuota/kredit endpoint gambar AI kustom habis.",
          );
          continue;
        }
        lastError = new Error(
          `CUSTOM_HTTP:${status}:Endpoint kustom gagal (HTTP ${status}${errText ? ` · ${errText.slice(0, 120)}` : ""}).`,
        );
        continue;
      }

      const ct =
        upstream.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ||
        "application/json";
      if (ct.startsWith("image/")) {
        const arr = await upstream.arrayBuffer();
        if (arr.byteLength > 0) {
          return {
            bytes: Buffer.from(arr),
            contentType: ct,
            modelUsed: `custom/${modelName}`,
          };
        }
      }

      const parsed = (await upstream.json().catch(() => null)) as
        | {
            data?: Array<{ b64_json?: string; url?: string }>;
            images?: string[];
            image?: string;
          }
        | null;
      const b64 =
        parsed?.data?.[0]?.b64_json ??
        parsed?.images?.[0] ??
        parsed?.image ??
        "";
      if (b64) {
        const cleanB64 = b64.includes(",") ? b64.split(",").pop() ?? "" : b64;
        const bytes = Buffer.from(cleanB64, "base64");
        if (bytes.byteLength > 0) {
          return {
            bytes,
            contentType: "image/png",
            modelUsed: `custom/${modelName}`,
          };
        }
      }

      const remoteUrl = parsed?.data?.[0]?.url?.trim();
      if (remoteUrl && /^https:\/\//i.test(remoteUrl)) {
        const remoteHost = new URL(remoteUrl).hostname;
        if (!isBlockedSsrfHostname(remoteHost)) {
          const dl = await fetchWithTimeout(remoteUrl, { method: "GET" }, 15_000);
          if (dl.ok) {
            const arr = await dl.arrayBuffer();
            const dlCt =
              dl.headers.get("content-type")?.split(";")[0]?.trim() || "image/png";
            if (arr.byteLength > 0) {
              return {
                bytes: Buffer.from(arr),
                contentType: dlCt.startsWith("image/") ? dlCt : "image/png",
                modelUsed: `custom/${modelName}`,
              };
            }
          }
        }
      }

      lastError = new Error(
        "CUSTOM_EMPTY:502:Endpoint gambar kustom tidak mengembalikan data gambar valid.",
      );
    } catch (error) {
      lastError =
        error instanceof Error
          ? error
          : new Error("Gagal menghubungi endpoint gambar AI kustom.");
    }
  }

  throw (
    lastError ??
    new Error("CUSTOM_FAILED:502:Endpoint gambar AI kustom gagal merespons.")
  );
}

export async function handleAiImageNodeRequest(
  req: NodeRequestWithOptionalBody,
  res: ServerResponse,
): Promise<void> {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method === "GET") {
    const cfPool = parseCloudflareCredentialPool(
      process.env.CLOUDFLARE_ACCOUNT_ID ?? "",
      process.env.CLOUDFLARE_API_TOKEN ?? "",
    );
    const hfPool = splitKeyPool(
      process.env.HF_TOKEN ?? process.env.HUGGINGFACE_TOKEN ?? "",
    );
    const pollPool = splitKeyPool(process.env.POLLINATIONS_API_KEY ?? "");
    const hordePool = splitKeyPool(process.env.AIHORDE_API_KEY ?? "");
    sendJson(res, 200, {
      cloudflare: cfPool.length > 0,
      cloudflareCount: cfPool.length,
      huggingface: hfPool.length > 0,
      huggingfaceCount: hfPool.length,
      pollinations: pollPool.length > 0,
      pollinationsCount: pollPool.length,
      aihorde: true,
      aihordeCustomKey: hordePool.length > 0,
      custom: Boolean((process.env.CUSTOM_IMAGE_API_URL ?? "").trim()),
    });
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, {
      code: "METHOD_NOT_ALLOWED",
      error: "Gunakan metode POST untuk /api/ai-image.",
    });
    return;
  }

  let body: AiImageProxyPayload | null = null;
  try {
    body = await readJsonBody(req);
  } catch (error) {
    if (error instanceof Error && error.message === "BODY_TOO_LARGE") {
      sendJson(res, 413, {
        code: "PAYLOAD_TOO_LARGE",
        error: "Ukuran permintaan terlalu besar.",
      });
      return;
    }
    sendJson(res, 400, {
      code: "INVALID_JSON",
      error: "Body permintaan JSON tidak valid.",
    });
    return;
  }

  if (!body) {
    sendJson(res, 400, {
      code: "EMPTY_BODY",
      error: "Payload JSON wajib diisi.",
    });
    return;
  }

  const provider: AiImageProxyProvider | null =
    body.provider === "pollinations" ||
    body.provider === "huggingface" ||
    body.provider === "cloudflare" ||
    body.provider === "aihorde" ||
    body.provider === "custom"
      ? body.provider
      : null;
  if (!provider) {
    sendJson(res, 400, {
      code: "INVALID_PROVIDER",
      error:
        'Provider wajib "pollinations", "huggingface", "cloudflare", "aihorde", atau "custom".',
    });
    return;
  }

  const rawPrompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (rawPrompt.length < 3 || rawPrompt.length > 2400) {
    sendJson(res, 400, {
      code: "INVALID_PROMPT",
      error: "Prompt gambar harus 3–2400 karakter.",
    });
    return;
  }
  const prompt = sanitizeUpstreamImagePrompt(rawPrompt, 1020);
  const negativePrompt =
    typeof body.negativePrompt === "string" && body.negativePrompt.trim().length > 0
      ? body.negativePrompt.trim().slice(0, 800)
      : GLOBAL_NEGATIVE_PROMPT;

  const { width, height } = fitUpstreamDimensions(body.width, body.height);
  const seed =
    typeof body.seed === "number" && Number.isFinite(body.seed)
      ? Math.max(1, Math.floor(Math.abs(body.seed)))
      : 1337;
  const requestedModel =
    typeof body.model === "string" ? body.model.trim() : "";
  const clientKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  const clientAccountId =
    typeof body.accountId === "string" ? body.accountId.trim() : "";
  const clientEndpointUrl =
    typeof body.endpointUrl === "string" ? body.endpointUrl.trim() : "";

  try {
    if (provider === "pollinations") {
      const apiKey =
        clientKey || (process.env.POLLINATIONS_API_KEY ?? "").trim();
      const result = await proxyPollinationsImage({
        prompt,
        negativePrompt,
        width,
        height,
        seed,
        model: requestedModel || "flux",
        apiKey,
      });
      res.statusCode = 200;
      res.setHeader("Content-Type", result.contentType);
      res.setHeader("Content-Length", String(result.bytes.byteLength));
      res.setHeader("X-Albet-Image-Model", result.modelUsed);
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.end(result.bytes);
      return;
    }

    if (provider === "cloudflare") {
      const cfAccountId =
        clientAccountId || (process.env.CLOUDFLARE_ACCOUNT_ID ?? "").trim();
      const cfToken =
        clientKey || (process.env.CLOUDFLARE_API_TOKEN ?? "").trim();
      const result = await proxyCloudflareWorkersAiImage({
        prompt,
        negativePrompt,
        width,
        height,
        seed,
        model: requestedModel || undefined,
        accountId: cfAccountId,
        apiToken: cfToken,
      });
      res.statusCode = 200;
      res.setHeader("Content-Type", result.contentType);
      res.setHeader("Content-Length", String(result.bytes.byteLength));
      res.setHeader("X-Albet-Image-Model", result.modelUsed);
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.end(result.bytes);
      return;
    }

    if (provider === "aihorde") {
      const hordeKey =
        clientKey || (process.env.AIHORDE_API_KEY ?? "").trim();
      const result = await proxyAiHordeImage({
        prompt,
        negativePrompt,
        width,
        height,
        seed,
        apiKey: hordeKey,
      });
      res.statusCode = 200;
      res.setHeader("Content-Type", result.contentType);
      res.setHeader("Content-Length", String(result.bytes.byteLength));
      res.setHeader("X-Albet-Image-Model", result.modelUsed);
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.end(result.bytes);
      return;
    }

    if (provider === "custom") {
      const endpointUrl =
        clientEndpointUrl || (process.env.CUSTOM_IMAGE_API_URL ?? "").trim();
      const customKey =
        clientKey || (process.env.CUSTOM_IMAGE_API_KEY ?? "").trim();
      const customModel =
        requestedModel || (process.env.CUSTOM_IMAGE_MODEL ?? "").trim();
      const result = await proxyCustomOpenAiCompatibleImage({
        endpointUrl,
        prompt,
        negativePrompt,
        width,
        height,
        seed,
        model: customModel,
        apiKey: customKey,
      });
      res.statusCode = 200;
      res.setHeader("Content-Type", result.contentType);
      res.setHeader("Content-Length", String(result.bytes.byteLength));
      res.setHeader("X-Albet-Image-Model", result.modelUsed);
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.end(result.bytes);
      return;
    }

    const hfToken =
      clientKey ||
      (process.env.HF_TOKEN ?? process.env.HUGGINGFACE_TOKEN ?? "").trim();
    const result = await proxyHuggingFaceImage({
      prompt,
      negativePrompt,
      width,
      height,
      seed,
      model: requestedModel || undefined,
      apiKey: hfToken,
    });
    res.statusCode = 200;
    res.setHeader("Content-Type", result.contentType);
    res.setHeader("Content-Length", String(result.bytes.byteLength));
    res.setHeader("X-Albet-Image-Model", result.modelUsed);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.end(result.bytes);
  } catch (error) {
    const rawMsg =
      error instanceof Error && error.message
        ? error.message
        : "Gagal menghasilkan gambar AI dari upstream.";
    const match = /^([A-Z0-9_]+):(\d{3}):(.*)$/.exec(rawMsg);
    if (match) {
      sendJson(res, Number(match[2]), {
        code: match[1],
        error: match[3].trim(),
      });
      return;
    }
    const isAbort = /abort|timeout/i.test(rawMsg);
    sendJson(res, isAbort ? 504 : 502, {
      code: isAbort ? "UPSTREAM_TIMEOUT" : "UPSTREAM_ERROR",
      error: isAbort
        ? "Server gambar AI melebihi batas waktu tunggu."
        : rawMsg,
    });
  }
}

export default handleAiImageNodeRequest;
