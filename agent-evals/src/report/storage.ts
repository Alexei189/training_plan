import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { AgentTrace, EvalReport } from "../types.js";
import { reportToMarkdown } from "./markdown.js";

export function getRunsDir(repoRoot: string): string {
  return path.join(repoRoot, "agent-evals", "runs");
}

export function saveRunArtifacts(
  repoRoot: string,
  trace: AgentTrace,
  report: EvalReport,
): string {
  const dir = path.join(getRunsDir(repoRoot), report.runId);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "trace.json"), JSON.stringify(trace, null, 2));
  writeFileSync(path.join(dir, "report.json"), JSON.stringify(report, null, 2));
  writeFileSync(path.join(dir, "report.md"), reportToMarkdown(report));
  return dir;
}

export function loadReport(repoRoot: string, runId: string): EvalReport {
  const file = path.join(getRunsDir(repoRoot), runId, "report.json");
  return JSON.parse(readFileSync(file, "utf8")) as EvalReport;
}

export function loadTrace(repoRoot: string, runId: string): AgentTrace {
  const file = path.join(getRunsDir(repoRoot), runId, "trace.json");
  return JSON.parse(readFileSync(file, "utf8")) as AgentTrace;
}