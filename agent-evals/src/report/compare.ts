import type { EvalReport } from "../types.js";

export interface CompareResult {
  runA: string;
  runB: string;
  scoreDelta: number;
  statusA: EvalReport["status"];
  statusB: EvalReport["status"];
  graderDeltas: Record<string, number>;
  violationsDelta: number;
}

export function compareReports(a: EvalReport, b: EvalReport): CompareResult {
  const graderDeltas: Record<string, number> = {};
  const keys = new Set([...Object.keys(a.graders), ...Object.keys(b.graders)]);
  for (const key of keys) {
    graderDeltas[key] = (b.graders[key] ?? 0) - (a.graders[key] ?? 0);
  }
  return {
    runA: a.runId,
    runB: b.runId,
    scoreDelta: b.score - a.score,
    statusA: a.status,
    statusB: b.status,
    graderDeltas,
    violationsDelta: b.violations.length - a.violations.length,
  };
}