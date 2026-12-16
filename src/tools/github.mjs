/**
 * GitHub tools — list issues, create branches, open PRs.
 *
 * Uses Octokit for the API and child_process for git commands.
 * Every PR-creating action checks for an existing PR first (idempotent).
 */

import { tool } from "@future-agi/omega-core";
import { Octokit } from "@octokit/rest";
import { execFileSync } from "node:child_process";

function getOctokit() {
  return new Octokit({ auth: process.env.GITHUB_TOKEN });
}

function git(args, cwd) {
  return execFileSync("git", args, {
    cwd: cwd || process.env.TARGET_REPO_PATH,
    encoding: "utf-8",
    timeout: 30_000,
  }).trim();
}

// ── Tool: list open issues ──────────────────────────────────────────────

export const listGitHubIssues = tool({
  name: "list_github_issues",
  description: "List open GitHub issues for the target repo, sorted by creation date.",
  inputSchema: {
    type: "object",
    properties: {
      labels: {
        type: "string",
        description: "Comma-separated label filter (e.g. 'bug,help wanted')",
      },
      per_page: {
        type: "number",
        description: "Number of issues to return (max 30)",
        default: 10,
      },
    },
    additionalProperties: false,
  },
  async execute({ labels, per_page }) {
    const octokit = getOctokit();
    const { data } = await octokit.issues.listForRepo({
      owner: process.env.GITHUB_OWNER,
      repo: process.env.GITHUB_REPO,
      state: "open",
      labels: labels || undefined,
      per_page: per_page || 10,
      sort: "created",
      direction: "desc",
    });
    return data
      .filter((i) => !i.pull_request) // exclude PRs
      .map((i) => ({
        number: i.number,
        title: i.title,
        labels: i.labels.map((l) => l.name),
        created_at: i.created_at,
        body: i.body?.slice(0, 500),
      }));
  },
});

// ── Tool: create a fix branch, commit and push ──────────────────────────

export const commitAndPush = tool({
  name: "commit_and_push",
  description:
    "Create a branch for the fix, stage all changes, commit with a message, " +
    "and push. Uses a deterministic branch name so repeating it is safe.",
  inputSchema: {
    type: "object",
    properties: {
      branch_name: {
        type: "string",
        description: "Branch name, e.g. 'fix/sonar-issue-AYxx'",
      },
      commit_message: {
        type: "string",
        description: "The commit message",
      },
    },
    required: ["branch_name", "commit_message"],
    additionalProperties: false,
  },
  async execute({ branch_name, commit_message }) {
    const cwd = process.env.TARGET_REPO_PATH;

    // Check if branch already exists on remote (idempotent)
    try {
      git(["ls-remote", "--exit-code", "--heads", "origin", branch_name], cwd);
      return { status: "already_pushed", branch: branch_name };
    } catch {
      // Branch doesn't exist yet — good
    }

    // Check for changes to commit
    const status = git(["status", "--porcelain"], cwd);
    if (!status) {
      return { status: "no_changes", branch: branch_name };
    }

    // Create branch, stage, commit, push
    try {
      git(["checkout", "-b", branch_name], cwd);
    } catch {
      git(["checkout", branch_name], cwd); // already exists locally
    }

    git(["add", "-A"], cwd);
    git(["commit", "-m", commit_message], cwd);
    git(["push", "-u", "origin", branch_name], cwd);

    // Return to main for the next fix
    git(["checkout", "main"], cwd);

    return { status: "pushed", branch: branch_name };
  },
});

// ── Tool: open a pull request ───────────────────────────────────────────

export const openPullRequest = tool({
  name: "open_pull_request",
  description:
    "Open a pull request on GitHub. Checks for an existing PR from the same branch first. " +
    "Idempotent: returns the existing PR if one is already open.",
  inputSchema: {
    type: "object",
    properties: {
      branch_name: {
        type: "string",
        description: "The head branch",
      },
      title: {
        type: "string",
        description: "PR title",
      },
      body: {
        type: "string",
        description: "PR description",
      },
    },
    required: ["branch_name", "title"],
    additionalProperties: false,
  },
  async execute({ branch_name, title, body }) {
    const octokit = getOctokit();
    const owner = process.env.GITHUB_OWNER;
    const repo = process.env.GITHUB_REPO;

    // Check for existing PR from this branch (idempotent)
    const { data: existing } = await octokit.pulls.list({
      owner,
      repo,
      head: `${owner}:${branch_name}`,
      state: "open",
    });

    if (existing.length > 0) {
      return {
        status: "already_exists",
        pr_number: existing[0].number,
        url: existing[0].html_url,
      };
    }

    const { data: pr } = await octokit.pulls.create({
      owner,
      repo,
      head: branch_name,
      base: "main",
      title,
      body:
        (body || "") +
        "\n\n---\n🤖 Created by Night Shift Tech Debt Crew (automated)",
    });

    return {
      status: "created",
      pr_number: pr.number,
      url: pr.html_url,
    };
  },
});
