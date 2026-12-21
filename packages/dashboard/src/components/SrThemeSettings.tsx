import { useMemo, useRef } from "react";
import { createThemeTapGuard } from "../lib/srSupportMark";
import { GRAPHIC_THEMES, PRESETS, useTheme } from "../themes";
import type { HeadingFont } from "../themes";

/** Theme controls live under Settings (not a top-bar picker). */
export default function SrThemeSettings({ onSupportUnlock }: { onSupportUnlock?: () => void }) {
  const { config, preset, graphic, setPreset, setAccent, setHeadingFont, setGraphicTheme } = useTheme();
  const unlockRef = useRef(onSupportUnlock);
  unlockRef.current = onSupportUnlock;
  const noteThemeTap = useMemo(
    () => createThemeTapGuard(() => unlockRef.current?.()),
    [],
  );

  return (
    <div className="space-y-8">
      <section className="space-y-4" data-testid="theme-settings">
        <h3 className="text-sm font-semibold">Theme</h3>
        <div className="space-y-1">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                noteThemeTap(`preset:${p.id}`);
                setPreset(p.id);
              }}
              className={`sr-btn w-full text-left rounded-lg px-3 py-2 text-xs flex items-center gap-2 ${
                config.presetId === p.id
                  ? "sr-choice-on border border-accent bg-accent/20 text-accent ring-2 ring-accent/40"
                  : "hover:bg-elevated text-text-secondary border border-transparent"
              }`}
              aria-pressed={config.presetId === p.id}
            >
              <span className="w-3 h-3 rounded-full" style={{ background: p.colors.root }} />
              <span className="w-3 h-3 rounded-full" style={{ background: p.accentSwatches[0]?.accent }} />
              {p.name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {preset.accentSwatches.map((s) => (
            <button
              key={s.id}
              type="button"
              title={s.name}
              onClick={() => setAccent(s.id)}
              className={`w-7 h-7 rounded-full ${config.accentId === s.id ? "ring-2 ring-text-primary" : ""}`}
              style={{ background: s.accent }}
            />
          ))}
        </div>
        <div className="space-y-1">
          <div className="text-[11px] text-text-muted">Font</div>
          <div className="flex gap-1">
            {([
              { id: "cascadia", label: "Cascadia Code" },
              { id: "arial", label: "Arial" },
              { id: "inconsolata", label: "Inconsolata" },
            ] as Array<{ id: HeadingFont; label: string }>).map((font) => (
              <button
                key={font.id}
                type="button"
                onClick={() => setHeadingFont(font.id)}
                className={`sr-btn flex-1 rounded-lg px-2 py-1.5 text-xs ${
                  (config.headingFont ?? "cascadia") === font.id
                    ? "sr-choice-on border border-accent bg-accent/20 text-accent ring-2 ring-accent/40"
                    : "hover:bg-elevated text-text-secondary border border-transparent"
                }`}
                aria-pressed={(config.headingFont ?? "cascadia") === font.id}
              >
                {font.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="space-y-3" data-testid="graphic-theme-settings">
        <div>
          <h3 className="text-sm font-semibold">Graphic themes</h3>
          <p className="text-[11px] text-text-muted mt-1">
            Costume packs for the shell, HUD panes, map nodes, links, and buttons. Each pack is its own recipe file under themes/graphics.
          </p>
        </div>
        <div className="space-y-2">
          {GRAPHIC_THEMES.map((pack) => {
            const on = graphic.id === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => {
                  noteThemeTap(`graphic:${pack.id}`);
                  setGraphicTheme(pack.id);
                }}
                className={`sr-btn w-full text-left rounded-xl border px-3 py-2.5 space-y-1.5 ${
                  on
                    ? "sr-choice-on border-accent bg-accent/15 ring-2 ring-accent/45"
                    : "border-border-subtle hover:border-accent/40"
                }`}
                data-testid={`graphic-theme-${pack.id}`}
                aria-pressed={on}
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-text-primary">{pack.name}</span>
                  {on && <span className="text-[10px] uppercase tracking-wide text-accent">Active</span>}
                </div>
                <p className="text-[11px] text-text-secondary">{pack.blurb}</p>
                <dl className="grid grid-cols-[4.5rem_1fr] gap-x-2 gap-y-0.5 text-[10px] text-text-muted">
                  <dt className="font-semibold text-text-secondary">GUI</dt>
                  <dd>{pack.recipe.gui}</dd>
                  <dt className="font-semibold text-text-secondary">HUD</dt>
                  <dd>{pack.recipe.hud}</dd>
                  <dt className="font-semibold text-text-secondary">Nodes</dt>
                  <dd>{pack.recipe.nodes}</dd>
                  <dt className="font-semibold text-text-secondary">Links</dt>
                  <dd>{pack.recipe.links}</dd>
                  <dt className="font-semibold text-text-secondary">Buttons</dt>
                  <dd>{pack.recipe.buttons}</dd>
                </dl>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
