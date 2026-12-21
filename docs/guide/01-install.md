# 1. Install and first run

This page gets Sync Rate running on your computer. Take it one step at a time.

**In plain words:** Sync Rate is made of two small programs that run on your computer. The **sidecar** is the helper that does the work behind the scenes. The **dashboard** is the window you see in your web browser. You start both, then open the dashboard in the browser.

## Before you start

- [ ] A computer with a terminal (Linux, macOS, or Windows with a terminal).
- [ ] **Node.js 22 or newer.** Check with `node -v`. Sync Rate will not install cleanly on Node 20.
- [ ] **pnpm**, the tool that installs the project's packages. Node does **not** include pnpm — install it yourself, then check with `pnpm -v`.
- [ ] **git**, to download the code. Check with `git --version`.
- [ ] A modern browser. **Chrome or Edge** if you want to talk to the agent with your microphone.
- [ ] *Optional, only for AI features:* one AI coding agent CLI, installed and signed in. See [Use the Agent](./08-agent-ask-build.md).

### Install nvm, Node 22, and pnpm (recommended if tools are missing or Node is too old)

You need **three** things in order: **nvm** (optional but easiest), **Node 22**, then **pnpm**. [nvm](https://github.com/nvm-sh/nvm) lets you install and switch Node versions without fighting the system package manager. This is the usual path on Linux VMs and many developer machines.

**1. Install nvm**

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
```

**You should see:** a message that nvm was installed. Close the terminal and open a **new** one so nvm loads. (Or run `source ~/.bashrc` on bash, or `source ~/.zshrc` on zsh.)

Check that nvm is available:

```bash
command -v nvm
```

**2. Install Node 22 and turn it on**

```bash
nvm install 22
nvm use 22
node -v
```

**You should see:** a version like `v22.x.x`. If you still see `v20` or older, run `nvm use 22` again in that terminal.

To make Node 22 the default in new terminals:

```bash
nvm alias default 22
```

**3. Install pnpm (required — Node alone is not enough)**

pnpm is a separate tool. After Node 22 is working, install it globally:

```bash
npm install -g pnpm
pnpm -v
```

**You should see:** a pnpm version number (for example `10.x`). If the shell says `command not found: pnpm`, the install did not finish — run the `npm install -g pnpm` line again in a terminal where `node -v` already shows v22.

### Other ways to get Node 22

- Download the **Current** or **LTS 22+** installer from [nodejs.org](https://nodejs.org/), then still install pnpm with `npm install -g pnpm`.
- On some systems you can use your package manager for Node, as long as the result is **Node 22 or newer** — then install pnpm the same way.

## Steps

### Step 1. Download Sync Rate

```bash
git clone https://github.com/electricbismuth/Sync-Rate.git
cd Sync-Rate
```

**You should see:** a new folder called `Sync-Rate`, and your terminal is now inside it.

### Step 2. Install the packages

```bash
pnpm install
```

**You should see:** a list of packages being downloaded, ending with "Done".

> Notes:
> - A warning about **Unsupported engine** means your Node is still below 22. Fix that with nvm (above) before continuing.
> - pnpm 10 will say it **ignored some build scripts**. That is expected — you allow them in the next step.
> - A warning that it **failed to create the `sync-rate` bin** because `dist/cli.js` is missing is expected until you finish the build step later.

### Step 3. Allow native build scripts

pnpm will not run install scripts for packages like DuckDB until you approve them. Do this every time you set up Sync Rate on a new machine:

```bash
pnpm approve-builds
```

In the interactive list, select these three (use the space bar / arrows as the UI shows, then confirm):

- **duckdb** — local graph database (required for the sidecar)
- **sharp** — image handling
- **esbuild** — bundling / tooling

**You should see:** pnpm run those packages' build scripts after you confirm. Without this step, the sidecar often fails with a missing `duckdb.node` file.

### Step 4. Build the pieces once

Run these one at a time:

```bash
pnpm --filter @sync-rate/schema build
pnpm --filter @sync-rate/plugin-sdk build
pnpm --filter @sync-rate/analyzer build
pnpm --filter @sync-rate/graph-store build
pnpm --filter @sync-rate/sidecar build
```

**You should see:** each command finishes without a red error.

If `pnpm install` already failed during a `prepare` / `tsc` step, upgrade to Node 22 first, then clean and retry:

```bash
rm -rf node_modules packages/*/node_modules plugins/*/node_modules
pnpm install
pnpm approve-builds
```

(Select **duckdb**, **sharp**, and **esbuild** again.) Then run the build commands above again.

### Step 5. Start the sidecar (terminal 1)

```bash
export SYNC_RATE_ACCESS_TOKEN=dev-token
pnpm --filter @sync-rate/sidecar dev
```

**You should see:** a message that the sidecar is listening on port **8787**. Leave this terminal open.

The **access token** is like a password for your own computer. `dev-token` is fine for trying things out. You can pick any word.

### Step 6. Start the dashboard (terminal 2)

Open a **second** terminal, go to the same folder, and run:

```bash
cd Sync-Rate
pnpm --filter @sync-rate/dashboard dev
```

**You should see:** a line saying the dashboard is ready at `https://127.0.0.1:5173`. Leave this terminal open too.

### Step 7. Open Sync Rate in your browser

Go to:

```text
https://127.0.0.1:5173/?token=dev-token
```

Use the **same token** you gave the sidecar in step 5.

**You should see:** a browser warning about the certificate. This is expected, because the dashboard uses a local test certificate. Choose to continue (in Chrome: **Advanced**, then **Proceed**). Then the start screen appears: **"Plan with maps. Build with an agent."**

![Start screen](../images/01-start.png)

If you would rather not see the certificate warning, start the dashboard with plain HTTP instead:

```bash
SYNC_RATE_DASHBOARD_HTTP=1 pnpm --filter @sync-rate/dashboard dev
```

Then open `http://127.0.0.1:5173/?token=dev-token`.

### Step 8. Pick what to do next

- You already have code? Go to [Open an existing project](./03-open-existing.md).
- Starting from nothing? Go to [Create a new program](./02-create-a-program.md).

## If something goes wrong

| Problem | What to try |
|---|---|
| `Unsupported engine` / wanted Node `>=22` | Install Node 22 with nvm (see above). Run `node -v` in the **same** terminal before `pnpm install`. |
| `tsc` fails with `spawn ENOENT` during install | Almost always Node is still too old, or install stopped halfway. Switch to Node 22, delete `node_modules` folders, run `pnpm install` and step 3 (`approve-builds`) again, then the build commands in step 4. |
| pnpm says build scripts were ignored | Expected. Run step 3: `pnpm approve-builds` and select **duckdb**, **sharp**, and **esbuild**. |
| The sidecar stops with an error about `duckdb` or `lib/binding/duckdb.node` | You skipped approve-builds, or duckdb was not selected. Run `pnpm approve-builds`, select **duckdb** (plus **sharp** and **esbuild**), and confirm. If it still fails, run `pnpm rebuild duckdb`. As a last resort, go to `node_modules/.pnpm/duckdb@*/node_modules/duckdb` and run `node ../../../../../node_modules/.bin/node-pre-gyp install --fallback-to-build`, then start the sidecar again. |
| "Port 8787 is already in use" (or 5173) | Another program, maybe an older Sync Rate, is using that port. Start the sidecar on another port: `SYNC_RATE_PORT=8797 pnpm --filter @sync-rate/sidecar dev`. Then start the dashboard with `SYNC_RATE_SIDECAR_URL=http://127.0.0.1:8797 pnpm --filter @sync-rate/dashboard dev --port 5183` and open `https://127.0.0.1:5183/?token=dev-token`. |
| The dashboard opens but says the token is wrong, or asks for a token | The `?token=` part of the address must match `SYNC_RATE_ACCESS_TOKEN` exactly. Or type the token into the token box. |
| "command not found: node" | Install Node 22 (see Before you start), then open a **new** terminal so nvm loads. |
| "command not found: pnpm" | pnpm is not bundled with Node. After Node 22 works, run `npm install -g pnpm`, then check `pnpm -v`. |
| "command not found: nvm" after installing it | Close the terminal and open a new one, or run `source ~/.bashrc` / `source ~/.zshrc`. |
| The page is blank or shows connection errors | Make sure **both** terminals are still running. The dashboard needs the sidecar. |
| Tree-sitter scanner does nothing | Its optional parts may not have been built, because pnpm skipped build scripts. The default **Sync Rate scanner** works without it. |

## Next

- [Create a new program](./02-create-a-program.md)
- [Open an existing project](./03-open-existing.md)
- New words? See the [Glossary](./glossary.md).
