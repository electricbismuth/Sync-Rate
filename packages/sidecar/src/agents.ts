/**
 * Agent platform registry for Sync Rate.
 * Cursor, Claude Code, ChatGPT/Codex, Gemini CLI, and Antigravity.
 */
export type AgentProviderId = "cursor" | "claude" | "codex" | "gemini" | "antigravity";

export const AGENT_PROVIDER_IDS: readonly AgentProviderId[] = [
  "cursor",
  "claude",
  "codex",
  "gemini",
  "antigravity",
] as const;

export function isAgentProviderId(value: unknown): value is AgentProviderId {
  return typeof value === "string" && (AGENT_PROVIDER_IDS as readonly string[]).includes(value);
}

export interface AgentModelOption {
  id: string;
  label: string;
}

export interface ProviderDefinition {
  id: AgentProviderId;
  label: string;
  shortLabel: string;
  description: string;
  binNames: string[];
  binEnv: string[];
  installCommand: string;
  docsUrl: string;
  defaultModel: string;
  staticModels: AgentModelOption[];
  /** Empty when the CLI only signs in through its own interactive session. */
  loginArgs: string[];
  logoutArgs: string[];
  statusArgs: string[];
  acceptsLoginInput: boolean;
  authHint: string;
}

export const AGENT_PROVIDERS: Record<AgentProviderId, ProviderDefinition> = {
  cursor: {
    id: "cursor",
    label: "Cursor CLI",
    shortLabel: "Cursor",
    description: "Cursor's agent CLI (agent / cursor-agent).",
    binNames: ["agent", "cursor-agent"],
    binEnv: ["SYNC_RATE_CURSOR_BIN"],
    installCommand: "curl https://cursor.com/install -fsS | bash",
    docsUrl: "https://cursor.com/docs/cli/overview",
    defaultModel: "auto",
    staticModels: [{ id: "auto", label: "Auto" }],
    loginArgs: ["login"],
    logoutArgs: ["logout"],
    statusArgs: ["status"],
    acceptsLoginInput: false,
    authHint: "Run `agent login` in a terminal, or set CURSOR_API_KEY.",
  },
  claude: {
    id: "claude",
    label: "Claude (Claude Code CLI)",
    shortLabel: "Claude",
    description: "Anthropic's Claude Code CLI.",
    binNames: ["claude"],
    binEnv: ["SYNC_RATE_CLAUDE_BIN"],
    installCommand: "curl -fsSL https://claude.ai/install.sh | bash",
    docsUrl: "https://code.claude.com/docs/en/cli-reference",
    defaultModel: "default",
    staticModels: [
      { id: "default", label: "Default (Claude Code picks)" },
      { id: "sonnet", label: "Sonnet (latest)" },
      { id: "opus", label: "Opus (latest)" },
      { id: "haiku", label: "Haiku (latest)" },
    ],
    loginArgs: ["auth", "login"],
    logoutArgs: ["auth", "logout"],
    statusArgs: ["auth", "status"],
    acceptsLoginInput: true,
    authHint: "Run `claude auth login` in a terminal, or set ANTHROPIC_API_KEY.",
  },
  codex: {
    id: "codex",
    label: "ChatGPT (Codex CLI)",
    shortLabel: "ChatGPT",
    description: "OpenAI Codex CLI, signed in with ChatGPT or an API key.",
    binNames: ["codex"],
    binEnv: ["SYNC_RATE_CODEX_BIN"],
    installCommand: "npm install -g @openai/codex",
    docsUrl: "https://developers.openai.com/codex/cli",
    defaultModel: "default",
    staticModels: [
      { id: "default", label: "Default (Codex picks)" },
      { id: "gpt-5.3-codex", label: "gpt-5.3-codex" },
      { id: "gpt-5.2", label: "gpt-5.2" },
    ],
    loginArgs: ["login", "--device-auth"],
    logoutArgs: ["logout"],
    statusArgs: ["login", "status"],
    acceptsLoginInput: false,
    authHint: "Run `codex login` in a terminal, or set OPENAI_API_KEY.",
  },
  gemini: {
    id: "gemini",
    label: "Gemini CLI",
    shortLabel: "Gemini",
    description: "Google Gemini CLI for coding agents.",
    binNames: ["gemini"],
    binEnv: ["SYNC_RATE_GEMINI_BIN"],
    installCommand: "npm install -g @google/gemini-cli",
    docsUrl: "https://github.com/google-gemini/gemini-cli",
    defaultModel: "default",
    staticModels: [
      { id: "default", label: "Default (Gemini picks)" },
      { id: "gemini-2.5-pro", label: "gemini-2.5-pro" },
      { id: "gemini-2.5-flash", label: "gemini-2.5-flash" },
    ],
    loginArgs: [],
    logoutArgs: [],
    statusArgs: ["--version"],
    acceptsLoginInput: false,
    authHint: "Run `gemini` once in a terminal and sign in, or set GEMINI_API_KEY.",
  },
  antigravity: {
    id: "antigravity",
    label: "Antigravity CLI",
    shortLabel: "Antigravity",
    description: "Google Antigravity CLI (agy).",
    binNames: ["agy"],
    binEnv: ["SYNC_RATE_ANTIGRAVITY_BIN"],
    installCommand: "See https://antigravity.google/docs/cli for the installer, then run `agy install`",
    docsUrl: "https://antigravity.google/docs/cli",
    defaultModel: "default",
    staticModels: [{ id: "default", label: "Default (Antigravity picks)" }],
    loginArgs: [],
    logoutArgs: [],
    statusArgs: ["models"],
    acceptsLoginInput: false,
    authHint: "Run `agy` once in a terminal and sign in. Headless runs reuse those cached credentials.",
  },
};

export type AgentAccessSetting = "read" | "write" | "full";

/** Bundled drop-in plugins that stay off until the user enables them in Settings → Plugins. */
export const DEFAULT_DISABLED_BUNDLED_PLUGINS = [
  "sync-rate.notes-board",
  "sync-rate.api-surface",
  "sync-rate.security-posture",
  "sync-rate.language-map",
] as const;

export const DEFAULT_AGENT_SETTINGS = {
  provider: "cursor" as AgentProviderId,
  model: "auto",
  /** Default permission mode for Sync up / Build (Ask always stays read-only). */
  access: "write" as AgentAccessSetting,
  /** Optional project-relative folder; empty = whole project as agent workspace. */
  workspaceFolder: "",
  /** Plugin ids off by default (bundled drop-ins). */
  disabledPlugins: [...DEFAULT_DISABLED_BUNDLED_PLUGINS] as string[],
};

export function isAgentAccessSetting(value: unknown): value is AgentAccessSetting {
  return value === "read" || value === "write" || value === "full";
}
