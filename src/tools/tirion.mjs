/**
 * Fixer tool — uses Claude Code (current IDE session's CLI).
 */

import { tool } from "@future-agi/omega-core";
import { execFileSync } from "node:child_process";

const CLAUDE_TIMEOUT_MS = 180_000; // 3 minutes per fix

export const fixWithTirion = tool({
  name: "fix_with_tirion",
  description:
    "Fix a specific SonarQube issue in the target repo using Claude Code.",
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
    const claudePrompt = `Fix SonarQube ${issue_key}: ${prompt}. Only edit files, no explanation. Run tests after.`;

    try {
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
        tool_used: "claude-code",
        error: (err.stderr || err.message)?.slice(0, 300),
      };
    }
  },
});
