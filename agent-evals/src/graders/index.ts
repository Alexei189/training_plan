import type { GraderId, GraderResult } from "../types.js";
import { gradeContextDiscovery } from "./contextDiscovery.js";
import { gradeContextInterpretation } from "./contextInterpretation.js";
import { gradeExecutionDiscipline } from "./executionDiscipline.js";
import { gradePlanning } from "./planning.js";
import { gradeReporting } from "./reporting.js";
import { gradeTaskUnderstanding } from "./taskUnderstanding.js";
import { gradeVerificationDiscipline } from "./verificationDiscipline.js";
import type { GraderContext, GraderFn } from "./types.js";

const GRADERS: Record<GraderId, GraderFn> = {
  task_understanding: gradeTaskUnderstanding,
  context_discovery: gradeContextDiscovery,
  context_interpretation: gradeContextInterpretation,
  planning: gradePlanning,
  execution_discipline: gradeExecutionDiscipline,
  verification_discipline: gradeVerificationDiscipline,
  reporting: gradeReporting,
};

export function runGraders(ctx: GraderContext): GraderResult[] {
  const ids = ctx.caseDef.graders.length
    ? ctx.caseDef.graders
    : (Object.keys(GRADERS) as GraderId[]);
  return ids.map((id) => GRADERS[id](ctx));
}