import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { arquivoDaVersao, releaseDoBuild } from "./releaseDoBuild";

// Dev-only conveniência: encaminha /v1 para a API local, preservando a
// topologia de mesma origem decidida na ADR 0009 (decisão 2) mesmo durante
// o desenvolvimento, sem habilitar CORS na API e sem decidir o proxy reverso
// de produção (responsabilidade futura de infraestrutura, DP-W-02).
const apiProxyTarget =
  process.env["VITE_API_PROXY_TARGET"] ?? "http://localhost:3000";

function shaCurto(): string | null {
  try {
    const sha = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return /^[0-9a-f]{4,40}$/.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

// T227/T261 — a release deste build, no código e no `versao.json`.
const pacote = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };
const release = releaseDoBuild(process.env, {
  versao: pacote.version,
  sha: shaCurto(),
  hoje: new Date().toISOString().slice(0, 10),
});

export default defineConfig({
  // T209 — Tailwind 4 (fundação `src/ui`), sem preflight e com prefixo `ev`.
  plugins: [react(), tailwindcss(), arquivoDaVersao(release)],
  define: {
    __EVOLLI_RELEASE__: JSON.stringify(release),
  },
  server: {
    proxy: {
      "/v1": {
        target: apiProxyTarget,
        changeOrigin: false,
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    css: false,
  },
});
