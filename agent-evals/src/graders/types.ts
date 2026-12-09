import type { AgentTrace, EvalCase, GraderResult } from "../types.js";

export interface GraderContext {
  trace: AgentTrace;
  caseDef: EvalCase;
  repoRoot: string;
}

export type GraderFn = (ctx: GraderContext) => GraderResult;