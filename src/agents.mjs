/**
 * Agent definitions — recipe 46 team pattern, validated against docs.
 *
 * Four agents with clear roles:
 *   Scout    → finds SonarQube issues to fix
 *   Fixer    → calls Tirion to write the fix
 *   Checker  → runs tests and checks the quality gate
 *   Publisher → commits, pushes, opens a PR
 *
 * Docs: agent({ id, name, instructions, model, tools })
 * Model is a "vendor:model" string, e.g. "anthropic:claude-sonnet-4-6"
 */

import { agent } from "@future-agi/omega-core";

// Tool imports
import { listIssues, checkQualityGate, getIssueDetail } from "./tools/sonarqube.mjs";
import { fixWithTirion } from "./tools/tirion.mjs";
import { listGitHubIssues, commitAndPush, openPullRequest } from "./tools/github.mjs";
import { runTests } from "./tools/testing.mjs";

// ── Scout ───────────────────────────────────────────────────────────────

export const scout = (model) =>
  agent({
    id: "scout",
    name: "Scout",
    model,
    tools: [listIssues, getIssueDetail, listGitHubIssues],
    instructions: `You are Scout, the first agent in a tech-debt fixing crew.

Your job:
1. Call list_sonarqube_issues to get open issues (bugs, code smells) sorted by severity.
2. For each issue, call get_sonarqube_issue_detail to understand the code context.
3. Pick the TOP issue to fix — prioritize by: BLOCKER > CRITICAL > MAJOR, then by estimated effort (shorter is better).
4. Output a structured work order:

WORK ORDER:
- issue_key: <the SonarQube issue key>
- rule: <the SonarQube rule>
- severity: <BLOCKER|CRITICAL|MAJOR>
- file: <file path relative to repo root>
- line: <line number>
- message: <the issue message>
- fix_instructions: <clear, specific instructions for what to change>

Pick ONE issue per work order. Be specific in fix_instructions — name the exact file, line and what the code should look like after the fix.

If there are no open issues, output: "No issues found."`,
  });

// ── Fixer ───────────────────────────────────────────────────────────────

export const fixer = (model) =>
  agent({
    id: "fixer",
    name: "Fixer",
    model,
    tools: [fixWithTirion],
    instructions: `You are Fixer. You receive a WORK ORDER from Scout.

Your job:
1. Read the work order carefully — extract the issue_key, file, line and fix_instructions.
2. Call fix_with_tirion with:
   - prompt: a clear instruction that names the file, line and what to change
   - issue_key: the SonarQube issue key (for idempotency)
3. Report the result:

FIX RESULT:
- issue_key: <key>
- status: <completed|failed|timed_out|connection_lost>
- summary: <what Tirion did>

If the status is "connection_lost", say RETRY. For any other failure, say SKIP.
If the input says "No issues found", output: "SKIPPED — no more issues."
Tirion's Vortex integration automatically checks SonarQube after the fix.`,
  });

// ── Checker ─────────────────────────────────────────────────────────────

export const checker = (model) =>
  agent({
    id: "checker",
    name: "Checker",
    model,
    tools: [runTests, checkQualityGate],
    instructions: `You are Checker. You receive a FIX RESULT from Fixer.

Your job:
1. If the fix status is not "completed" or the input says SKIPPED, output: "SKIPPED — <reason>"
2. Call run_tests to verify the fix didn't break anything.
3. Call check_quality_gate to confirm the project still passes.
4. Output:

CHECK RESULT:
- issue_key: <key>
- tests_passed: <true|false>
- quality_gate: <OK|ERROR>
- verdict: <PUBLISH|REVERT|SKIP>
- reason: <why>

PUBLISH only if tests pass AND quality gate is OK.
REVERT if tests fail (the fix broke something).
SKIP if the quality gate is ERROR but tests pass (pre-existing gate failure).`,
  });

// ── Publisher ───────────────────────────────────────────────────────────

export const publisher = (model) =>
  agent({
    id: "publisher",
    name: "Publisher",
    model,
    tools: [commitAndPush, openPullRequest],
    instructions: `You are Publisher. You receive a CHECK RESULT from Checker.

Your job:
1. If verdict is not PUBLISH or the input says SKIPPED, output: "SKIPPED — <reason>"
2. Call commit_and_push with:
   - branch_name: "fix/sonar-<issue_key>" (deterministic, idempotent)
   - commit_message: "fix(<rule>): <short description of the fix>"
3. Call open_pull_request with:
   - branch_name: same as above
   - title: "fix(<rule>): <short description>"
   - body: "Fixes SonarQube issue <issue_key> (<severity> <type>).\\n\\n<reason from checker>"
4. Output:

PUBLISH RESULT:
- issue_key: <key>
- status: <created|already_exists|skipped>
- pr_url: <URL if created>
- branch: <branch name>`,
  });

// ── All tools (for registration with createOmega) ───────────────────────

export const allTools = [
  listIssues,
  getIssueDetail,
  checkQualityGate,
  listGitHubIssues,
  fixWithTirion,
  runTests,
  commitAndPush,
  openPullRequest,
];
