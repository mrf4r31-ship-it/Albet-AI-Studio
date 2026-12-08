import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { handleAiImageNodeRequest } from "./api/ai-image.ts";
import { handleCloneScriptNodeRequest } from "./api/clone-script.ts";
import { handleTtsNodeRequest } from "./api/tts.ts";

function localNeuralTtsPlugin(): Plugin {
  return {
    name: "albet-local-neural-tts",
    configureServer(server) {
      server.middlewares.use("/api/tts", (req, res, next) => {
        const pathname = (req.url ?? "").split("?")[0];
        if (pathname && pathname !== "/") {
          next();
          return;
        }
        void handleTtsNodeRequest(req, res).catch((error: unknown) => {
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(
              JSON.stringify({
                error:
                  error instanceof Error
                    ? error.message
                    : "Internal error pada middleware /api/tts.",
              }),
            );
          }
        });
      });
    },
  };
}

const ALLOWED_LLM_PROXY_HOSTS = new Set<string>([
  "api.anthropic.com",
  "api.openai.com",
  "openrouter.ai",
  "api.deepseek.com",
  "api.groq.com",
  "localhost",
  "127.0.0.1",
]);

function localLlmProxyPlugin(): Plugin {
  return {
    name: "albet-local-llm-proxy",
    configureServer(server) {
      server.middlewares.use("/api/llm-proxy", (req, res, next) => {
        const pathname = (req.url ?? "").split("?")[0];
        if (pathname && pathname !== "/") {
          next();
          return;
        }
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ error: { message: "Method not allowed" } }));
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        req.on("data", (chunk: Buffer | string) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += buf.byteLength;
          if (total > 256 * 1024) {
            req.destroy();
            return;
          }
          chunks.push(buf);
        });

        req.on("end", () => {
          void (async () => {
            try {
              const raw = Buffer.concat(chunks).toString("utf8");
              const parsed = JSON.parse(raw) as {
                targetUrl?: unknown;
                headers?: unknown;
                body?: unknown;
              };
              const targetUrl =
                typeof parsed.targetUrl === "string" ? parsed.targetUrl.trim() : "";
              let parsedUrl: URL;
              try {
                parsedUrl = new URL(targetUrl);
              } catch {
                res.statusCode = 400;
                res.setHeader("Content-Type", "application/json; charset=utf-8");
                res.end(JSON.stringify({ error: { message: "targetUrl tidak valid." } }));
                return;
              }

              if (
                (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") ||
                !ALLOWED_LLM_PROXY_HOSTS.has(parsedUrl.hostname.toLowerCase())
              ) {
                res.statusCode = 403;
                res.setHeader("Content-Type", "application/json; charset=utf-8");
                res.end(
                  JSON.stringify({
                    error: { message: `Host ${parsedUrl.hostname} tidak diizinkan pada proxy LLM lokal.` },
                  }),
                );
                return;
              }

              const forwardHeaders: Record<string, string> = {
                "Content-Type": "application/json",
              };
              if (parsed.headers && typeof parsed.headers === "object") {
                for (const [k, v] of Object.entries(
                  parsed.headers as Record<string, unknown>,
                )) {
                  if (typeof v === "string") {
                    forwardHeaders[k] = v;
                  }
                }
              }

              const upstream = await fetch(parsedUrl.toString(), {
                method: "POST",
                headers: forwardHeaders,
                body: JSON.stringify(parsed.body ?? {}),
              });
              const upstreamText = await upstream.text();
              res.statusCode = upstream.status;
              res.setHeader(
                "Content-Type",
                upstream.headers.get("content-type") ?? "application/json; charset=utf-8",
              );
              res.end(upstreamText);
            } catch (error: unknown) {
              if (!res.headersSent) {
                res.statusCode = 502;
                res.setHeader("Content-Type", "application/json; charset=utf-8");
                res.end(
                  JSON.stringify({
                    error: {
                      message:
                        error instanceof Error
                          ? error.message
                          : "Gagal meneruskan permintaan ke provider LLM.",
                    },
                  }),
                );
              }
            }
          })();
        });
      });
    },
  };
}

function localAiImageProxyPlugin(): Plugin {
  return {
    name: "albet-local-ai-image-proxy",
    configureServer(server) {
      server.middlewares.use("/api/ai-image", (req, res, next) => {
        const pathname = (req.url ?? "").split("?")[0];
        if (pathname && pathname !== "/") {
          next();
          return;
        }
        void handleAiImageNodeRequest(req, res).catch((error: unknown) => {
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(
              JSON.stringify({
                code: "INTERNAL_PROXY_ERROR",
                error:
                  error instanceof Error
                    ? error.message
                    : "Internal error pada middleware /api/ai-image.",
              }),
            );
          }
        });
      });
    },
  };
}

function localCloneScriptPlugin(): Plugin {
  return {
    name: "albet-local-clone-script",
    configureServer(server) {
      server.middlewares.use("/api/clone-script", (req, res, next) => {
        const pathname = (req.url ?? "").split("?")[0];
        if (pathname && pathname !== "/") {
          next();
          return;
        }
        void handleCloneScriptNodeRequest(req, res).catch((error: unknown) => {
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(
              JSON.stringify({
                ok: false,
                error:
                  error instanceof Error
                    ? error.message
                    : "Internal error pada middleware /api/clone-script.",
              }),
            );
          }
        });
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    localNeuralTtsPlugin(),
    localAiImageProxyPlugin(),
    localLlmProxyPlugin(),
    localCloneScriptPlugin(),
  ],
});
