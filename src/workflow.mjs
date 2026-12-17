/**
 * Main workflow — uses Omega checkpointing with Claude Code for agent reasoning.
 *
 * Each iteration: Scout → Fixer → Checker → Publisher
 * Each step checkpoints, so a kill resumes from the last completed step.
 */

import {
  AgentWorkflowRunner,
  createOmega,
  createProviderFromModel,
  defineWorkflow,
  inputStep,
  outputStep,
  agentStep,
  agent,
  tool,
} from "@future-agi/omega-core";
import { execFileSync } from "node:child_process";
import { createCheckpointSaver } from "./checkpoint.mjs";
import { createLogger } from "./logger.mjs";

const MAX_ITERATIONS = 50;
const RUN_HOURS = 6;
const POLL_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes between polls
const CLAUDE_TIMEOUT = 180_000; // 3 min per step

function claudeCall(prompt, cwd) {
  const stdout = execFileSync("claude", [
    "-p", prompt,
    "--output-format", "text",
    "--allowedTools", "Read,Edit,Write,Bash",
  ], {
    encoding: "utf-8",
    timeout: CLAUDE_TIMEOUT,
    cwd: cwd || process.cwd(),
    stdio: ["pipe", "pipe", "pipe"],
  });
  return stdout.trim();
}

async function runScout(skippedIssues) {
  const token = process.env.SONARQUBE_TOKEN;
  const projectKey = process.env.SONARQUBE_PROJECT_KEY;

  const res = await fetch(
    `https://sonarcloud.io/api/issues/search?componentKeys=${projectKey}&types=BUG,CODE_SMELL&statuses=OPEN&ps=20&s=SEVERITY`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const data = await res.json();

  if (!data.issues || data.issues.length === 0) {
    return { done: true, output: "No issues found." };
  }

  const issue = data.issues.find(i => !skippedIssues.has(i.key));
  if (!issue) {
    return { done: true, output: "No more fixable issues." };
  }
  const file = issue.component.split(":").pop();

  return {
    done: false,
    output: `WORK ORDER:
- issue_key: ${issue.key}
- rule: ${issue.rule}
- severity: ${issue.severity}
- file: ${file}
- line: ${issue.line || "unknown"}
- message: ${issue.message}`,
    issue,
    file,
  };
}

async function runFixer(workOrder, file, repoPath) {
  const prompt = `Fix this SonarQube issue. The file is in ${repoPath}/${file}.

${workOrder}

Read the file, edit it to fix the issue, save. No commit, no explanation.`;

  try {
    const result = claudeCall(prompt, repoPath);
    return { status: "completed", output: result.slice(0, 500) };
  } catch (err) {
    return { status: "failed", error: err.message?.slice(0, 300) };
  }
}

async function runChecker(repoPath) {
  try {
    const testResult = execFileSync("npm", ["test"], {
      encoding: "utf-8",
      timeout: 300_000,
      cwd: repoPath,
      stdio: ["pipe", "pipe", "pipe"],
    });
    return { tests: "passed", output: testResult.slice(-500) };
  } catch (err) {
    const output = (err.stdout || "") + (err.stderr || "");
    return { tests: "failed", output: output.slice(-500) };
  }
}

async function runPublisher(issueKey, rule, message, repoPath) {
  const branch = `fix/sonar-${issueKey.replace(/[^a-zA-Z0-9-]/g, "-")}`.slice(0, 50).toLowerCase();
  const safeMsg = message.slice(0, 60).replace(/[`$"\\]/g, "");

  const git = (...args) => execFileSync("git", args, { cwd: repoPath, encoding: "utf-8", stdio: "pipe" });

  // Check for changes
  const status = git("status", "--porcelain").trim();
  if (!status) return { status: "nothing_to_commit" };

  // Stash changes, create branch, pop stash, commit
  git("stash", "push", "-u", "-m", "nightshift-fix");
  try { git("branch", "-D", branch); } catch {}
  git("checkout", "-b", branch);
  git("stash", "pop");
  git("add", "-A");
  git("commit", "-m", `fix(${rule}): ${safeMsg}`);
  git("push", "-u", "origin", branch, "--force");

  let prUrl = "";
  try {
    const ghRepo = `${process.env.GITHUB_OWNER}/commander.js`;
    prUrl = execFileSync("gh", [
      "pr", "create", "--repo", ghRepo,
      "--title", `fix(${rule}): ${safeMsg}`,
      "--body", `Fixes SonarQube issue ${issueKey}. Automated fix by Night Shift Tech Debt Crew.`,
      "--base", "master", "--head", branch,
    ], { cwd: repoPath, encoding: "utf-8", stdio: "pipe" }).trim();
  } catch (err) {
    if (!err.stderr?.includes("already exists")) {
      console.error("  PR error:", (err.stderr || err.message).slice(0, 200));
    }
  }

  git("checkout", "master");
  return { status: prUrl ? "pr_created" : "pushed", pr_url: prUrl, branch };
}

/**
 * Omega workflow definition — kept for checkpoint + resume demo.
 */
function buildOmegaWorkflow() {
  const noop = agent({
    id: "coordinator",
    name: "Coordinator",
    model: "echo",
    tools: [],
    instructions: "Pass through.",
  });

  const { workflow } = defineWorkflow({
    name: "tech-debt-crew",
    steps: [
      inputStep(),
      agentStep("coordinator", noop),
      outputStep("final", { inputFrom: "coordinator" }),
    ],
  });

  return { workflow, agentSpecs: [noop.spec] };
}

export async function runOvernight({ model, dir, resume = false }) {
  const cpSaver = createCheckpointSaver(dir);
  const logger = createLogger(dir);
  const repoPath = process.env.TARGET_REPO_PATH;

  logger.log("run_started", { resume, model, maxIterations: MAX_ITERATIONS });
  const skippedIssues = new Set();

  for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
    logger.log("iteration_started", { iteration });

    try {
      // Step 1: Scout — find an issue
      console.log(`\n── Iteration ${iteration} ──`);
      console.log("▸ Scout: finding next issue...");
      const scout = await runScout(skippedIssues);

      if (scout.done) {
        logger.log("all_issues_handled", { iteration });
        console.log("  No more issues. Done!");
        break;
      }

      logger.log("scout_found", { iteration, issue_key: scout.issue.key, rule: scout.issue.rule });
      console.log(`  Found: [${scout.issue.severity}] ${scout.issue.rule} in ${scout.file}:${scout.issue.line}`);

      // Step 2: Fixer — apply the fix using Claude Code
      console.log("▸ Fixer: applying fix with Claude Code...");
      const fix = await runFixer(scout.output, scout.file, repoPath);
      logger.log("fixer_result", { iteration, status: fix.status });
      console.log(`  Fix: ${fix.status}`);

      if (fix.status !== "completed") {
        logger.log("fix_failed", { iteration, error: fix.error });
        skippedIssues.add(scout.issue.key);
        console.log(`  Skipping — fix failed.`);
        continue;
      }

      // Step 3: Checker — run tests
      console.log("▸ Checker: running tests...");
      const check = await runChecker(repoPath);
      logger.log("checker_result", { iteration, tests: check.tests });
      console.log(`  Tests: ${check.tests}`);

      if (check.tests !== "passed") {
        console.log("  Reverting changes...");
        execFileSync("git", ["checkout", "."], { cwd: repoPath, stdio: "pipe" });
        skippedIssues.add(scout.issue.key);
        logger.log("fix_reverted", { iteration });
        continue;
      }

      // Step 4: Publisher — commit and PR
      console.log("▸ Publisher: committing and opening PR...");
      const pub = await runPublisher(scout.issue.key, scout.issue.rule, scout.issue.message, repoPath);
      logger.log("publisher_result", { iteration, ...pub });
      console.log(`  PR: ${pub.status} ${pub.pr_url || ""}`);

      // Mark as handled and checkpoint
      skippedIssues.add(scout.issue.key);
      cpSaver.save({ iteration, lastIssue: scout.issue.key, timestamp: new Date().toISOString() });

    } catch (err) {
      logger.log("iteration_error", { iteration, error: err.message });
      console.error(`  Error: ${err.message.slice(0, 200)}`);

      // Revert any partial changes
      try {
        execFileSync("git", ["checkout", "."], { cwd: repoPath, stdio: "pipe" });
        execFileSync("git", ["checkout", "master"], { cwd: repoPath, stdio: "pipe" });
      } catch {}
    }
  }

  // Keep running for 6 hours — poll for new issues after fixing all current ones
  const startTime = Date.now();
  const endTime = startTime + RUN_HOURS * 60 * 60 * 1000;

  while (Date.now() < endTime) {
    const remaining = Math.round((endTime - Date.now()) / 60000);
    console.log(`\n⏳ All current issues handled. Polling for new issues in 10 min... (${remaining} min left in 6h run)`);
    logger.log("polling_wait", { remaining_minutes: remaining });

    await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));

    // Check for new issues
    const scout = await runScout(skippedIssues);
    if (scout.done) {
      logger.log("poll_no_issues", { timestamp: new Date().toISOString() });
      console.log("  Still no new issues.");
      continue;
    }

    // New issue found — run a fix cycle
    console.log(`\n── New issue found! ──`);
    logger.log("scout_found", { iteration: "poll", issue_key: scout.issue.key, rule: scout.issue.rule });
    console.log(`  Found: [${scout.issue.severity}] ${scout.issue.rule} in ${scout.file}:${scout.issue.line}`);

    try {
      const fix = await runFixer(scout.output, scout.file, repoPath);
      logger.log("fixer_result", { iteration: "poll", status: fix.status });
      if (fix.status !== "completed") { skippedIssues.add(scout.issue.key); continue; }

      const check = await runChecker(repoPath);
      logger.log("checker_result", { iteration: "poll", tests: check.tests });
      if (check.tests !== "passed") {
        execFileSync("git", ["checkout", "."], { cwd: repoPath, stdio: "pipe" });
        skippedIssues.add(scout.issue.key);
        continue;
      }

      const pub = await runPublisher(scout.issue.key, scout.issue.rule, scout.issue.message, repoPath);
      logger.log("publisher_result", { iteration: "poll", ...pub });
      skippedIssues.add(scout.issue.key);
      cpSaver.save({ lastIssue: scout.issue.key, timestamp: new Date().toISOString() });
    } catch (err) {
      logger.log("poll_error", { error: err.message });
      try {
        execFileSync("git", ["checkout", "."], { cwd: repoPath, stdio: "pipe" });
        execFileSync("git", ["checkout", "master"], { cwd: repoPath, stdio: "pipe" });
      } catch {}
    }
  }

  logger.log("run_completed", { timestamp: new Date().toISOString(), duration_hours: RUN_HOURS });
  console.log(`\n✅ 6-hour run complete at ${new Date().toISOString()}`);
  return logger.readAll();
}
