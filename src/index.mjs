#!/usr/bin/env node

/**
 * Night Shift — Tech Debt Crew
 *
 * Entry point. Loads config, then runs the overnight loop.
 *
 * Usage:
 *   npm start                    # fresh run (echo model, for testing)
 *   npm run start:live           # fresh run with a real model
 *   npm run resume               # resume from last checkpoint
 *   node src/index.mjs --resume  # same as above
 */

import "dotenv/config";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { runOvernight } from "./workflow.mjs";

const args = process.argv.slice(2);
const resume = args.includes("--resume");
const dir = resolve(".");

// The model can be passed as an arg or via env var
// Docs format: "vendor:model", e.g. "anthropic:claude-sonnet-4-6"
const model = args.find((a) => a.includes(":")) ||
  process.env.OMEGA_LIVE_MODEL ||
  "echo";

// Preflight checks
function preflight() {
  const required = [
    "GITHUB_TOKEN",
    "GITHUB_OWNER",
    "GITHUB_REPO",
    "SONARQUBE_TOKEN",
    "SONARQUBE_PROJECT_KEY",
    "TARGET_REPO_PATH",
  ];

  const missing = required.filter((k) => !process.env[k]);
  if (missing.length > 0) {
    console.error("Missing environment variables:", missing.join(", "));
    console.error("Copy .env.example to .env and fill in the values.");
    process.exit(1);
  }

  // Check Tirion is installed
  try {
    execFileSync("tirion", ["--version"], { encoding: "utf-8", timeout: 5000 });
  } catch {
    console.error("Tirion is not installed or not in PATH.");
    console.error("Install it from https://tirioncode.com/docs/");
    process.exit(1);
  }

  // Check Vortex connection
  try {
    execFileSync("tirion", ["vortex", "status"], {
      encoding: "utf-8",
      timeout: 10000,
      env: process.env,
    });
    console.log("✓ Tirion Vortex connected");
  } catch {
    console.warn("⚠ Tirion Vortex not connected — Tirion will work without SonarQube checks.");
    console.warn("  Run: tirion /config vortex");
  }
}

async function main() {
  console.log("╔══════════════════════════════════════╗");
  console.log("║   Night Shift — Tech Debt Crew       ║");
  console.log("║   AI agents fixing code while you    ║");
  console.log("║   sleep 🌙                           ║");
  console.log("╚══════════════════════════════════════╝");
  console.log();

  if (resume) {
    console.log("Resuming from last checkpoint...\n");
  }

  preflight();

  console.log(`\nModel: ${model}`);
  console.log(`Target repo: ${process.env.TARGET_REPO_PATH}`);
  console.log(`SonarQube project: ${process.env.SONARQUBE_PROJECT_KEY}`);
  console.log(`Resume: ${resume}\n`);
  console.log("Starting overnight run...\n");

  const entries = await runOvernight({ model, dir, resume });

  console.log(`\nRun complete. ${entries.length} log entries written.`);
  console.log("Run: npm run morning-report  to see the summary.\n");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
