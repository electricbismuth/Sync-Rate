/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DEMO_MODE?: string;
  readonly VITE_SYNC_RATE_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
