# 🌙 Night Shift — Tech Debt Crew

> AI agents that fix tech debt while you sleep.

A team of four AI agents that runs overnight, pulling SonarQube issues from your codebase and fixing them one by one using [Tirion](https://tirioncode.com) (Sonar's AI coding agent) and [Omega](https://github.com/future-agi/omega) (Future AGI's agent framework).

Built for the [WeMakeDevs Night Shift Hackathon](https://www.wemakedevs.org/hackathons/nightshift) (Dec 17–23, 2026).

## How it works

```
Scout → Fixer → Checker → Publisher → (repeat)
```

| Agent | Role | Tools |
|-------|------|-------|
| **Scout** | Finds the next SonarQube issue to fix | SonarQube API, GitHub API |
| **Fixer** | Calls Tirion to write the fix (Vortex auto-checks SonarQube) | `tirion --prompt` |
| **Checker** | Runs the test suite and checks the quality gate | Test runner, SonarQube API |
| **Publisher** | Creates a branch, commits, pushes and opens a PR | Git, GitHub API |

Each step checkpoints to disk. If the process is killed, it resumes from the last completed step without redoing finished work (the "pull-the-plug" test).

## Prerequisites

- **Node.js** ≥ 22.18
- **Tirion** installed and configured with a model provider ([install guide](https://tirioncode.com/docs/))
- **SonarQube Cloud** account ([sign up free](https://www.sonarsource.com/products/sonarqube/cloud/signup-free/))
- **GitHub** fine-grained token scoped to the target repo
- A **target repo** to run the agents against (a fork of an open-source project works)

## Setup

1. Clone this repo:
   ```bash
   git clone https://github.com/YOUR_USERNAME/night-shift-tech-debt-crew.git
   cd night-shift-tech-debt-crew
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Copy and fill in the environment variables:
   ```bash
   cp .env.example .env
   # Edit .env with your tokens and paths
   ```

4. Clone the target repo:
   ```bash
   git clone https://github.com/OWNER/TARGET_REPO.git target-repo
   ```

5. Connect Tirion to SonarQube (Vortex):
   ```bash
   tirion /config vortex
   # Choose SonarQube Cloud → sign in → pick org → pick project
   ```

6. Verify the connection:
   ```bash
   tirion vortex status
   ```

## Running

**Start a fresh overnight run:**
```bash
npm run start:live
```

**Resume after a crash (pull-the-plug test):**
```bash
npm run resume
```

**Check status while it's running (from another terminal):**
```bash
npm run status
```

**Generate the morning report:**
```bash
npm run morning-report
```

## Pull-the-plug test

1. Start the crew: `npm run start:live`
2. Wait for at least one iteration to complete (watch the checkpoint messages).
3. Kill the process: `kill -9 <pid>` or `Ctrl+C`.
4. Restart: `npm run resume`.
5. The agents resume from the last checkpoint — completed steps are not rerun.

## Project structure

```
├── package.json
├── .env.example          # Environment variable template
├── .gitignore
├── LICENSE               # MIT
├── README.md
├── src/
│   ├── index.mjs         # Entry point, preflight checks
│   ├── workflow.mjs      # Overnight loop with checkpointing
│   ├── agents.mjs        # Agent definitions (Scout, Fixer, Checker, Publisher)
│   ├── checkpoint.mjs    # Checkpoint saver/loader (recipe 39 pattern)
│   ├── logger.mjs        # JSONL run log writer
│   ├── status.mjs        # Quick status check
│   ├── morning-report.mjs # Morning report generator
│   └── tools/
│       ├── sonarqube.mjs # SonarQube Cloud API tools
│       ├── tirion.mjs    # Tirion headless runner
│       ├── github.mjs    # GitHub API + git tools
│       └── testing.mjs   # Test runner tool
├── checkpoint.json       # (generated) Last checkpoint
├── checkpoints.jsonl     # (generated) Checkpoint history
├── run-log.jsonl         # (generated) Timestamped run log
└── morning-report.md     # (generated) Morning summary
```

## Submission checklist

- [ ] Public GitHub repo with MIT license ✓
- [ ] README explaining what agents do and how to run them ✓
- [ ] SonarQube Cloud project link with quality gate passing
- [ ] 6-hour run log (`run-log.jsonl`) with timestamps
- [ ] Demo video (≤3 min): Tirion building, agents running, pull-the-plug test
- [ ] Feedback form on Tirion and Omega

## Built with

- [Tirion](https://tirioncode.com) by Sonar — AI coding agent
- [Omega](https://github.com/future-agi/omega) by Future AGI — agent orchestration framework
- [SonarQube Cloud](https://sonarcloud.io) — code quality and security
