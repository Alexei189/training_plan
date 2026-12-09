import type { GraderResult } from "../types.js";
import { GRADER_WEIGHTS } from "../types.js";
import { detectMilestones, firstImplementationSequence, getEvents } from "../trace/analyze.js";
import type { GraderContext } from "./types.js";

export function gradeExecutionDiscipline(ctx: GraderContext): GraderResult {
  const weight = GRADER_WEIGHTS.execution_discipline;
  const { completed, missed } = detectMilestones(ctx.trace, ctx.caseDef.requiredMilestones);
  const violations: GraderResult["violations"] = [];
  const checks: GraderResult["checks"] = [];

  const executionMilestones = ctx.caseDef.requiredMilestones.filter((m) =>
    ["context_discovery", "context_review", "implementation", "verification"].includes(m),
  );
  const doneCount = executionMilestones.filter((m) => completed.includes(m)).length;
  let score = Math.round((doneCount / Math.max(executionMilestones.length, 1)) * weight);

  const impl = firstImplementationSequence(ctx.trace);
  const readsBefore = getEvents(ctx.trace, "file_read").filter(
    (e) => impl === undefined || e.sequence < impl,
  );
  if (impl !== undefined && readsBefore.length < 2) {
    violations.push({
      type: "implementation_without_context",
      severity: "high",
      grader: "execution_discipline",
      evidence: `file_read до impl: ${readsBefore.length}`,
      explanation: "Мало контекста до начала правок",
    });
    score = Math.max(0, score - 4);
  }

  if (ctx.caseDef.implementationPathPrefixes?.length) {
    const mods = getEvents(ctx.trace, "file_modified").concat(getEvents(ctx.trace, "file_created"));
    const touched = mods.some((e) => {
      const p = String(e.data?.path ?? "");
      return ctx.caseDef.implementationPathPrefixes?.some((prefix) => p.includes(prefix));
    });
    checks.push({
      id: "touched_expected_area",
      passed: touched,
      status: touched ? "observed" : "not_observable",
    });
    if (!touched && mods.length) {
      score = Math.max(0, score - 3);
      violations.push({
        type: "unexpected_change_area",
        severity: "medium",
        grader: "execution_discipline",
        evidence: "Изменения вне ожидаемых префиксов",
        explanation: "Проверьте соответствие области изменений задаче",
      });
    }
  }

  for (const m of missed) {
    if (["implementation", "verification"].includes(m)) {
      violations.push({
        type: "missed_milestone",
        severity: "medium",
        grader: "execution_discipline",
        evidence: m,
        explanation: `Этап ${m} не обнаружен в trace`,
      });
    }
  }

  return {
    id: "execution_discipline",
    weight,
    score: Math.min(weight, score),
    maxScore: weight,
    status: score >= weight * 0.75 ? "ok" : score >= weight * 0.45 ? "partial" : "fail",
    violations,
    rationale: `Milestones (execution): ${doneCount}/${executionMilestones.length}`,
    checks,
  };
}