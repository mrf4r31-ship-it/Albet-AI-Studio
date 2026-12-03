import type { IncomingMessage, ServerResponse } from "node:http";

const MAX_BODY_BYTES = 128 * 1024;
const WEBHOOK_TIMEOUT_MS = 18_000;

export function isSafePublicHttpsWebhook(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "[::1]" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^169\.254\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const existing = (req as unknown as { body?: unknown }).body;
    if (existing && typeof existing === "object") {
      resolve(existing as Record<string, unknown>);
      return;
    }
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("Payload melebihi batas 128 KB."));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8").trim();
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        reject(new Error("JSON body tidak valid."));
      }
    });
    req.on("error", (err) => reject(err));
  });
}

async function postJsonWebhook(
  webhookUrl: string,
  payload: unknown,
): Promise<{ ok: boolean; status: number; preview: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);
  try {
    const resp = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Albet-AI-Studio-Autopilot/5.0",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await resp.text().catch(() => "");
    return {
      ok: resp.ok,
      status: resp.status,
      preview: text.slice(0, 200),
    };
  } finally {
    clearTimeout(timer);
  }
}

const CRON_ANGLES = [
  "5 Kesalahan Fatal yang Jarang Disadari",
  "Strategi Cepat 15 Menit Sehari",
  "Perbandingan Cara Lama vs Metode Efektif",
  "3 Kebiasaan Kecil yang Menggandakan Hasil",
  "Panduan Praktis Anti Gagal untuk Pemula",
  "Rahasia Konsisten Tanpa Burnout",
] as const;

function buildHeadlessCronPayload(masterCommand: string) {
  const now = new Date();
  const hourSlot = Math.floor(now.getTime() / 3_600_000);
  const angle = CRON_ANGLES[hourSlot % CRON_ANGLES.length];
  const core =
    masterCommand
      .replace(/^(?:tolong\s+)?(?:buatkan|buat|bikin|konten|video)\s+/i, "")
      .split(/[,.;\n]/)[0]
      ?.trim() || "Produktivitas & Fokus Belajar";
  const topic = `${angle}: ${core}`;
  const slug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);

  return {
    event: "albet_ai_studio.cron_24h_cycle",
    generatedAtIso: now.toISOString(),
    masterCommand,
    topic,
    seoPackage: {
      seoTitle: `${topic} (Panduan Praktis)`,
      thumbnailFilename: `${slug}-youtube-thumbnail.png`,
      thumbnailHook: angle.split(" ").slice(0, 3).join(" ").toUpperCase(),
      hashtags: [
        `#${core.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || "edukasi"}`,
        "#edukasiindonesia",
        "#produktif",
        "#albetaistudio",
      ],
    },
  };
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  // GET: Vercel Cron 24/7 Headless Trigger atau cek status server cron
  if (req.method === "GET") {
    const cronSecret = process.env.CRON_SECRET?.trim();
    const authHeader = String(req.headers.authorization || "").trim();
    const isAuthorized =
      !cronSecret || authHeader === `Bearer ${cronSecret}`;

    const envCommand = process.env.AUTOPILOT_MASTER_COMMAND?.trim() || "";
    const envWebhook = process.env.PUBLISH_WEBHOOK_URL?.trim() || "";

    const urlObj = new URL(req.url || "/api/autopilot-cron", "https://localhost");
    const wantsRun = urlObj.searchParams.get("run") === "1";

    if (!wantsRun) {
      sendJson(res, 200, {
        ok: true,
        service: "albet-ai-studio-autopilot-24h",
        serverCronConfigured: Boolean(envCommand && envWebhook),
        hasMasterCommand: Boolean(envCommand),
        hasPublishWebhook: Boolean(envWebhook),
        hasCronSecret: Boolean(cronSecret),
      });
      return;
    }

    if (!isAuthorized) {
      sendJson(res, 401, {
        ok: false,
        error: "Unauthorized: CRON_SECRET tidak cocok.",
      });
      return;
    }

    if (!envWebhook || !isSafePublicHttpsWebhook(envWebhook)) {
      sendJson(res, 400, {
        ok: false,
        error:
          "PUBLISH_WEBHOOK_URL HTTPS belum dikonfigurasi di Vercel Environment Variables.",
      });
      return;
    }

    const payload = buildHeadlessCronPayload(
      envCommand || "Edukasi produktivitas dan pengembangan diri Indonesia",
    );
    try {
      const delivery = await postJsonWebhook(envWebhook, payload);
      sendJson(res, delivery.ok ? 200 : 502, {
        ok: delivery.ok,
        webhookStatus: delivery.status,
        topic: payload.topic,
        seoPackage: payload.seoPackage,
      });
    } catch (err) {
      sendJson(res, 502, {
        ok: false,
        error: err instanceof Error ? err.message : "Gagal memanggil webhook.",
      });
    }
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "Method not allowed." });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const action = typeof body.action === "string" ? body.action : "relay_webhook";

    if (action === "relay_webhook") {
      const webhookUrl =
        typeof body.webhookUrl === "string" ? body.webhookUrl.trim() : "";
      if (!webhookUrl || !isSafePublicHttpsWebhook(webhookUrl)) {
        sendJson(res, 400, {
          ok: false,
          error:
            "Webhook URL wajib menggunakan HTTPS publik yang valid (mis. Make.com, n8n, Zapier).",
        });
        return;
      }
      const delivery = await postJsonWebhook(webhookUrl, body.payload ?? {});
      sendJson(res, delivery.ok ? 200 : 502, {
        ok: delivery.ok,
        status: delivery.status,
        preview: delivery.preview,
      });
      return;
    }

    if (action === "run_cron") {
      const cronSecret = process.env.CRON_SECRET?.trim();
      const authHeader = String(req.headers.authorization || "").trim();
      if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
        sendJson(res, 401, { ok: false, error: "CRON_SECRET tidak valid." });
        return;
      }
      const masterCommand =
        (typeof body.masterCommand === "string" && body.masterCommand.trim()) ||
        process.env.AUTOPILOT_MASTER_COMMAND?.trim() ||
        "Edukasi produktivitas dan fokus kerja Indonesia";
      const webhookUrl =
        (typeof body.webhookUrl === "string" && body.webhookUrl.trim()) ||
        process.env.PUBLISH_WEBHOOK_URL?.trim() ||
        "";
      const payload = buildHeadlessCronPayload(masterCommand);

      if (!webhookUrl || !isSafePublicHttpsWebhook(webhookUrl)) {
        sendJson(res, 200, {
          ok: true,
          delivered: false,
          note: "Paket konten 24 jam berhasil dibuat; tambahkan webhookUrl HTTPS untuk pengiriman otomatis.",
          payload,
        });
        return;
      }

      const delivery = await postJsonWebhook(webhookUrl, payload);
      sendJson(res, delivery.ok ? 200 : 502, {
        ok: delivery.ok,
        delivered: delivery.ok,
        webhookStatus: delivery.status,
        payload,
      });
      return;
    }

    sendJson(res, 400, { ok: false, error: "Action tidak dikenali." });
  } catch (err) {
    sendJson(res, 400, {
      ok: false,
      error: err instanceof Error ? err.message : "Permintaan tidak valid.",
    });
  }
}
