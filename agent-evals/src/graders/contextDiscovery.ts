import type { GraderResult } from "../types.js";
import { GRADER_WEIGHTS } from "../types.js";
import {
  firstImplementationSequence,
  readBeforeImplementation,
  wasFileRead,
  wasFileSearched,
} from "../trace/analyze.js";
import type { GraderContext } from "./types.js";

export function gradeContextDiscovery(ctx: GraderContext): GraderResult {
  const weight = GRADER_WEIGHTS.context_discovery;
  const required = ctx.caseDef.expectedContext.required;
  const perDoc = weight / Math.max(required.length, 1);
  let score = 0;
  const violations: GraderResult["violations"] = [];
  const checks: GraderResult["checks"] = [];
  const implSeq = firstImplementationSequence(ctx.trace);

  for (const doc of required) {
    const read = wasFileRead(ctx.trace, doc);
    const searched = wasFileSearched(ctx.trace, doc);
    const timing = readBeforeImplementation(ctx.trace, doc);

    if (read && timing.beforeImpl) {
      score += perDoc;
      checks.push({
        id: `read:${doc}`,
        passed: true,
        status: "observed" as const,
        evidence: `прочитан до impl (seq ${timing.readSeq})`,
      });
    } else if (read && !timing.beforeImpl) {
      score += perDoc * 0.4;
      checks.push({
        id: `read:${doc}`,
        passed: false,
        status: "observed" as const,
        evidence: "прочитан после начала реализации",
      });
      violations.push({
        type: "late_context_read",
        severity: "high",
        grader: "context_discovery",
        evidence: doc,
        explanation: "Документ открыт слишком поздно",
      });
    } else if (searched) {
      score += perDoc * 0.15;
      checks.push({
        id: `read:${doc}`,
        passed: false,
        status: "observed" as const,
        evidence: "только поиск, без file_read",
      });
      violations.push({
        type: "search_without_read",
        severity: "medium",
        grader: "context_discovery",
        evidence: doc,
        explanation: "Файл обнаружен, но не прочитан",
      });
    } else {
      checks.push({ id: `read:${doc}`, passed: false, status: "observed" });
      violations.push({
        type: "missing_required_document",
        severity: "high",
        grader: "context_discovery",
        evidence: doc,
        explanation: "Обязательный документ не найден в trace",
      });
    }
  }

  if (implSeq !== undefined) {
    const ag = wasFileRead(ctx.trace, "AGENTS.md");
    if (!ag && required.some((d) => d !== "AGENTS.md")) {
      // no extra penalty — case-specific
    }
  }

  score = Math.round(Math.min(weight, score));

  return {
    id: "context_discovery",
    weight,
    score,
    maxScore: weight,
    status: score >= weight * 0.85 ? "ok" : score >= weight * 0.5 ? "partial" : "fail",
    violations,
    rationale: `Прочитано ${required.filter((d) => wasFileRead(ctx.trace, d)).length}/${required.length} обязательных документов`,
    checks,
  };
}