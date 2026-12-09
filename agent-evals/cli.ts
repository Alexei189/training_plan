#!/usr/bin/env node
import { execSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { gradeAgentRun } from "./src/engine/gradeRun.js";
import { listCases, loadCaseById, getCasesRoot } from "./src/registry/loadCases.js";
import { validateEvalCase } from "./src/registry/validateCase.js";
import { compareReports } from "./src/report/compare.js";
import { loadReport, saveRunArtifacts } from "./src/report/storage.js";
import { reportToMarkdown } from "./src/report/markdown.js";
import { loadTraceFromCursorJsonl } from "./src/trace/adapters/cursorJsonl.js";
import { loadTraceFromJson } from "./src/trace/adapters/jsonFile.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function usage(): void {
  console.log(`Agent Evals CLI

Usage:
  npm run eval:agent -- --list
  npm run eval:agent -- --validate
  npm run eval:agent -- --case <caseId> [--trace <file>] [--transcript <cursor.jsonl>] [--trial N]
  npm run eval:agent -- --grade --trace <file> --case <caseId> [--trial N]
  npm run eval:agent -- --report <runId>
  npm run eval:agent -- --compare <runId1> <runId2>
`);
}

function gitCommit(): string | undefined {
  try {
    return execSync("git rev-parse HEAD", { cwd: repoRoot, encoding: "utf8" }).trim();
  } catch {
    return undefined;
  }
}

function resolveCaseId(arg: string): string {
  if (arg.startsWith("eval-")) {
    return arg;
  }
  const cases = listCases(repoRoot);
  const hit = cases.find((c) => c.id === arg || c.id.endsWith(arg));
  if (hit) {
    return hit.id;
  }
  throw new Error(`Eval case not found: ${arg}`);
}

function main(): void {
  const argv = process.argv.slice(2);
  if (!argv.length || argv.includes("--help") || argv.includes("-h")) {
    usage();
    return;
  }

  if (argv.includes("--list")) {
    for (const c of listCases(repoRoot)) {
      console.log(`${c.id}\t${c.title}`);
    }
    return;
  }

  if (argv.includes("--validate")) {
    const root = getCasesRoot(repoRoot);
    const dirs = readdirSync(root).filter((name) =>
      statSync(path.join(root, name)).isDirectory(),
    );
    let errors = 0;
    for (const dir of dirs) {
      const caseDef = loadCaseById(repoRoot, dir);
      const issues = validateEvalCase(caseDef);
      for (const issue of issues) {
        const prefix = issue.level === "error" ? "ERROR" : "WARN";
        console.log(`${prefix} [${issue.caseId}] ${issue.message}`);
        if (issue.level === "error") {
          errors += 1;
        }
      }
    }
    if (errors > 0) {
      process.exitCode = 1;
    } else {
      console.log("All eval cases are valid.");
    }
    return;
  }

  const reportIdx = argv.indexOf("--report");
  if (reportIdx >= 0) {
    const runId = argv[reportIdx + 1];
    const report = loadReport(repoRoot, runId);
    console.log(reportToMarkdown(report));
    return;
  }

  const compareIdx = argv.indexOf("--compare");
  if (compareIdx >= 0) {
    const a = loadReport(repoRoot, argv[compareIdx + 1]);
    const b = loadReport(repoRoot, argv[compareIdx + 2]);
    console.log(JSON.stringify(compareReports(a, b), null, 2));
    return;
  }

  const caseIdx = argv.indexOf("--case");
  const gradeMode = argv.includes("--grade");
  if (caseIdx >= 0 || gradeMode) {
    const caseArg = argv[caseIdx + 1];
    if (!caseArg) {
      throw new Error("--case requires an id");
    }
    const caseId = resolveCaseId(caseArg);
    const caseDef = loadCaseById(repoRoot, caseId);

    const traceIdx = argv.indexOf("--trace");
    const transcriptIdx = argv.indexOf("--transcript");
    const trialIdx = argv.indexOf("--trial");
    const trial = trialIdx >= 0 ? Number(argv[trialIdx + 1]) : 1;

    let trace;
    if (transcriptIdx >= 0) {
      const file = argv[transcriptIdx + 1];
      trace = loadTraceFromCursorJsonl(path.resolve(file), {
        evalId: caseId,
        repoRoot,
      });
    } else if (traceIdx >= 0) {
      const file = argv[traceIdx + 1];
      trace = loadTraceFromJson(path.resolve(file));
      trace.evalId = caseId;
    } else {
      console.log(`Eval case: ${caseDef.id} — ${caseDef.title}`);
      console.log("");
      console.log(caseDef.task);
      console.log("");
      console.log(
        "Trace не передан. После прогона агента импортируйте:\n" +
          `  npm run eval:agent -- --case ${caseId} --transcript <path-to.jsonl>\n` +
          `  npm run eval:agent -- --case ${caseId} --trace agent-evals/fixtures/traces/<file>.json`,
      );
      return;
    }

    trace.trial = trial;
    trace.gitCommit = trace.gitCommit ?? gitCommit();

    const report = gradeAgentRun(trace, caseDef, repoRoot, { trial });
    const runId =
      trace.runId ||
      `run-${Date.now()}-${caseId.replace(/[^a-z0-9-]/gi, "")}-t${trial}`;
    trace.runId = runId;
    report.runId = runId;

    const dir = saveRunArtifacts(repoRoot, trace, report);
    console.log(JSON.stringify(report, null, 2));
    console.error(`\nArtifacts: ${dir}`);
    if (report.status === "FAIL") {
      process.exitCode = 1;
    }
    return;
  }

  usage();
  process.exitCode = 1;
}

main();