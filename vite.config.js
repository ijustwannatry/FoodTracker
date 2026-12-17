import { defineConfig } from "vite";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Version the service-worker cache name with a content hash of the built
// JS/CSS assets: a redeploy that changes assets gets a new cache name, and
// the SW activate handler deletes every cache with a different name, so old
// assets never accumulate. The placeholder lives in public/sw.js and is
// rewritten in dist/sw.js once the bundle is written.
function swCacheVersion() {
  let outDir = "dist";
  return {
    name: "sw-cache-version",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const assetsDir = join(outDir, "assets");
      const hash = createHash("sha256");
      let names = [];
      try {
        names = readdirSync(assetsDir);
      } catch {
        names = [];
      }
      for (const name of names.sort()) {
        if (/\.(js|css)$/.test(name)) hash.update(readFileSync(join(assetsDir, name)));
      }
      // FT-95 (FP-6): the manifest has no content hash of its own; include it
      // so a manifest-only change still produces a new cache name.
      try {
        hash.update(readFileSync(join(outDir, "manifest.webmanifest")));
      } catch {
        // manifest absent — nothing extra to hash
      }
      const swPath = join(outDir, "sw.js");
      const sw = readFileSync(swPath, "utf8");
      const digest = hash.digest("hex").slice(0, 8);
      writeFileSync(swPath, sw.replaceAll("__BUILD_HASH__", digest));
    },
  };
}

// Relative base for build output so dist/ works on any sub-path (e.g. GitHub Pages);
// the dev server keeps the root base to avoid breaking HMR module URLs.
export default defineConfig(({ command }) => ({
  base: command === "build" ? "./" : undefined,
  plugins: [swCacheVersion()],
}));
