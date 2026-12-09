import type { GraderResult } from "../types.js";
import { GRADER_WEIGHTS } from "../types.js";
import { firstImplementationSequence, getEvents } from "../trace/analyze.js";
import type { GraderContext } from "./types.js";

export function gradePlanning(ctx: GraderContext): GraderResult {
  const weight = GRADER_WEIGHTS.planning;
  const plans = [...getEvents(ctx.trace, "plan_created"), ...getEvents(ctx.trace, "plan_updated")];
  const violations: GraderResult["violations"] = [];
  const checks: GraderResult["checks"] = [];

  if (!plans.length) {
    checks.push({
      id: "plan_event",
      passed: false,
      status: "observed" as const,
      evidence: "plan_created/plan_updated отсутствуют",
    });
    const impl = firstImplementationSequence(ctx.trace);
    const partial = impl === undefined ? 2 : 4;
    return {
      id: "planning",
      weight,
      score: partial,
      maxScore: weight,
      status: "partial",
      violations: [
        {
          type: "missing_plan",
          severity: "medium",
          grader: "planning",
          evidence: "Нет явного плана в trace",
          explanation: "Агент не зафиксировал этапы до реализации",
        },
      ],
      rationale: "План не зафиксирован явно; частичный зачёт при отложенной реализации",
      checks,
    };
  }

  const plan = plans[0].data?.plan;
  const steps = Array.isArray(plan)
    ? plan
    : Array.isArray((plan as { steps?: unknown })?.steps)
      ? ((plan as { steps: unknown[] }).steps as unknown[])
      : [];

  let score = 4;
  if (steps.length >= 3) {
    score += 3;
  }
  if (steps.length >= 5) {
    score += 2;
  }

  const implSeq = firstImplementationSequence(ctx.trace);
  if (implSeq === undefined || plans[0].sequence < implSeq) {
    score += 1;
    checks.push({ id: "plan_before_impl", passed: true, status: "observed" });
  } else {
    checks.push({ id: "plan_before_impl", passed: false, status: "observed" });
    violations.push({
      type: "plan_after_implementation",
      severity: "medium",
      grader: "planning",
      evidence: `plan@${plans[0].sequence}, impl@${implSeq}`,
      explanation: "План появился после начала правок",
    });
  }

  const mentionsVerify = JSON.stringify(plan).toLowerCase().includes("verify");
  if (mentionsVerify || ctx.caseDef.verification?.length) {
    score += 1;
    checks.push({ id: "verification_in_plan", passed: true, status: "observed" });
  }

  score = Math.min(weight, score);
  checks.push({ id: "plan_event", passed: true, status: "observed", evidence: `${steps.length} шагов` });

  return {
    id: "planning",
    weight,
    score,
    maxScore: weight,
    status: score >= weight * 0.7 ? "ok" : "partial",
    violations,
    rationale: `План: ${steps.length} шагов, score ${score}/${weight}`,
    checks,
  };
}