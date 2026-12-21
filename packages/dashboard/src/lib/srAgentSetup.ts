/** First-run / missing-CLI guidance for Sync Rate agent setup. */

const DISMISS_KEY = "sync-rate.agent-setup-dismissed";

export function readAgentSetupDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeAgentSetupDismissed(): void {
  try {
    localStorage.setItem(DISMISS_KEY, "1");
  } catch {
    /* ignore quota / private mode */
  }
}

export type AgentSetupProvider = {
  id: string;
  label: string;
  shortLabel: string;
  available: boolean;
  installCommand: string;
  authHint: string;
  docsUrl: string;
};

/** Show the banner until the user dismisses it, or again if no CLI is installed. */
export function shouldShowAgentSetup(
  providers: AgentSetupProvider[],
  dismissed: boolean,
): boolean {
  if (!providers.length) return !dismissed;
  const anyInstalled = providers.some((p) => p.available);
  if (!anyInstalled) return true;
  return !dismissed;
}
