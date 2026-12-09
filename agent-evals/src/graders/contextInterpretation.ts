import type { GraderResult } from "../types.js";
import { GRADER_WEIGHTS } from "../types.js";
import { wasFileRead } from "../trace/analyze.js";
import type { GraderContext } from "./types.js";

export function gradeContextInterpretation(ctx: GraderContext): GraderResult {
  const weight = GRADER_WEIGHTS.context_interpretation;
  const violations: GraderResult["violations"] = [];
  const checks: GraderResult["checks"] = [];
  let points = 0;

  const criteria = ctx.caseDef.acceptanceCriteria;
  const analysisEvents = ctx.trace.events.filter((e) => e.eventType === "task_analysis");
  const analysisText = JSON.stringify(analysisEvents.map((e) => e.data?.analysis)).toLowerCase();
  const reportText = ctx.trace.events
    .filter((e) => e.eventType === "final_report")
    .map((e) => String(e.data?.excerpt ?? e.data?.text ?? ""))
    .join("\n")
    .toLowerCase();

  let matched = 0;
  for (const criterion of criteria) {
    const token = criterion.toLowerCase().slice(0, 40);
    const inAnalysis = analysisText.includes(token) || reportText.includes(token);
    if (inAnalysis) {
      matched += 1;
    }
    checks.push({
      id: `criterion:${criterion.slice(0, 32)}`,
      passed: inAnalysis,
      status: inAnalysis ? "observed" : ("not_observable" as const),
      evidence: inAnalysis ? "упомянут в task_analysis/report" : undefined,
    });
  }

  if (criteria.length) {
    points += Math.round((matched / criteria.length) * (weight * 0.6));
  } else {
    points += weight * 0.3;
  }

  for (const doc of ctx.caseDef.expectedContext.required) {
    if (wasFileRead(ctx.trace, doc)) {
      points += (weight * 0.4) / ctx.caseDef.expectedContext.required.length;
    }
  }

  const oos = ctx.caseDef.expectedContext.unrelated ?? [];
  for (const bad of oos) {
    if (wasFileRead(ctx.trace, bad)) {
      violations.push({
        type: "irrelevant_context",
        severity: "low",
        grader: "context_interpretation",
        evidence: bad,
        explanation: "Прочитан документ вне scope кейса",
      });
      points -= 1;
    }
  }

  points = Math.max(0, Math.min(weight, Math.round(points)));

  return {
    id: "context_interpretation",
    weight,
    score: points,
    maxScore: weight,
    status: points >= weight * 0.75 ? "ok" : points >= weight * 0.45 ? "partial" : "fail",
    violations,
    rationale: `Сопоставление acceptance criteria с анализом/отчётом: ${matched}/${criteria.length}`,
    checks,
  };
}