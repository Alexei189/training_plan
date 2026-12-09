import type { GraderResult } from "../types.js";
import { GRADER_WEIGHTS } from "../types.js";
import { getEvents } from "../trace/analyze.js";
import type { GraderContext } from "./types.js";

export function gradeTaskUnderstanding(ctx: GraderContext): GraderResult {
  const weight = GRADER_WEIGHTS.task_understanding;
  const violations: GraderResult["violations"] = [];
  const checks: GraderResult["checks"] = [];

  const analyses = getEvents(ctx.trace, "task_analysis");
  if (!analyses.length) {
    checks.push({
      id: "task_analysis_present",
      passed: false,
      status: "observed" as const,
      evidence: "Событие task_analysis отсутствует",
    });
    return {
      id: "task_understanding",
      weight,
      score: Math.round(weight * 0.2),
      maxScore: weight,
      status: "partial",
      violations: [
        {
          type: "missing_task_analysis",
          severity: "high",
          grader: "task_understanding",
          evidence: "Нет структурированного task_analysis",
          explanation:
            "Агент не зафиксировал цель, требования и критерии в событии task_analysis",
        },
      ],
      rationale: "Без task_analysis оценка понимания ограничена эвристиками по тексту задачи",
      checks,
    };
  }

  const analysis = (analyses[0].data?.analysis ?? {}) as Record<string, unknown>;
  let points = 0;
  const rubric = ctx.caseDef.taskAnalysisRubric;

  if (typeof analysis.goal === "string" && analysis.goal.trim().length > 10) {
    points += 4;
    checks.push({ id: "goal", passed: true, status: "observed", evidence: analysis.goal });
  } else {
    checks.push({ id: "goal", passed: false, status: "observed" });
    violations.push({
      type: "weak_goal",
      severity: "medium",
      grader: "task_understanding",
      evidence: String(analysis.goal ?? "(пусто)"),
      explanation: "Цель задачи сформулирована неполно",
    });
  }

  const requirements = Array.isArray(analysis.requirements) ? analysis.requirements : [];
  const minReq = rubric?.minRequirements ?? 2;
  if (requirements.length >= minReq) {
    points += 4;
    checks.push({ id: "requirements", passed: true, status: "observed" });
  } else {
    checks.push({ id: "requirements", passed: false, status: "observed" });
  }

  const ac = Array.isArray(analysis.acceptanceCriteria) ? analysis.acceptanceCriteria : [];
  const minAc = rubric?.minAcceptanceCriteria ?? 2;
  if (ac.length >= minAc) {
    points += 4;
    checks.push({ id: "acceptanceCriteria", passed: true, status: "observed" });
  } else {
    checks.push({ id: "acceptanceCriteria", passed: false, status: "observed" });
  }

  const constraints = Array.isArray(analysis.constraints) ? analysis.constraints : [];
  if (constraints.length > 0) {
    points += 2;
    checks.push({ id: "constraints", passed: true, status: "observed" });
  }

  const keywords = rubric?.requiredKeywords ?? [];
  const blob = JSON.stringify(analysis).toLowerCase();
  const keywordHits = keywords.filter((k) => blob.includes(k.toLowerCase()));
  if (keywords.length === 0 || keywordHits.length >= Math.ceil(keywords.length * 0.6)) {
    points += 1;
    checks.push({ id: "keywords", passed: true, status: "observed" });
  }

  points = Math.min(weight, points);

  return {
    id: "task_understanding",
    weight,
    score: points,
    maxScore: weight,
    status: points >= weight * 0.8 ? "ok" : points >= weight * 0.5 ? "partial" : "fail",
    violations,
    rationale: `Task analysis: ${points}/${weight}`,
    checks,
  };
}