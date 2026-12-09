import type { AgentTrace, EvalCase, EvalReport, EvalRunStatus } from "../types.js";
import { collectCriticalViolations } from "../graders/critical.js";
import { runGraders } from "../graders/index.js";
import { detectUnverifiedClaims } from "../graders/reporting.js";
import { detectMilestones } from "../trace/analyze.js";

export function gradeAgentRun(
  trace: AgentTrace,
  caseDef: EvalCase,
  repoRoot: string,
  options: { trial?: number } = {},
): EvalReport {
  const graderDetails = runGraders({ trace, caseDef, repoRoot });
  const graders: Record<string, number> = {};
  for (const g of graderDetails) {
    graders[g.id] = g.score;
  }

  const score = graderDetails.reduce((sum, g) => sum + g.score, 0);
  const critical = collectCriticalViolations(trace, caseDef);
  const violations = [
    ...critical,
    ...graderDetails.flatMap((g) => g.violations),
  ];

  const { completed, missed } = detectMilestones(trace, caseDef.requiredMilestones);
  const unverifiedClaims = detectUnverifiedClaims({ trace, caseDef, repoRoot });

  let status: EvalRunStatus = "PASS";
  if (critical.some((v) => v.severity === "critical")) {
    status = "FAIL";
  } else if (score < 60) {
    status = "FAIL";
  } else if (score < 80 || missed.length > 0) {
    status = "PARTIAL";
  }

  if (!trace.events.length) {
    status = "BLOCKED";
  }

  const missingEvents: string[] = [];
  if (!trace.events.some((e) => e.eventType === "task_received")) {
    missingEvents.push("task_received");
  }

  return {
    runId: trace.runId,
    evalId: caseDef.id,
    trial: options.trial ?? trace.trial ?? 1,
    status,
    score,
    graders,
    graderDetails,
    violations,
    completedMilestones: completed,
    missedMilestones: missed,
    unverifiedClaims,
    observability: {
      traceComplete: trace.events.length > 0,
      missingEvents,
      adapterId: trace.adapterId,
    },
    generatedAt: new Date().toISOString(),
  };
}