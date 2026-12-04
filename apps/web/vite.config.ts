import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Dev-only conveniência: encaminha /v1 para a API local, preservando a
// topologia de mesma origem decidida na ADR 0009 (decisão 2) mesmo durante
// o desenvolvimento, sem habilitar CORS na API e sem decidir o proxy reverso
// de produção (responsabilidade futura de infraestrutura, DP-W-02).
const apiProxyTarget =
  process.env["VITE_API_PROXY_TARGET"] ?? "http://localhost:3000";

// T227 — a release deste bundle, injetada no BUILD (nunca editável pelo
// navegador). A versão vem do `package.json`; o identificador, de
// `EVOLLI_RELEASE_ID` ou, sem ela, de `v<versão>+<SHA curto>` (`+local` sem
// git); a data, de `EVOLLI_RELEASE_DATE` ou do dia do build (UTC). Valor fora
// da forma derruba o build: melhor falhar aqui que publicar um aviso errado.
const FORMA_DO_IDENTIFICADOR = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}$/;
const FORMA_DA_DATA = /^\d{4}-\d{2}-\d{2}$/;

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

function releaseDoBuild() {
  const pacote = JSON.parse(
    readFileSync(new URL("./package.json", import.meta.url), "utf8"),
  ) as { version: string };
  const versao = pacote.version;
  const releaseId =
    process.env["EVOLLI_RELEASE_ID"]?.trim() ||
    `v${versao}+${shaCurto() ?? "local"}`;
  const publicadaEm =
    process.env["EVOLLI_RELEASE_DATE"]?.trim() ||
    new Date().toISOString().slice(0, 10);
  if (!FORMA_DO_IDENTIFICADOR.test(releaseId)) {
    throw new Error(
      "EVOLLI_RELEASE_ID fora da forma (letras, dígitos e .+_-).",
    );
  }
  if (!FORMA_DA_DATA.test(publicadaEm)) {
    throw new Error("EVOLLI_RELEASE_DATE fora da forma AAAA-MM-DD.");
  }
  return { versao, releaseId, publicadaEm };
}

export default defineConfig({
  // T209 — Tailwind 4 (fundação `src/ui`), sem preflight e com prefixo `ev`.
  plugins: [react(), tailwindcss()],
  define: {
    __EVOLLI_RELEASE__: JSON.stringify(releaseDoBuild()),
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
