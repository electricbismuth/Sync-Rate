import type { SyncRatePlugin } from "@sync-rate/plugin-sdk";

/** Sidecar registration — live view from Code Map + Architecture graphs (no Sync Up phase). */
export const languageMapPlugin: SyncRatePlugin = {
  id: "sync-rate.language-map",
  name: "Language map",
  version: "0.1.0",
  contributeViews: () => [
    {
      id: "languages",
      label: "Languages",
      description: "Which languages the Code Map found and where they show up in Architecture.",
      icon: "code",
      primary: true,
      mount: "language-map",
    },
  ],
};

export default languageMapPlugin;
