# If something goes wrong

Find your problem below and try the fix. If you are new, start at the top.

## Before you start

- [ ] Keep both terminals open: one for the sidecar, one for the dashboard.
- [ ] Read the last lines in each terminal. Errors are usually printed there.

## Install problems

| Problem | Fix |
|---|---|
| `node` or `pnpm` "command not found" | Install Node.js 22+, then install pnpm separately (`npm install -g pnpm`), then open a new terminal. Easiest path: [nvm → Node 22 → pnpm](./01-install.md#install-nvm-node-22-and-pnpm-recommended-if-tools-are-missing-or-node-is-too-old). |
| `command not found: nvm` after installing it | Close the terminal and open a new one, or run `source ~/.bashrc` / `source ~/.zshrc`. |
| `Unsupported engine` wanted Node `>=22` (you have v20) | Sync Rate needs Node 22+. With nvm: `nvm install 22 && nvm use 22`, then retry `pnpm install`. |
| `tsc` / `spawn ENOENT` during `pnpm install` | Usually Node is still below 22 or install stopped early. Switch to Node 22, remove `node_modules` folders, run `pnpm install` again, then the build commands in [Install](./01-install.md). |
| Failed to create bin `sync-rate` / missing `dist/cli.js` | Expected before the sidecar build finishes. Run the build steps in [Install](./01-install.md), especially `pnpm --filter @sync-rate/sidecar build`. |
| `pnpm install` says build scripts were ignored | Expected for pnpm 10. Run `pnpm approve-builds` and select **duckdb**, **sharp**, and **esbuild** (see [Install](./01-install.md)). |
| The sidecar fails with an error about `duckdb` or `lib/binding/duckdb.node` | Run `pnpm approve-builds` and select **duckdb** (plus **sharp** and **esbuild**). That is usually enough. If it still fails, run `pnpm rebuild duckdb`. Last resort: go into `node_modules/.pnpm/duckdb@*/node_modules/duckdb` and run `node ../../../../../node_modules/.bin/node-pre-gyp install --fallback-to-build`, then start the sidecar again. |
| Tree-sitter scanner problems | Tree-sitter is optional and experimental. Use the **Sync Rate scanner**. |

## Starting problems

| Problem | Fix |
|---|---|
| Port 8787 or 5173 is already in use | Start the sidecar on another port: `SYNC_RATE_PORT=8797 pnpm --filter @sync-rate/sidecar dev`. Point the dashboard at it and use another port: `SYNC_RATE_SIDECAR_URL=http://127.0.0.1:8797 pnpm --filter @sync-rate/dashboard dev --port 5183`. |
| The database is locked | Another Sync Rate sidecar may be using the same database in `~/.config/sync-rate/`. Close the other one. |
| Browser warns about the certificate | Expected for the local HTTPS certificate. Continue past the warning, or use `SYNC_RATE_DASHBOARD_HTTP=1` for plain HTTP. |
| Token error, or a token box appears | Add `?token=<your token>` to the address, using exactly the value of `SYNC_RATE_ACCESS_TOKEN`. |

## Project problems

| Problem | Fix |
|---|---|
| **Open** takes a long time | The first load of a project's maps can be slow. Wait for "Opening project…" to finish. |
| A map is empty | Run **Sync up** and tick that map's agent phase. |
| Agent phases fail | Check that your agent CLI is installed and signed in, and chosen in **Settings → Agent**. |
| A plugin tab is missing | Restart the sidecar and dashboard, and check **Settings → Plugins**. |

## Voice problems

| Problem | Fix |
|---|---|
| Microphone button is greyed out | Use Chrome or Edge. |
| No sound | Check volume and that audio is set to **Playback** or **Mic on**. |
