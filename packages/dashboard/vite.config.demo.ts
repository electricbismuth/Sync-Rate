import { defineConfig, mergeConfig } from "vite";
import base from "./vite.config";

/** Demo build: static UI without a live sidecar. */
export default mergeConfig(
  base,
  defineConfig({
    define: {
      "import.meta.env.VITE_DEMO_MODE": JSON.stringify("true"),
    },
  }),
);
