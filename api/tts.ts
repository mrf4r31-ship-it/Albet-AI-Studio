import type { IncomingMessage, ServerResponse } from "node:http";
import type { Readable } from "node:stream";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import {
  buildEdgeSsmlBody,
  buildEdgeSsmlDocument,
  isValidVoiceEmotion,
  normalizeVoiceDirection,
  resolveEdgeEmotionProsody,
  type ResolvedEdgeProsody,
  type VoiceEmotion,
} from "../src/agents/voice-emotion.ts";

export { buildEdgeSsmlBody, buildEdgeSsmlDocument, resolveEdgeEmotionProsody };
export type { ResolvedEdgeProsody };

export const DEFAULT_EDGE_TTS_VOICE = "id-ID-ArdiNeural";
export const MAX_TTS_TEXT_LENGTH = 2000;
export const EDGE_TTS_INTERNAL_TIMEOUT_MS = 18_000;
const EDGE_TTS_SSML_BREAK_TIMEOUT_MS = 7_500;
const EDGE_TTS_CONNECTION_TIMEOUT_MS = 10_000;
const MAX_BODY_BYTES = 32 * 1024;
const MIN_RATE = 0.8;
const MAX_RATE = 1.3;

const ALLOWED_VOICES = new Set<string>([
  "id-ID-GadisNeural",
  "id-ID-ArdiNeural",
]);

interface TtsRequestPayload {
  text?: unknown;
  voice?: unknown;
  rate?: unknown;
  emotion?: unknown;
  voiceDirection?: unknown;
}

type NodeRequestWithOptionalBody = IncomingMessage & {
  body?: unknown;
};

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: Record<string, unknown>,
): void {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
}

export function formatEdgeRatePercent(rateInput: unknown): string {
  const numeric =
    typeof rateInput === "number" && Number.isFinite(rateInput)
      ? rateInput
      : typeof rateInput === "string" && rateInput.trim().length > 0
        ? Number.parseFloat(rateInput)
        : 1.0;

  const safeRate = Number.isFinite(numeric)
    ? Math.max(MIN_RATE, Math.min(MAX_RATE, numeric))
    : 1.0;
  const deltaPercent = Math.round((safeRate - 1) * 100);
  return `${deltaPercent >= 0 ? "+" : ""}${deltaPercent}%`;
}

async function readJsonBody(
  req: NodeRequestWithOptionalBody,
): Promise<TtsRequestPayload | null> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") {
      try {
        const parsed: unknown = JSON.parse(req.body);
        return parsed && typeof parsed === "object"
          ? (parsed as TtsRequestPayload)
          : null;
      } catch {
        return null;
      }
    }
    if (typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
      return req.body as TtsRequestPayload;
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
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        const parsed: unknown = JSON.parse(raw);
        resolve(
          parsed && typeof parsed === "object"
            ? (parsed as TtsRequestPayload)
            : null,
        );
      } catch {
        resolve(null);
      }
    });

    req.on("error", (err) => {
      reject(err);
    });
  });
}

export interface EdgeTtsClientLike {
  setMetadata(voiceName: string, outputFormat: OUTPUT_FORMAT): Promise<void>;
  toStream(
    input: string,
    options?: { pitch?: string; rate?: string },
  ): {
    audioStream: Readable;
    metadataStream?: Readable | null;
  };
  close(): void;
}

export interface EdgeTtsStreamOptions {
  /** Batas timeout internal per pemanggilan msedge-tts (default: 18000 ms). */
  timeoutMs?: number;
  createTtsClient?: (options: {
    enableLogger: boolean;
    connectionTimeoutMs: number;
    synthesisTimeoutMs: number;
  }) => EdgeTtsClientLike;
}

function swallowStreamError(): void {
  // Abaikan error susulan ketika stream sedang ditutup/dibersihkan.
}

function cleanupStreamSafely(stream: Readable | null): void {
  if (!stream) {
    return;
  }
  try {
    // Pastikan selalu ada listener error agar penutupan socket tidak memicu unhandled error event.
    if (stream.listenerCount("error") === 0) {
      stream.on("error", swallowStreamError);
    }
    if (!stream.destroyed) {
      stream.destroy();
    }
  } catch {
    // Abaikan error saat membersihkan stream.
  }
}

function closeTtsSafely(tts: EdgeTtsClientLike): void {
  try {
    tts.close();
  } catch {
    // Abaikan error penutupan koneksi WebSocket.
  }
}

export async function streamEdgeTtsAudio(
  voice: string,
  ssmlBody: string,
  prosody: { pitch: string; rate: string },
  options: EdgeTtsStreamOptions = {},
): Promise<Buffer> {
  const timeoutMs =
    typeof options.timeoutMs === "number" &&
    Number.isFinite(options.timeoutMs) &&
    options.timeoutMs > 0
      ? Math.floor(options.timeoutMs)
      : EDGE_TTS_INTERNAL_TIMEOUT_MS;
  const connectionTimeoutMs = Math.min(
    EDGE_TTS_CONNECTION_TIMEOUT_MS,
    timeoutMs,
  );

  const clientFactory =
    options.createTtsClient ?? ((opts) => new MsEdgeTTS(opts));
  const tts = clientFactory({
    enableLogger: false,
    connectionTimeoutMs,
    synthesisTimeoutMs: timeoutMs,
  });

  return new Promise<Buffer>((resolve, reject) => {
    let settled = false;
    let audioStream: Readable | null = null;
    let metadataStream: Readable | null = null;
    let detachAudioListeners: (() => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finalize = (destroyStreams: boolean) => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      detachAudioListeners?.();
      detachAudioListeners = null;
      if (destroyStreams) {
        cleanupStreamSafely(audioStream);
        cleanupStreamSafely(metadataStream);
      } else {
        if (audioStream && audioStream.listenerCount("error") === 0) {
          audioStream.on("error", swallowStreamError);
        }
        cleanupStreamSafely(metadataStream);
      }
      closeTtsSafely(tts);
    };

    const failOnce = (error: unknown) => {
      if (settled) {
        return;
      }
      settled = true;
      finalize(true);
      reject(
        error instanceof Error
          ? error
          : new Error(
              typeof error === "string"
                ? error
                : "Microsoft Edge Neural TTS gagal menghasilkan audio.",
            ),
      );
    };

    const succeedOnce = (audioBuffer: Buffer) => {
      if (settled) {
        return;
      }
      settled = true;
      finalize(false);
      resolve(audioBuffer);
    };

    timer = setTimeout(() => {
      failOnce(
        new Error(
          `Microsoft Edge Neural TTS melebihi batas waktu internal (${timeoutMs} ms).`,
        ),
      );
    }, timeoutMs);

    void (async () => {
      try {
        await tts.setMetadata(
          voice,
          OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3,
        );
        if (settled) {
          return;
        }

        const streams = tts.toStream(ssmlBody, {
          pitch: prosody.pitch,
          rate: prosody.rate,
        });
        audioStream = streams.audioStream;
        metadataStream = streams.metadataStream ?? null;

        if (settled) {
          cleanupStreamSafely(audioStream);
          cleanupStreamSafely(metadataStream);
          return;
        }

        const chunks: Buffer[] = [];

        const onData = (chunk: Buffer | Uint8Array) => {
          if (settled) {
            return;
          }
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        };

        const onEnd = () => {
          if (settled) {
            return;
          }
          const audioBuffer = Buffer.concat(chunks);
          if (audioBuffer.byteLength === 0) {
            failOnce(
              new Error("Microsoft Edge Neural TTS mengembalikan audio kosong."),
            );
            return;
          }
          succeedOnce(audioBuffer);
        };

        const onError = (error: Error) => {
          failOnce(error);
        };

        const onClose = () => {
          if (!settled) {
            failOnce(
              new Error(
                "Stream audio Microsoft Edge Neural TTS tertutup sebelum selesai.",
              ),
            );
          }
        };

        const boundStream = audioStream;
        boundStream.on("data", onData);
        boundStream.once("end", onEnd);
        boundStream.once("error", onError);
        boundStream.once("close", onClose);
        detachAudioListeners = () => {
          boundStream.off("data", onData);
          boundStream.off("end", onEnd);
          boundStream.off("error", onError);
          boundStream.off("close", onClose);
        };
      } catch (error) {
        failOnce(error);
      }
    })();
  });
}

export async function synthesizeEdgeTtsBuffer(input: {
  text: string;
  voice?: string;
  rate?: number;
  emotion?: VoiceEmotion;
  voiceDirection?: string;
  timeoutMs?: number;
  createTtsClient?: EdgeTtsStreamOptions["createTtsClient"];
}): Promise<Buffer> {
  const voice =
    input.voice && ALLOWED_VOICES.has(input.voice)
      ? input.voice
      : DEFAULT_EDGE_TTS_VOICE;
  const cleanDirection = normalizeVoiceDirection(input.voiceDirection);
  const prosody = resolveEdgeEmotionProsody(
    input.emotion,
    input.rate,
    cleanDirection,
  );
  const ssmlWithBreaks = buildEdgeSsmlBody(
    input.text,
    input.emotion,
    true,
    cleanDirection,
  );
  const streamOptions: EdgeTtsStreamOptions = {
    ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
    ...(input.createTtsClient
      ? { createTtsClient: input.createTtsClient }
      : {}),
  };

  const ssmlAttemptOptions: EdgeTtsStreamOptions = {
    ...streamOptions,
    ...(input.timeoutMs === undefined && /<break\b/i.test(ssmlWithBreaks)
      ? { timeoutMs: EDGE_TTS_SSML_BREAK_TIMEOUT_MS }
      : {}),
  };

  try {
    return await streamEdgeTtsAudio(
      voice,
      ssmlWithBreaks,
      {
        pitch: prosody.pitch,
        rate: prosody.rate,
      },
      ssmlAttemptOptions,
    );
  } catch (error) {
    // Jika percobaan SSML bertag <break> mengalami hang/timeout atau ditolak upstream,
    // segera fallback ke teks polos ter-escape tanpa tag <break>.
    if (/<break\b/i.test(ssmlWithBreaks)) {
      const plainEscaped = buildEdgeSsmlBody(
        input.text,
        input.emotion,
        false,
        cleanDirection,
      );
      return streamEdgeTtsAudio(
        voice,
        plainEscaped,
        {
          pitch: prosody.pitch,
          rate: prosody.rate,
        },
        streamOptions,
      );
    }
    throw error;
  }
}

export async function handleTtsNodeRequest(
  req: NodeRequestWithOptionalBody,
  res: ServerResponse,
): Promise<void> {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Allow", "POST, OPTIONS");
    res.end();
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    sendJson(res, 405, {
      error: "Metode tidak diizinkan. Gunakan POST /api/tts.",
    });
    return;
  }

  let body: TtsRequestPayload | null;
  try {
    body = await readJsonBody(req);
  } catch (error) {
    if (error instanceof Error && error.message === "BODY_TOO_LARGE") {
      sendJson(res, 413, {
        error: "Ukuran payload permintaan terlalu besar.",
      });
      return;
    }
    sendJson(res, 400, { error: "Gagal membaca body permintaan JSON." });
    return;
  }

  if (!body) {
    sendJson(res, 400, { error: "Body permintaan harus berupa JSON valid." });
    return;
  }

  const rawText = typeof body.text === "string" ? body.text.trim() : "";
  if (!rawText) {
    sendJson(res, 400, { error: "Kolom 'text' wajib diisi dan tidak kosong." });
    return;
  }

  if (rawText.length > MAX_TTS_TEXT_LENGTH) {
    sendJson(res, 413, {
      error: `Panjang teks melebihi batas aman ${MAX_TTS_TEXT_LENGTH} karakter.`,
    });
    return;
  }

  const requestedVoice =
    typeof body.voice === "string" && body.voice.trim().length > 0
      ? body.voice.trim()
      : DEFAULT_EDGE_TTS_VOICE;

  if (!ALLOWED_VOICES.has(requestedVoice)) {
    sendJson(res, 400, {
      error: `Suara '${requestedVoice}' tidak didukung. Gunakan id-ID-GadisNeural atau id-ID-ArdiNeural.`,
    });
    return;
  }

  const requestedRate =
    typeof body.rate === "number" && Number.isFinite(body.rate)
      ? body.rate
      : 1.0;

  const requestedEmotion: VoiceEmotion | undefined = isValidVoiceEmotion(
    body.emotion,
  )
    ? body.emotion
    : undefined;
  const requestedVoiceDirection = normalizeVoiceDirection(body.voiceDirection);

  try {
    const audioBuffer = await synthesizeEdgeTtsBuffer({
      text: rawText,
      voice: requestedVoice,
      rate: requestedRate,
      emotion: requestedEmotion,
      voiceDirection: requestedVoiceDirection,
    });

    res.statusCode = 200;
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", String(audioBuffer.byteLength));
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.end(audioBuffer);
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Gagal menghasilkan audio dari Microsoft Edge Neural TTS.";
    const isTimeout = /batas waktu|timed?\s*out/i.test(message);
    sendJson(res, isTimeout ? 504 : 502, {
      error: `Layanan Microsoft Neural TTS gagal merespons: ${message}`,
    });
  }
}

export default handleTtsNodeRequest;
