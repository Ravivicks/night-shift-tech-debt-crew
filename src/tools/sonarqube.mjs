/**
 * SonarQube Cloud API tools.
 *
 * These are Omega tool definitions that your agents call.
 * Docs: https://sonarcloud.io/web_api
 */

import { tool } from "@future-agi/omega-core";

const BASE_URL = "https://sonarcloud.io/api";

async function sonarFetch(path, token) {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`SonarQube ${res.status}: ${await res.text()}`);
  return res.json();
}

// ── Tool: list SonarQube issues ─────────────────────────────────────────

export const listIssues = tool({
  name: "list_sonarqube_issues",
  description:
    "List open issues (bugs, code smells, vulnerabilities) from SonarQube Cloud for the project. " +
    "Returns up to 20 issues sorted by severity.",
  inputSchema: {
    type: "object",
    properties: {
      types: {
        type: "string",
        description: "Comma-separated issue types: BUG, CODE_SMELL, VULNERABILITY",
        default: "BUG,CODE_SMELL",
      },
      severities: {
        type: "string",
        description: "Comma-separated severities: BLOCKER, CRITICAL, MAJOR, MINOR, INFO",
        default: "BLOCKER,CRITICAL,MAJOR",
      },
      page_size: {
        type: "number",
        description: "Number of issues to return (max 100)",
        default: 20,
      },
    },
    additionalProperties: false,
  },
  async execute({ types, severities, page_size }) {
    const token = process.env.SONARQUBE_TOKEN;
    const project = process.env.SONARQUBE_PROJECT_KEY;
    const params = new URLSearchParams({
      componentKeys: project,
      types: types || "BUG,CODE_SMELL",
      severities: severities || "BLOCKER,CRITICAL,MAJOR",
      ps: String(page_size || 20),
      s: "SEVERITY",
      statuses: "OPEN,CONFIRMED,REOPENED",
    });
    const data = await sonarFetch(`/issues/search?${params}`, token);
    return {
      total: data.total,
      issues: data.issues.map((i) => ({
        key: i.key,
        rule: i.rule,
        severity: i.severity,
        type: i.type,
        message: i.message,
        component: i.component,
        line: i.line,
        effort: i.effort,
      })),
    };
  },
});

// ── Tool: check quality gate ────────────────────────────────────────────

export const checkQualityGate = tool({
  name: "check_quality_gate",
  description:
    "Check whether the project's quality gate is passing on SonarQube Cloud. " +
    "Returns the gate status and any failing conditions.",
  inputSchema: {
    type: "object",
    properties: {},
    additionalProperties: false,
  },
  async execute() {
    const token = process.env.SONARQUBE_TOKEN;
    const project = process.env.SONARQUBE_PROJECT_KEY;
    const data = await sonarFetch(
      `/qualitygates/project_status?projectKey=${project}`,
      token
    );
    const status = data.projectStatus;
    return {
      status: status.status, // "OK" | "ERROR"
      conditions: status.conditions?.map((c) => ({
        metric: c.metricKey,
        status: c.status,
        actual: c.actualValue,
        threshold: c.errorThreshold,
      })),
    };
  },
});

// ── Tool: get issue details ─────────────────────────────────────────────

export const getIssueDetail = tool({
  name: "get_sonarqube_issue_detail",
  description:
    "Get full details for a specific SonarQube issue, including the code snippet.",
  inputSchema: {
    type: "object",
    properties: {
      issue_key: {
        type: "string",
        description: "The SonarQube issue key",
      },
    },
    required: ["issue_key"],
    additionalProperties: false,
  },
  async execute({ issue_key }) {
    const token = process.env.SONARQUBE_TOKEN;
    const data = await sonarFetch(
      `/issues/search?issues=${issue_key}&additionalFields=_all`,
      token
    );
    if (!data.issues?.length) throw new Error(`Issue ${issue_key} not found`);
    const i = data.issues[0];
    return {
      key: i.key,
      rule: i.rule,
      severity: i.severity,
      type: i.type,
      message: i.message,
      component: i.component,
      line: i.line,
      textRange: i.textRange,
      flows: i.flows,
      effort: i.effort,
      tags: i.tags,
    };
  },
});
