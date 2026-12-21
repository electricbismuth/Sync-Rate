#!/usr/bin/env node
import { startSidecar } from "./server.js";

const port = Number(process.env.SYNC_RATE_PORT || process.argv[2] || 8787);
const token = process.env.SYNC_RATE_ACCESS_TOKEN;

startSidecar({ port, token }).catch((err) => {
  console.error(err);
  process.exit(1);
});
