import type { SyncRatePlugin } from "@sync-rate/plugin-sdk";

/** Sidecar registration for the Notes board plugin. */
export const notesBoardPlugin: SyncRatePlugin = {
  id: "sync-rate.notes-board",
  name: "Notes board",
  version: "0.1.0",
  contributeViews: () => [
    {
      id: "notes",
      label: "Notes",
      description: "Sticky notes for this project.",
      icon: "notes",
      primary: true,
      mount: "notes-board",
    },
  ],
  syncPhaseHandlers: {
    mode: "skeleton",
    buildSkeleton: (projectName) => ({
      version: "1.0.0",
      kind: "notes",
      projectName,
      summary: "Starter notes board. Edit or replace these notes.",
      notes: [
        {
          id: "note:welcome",
          title: "Welcome",
          text: "This board was created by Sync Up. Add your own notes here.",
        },
      ],
    }),
  },
};

export default notesBoardPlugin;
