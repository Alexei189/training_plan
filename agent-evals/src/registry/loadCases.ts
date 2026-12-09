import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import type { EvalCase } from "../types.js";
import { EVAL_CASE_SCHEMA_VERSION } from "../types.js";

export function getCasesRoot(repoRoot: string): string {
  return path.join(repoRoot, "agent-evals", "cases");
}

export function loadCase(caseDir: string): EvalCase {
  const casePath = path.join(caseDir, "case.json");
  const raw = readFileSync(casePath, "utf8");
  const parsed = JSON.parse(raw) as EvalCase;
  const taskPath = path.join(caseDir, parsed.task);
  const taskText = readFileSync(taskPath, "utf8");
  return { ...parsed, task: taskText };
}

export function loadCaseById(repoRoot: string, caseId: string): EvalCase {
  const dir = path.join(getCasesRoot(repoRoot), caseId);
  return loadCase(dir);
}

export function listCases(repoRoot: string): Array<{ id: string; title: string; path: string }> {
  const root = getCasesRoot(repoRoot);
  return readdirSync(root)
    .filter((name) => {
      const full = path.join(root, name);
      return statSync(full).isDirectory() && statSync(path.join(full, "case.json")).isFile();
    })
    .map((name) => {
      const caseJson = JSON.parse(
        readFileSync(path.join(root, name, "case.json"), "utf8"),
      ) as EvalCase;
      if (caseJson.schemaVersion !== EVAL_CASE_SCHEMA_VERSION) {
        throw new Error(`Case ${name}: unsupported schema ${String(caseJson.schemaVersion)}`);
      }
      return { id: caseJson.id, title: caseJson.title, path: path.join(root, name) };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}