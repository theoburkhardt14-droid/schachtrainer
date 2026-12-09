import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./", // relative Pfade, damit der Build auch als claude.ai-Artifact läuft
  plugins: [react()],
  server: { port: 5173, open: false },
});
