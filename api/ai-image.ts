import type { IncomingMessage, ServerResponse } from "node:http";

export const POLLINATIONS_GEN_IMAGE_BASE_URL = "https://gen.pollinations.ai/image";
export const POLLINATIONS_PUBLIC_IMAGE_BASE_URL = "https://image.pollinations.ai/prompt";
export const HUGGINGFACE_ROUTER_BASE_URL = "https://router.huggingface.co/hf-inference/models";
export const CLOUDFLARE_AI_API_BASE_URL = "https://api.cloudflare.com/client/v4/accounts";

export const DEFAULT_HF_IMAGE_MODELS: readonly string[] = [
  "black-forest-labs/FLUX.1-schnell",
  "stabilityai/stable-diffusion-xl-base-1.0",
] as const;

export const DEFAULT_CLOUDFLARE_IMAGE_MODELS: readonly string[] = [
  "@cf/black-forest-labs/flux-1-schnell",
  "@cf/stabilityai/stable-diffusion-xl-base-1.0",
] as const;

const MAX_BODY_BYTES = 32 * 1024;
const UPSTREAM_TIMEOUT_MS = 38_000;
const SAFE_MODEL_ID_PATTERN = /^[a-zA-Z0-9._/-]{2,120}$/;
const SAFE_CF_MODEL_ID_PATTERN = /^@cf\/[a-zA-Z0-9._/-]{3,120}$/;
const SAFE_CF_ACCOUNT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

type AiImageProxyProvider = "pollinations" | "huggingface" | "cloudflare";

interface AiImageProxyPayload {
  provider?: unknown;
  prompt?: unknown;
  width?: unknown;
  height?: unknown;
  seed?: unknown;
  model?: unknown;
  apiKey?: unknown;
  accountId?: unknown;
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

function compactPollinationsPrompt(prompt: string, maxChars = 680): string {
  const clean = prompt.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) {
    return clean;
  }
  return clean.slice(0, maxChars).replace(/\s+\S*$/, "").trim();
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
  width: number;
  height: number;
  seed: number;
  model: string;
  apiKey: string;
}): Promise<{ bytes: Buffer; contentType: string; modelUsed: string }> {
  const safeModel = SAFE_MODEL_ID_PATTERN.test(params.model)
    ? params.model
    : "flux";
  const safePrompt = compactPollinationsPrompt(params.prompt, 680);
  const encodedPrompt = encodeURIComponent(safePrompt);

  // Coba berurutan: 1) gen.pollinations.ai (model diminta -> fallback zimage/turbo bila 402/429),
  // 2) image.pollinations.ai publik gratis (tanpa saldo Pollen) bila gen.pollinations.ai kehabisan kuota/402.
  const attempts: Array<{
    baseUrl: string;
    model: string;
    useKey: boolean;
    label: string;
  }> = [];

  if (params.apiKey) {
    attempts.push({
      baseUrl: POLLINATIONS_GEN_IMAGE_BASE_URL,
      model: safeModel,
      useKey: true,
      label: `pollinations/${safeModel}`,
    });
    if (safeModel !== "zimage") {
      attempts.push({
        baseUrl: POLLINATIONS_GEN_IMAGE_BASE_URL,
        model: "zimage",
        useKey: true,
        label: "pollinations/zimage",
      });
    }
    if (safeModel !== "turbo") {
      attempts.push({
        baseUrl: POLLINATIONS_GEN_IMAGE_BASE_URL,
        model: "turbo",
        useKey: true,
        label: "pollinations/turbo",
      });
    }
  }

  // Jalur publik gratis Pollinations (tidak memotong saldo gen.pollinations.ai)
  attempts.push({
    baseUrl: POLLINATIONS_PUBLIC_IMAGE_BASE_URL,
    model: safeModel,
    useKey: false,
    label: `pollinations-free/${safeModel}`,
  });

  let lastError: Error | null = null;

  for (const attempt of attempts) {
    const query = new URLSearchParams({
      width: String(params.width),
      height: String(params.height),
      seed: String(params.seed),
      model: attempt.model,
      nologo: "true",
    });
    const url = `${attempt.baseUrl}/${encodedPrompt}?${query.toString()}`;
    const headers: Record<string, string> = {
      Accept: "image/*,*/*;q=0.8",
    };
    if (attempt.useKey && params.apiKey) {
      headers.Authorization = `Bearer ${params.apiKey}`;
    }

    try {
      const upstream = await fetchWithTimeout(url, { method: "GET", headers });
      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => "");
        const status = upstream.status;
        if (status === 401 || status === 403) {
          lastError = new Error(
            `POLLINATIONS_AUTH:${status}:API Key Pollinations.ai tidak valid atau belum diisi. Buat key gratis di enter.pollinations.ai atau pakai Hugging Face Token gratis.`,
          );
          continue;
        }
        if (status === 402 || status === 429) {
          lastError = new Error(
            `POLLINATIONS_QUOTA:${status}:Saldo Pollen/kuota harian Pollinations.ai sedang habis atau terkena rate limit. Tambahkan Hugging Face Token gratis (hf_...) di Pengaturan sebagai cadangan FLUX.`,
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
      if (arr.byteLength === 0) {
        lastError = new Error(
          "POLLINATIONS_EMPTY:502:Pollinations.ai mengembalikan gambar 0 byte.",
        );
        continue;
      }

      return {
        bytes: Buffer.from(arr),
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
      "POLLINATIONS_QUOTA:429:Layanan Pollinations.ai sedang sibuk/habis kuota. Tambahkan Hugging Face Token gratis (hf_...) di Pengaturan.",
    )
  );
}

async function proxyHuggingFaceImage(params: {
  prompt: string;
  width: number;
  height: number;
  model?: string;
  apiKey: string;
}): Promise<{ bytes: Buffer; contentType: string; modelUsed: string }> {
  if (!params.apiKey) {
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

  for (const modelId of candidates) {
    const url = `${HUGGINGFACE_ROUTER_BASE_URL}/${modelId}`;
    try {
      const upstream = await fetchWithTimeout(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          "Content-Type": "application/json",
          Accept: "image/jpeg,image/png,*/*;q=0.8",
        },
        body: JSON.stringify({
          inputs: params.prompt,
          parameters: {
            width: params.width,
            height: params.height,
          },
        }),
      });

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => "");
        const status = upstream.status;
        if (status === 401) {
          throw new Error(
            "HF_AUTH:401:Hugging Face Token tidak valid. Pastikan memakai token Read/Inference (hf_...).",
          );
        }
        if (status === 402 || status === 429) {
          throw new Error(
            "HF_QUOTA:429:Kuota gratis Hugging Face Inference sementara habis atau rate-limit.",
          );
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
      if (arr.byteLength === 0) {
        lastError = new Error(
          `HF_EMPTY:502:Model ${modelId} mengembalikan gambar kosong.`,
        );
        continue;
      }

      return {
        bytes: Buffer.from(arr),
        contentType: contentType.startsWith("image/") ? contentType : "image/jpeg",
        modelUsed: `hf/${modelId}`,
      };
    } catch (error) {
      const errObj =
        error instanceof Error ? error : new Error("Gagal menghubungi Hugging Face.");
      if (
        errObj.message.startsWith("HF_AUTH:") ||
        errObj.message.startsWith("HF_QUOTA:")
      ) {
        throw errObj;
      }
      lastError = errObj;
    }
  }

  throw (
    lastError ??
    new Error("HF_FAILED:502:Seluruh model kandidat Hugging Face gagal merespons.")
  );
}

async function proxyCloudflareWorkersAiImage(params: {
  prompt: string;
  width: number;
  height: number;
  seed: number;
  model?: string;
  accountId: string;
  apiToken: string;
}): Promise<{ bytes: Buffer; contentType: string; modelUsed: string }> {
  if (!params.accountId || !SAFE_CF_ACCOUNT_ID_PATTERN.test(params.accountId)) {
    throw new Error(
      "CF_AUTH:401:Cloudflare Account ID belum diisi atau tidak valid. Salin Account ID dari dash.cloudflare.com.",
    );
  }
  if (!params.apiToken) {
    throw new Error(
      "CF_AUTH:401:Cloudflare Workers AI API Token belum diisi. Buat token gratis (izin Workers AI: Read/Edit) di dash.cloudflare.com.",
    );
  }

  const candidates =
    params.model && SAFE_CF_MODEL_ID_PATTERN.test(params.model)
      ? [
          params.model,
          ...DEFAULT_CLOUDFLARE_IMAGE_MODELS.filter((m) => m !== params.model),
        ]
      : [...DEFAULT_CLOUDFLARE_IMAGE_MODELS];

  let lastError: Error | null = null;

  for (const modelId of candidates) {
    const url = `${CLOUDFLARE_AI_API_BASE_URL}/${encodeURIComponent(params.accountId)}/ai/run/${modelId}`;
    const isFlux = modelId.includes("flux-1-schnell");
    const requestPayload = isFlux
      ? {
          prompt: params.prompt,
          steps: 4,
        }
      : {
          prompt: params.prompt,
          negative_prompt: "text, words, letters, watermark, blurry, low quality",
          width: params.width,
          height: params.height,
          num_steps: 20,
          seed: params.seed,
        };

    try {
      const upstream = await fetchWithTimeout(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.apiToken}`,
          "Content-Type": "application/json",
          Accept: "application/json,image/png,image/jpeg,*/*;q=0.8",
        },
        body: JSON.stringify(requestPayload),
      });

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => "");
        const status = upstream.status;
        if (status === 401 || status === 403) {
          throw new Error(
            "CF_AUTH:401:Cloudflare Account ID atau API Token tidak valid (pastikan izin Workers AI aktif).",
          );
        }
        if (status === 402 || status === 429) {
          throw new Error(
            "CF_QUOTA:429:Kuota harian Cloudflare Workers AI (10.000 neurons/hari) tercapai. Akan reset otomatis tiap 24 jam.",
          );
        }
        lastError = new Error(
          `CF_HTTP:${status}:Model ${modelId} gagal (HTTP ${status}${errText ? ` · ${errText.slice(0, 120)}` : ""}).`,
        );
        continue;
      }

      const contentType =
        upstream.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ||
        "application/json";

      // flux-1-schnell mengembalikan JSON { success: true, result: { image: "<base64>" } }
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
        if (bytes.byteLength === 0) {
          lastError = new Error(`CF_EMPTY:502:Gambar dari ${modelId} kosong.`);
          continue;
        }
        return {
          bytes,
          contentType: "image/jpeg",
          modelUsed: `cloudflare/${modelId.split("/").pop() ?? "flux"}`,
        };
      }

      // stable-diffusion-xl-base-1.0 mengembalikan binary image/png langsung
      if (
        contentType.startsWith("image/") ||
        contentType.includes("octet-stream")
      ) {
        const arr = await upstream.arrayBuffer();
        if (arr.byteLength === 0) {
          lastError = new Error(`CF_EMPTY:502:Gambar dari ${modelId} 0 byte.`);
          continue;
        }
        return {
          bytes: Buffer.from(arr),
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
      const errObj =
        error instanceof Error
          ? error
          : new Error("Gagal menghubungi Cloudflare Workers AI.");
      if (
        errObj.message.startsWith("CF_AUTH:") ||
        errObj.message.startsWith("CF_QUOTA:")
      ) {
        throw errObj;
      }
      lastError = errObj;
    }
  }

  throw (
    lastError ??
    new Error(
      "CF_FAILED:502:Seluruh model kandidat Cloudflare Workers AI gagal merespons.",
    )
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
    body.provider === "cloudflare"
      ? body.provider
      : null;
  if (!provider) {
    sendJson(res, 400, {
      code: "INVALID_PROVIDER",
      error: 'Provider wajib "pollinations", "huggingface", atau "cloudflare".',
    });
    return;
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (prompt.length < 3 || prompt.length > 2400) {
    sendJson(res, 400, {
      code: "INVALID_PROMPT",
      error: "Prompt gambar harus 3–2400 karakter.",
    });
    return;
  }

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

  try {
    if (provider === "pollinations") {
      const apiKey =
        clientKey || (process.env.POLLINATIONS_API_KEY ?? "").trim();
      const result = await proxyPollinationsImage({
        prompt,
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

    const hfToken =
      clientKey ||
      (process.env.HF_TOKEN ?? process.env.HUGGINGFACE_TOKEN ?? "").trim();
    const result = await proxyHuggingFaceImage({
      prompt,
      width,
      height,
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
