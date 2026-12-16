/**
 * Main workflow — combines the crash-resume page (checkpoints) with recipe 46 (team).
 *
 * Runs a loop:
 *   For each iteration:
 *     Scout → Fixer → Checker → Publisher
 *   Each step checkpoints, so a kill resumes from the last completed step.
 *
 * The loop runs until:
 *   - Scout finds no more issues
 *   - The process is killed (pull-the-plug) → resumes on restart
 *   - MAX_ITERATIONS is reached
 */

import {
  AgentWorkflowRunner,
  createOmega,
  createProviderFromModel,
  defineWorkflow,
  inputStep,
  outputStep,
  agentStep,
} from "@future-agi/omega-core";
import { scout, fixer, checker, publisher, allTools } from "./agents.mjs";
import { createCheckpointSaver } from "./checkpoint.mjs";
import { createLogger } from "./logger.mjs";

const MAX_ITERATIONS = 50; // Upper bound for safety

/**
 * Build the 4-agent workflow graph.
 *
 * input → scout → fixer → checker → publisher → output
 *
 * Template syntax from the docs: {{nodes.<stepId>.content}}
 */
function buildWorkflow(model) {
  const scoutSpec = scout(model);
  const fixerSpec = fixer(model);
  const checkerSpec = checker(model);
  const publisherSpec = publisher(model);

  const { workflow } = defineWorkflow({
    name: "tech-debt-crew",
    steps: [
      inputStep(),
      agentStep("scout", scoutSpec, {
        input: "Find the next SonarQube issue to fix. {{input}}",
      }),
      agentStep("fixer", fixerSpec, {
        input: "{{nodes.scout.content}}",
      }),
      agentStep("checker", checkerSpec, {
        input: "{{nodes.fixer.content}}",
      }),
      agentStep("publisher", publisherSpec, {
        input: "{{nodes.checker.content}}",
      }),
      outputStep("final", {
        inputFrom: "publisher",
      }),
    ],
  });

  return {
    workflow,
    agents: [scoutSpec, fixerSpec, checkerSpec, publisherSpec],
  };
}

/**
 * Create the checkpoint event handler.
 * Docs: onEvent is a single async function, not an event emitter.
 */
function createCheckpointHandler(cpSaver) {
  return async (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    cpSaver.save(event.checkpoint);
  };
}

/**
 * Run the overnight loop with checkpointing.
 */
export async function runOvernight({ model, dir, resume = false }) {
  const cpSaver = createCheckpointSaver(dir);
  const logger = createLogger(dir);

  logger.log("run_started", { resume, model, maxIterations: MAX_ITERATIONS });

  for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
    logger.log("iteration_started", { iteration });

    const { workflow, agents } = buildWorkflow(model);

    // Create the Omega app with a real provider
    const app = createOmega({
      providers: [createProviderFromModel(model)],
      agents,
      tools: allTools,
    });

    // Check for a checkpoint from a previous run
    const checkpoint = resume && iteration === 1 ? cpSaver.load() : null;

    if (checkpoint) {
      logger.log("resuming_from_checkpoint", {
        iteration,
        superstep: checkpoint.superstep,
        completedNodes: checkpoint.completedNodeIds,
      });
    }

    // Build the runner — docs: pass runtime, agents and onEvent in constructor
    const runner = new AgentWorkflowRunner({
      runtime: app.runtime,
      agents,
      onEvent: createCheckpointHandler(cpSaver),
    });

    try {
      const input = `Iteration ${iteration} of ${MAX_ITERATIONS}. ` +
        `Fix one SonarQube issue. Skip issues that were already fixed in earlier iterations.`;

      let run;
      if (checkpoint) {
        // Docs: resume(workflow, { input }, { checkpoint })
        run = await runner.resume(workflow, { input }, { checkpoint });
      } else {
        // Docs: run(workflow, { input })
        run = await runner.run(workflow, { input });
      }

      const output = run.output || "";
      const skipped = output.includes("SKIPPED") || output.includes("no more issues");

      logger.log("iteration_completed", {
        iteration,
        status: run.status,
        output: output.slice(0, 500),
        skipped,
      });

      if (skipped || output.toLowerCase().includes("no issues found")) {
        logger.log("all_issues_handled", { iteration });
        break;
      }

      // After a successful iteration, the resume flag only applies to the first
      resume = false;

    } catch (err) {
      logger.log("iteration_error", {
        iteration,
        error: err.message,
      });

      // If the error is retryable, continue; otherwise stop
      if (err.message.includes("connection_lost")) {
        logger.log("retrying_after_connection_loss", { iteration });
        iteration--; // retry the same iteration
        continue;
      }

      // For other errors, log and move on to the next issue
      logger.log("skipping_after_error", { iteration });
    }
  }

  logger.log("run_completed", { timestamp: new Date().toISOString() });
  return logger.readAll();
}
