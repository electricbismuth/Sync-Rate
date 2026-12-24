/**
 * Built-in plugin: the UI view. Shows the GUI pages found by the "UI pages"
 * Sync up phase (ui-canvas.json) as cards that can be laid out and edited.
 */
import type { SyncRatePlugin } from "@sync-rate/plugin-sdk";

export const uiCanvasPlugin: SyncRatePlugin = {
  id: "sync-rate.ui-canvas",
  name: "UI view",
  version: "0.1.1",
  contributeViews: () => [
    {
      id: "ui",
      label: "UI",
      description: "GUI pages and their layout. Drag a page card onto the canvas to edit it.",
      icon: "layout",
      primary: true,
      mount: "ui-canvas",
    },
  ],
};
