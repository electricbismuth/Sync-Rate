import type { SyncRatePlugin } from "@sync-rate/plugin-sdk";
import { buildSecurityPostureAgentPrompt, normalizeSecurityPostureDoc } from "./agent";

/** Sidecar registration for the Security posture plugin. */
export const securityPosturePlugin: SyncRatePlugin = {
  id: "sync-rate.security-posture",
  name: "Security posture",
  version: "0.1.0",
  contributeViews: () => [
    {
      id: "security",
      label: "Security",
      description: "Built-in security features and recommendations for this project.",
      icon: "shield",
      primary: true,
      mount: "security-posture",
    },
  ],
  syncPhaseHandlers: {
    mode: "agent",
    buildSkeleton: (projectName) => ({
      version: "1.0.0",
      kind: "security-posture",
      projectName,
      summary: "",
      features: [],
      recommendations: [],
    }),
    buildAgentPrompt: buildSecurityPostureAgentPrompt,
    normalizeAgentDoc: normalizeSecurityPostureDoc,
  },
};

export default securityPosturePlugin;
