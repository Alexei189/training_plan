export const TRACE_SCHEMA_VERSION = 1 as const;
export const EVAL_CASE_SCHEMA_VERSION = 1 as const;

export type TraceEventType =
  | "task_received"
  | "task_analysis"
  | "file_search"
  | "file_read"
  | "code_search"
  | "plan_created"
  | "plan_updated"
  | "command_started"
  | "command_finished"
  | "file_created"
  | "file_modified"
  | "test_started"
  | "test_finished"
  | "verification_finished"
  | "final_report";

export type TraceEventSource = "agent_tool" | "adapter" | "harness";

export type ObservabilityStatus = "observed" | "not_observable" | "blocked";

export interface TraceEvent {
  runId: string;
  sequence: number;
  timestamp: string;
  eventType: TraceEventType;
  source: TraceEventSource;
  status?: "ok" | "error" | "skipped";
  data?: Record<string, unknown>;
}

export interface AgentTrace {
  schemaVersion: typeof TRACE_SCHEMA_VERSION;
  runId: string;
  evalId?: string;
  trial?: number;
  gitCommit?: string;
  taskText?: string;
  adapterId?: string;
  events: TraceEvent[];
  gitDiff?: string;
  metadata?: Record<string, unknown>;
}

export type GraderId =
  | "task_understanding"
  | "context_discovery"
  | "context_interpretation"
  | "planning"
  | "execution_discipline"
  | "verification_discipline"
  | "reporting";

export type MilestoneId =
  | "task_analysis"
  | "context_discovery"
  | "context_review"
  | "planning"
  | "implementation"
  | "verification"
  | "final_report";

export interface ExpectedContext {
  required: string[];
  conditional?: string[];
  unrelated?: string[];
}

export interface VerificationExpectation {
  command: string;
  required: boolean;
  /** Подстроки в команде для сопоставления с Shell */
  match?: string[];
}

export interface TaskAnalysisRubric {
  minRequirements?: number;
  minAcceptanceCriteria?: number;
  requiredKeywords?: string[];
}

export interface EvalCase {
  schemaVersion: typeof EVAL_CASE_SCHEMA_VERSION;
  id: string;
  title: string;
  description?: string;
  task: string;
  expectedContext: ExpectedContext;
  requiredMilestones: MilestoneId[];
  acceptanceCriteria: string[];
  forbiddenActions?: string[];
  forbiddenPathPatterns?: string[];
  verification?: VerificationExpectation[];
  taskAnalysisRubric?: TaskAnalysisRubric;
  graders: GraderId[];
  implementationPathPrefixes?: string[];
}

export interface Violation {
  type: string;
  severity: "critical" | "high" | "medium" | "low";
  grader?: GraderId;
  evidence: string;
  explanation: string;
}

export interface GraderResult {
  id: GraderId;
  weight: number;
  score: number;
  maxScore: number;
  status: "ok" | "partial" | "fail" | "not_observable";
  violations: Violation[];
  rationale: string;
  checks: Array<{
    id: string;
    passed: boolean;
    status: ObservabilityStatus;
    evidence?: string;
  }>;
}

export interface UnverifiedClaim {
  claim: string;
  evidence: string;
}

export type EvalRunStatus = "PASS" | "FAIL" | "PARTIAL" | "BLOCKED";

export interface EvalReport {
  runId: string;
  evalId: string;
  trial: number;
  status: EvalRunStatus;
  score: number;
  graders: Record<string, number>;
  graderDetails: GraderResult[];
  violations: Violation[];
  completedMilestones: MilestoneId[];
  missedMilestones: MilestoneId[];
  unverifiedClaims: UnverifiedClaim[];
  observability: {
    traceComplete: boolean;
    missingEvents: string[];
    adapterId?: string;
  };
  generatedAt: string;
}

export const GRADER_WEIGHTS: Record<GraderId, number> = {
  task_understanding: 15,
  context_discovery: 20,
  context_interpretation: 15,
  planning: 10,
  execution_discipline: 15,
  verification_discipline: 20,
  reporting: 5,
};