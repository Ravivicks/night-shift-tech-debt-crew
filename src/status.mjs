#!/usr/bin/env node

/**
 * Quick status check — read the latest checkpoint and log tail.
 * Run while the crew is working overnight to see what's happening.
 */

import { resolve } from "node:path";
import { createCheckpointSaver } from "./checkpoint.mjs";
import { createLogger } from "./logger.mjs";

const dir = resolve(".");
const cp = createCheckpointSaver(dir).load();
const logger = createLogger(dir);
const entries = logger.readAll();

if (!entries.length) {
  console.log("No run in progress. Start with: npm start");
  process.exit(0);
}

const last5 = entries.slice(-5);
const started = entries.find((e) => e.event === "run_started");
const completed = entries.find((e) => e.event === "run_completed");
const iterations = entries.filter((e) => e.event === "iteration_completed");

console.log("── Night Shift Status ──\n");
console.log(`Started:    ${started?.timestamp || "unknown"}`);
console.log(`Status:     ${completed ? "COMPLETED" : "RUNNING"}`);
console.log(`Iterations: ${iterations.length}`);

if (cp) {
  console.log(`Checkpoint: superstep ${cp.superstep}, nodes: ${cp.completedNodeIds?.join(", ")}`);
}

console.log("\n── Last 5 log entries ──\n");
for (const e of last5) {
  console.log(`[${e.timestamp}] ${e.event}`, e.item || e.error || "");
}
