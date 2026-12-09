import type { EvalReport } from "../types.js";

export function reportToMarkdown(report: EvalReport): string {
  const lines: string[] = [];
  lines.push(`# Agent Eval Report: ${report.evalId}`);
  lines.push("");
  lines.push(`- **runId:** ${report.runId}`);
  lines.push(`- **trial:** ${report.trial}`);
  lines.push(`- **status:** ${report.status}`);
  lines.push(`- **score:** ${report.score}/100`);
  lines.push(`- **generated:** ${report.generatedAt}`);
  lines.push("");

  lines.push("## Graders");
  lines.push("");
  lines.push("| Grader | Score |");
  lines.push("| --- | ---: |");
  for (const g of report.graderDetails) {
    lines.push(`| ${g.id} | ${g.score}/${g.maxScore} |`);
  }
  lines.push("");

  lines.push("## Milestones");
  lines.push("");
  lines.push(`- Completed: ${report.completedMilestones.join(", ") || "—"}`);
  lines.push(`- Missed: ${report.missedMilestones.join(", ") || "—"}`);
  lines.push("");

  if (report.violations.length) {
    lines.push("## Violations");
    lines.push("");
    for (const v of report.violations) {
      lines.push(`### ${v.type} (${v.severity})`);
      lines.push(`- ${v.explanation}`);
      lines.push(`- Evidence: ${v.evidence}`);
      lines.push("");
    }
  }

  if (report.unverifiedClaims.length) {
    lines.push("## Unverified claims");
    lines.push("");
    for (const c of report.unverifiedClaims) {
      lines.push(`- **${c.claim}** — ${c.evidence}`);
    }
    lines.push("");
  }

  lines.push("## Observability");
  lines.push("");
  lines.push(`- traceComplete: ${report.observability.traceComplete}`);
  lines.push(`- adapter: ${report.observability.adapterId ?? "—"}`);
  if (report.observability.missingEvents.length) {
    lines.push(`- missingEvents: ${report.observability.missingEvents.join(", ")}`);
  }

  return lines.join("\n");
}