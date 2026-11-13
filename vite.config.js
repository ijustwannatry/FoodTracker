import { defineConfig } from "vite";

// Relative base for build output so dist/ works on any sub-path (e.g. GitHub Pages);
// the dev server keeps the root base to avoid breaking HMR module URLs.
export default defineConfig(({ command }) => ({
  base: command === "build" ? "./" : undefined,
}));
