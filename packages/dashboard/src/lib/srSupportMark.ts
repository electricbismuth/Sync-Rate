/** Static support mark for all official Sync Rate builds (Botmation Rising). Offline only. */
export const SYNC_RATE_SUPPORT_ID = "SR-BR-SUPPORT-2026-A7K9";

export const SUPPORT_REVEAL_MS = 5 * 60 * 1000;
export const THEME_TAP_WINDOW_MS = 5_000;
export const THEME_TAP_NEEDED = 10;

let supportRevealUntil = 0;

/** Unlock the support ID display until this timestamp (ms). */
export function unlockSupportMark(now = Date.now()): number {
  supportRevealUntil = now + SUPPORT_REVEAL_MS;
  return supportRevealUntil;
}

export function getSupportRevealUntil(): number {
  return supportRevealUntil;
}

/** Counts consecutive taps on the same theme id within a short window. */
export function createThemeTapGuard(onUnlock: () => void, opts?: { windowMs?: number; needed?: number; now?: () => number }) {
  const windowMs = opts?.windowMs ?? THEME_TAP_WINDOW_MS;
  const needed = opts?.needed ?? THEME_TAP_NEEDED;
  const nowFn = opts?.now ?? Date.now;
  let lastId: string | null = null;
  let taps: number[] = [];

  return (themeId: string) => {
    const now = nowFn();
    if (themeId !== lastId) {
      lastId = themeId;
      taps = [now];
      return;
    }
    taps = taps.filter((t) => now - t <= windowMs);
    taps.push(now);
    if (taps.length >= needed) {
      taps = [];
      onUnlock();
    }
  };
}
