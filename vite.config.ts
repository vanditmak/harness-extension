import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

// Webview build. Single JS + single CSS asset with predictable names so the
// extension host can reference them without parsing a manifest.
export default defineConfig({
  plugins: [react()],
  root: resolve(__dirname, "webview"),
  build: {
    outDir: resolve(__dirname, "dist/webview"),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(__dirname, "webview/index.html"),
      output: {
        entryFileNames: "main.js",
        chunkFileNames: "main.js",
        assetFileNames: "main.[ext]",
      },
    },
  },
});
