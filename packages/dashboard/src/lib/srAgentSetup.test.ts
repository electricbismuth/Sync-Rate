import { describe, expect, it } from "vitest";
import { shouldShowAgentSetup, type AgentSetupProvider } from "./srAgentSetup";

const cursor: AgentSetupProvider = {
  id: "cursor",
  label: "Cursor CLI",
  shortLabel: "Cursor",
  available: false,
  installCommand: "curl …",
  authHint: "agent login",
  docsUrl: "https://example.com",
};

describe("shouldShowAgentSetup", () => {
  it("shows when no providers are installed even if dismissed", () => {
    expect(shouldShowAgentSetup([cursor], true)).toBe(true);
  });

  it("hides after dismiss when at least one CLI is installed", () => {
    expect(shouldShowAgentSetup([{ ...cursor, available: true }], true)).toBe(false);
  });

  it("shows on first visit when a CLI is already installed", () => {
    expect(shouldShowAgentSetup([{ ...cursor, available: true }], false)).toBe(true);
  });
});
