import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import path from "node:path";

const SIDECAR = process.env.SYNC_RATE_SIDECAR_URL ?? "http://127.0.0.1:8787";
// HTTPS gives a secure context on LAN IPs so WebGPU (Kokoro GPU) works without
// browser "insecure origin" flags. Set SYNC_RATE_DASHBOARD_HTTP=1 to force HTTP.
const useHttps = process.env.SYNC_RATE_DASHBOARD_HTTP !== "1";

/**
 * Sync Rate dashboard — frontend only.
 * All API / agent / graph work lives in @sync-rate/sidecar (no Vite middleware).
 */
export default defineConfig({
  plugins: [react(), tailwindcss(), ...(useHttps ? [basicSsl()] : [])],
  resolve: {
    // Exact-match patterns: a bare "@sync-rate/schema" key would also capture its subpaths.
    alias: [
      { find: /^@sync-rate\/schema$/, replacement: path.resolve(__dirname, "../schema/src/index.ts") },
      { find: /^@sync-rate\/schema\/types$/, replacement: path.resolve(__dirname, "../schema/src/types.ts") },
      { find: /^@sync-rate\/schema\/graphSchema$/, replacement: path.resolve(__dirname, "../schema/src/graphSchema.ts") },
      { find: /^@sync-rate\/schema\/graphSearch$/, replacement: path.resolve(__dirname, "../schema/src/graphSearch.ts") },
      { find: /^@sync-rate\/schema\/dataflow$/, replacement: path.resolve(__dirname, "../schema/src/dataflow/index.ts") },
      { find: /^@sync-rate\/schema\/maps$/, replacement: path.resolve(__dirname, "../schema/src/maps.ts") },
      { find: /^@sync-rate\/schema\/changes$/, replacement: path.resolve(__dirname, "../schema/src/changes.ts") },
      { find: /^@sync-rate\/plugin-sdk$/, replacement: path.resolve(__dirname, "../plugin-sdk/src/index.ts") },
    ],
  },
  server: {
    // Listen on all interfaces so other machines on the LAN can open this UI.
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: SIDECAR,
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: SIDECAR,
        changeOrigin: true,
      },
    },
  },
  optimizeDeps: {
    exclude: ["kokoro-js"],
  },
});
