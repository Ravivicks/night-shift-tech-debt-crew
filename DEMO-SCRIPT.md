# 🎬 Demo Video Script — Night Shift Tech Debt Crew

**Length:** 3 minutes max (aim for 2:45)
**Required scenes:** Tirion building with SonarQube checks, agents running, pull-the-plug test

---

## Scene 1: Intro (0:00 – 0:20)

**Show:** Terminal with the project README or a title card

**Say:**
> "Night Shift Tech Debt Crew — AI agents that fix your tech debt while you sleep.
> Four agents work together overnight: Scout finds SonarQube issues, Fixer uses Tirion to write the fix, Checker runs the tests and checks the quality gate, and Publisher opens a PR."

---

## Scene 2: Built with Tirion + SonarQube (0:20 – 0:55)

**Show:** Tirion terminal session building the project

**Do:**
1. Open Tirion in the project directory:
   ```
   cd ~/projects/night-shift-tech-debt-crew
   tirion
   ```
2. Show Tirion writing or editing agent code (a quick task)
3. Show the **Vortex** indicator — Tirion checking SonarQube as it works
4. Show SonarQube Cloud in the browser — the quality gate passing ✅

**Say:**
> "I built this project with Tirion. Here it is writing agent code — and you can see Vortex running SonarQube checks automatically as I code.
> The quality gate on SonarQube Cloud is passing on main."

---

## Scene 3: The agents running (0:55 – 1:50)

**Show:** Terminal running the overnight crew

**Do:**
1. Start the crew:
   ```
   npm run start:live
   ```
2. Show the preflight checks (Vortex connected ✓, tokens ✓)
3. Show the first iteration running:
   - Scout finding a SonarQube issue
   - Fixer calling Tirion to fix it
   - Checker running tests and checking the quality gate
   - Publisher committing and opening a PR
4. Show the checkpoint message: `[checkpoint] saved after superstep X`
5. Show a second iteration starting automatically

**Say:**
> "Here's the crew running. Scout pulls the top SonarQube issue — a code smell in the Command class. Fixer calls Tirion to write the fix. Checker runs the tests — they pass — and checks the quality gate. Publisher opens a PR.
> Notice the checkpoint after each step — that's key for the pull-the-plug test.
> It's already starting on the next issue."

---

## Scene 4: Pull-the-plug test (1:50 – 2:30)

**Show:** Terminal — kill and resume

**Do:**
1. Wait for a checkpoint message mid-iteration
2. Kill the process hard:
   ```
   kill -9 <pid>
   ```
3. Show "Killed" in the terminal
4. Pause 2 seconds (let the audience see it's dead)
5. Resume:
   ```
   npm run resume
   ```
6. Show the resume log: `Resuming from checkpoint at superstep X`
7. Show it picking up where it left off — the completed steps are NOT rerun

**Say:**
> "Now the pull-the-plug test. The crew is mid-fix — I kill it with signal 9. It's dead.
> I restart with 'npm run resume'. It loads the checkpoint and picks up from where it stopped. The scout and fixer steps that already finished are not rerun. It goes straight to the checker."

---

## Scene 5: Morning Report + Results (2:30 – 2:55)

**Show:** Terminal and browser

**Do:**
1. Run the morning report:
   ```
   npm run morning-report
   ```
2. Show the markdown output: issues fixed, issues skipped, errors, duration
3. Switch to browser — show GitHub PRs opened by the crew
4. Show SonarQube Cloud — quality gate still passing

**Say:**
> "In the morning, I run the report. The crew fixed 12 issues overnight, opened PRs for each one, and the quality gate is still green.
> Here are the PRs on GitHub — each one is a clean, tested fix for a SonarQube issue. That's Night Shift."

---

## Recording tips

- **Screen record** with QuickTime (Cmd+Shift+5) or OBS
- **Resolution:** 1920×1080
- **Font size:** bump terminal font to 16–18pt so it's readable
- **Speed up** the waiting parts (Tirion thinking, tests running) in post — keep the key moments at real speed
- **Voice:** record a voiceover separately for cleaner audio, or narrate live
- **Cuts:** hard cut between scenes is fine — no transitions needed
- **Timer:** keep a stopwatch visible while recording, trim to under 3:00 in post

## Scenes → judging criteria

| Scene | Points it covers |
|-------|-----------------|
| 2: Built with Tirion + SonarQube | 25 pts: Use of Tirion and SonarQube |
| 3: Agents running | 25 pts: Use of Omega (clear roles, long run, readable log) |
| 2+3: Vortex in both | 20 pts: How well the two tools work together |
| 3+5: Real fixes + PRs | 20 pts: Would a real team leave this running? |
| 4: Pull-the-plug | Required for finalists |
| 5: Morning report | Bonus: Best Morning Report (AirPods) |
| All: clarity + pacing | 10 pts: Demo video |
