import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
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

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), localNeuralTtsPlugin()],
});
