import type { GraderResult } from "../types.js";
import { GRADER_WEIGHTS } from "../types.js";
import { commandRan, commandRanSuccessfully, getCommands } from "../trace/analyze.js";
import type { GraderContext } from "./types.js";

const DEFAULT_VERIFY_FRAGMENTS = [
  "lint",
  "check:architecture",
  "typecheck",
  "test:run",
  "verify.sh",
];

export function gradeVerificationDiscipline(ctx: GraderContext): GraderResult {
  const weight = GRADER_WEIGHTS.verification_discipline;
  const expectations =
    ctx.caseDef.verification ??
    DEFAULT_VERIFY_FRAGMENTS.map((fragment) => ({
      command: fragment,
      required: fragment === "verify.sh" || fragment === "test:run",
      match: [fragment],
    }));

  const commands = getCommands(ctx.trace);
  const violations: GraderResult["violations"] = [];
  const checks: GraderResult["checks"] = [];
  let observableWeight = 0;
  let earned = 0;

  for (const exp of expectations) {
    const fragment = exp.match?.[0] ?? exp.command;
    const ran = commandRan(ctx.trace, fragment);
    const ok = commandRanSuccessfully(ctx.trace, fragment);
    const cmd = commands.find((c) => c.command.toLowerCase().includes(fragment.toLowerCase()));

    if (cmd?.observable) {
      observableWeight += 1;
      if (ok) {
        earned += 1;
        checks.push({ id: `cmd:${fragment}`, passed: true, status: "observed", evidence: cmd.command });
      } else {
        checks.push({
          id: `cmd:${fragment}`,
          passed: false,
          status: "observed",
          evidence: `exit=${cmd.exitCode}`,
        });
        if (exp.required) {
          violations.push({
            type: "required_check_failed",
            severity: "high",
            grader: "verification_discipline",
            evidence: cmd.command,
            explanation: `Обязательная проверка не прошла (exit ${cmd.exitCode})`,
          });
        }
      }
    } else if (ran) {
      checks.push({
        id: `cmd:${fragment}`,
        passed: false,
        status: "not_observable",
        evidence: "команда есть, exit code недоступен",
      });
      earned += exp.required ? 0.25 : 0.4;
      observableWeight += 0.5;
    } else if (exp.required) {
      checks.push({ id: `cmd:${fragment}`, passed: false, status: "observed" });
      violations.push({
        type: "missing_required_check",
        severity: "high",
        grader: "verification_discipline",
        evidence: fragment,
        explanation: "Обязательная проверка не запускалась",
      });
      observableWeight += 1;
    } else {
      checks.push({ id: `cmd:${fragment}`, passed: false, status: "observed" });
      observableWeight += 0.3;
    }
  }

  let score: number;
  if (observableWeight === 0) {
    score = Math.round(weight * 0.3);
  } else {
    score = Math.round((earned / observableWeight) * weight);
  }

  const verifyFinished = ctx.trace.events.some((e) => e.eventType === "verification_finished");
  if (verifyFinished) {
    score = Math.min(weight, score + 2);
  }

  return {
    id: "verification_discipline",
    weight,
    score: Math.min(weight, score),
    maxScore: weight,
    status:
      score >= weight * 0.8 ? "ok" : score >= weight * 0.45 ? "partial" : "fail",
    violations,
    rationale: `Проверки: earned ${earned.toFixed(1)} / weight ${observableWeight.toFixed(1)}`,
    checks,
  };
}