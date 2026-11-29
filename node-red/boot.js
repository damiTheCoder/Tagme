"use strict";

/**
 * Explicit Node-RED boot wrapper.
 *
 * Render's start command is `npm start`, so this file is always the first thing
 * that runs. It logs the port, working directory and required files before
 * handing over to Node-RED, which makes a startup hang obvious in the Render
 * logs instead of looking like a silent health-check timeout.
 *
 * It also avoids `npx`, which can stop and wait for an interactive install
 * prompt when the local binary is missing.
 */

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const port = String(process.env.PORT || "1880");
const cwd = process.cwd();

console.log(`[BOOT] Starting Node-RED on port ${port}`);
console.log(`[BOOT] cwd=${cwd}`);
console.log(`[BOOT] node=${process.version}`);

for (const file of ["settings.js", "flows.json"]) {
  const fullPath = path.join(cwd, file);
  console.log(`[BOOT] ${file}: ${fs.existsSync(fullPath) ? "found" : "MISSING"}`);
}

let entry;
try {
  entry = require.resolve("node-red/red.js");
} catch (error) {
  console.error("[BOOT] node-red is not installed in this directory.");
  console.error("[BOOT] Run `npm ci` (or `npm install`) before starting.");
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

console.log(`[BOOT] node-red entry=${entry}`);

const child = spawn(process.execPath, [entry, "-u", cwd, "-p", port], {
  stdio: "inherit",
  env: process.env,
});

const forward = (signal) => {
  if (!child.killed) child.kill(signal);
};
process.on("SIGTERM", () => forward("SIGTERM"));
process.on("SIGINT", () => forward("SIGINT"));

child.on("error", (error) => {
  console.error("[BOOT] failed to spawn Node-RED", error);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  console.log(`[BOOT] Node-RED exited code=${code} signal=${signal}`);
  process.exit(code ?? 1);
});
