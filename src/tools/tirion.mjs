/**
 * Fixer tool — uses Tirion (3B local model) as primary,
 * falls back to Claude Code with minimal tokens if Tirion fails.
 *
 * Tirion exit codes:
 *   0   — completed
 *   1   — failed or permission denied
 *   75  — connection lost (safe to retry)
 *   143 — timed out
 */

import { tool } from "@future-agi/omega-core";
import { execFileSync } from "node:child_process";

const TIRION_TIMEOUT_SECONDS = 600; // 10 minutes per fix
const CLAUDE_TIMEOUT_MS = 120_000;  // 2 minutes, keep it short

/**
 * Try Tirion first (free, local). Fall back to Claude Code (minimal tokens).
 */
export const fixWithTirion = tool({
  name: "fix_with_tirion",
  description:
    "Fix a specific SonarQube issue in the target repo. " +
    "Uses Tirion with a local model (free). Falls back to Claude Code if Tirion fails.",
  inputSchema: {
    type: "object",
    properties: {
      prompt: {
        type: "string",
        description: "Short, specific fix instruction. Name the file, line, and what to change.",
      },
      issue_key: {
        type: "string",
        description: "The SonarQube issue key (idempotency reference).",
      },
    },
    required: ["prompt", "issue_key"],
    additionalProperties: false,
  },
  async execute({ prompt, issue_key }) {
    const repoPath = process.env.TARGET_REPO_PATH;

    // Keep prompts minimal to save tokens if fallback is needed
    const shortPrompt = `Fix SonarQube ${issue_key}: ${prompt}. Run tests after. No commit.`;

    // ── Try Tirion first (free, local model) ──────────────────
    try {
      const stdout = execFileSync("tirion", [
        "--prompt", shortPrompt,
        "--cd", repoPath,
        "--access", "workspace",
        "--prompt-permission-mode", "fail-on-ask",
        "--timeout", String(TIRION_TIMEOUT_SECONDS),
        "--format", "result-json",
      ], {
        encoding: "utf-8",
        timeout: (TIRION_TIMEOUT_SECONDS + 60) * 1000,
        env: { ...process.env },
        stdio: ["pipe", "pipe", "pipe"],
      });

      const result = JSON.parse(stdout.trim());

      if (result.outcome?.status === "completed") {
        return {
          status: "completed",
          tool_used: "tirion",
          session_id: result.session_id,
          final_text: result.final_text?.slice(0, 500),
          issue_key,
        };
      }

      // Tirion ran but didn't complete — try fallback
      console.log(`[fixer] Tirion incomplete: ${result.outcome?.status}, trying Claude Code...`);
    } catch (err) {
      const exitCode = err.status;
      if (exitCode === 75) {
        return { status: "connection_lost", retryable: true, issue_key, tool_used: "tirion" };
      }
      console.log(`[fixer] Tirion failed (exit ${exitCode}), trying Claude Code...`);
    }

    // ── Fallback: Claude Code with minimal tokens ─────────────
    try {
      // Ultra-short prompt to minimize token usage
      const claudePrompt = `In ${repoPath}, fix: ${prompt}. File changes only, no explanation.`;

      const stdout = execFileSync("claude", [
        "-p", claudePrompt,
        "--output-format", "json",
      ], {
        encoding: "utf-8",
        timeout: CLAUDE_TIMEOUT_MS,
        cwd: repoPath,
        stdio: ["pipe", "pipe", "pipe"],
      });

      return {
        status: "completed",
        tool_used: "claude-code",
        issue_key,
        final_text: stdout.slice(0, 500),
      };
    } catch (err) {
      return {
        status: "failed",
        retryable: false,
        issue_key,
        tool_used: "claude-code-fallback",
        error: (err.stderr || err.message)?.slice(0, 300),
      };
    }
  },
});
