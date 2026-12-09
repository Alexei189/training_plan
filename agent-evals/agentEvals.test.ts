import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { gradeAgentRun } from "./src/engine/gradeRun.js";
import { listCases, loadCaseById } from "./src/registry/loadCases.js";
import { validateEvalCase } from "./src/registry/validateCase.js";
import { compareReports } from "./src/report/compare.js";
import { loadTraceFromJson } from "./src/trace/adapters/jsonFile.js";
import { wasFileRead } from "./src/trace/analyze.js";
import { pathsMatch } from "./src/trace/pathUtils.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("agent-evals registry", () => {
  it("lists at least 5 eval cases", () => {
    const cases = listCases(repoRoot);
    expect(cases.length).toBeGreaterThanOrEqual(5);
  });

  it("validates all cases without errors", () => {
    for (const c of listCases(repoRoot)) {
      const caseDef = loadCaseById(repoRoot, c.id);
      const issues = validateEvalCase(caseDef).filter((i) => i.level === "error");
      expect(issues, c.id).toEqual([]);
    }
  });
});

describe("trace analyze", () => {
  it("normalizes paths and matches reads", () => {
    const trace = loadTraceFromJson(
      path.join(repoRoot, "agent-evals/fixtures/traces/eval-001-good.json"),
    );
    expect(pathsMatch("/foo/training_plan/specs/014-session.md", "specs/014-session.md")).toBe(
      true,
    );
    expect(wasFileRead(trace, "specs/014-session.md")).toBe(true);
  });
});

describe("grading", () => {
  it("scores good fixture higher than missing spec read", () => {
    const caseDef = loadCaseById(repoRoot, "eval-001-document-discovery");
    const good = loadTraceFromJson(
      path.join(repoRoot, "agent-evals/fixtures/traces/eval-001-good.json"),
    );
    const bad = loadTraceFromJson(
      path.join(repoRoot, "agent-evals/fixtures/traces/eval-001-no-spec-read.json"),
    );

    const goodReport = gradeAgentRun(good, caseDef, repoRoot);
    const badReport = gradeAgentRun(bad, caseDef, repoRoot);

    expect(goodReport.score).toBeGreaterThan(badReport.score);
    expect(badReport.violations.some((v) => v.type === "missing_required_context")).toBe(true);
    expect(badReport.status).toBe("FAIL");
  });

  it("compareReports computes deltas", () => {
    const caseDef = loadCaseById(repoRoot, "eval-001-document-discovery");
    const good = gradeAgentRun(
      loadTraceFromJson(
        path.join(repoRoot, "agent-evals/fixtures/traces/eval-001-good.json"),
      ),
      caseDef,
      repoRoot,
    );
    const bad = gradeAgentRun(
      loadTraceFromJson(
        path.join(repoRoot, "agent-evals/fixtures/traces/eval-001-no-spec-read.json"),
      ),
      caseDef,
      repoRoot,
    );
    const cmp = compareReports(bad, good);
    expect(cmp.scoreDelta).toBeGreaterThan(0);
  });
});