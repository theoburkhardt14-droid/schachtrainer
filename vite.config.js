import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Eindeutige Kennung pro Build: die App vergleicht sie mit version.json, um Updates zu erkennen
const BUILD_ID = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);

const versionFile = {
  name: "version-file",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ build: BUILD_ID }) });
  },
};

export default defineConfig({
  base: "./", // relative Pfade, damit der Build auch als claude.ai-Artifact läuft
  plugins: [react(), versionFile],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  server: { port: 5173, open: false },
});
