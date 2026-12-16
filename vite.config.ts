import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  // Relative by default so the single-file build works from any URL: the site
  // root, a sub-path (e.g. GitHub Pages project sites) or a custom domain.
  // Set BASE_PATH to force an absolute base instead, e.g. BASE_PATH=/penFighter/
  base: process.env.BASE_PATH || './',
  plugins: [react(), tailwindcss(), viteSingleFile()],
  // `vite preview` only serves the static files in dist/, so it is safe to let
  // it answer any hostname (tunnelled/preview URLs use generated hostnames).
  // The dev server keeps Vite's default host check.
  preview: {
    allowedHosts: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
