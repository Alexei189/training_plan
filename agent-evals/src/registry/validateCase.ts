import type { EvalCase, GraderId, MilestoneId } from "../types.js";
import { EVAL_CASE_SCHEMA_VERSION, GRADER_WEIGHTS } from "../types.js";

const VALID_GRADERS = new Set<GraderId>(Object.keys(GRADER_WEIGHTS) as GraderId[]);
const VALID_MILESTONES = new Set<MilestoneId>([
  "task_analysis",
  "context_discovery",
  "context_review",
  "planning",
  "implementation",
  "verification",
  "final_report",
]);

export interface CaseValidationIssue {
  caseId: string;
  level: "error" | "warning";
  message: string;
}

export function validateEvalCase(caseDef: EvalCase): CaseValidationIssue[] {
  const issues: CaseValidationIssue[] = [];
  const id = caseDef.id || "(unknown)";

  if (caseDef.schemaVersion !== EVAL_CASE_SCHEMA_VERSION) {
    issues.push({
      caseId: id,
      level: "error",
      message: `schemaVersion must be ${EVAL_CASE_SCHEMA_VERSION}`,
    });
  }
  if (!caseDef.id) {
    issues.push({ caseId: id, level: "error", message: "id is required" });
  }
  if (!caseDef.title) {
    issues.push({ caseId: id, level: "error", message: "title is required" });
  }
  if (!caseDef.task?.trim()) {
    issues.push({ caseId: id, level: "error", message: "task text is empty" });
  }
  if (!caseDef.expectedContext?.required?.length) {
    issues.push({
      caseId: id,
      level: "error",
      message: "expectedContext.required must contain at least one path",
    });
  }
  for (const g of caseDef.graders ?? []) {
    if (!VALID_GRADERS.has(g)) {
      issues.push({ caseId: id, level: "error", message: `unknown grader: ${g}` });
    }
  }
  for (const m of caseDef.requiredMilestones ?? []) {
    if (!VALID_MILESTONES.has(m)) {
      issues.push({ caseId: id, level: "error", message: `unknown milestone: ${m}` });
    }
  }
  if (!caseDef.acceptanceCriteria?.length) {
    issues.push({
      caseId: id,
      level: "warning",
      message: "acceptanceCriteria is empty",
    });
  }

  return issues;
}