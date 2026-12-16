/**
 * Checkpoint saver and loader — recipe 39 pattern.
 *
 * Writes each checkpoint to a .tmp file and renames it, so a kill
 * mid-write leaves the previous checkpoint intact.
 */

import { writeFileSync, renameSync, readFileSync, appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const CHECKPOINT_FILE = "checkpoint.json";
const CHECKPOINT_HISTORY = "checkpoints.jsonl";

export function createCheckpointSaver(dir) {
  const cpPath = join(dir, CHECKPOINT_FILE);
  const historyPath = join(dir, CHECKPOINT_HISTORY);

  return {
    /**
     * Called by the workflow runner's onEvent handler
     * when a "workflow.checkpointed" event fires.
     */
    save(checkpoint) {
      const json = JSON.stringify(checkpoint, null, 2);
      const tmpPath = cpPath + ".tmp";
      writeFileSync(tmpPath, json, "utf-8");
      renameSync(tmpPath, cpPath);

      // Append to history for debugging / the run log
      appendFileSync(
        historyPath,
        JSON.stringify({
          at: new Date().toISOString(),
          superstep: checkpoint.superstep,
          completedNodes: checkpoint.completedNodeIds,
          nextNodes: checkpoint.nextNodeIds,
        }) + "\n",
        "utf-8"
      );

      console.log(
        `[checkpoint] saved after superstep ${checkpoint.superstep} — ` +
          `completed: ${checkpoint.completedNodeIds.join(", ")}`
      );
    },

    /**
     * Load the last checkpoint, or null if none exists.
     */
    load() {
      if (!existsSync(cpPath)) return null;
      try {
        return JSON.parse(readFileSync(cpPath, "utf-8"));
      } catch {
        console.warn("[checkpoint] corrupt checkpoint file, starting fresh");
        return null;
      }
    },
  };
}
