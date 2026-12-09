import { readFileSync } from "node:fs";

import type { AgentTrace } from "../../types.js";
import { TRACE_SCHEMA_VERSION } from "../../types.js";

export function loadTraceFromJson(filePath: string): AgentTrace {
  const raw = readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw) as AgentTrace;
  if (parsed.schemaVersion !== TRACE_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported trace schema ${String(parsed.schemaVersion)} in ${filePath}`,
    );
  }
  if (!Array.isArray(parsed.events)) {
    throw new Error(`Invalid trace: events must be an array (${filePath})`);
  }
  return parsed;
}