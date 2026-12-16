/**
 * Run logger — appends timestamped JSONL entries.
 * This file IS the 6-hour run log for submission.
 */

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const LOG_FILE = "run-log.jsonl";

export function createLogger(dir) {
  const logPath = join(dir, LOG_FILE);

  return {
    log(event, data = {}) {
      const entry = {
        timestamp: new Date().toISOString(),
        event,
        ...data,
      };
      appendFileSync(logPath, JSON.stringify(entry) + "\n", "utf-8");
      console.log(`[${entry.timestamp}] ${event}`, data.item || "");
    },

    /** Read all entries (for the morning report). */
    readAll() {
      if (!existsSync(logPath)) return [];
      return readFileSync(logPath, "utf-8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    },

    path: logPath,
  };
}
