/**
 * Test runner tool — runs the target repo's test suite.
 */

import { tool } from "@future-agi/omega-core";
import { execSync } from "node:child_process";

export const runTests = tool({
  name: "run_tests",
  description:
    "Run the target repo's test suite. Returns pass/fail and a summary of failures.",
  inputSchema: {
    type: "object",
    properties: {},
    additionalProperties: false,
  },
  async execute() {
    const cwd = process.env.TARGET_REPO_PATH;

    try {
      const output = execSync("npm test 2>&1", {
        cwd,
        encoding: "utf-8",
        timeout: 300_000, // 5 minutes
      });
      return {
        passed: true,
        summary: output.slice(-1000), // last 1000 chars
      };
    } catch (err) {
      return {
        passed: false,
        summary: (err.stdout || err.stderr || err.message).slice(-1500),
      };
    }
  },
});
