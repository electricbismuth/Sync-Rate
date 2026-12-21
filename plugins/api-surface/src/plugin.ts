import type { SyncRatePlugin } from "@sync-rate/plugin-sdk";
import { buildApiSurfaceAgentPrompt, normalizeApiSurfaceDoc } from "./agent";

/** Sidecar registration for the API surface plugin. */
export const apiSurfacePlugin: SyncRatePlugin = {
  id: "sync-rate.api-surface",
  name: "API surface",
  version: "0.1.0",
  contributeViews: () => [
    {
      id: "api",
      label: "API",
      description: "HTTP and RPC endpoints exposed by this project.",
      icon: "api",
      primary: true,
      mount: "api-surface",
    },
  ],
  syncPhaseHandlers: {
    mode: "agent",
    buildSkeleton: (projectName) => ({
      version: "1.0.0",
      kind: "api-surface",
      projectName,
      summary: "",
      endpoints: [],
    }),
    buildAgentPrompt: buildApiSurfaceAgentPrompt,
    normalizeAgentDoc: normalizeApiSurfaceDoc,
  },
};

export default apiSurfacePlugin;
