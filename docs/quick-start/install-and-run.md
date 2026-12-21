# Quick start — install and run

**In plain words:** install the tools, download Sync Rate, start the sidecar, start the dashboard, and open it in your browser. For a slower walkthrough with what you should see at each step, read [Install and first run](../guide/01-install.md). If something fails, see [If something goes wrong](../guide/troubleshooting.md).

## Needs

- **Node.js 22 or newer** (Sync Rate will not install cleanly on Node 20)
- **pnpm** (not installed with Node by default — you install it separately)
- An AI coding CLI you want Sync Rate to drive (optional until you use Agent)

### Install nvm, Node 22, and pnpm (if needed)

If `node -v` is missing or shows **v20** or older, or `pnpm -v` says command not found, set up the tools in order:

**1. nvm** ([nvm](https://github.com/nvm-sh/nvm))

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
```

Close the terminal and open a new one (or run `source ~/.bashrc` / `source ~/.zshrc`).

**2. Node 22**

```bash
nvm install 22
nvm use 22
node -v   # should show v22.x
```

**3. pnpm** (required — Node alone is not enough)

```bash
npm install -g pnpm
pnpm -v
```

You can also install Node 22 from [nodejs.org](https://nodejs.org/), then still run `npm install -g pnpm`.

## Install

```bash
git clone https://github.com/electricbismuth/Sync-Rate.git
cd Sync-Rate
pnpm install
```

pnpm 10 ignores native build scripts until you allow them. After install, run:

```bash
pnpm approve-builds
```

In the picker, select at least **duckdb**, **sharp**, and **esbuild**, then confirm. That builds the native pieces Sync Rate needs (database, images, bundling).

Then build the workspace packages:

```bash
pnpm --filter @sync-rate/schema build
pnpm --filter @sync-rate/plugin-sdk build
pnpm --filter @sync-rate/analyzer build
pnpm --filter @sync-rate/graph-store build
pnpm --filter @sync-rate/sidecar build
```

If the sidecar still fails on DuckDB after approve-builds, see [troubleshooting](../guide/troubleshooting.md).

## Run (two terminals)

**Terminal 1 — API (sidecar)**

```bash
export SYNC_RATE_ACCESS_TOKEN=dev-token
pnpm --filter @sync-rate/sidecar dev
```

**Terminal 2 — UI (dashboard)**

```bash
pnpm --filter @sync-rate/dashboard dev
```

Open:

`https://127.0.0.1:5173/?token=dev-token`

Accept the self-signed certificate warning once (HTTPS is on so WebGPU / Kokoro can work). Plain HTTP:

```bash
SYNC_RATE_DASHBOARD_HTTP=1 pnpm --filter @sync-rate/dashboard dev
```

Next: [Create a new program](../guide/02-create-a-program.md) or [Open an existing project](../guide/03-open-existing.md).
