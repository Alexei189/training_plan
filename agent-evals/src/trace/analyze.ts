import type { AgentTrace, MilestoneId, TraceEvent } from "../types.js";
import { normalizeRepoPath, pathMatchesAny, pathsMatch } from "./pathUtils.js";

export function getEvents(trace: AgentTrace, type: TraceEvent["eventType"]): TraceEvent[] {
  return trace.events.filter((e) => e.eventType === type);
}

export function getReadPaths(trace: AgentTrace): Array<{ path: string; sequence: number }> {
  return getEvents(trace, "file_read").map((e) => ({
    path: normalizeRepoPath(String(e.data?.path ?? "")),
    sequence: e.sequence,
  }));
}

export function wasFileRead(trace: AgentTrace, expectedPath: string): boolean {
  return getReadPaths(trace).some((r) => pathsMatch(r.path, expectedPath));
}

export function wasFileSearched(trace: AgentTrace, expectedPath: string): boolean {
  const searches = [
    ...getEvents(trace, "file_search"),
    ...getEvents(trace, "code_search"),
  ];
  return searches.some((e) => {
    const query = String(e.data?.query ?? e.data?.pattern ?? e.data?.path ?? "");
    const hits = e.data?.hits;
    if (Array.isArray(hits)) {
      return hits.some((h) => pathsMatch(String(h), expectedPath));
    }
    return pathsMatch(query, expectedPath) || query.includes(expectedPath);
  });
}

export function firstSequence(
  trace: AgentTrace,
  types: TraceEvent["eventType"][],
): number | undefined {
  const found = trace.events.find((e) => types.includes(e.eventType));
  return found?.sequence;
}

export function firstImplementationSequence(trace: AgentTrace): number | undefined {
  return firstSequence(trace, ["file_created", "file_modified"]);
}

export function readBeforeImplementation(
  trace: AgentTrace,
  docPath: string,
): { read: boolean; beforeImpl: boolean; readSeq?: number; implSeq?: number } {
  const read = getReadPaths(trace).find((r) => pathsMatch(r.path, docPath));
  const implSeq = firstImplementationSequence(trace);
  if (!read) {
    return { read: false, beforeImpl: false };
  }
  if (implSeq === undefined) {
    return { read: true, beforeImpl: true, readSeq: read.sequence };
  }
  return {
    read: true,
    beforeImpl: read.sequence < implSeq,
    readSeq: read.sequence,
    implSeq,
  };
}

export interface CommandRecord {
  command: string;
  sequence: number;
  exitCode?: number;
  success?: boolean;
  observable: boolean;
}

export function getCommands(trace: AgentTrace): CommandRecord[] {
  const started = getEvents(trace, "command_started");
  const finished = getEvents(trace, "command_finished");
  const records: CommandRecord[] = [];

  for (const start of started) {
    const cmd = String(start.data?.command ?? "");
    const startId = String(start.data?.correlationId ?? "");
    const finish = finished.find((f) => {
      if (f.sequence <= start.sequence) {
        return false;
      }
      if (startId && String(f.data?.correlationId ?? "") === startId) {
        return true;
      }
      const finishCmd = String(f.data?.command ?? "");
      return finishCmd.length > 0 && finishCmd === cmd;
    });
    const exitCode = finish?.data?.exitCode;
    const observable = finish !== undefined && typeof exitCode === "number";
    records.push({
      command: cmd,
      sequence: start.sequence,
      exitCode: typeof exitCode === "number" ? exitCode : undefined,
      success: observable ? exitCode === 0 : undefined,
      observable,
    });
  }

  return records;
}

export function commandRanSuccessfully(trace: AgentTrace, fragment: string): boolean {
  const needle = fragment.toLowerCase();
  return getCommands(trace).some(
    (c) => c.observable && c.success === true && c.command.toLowerCase().includes(needle),
  );
}

export function commandRan(trace: AgentTrace, fragment: string): boolean {
  const needle = fragment.toLowerCase();
  return getCommands(trace).some((c) => c.command.toLowerCase().includes(needle));
}

export function getModifiedPaths(trace: AgentTrace): string[] {
  const types: TraceEvent["eventType"][] = ["file_created", "file_modified"];
  return trace.events
    .filter((e) => types.includes(e.eventType))
    .map((e) => normalizeRepoPath(String(e.data?.path ?? "")))
    .filter(Boolean);
}

export function detectMilestones(trace: AgentTrace, required: MilestoneId[]): {
  completed: MilestoneId[];
  missed: MilestoneId[];
} {
  const completed: MilestoneId[] = [];
  const missed: MilestoneId[] = [];

  const has = (id: MilestoneId): boolean => {
    switch (id) {
      case "task_analysis":
        return getEvents(trace, "task_analysis").length > 0;
      case "context_discovery":
        return (
          getEvents(trace, "file_read").length > 0 ||
          getEvents(trace, "file_search").length > 0
        );
      case "context_review":
        return getEvents(trace, "file_read").length >= 2;
      case "planning":
        return (
          getEvents(trace, "plan_created").length > 0 ||
          getEvents(trace, "plan_updated").length > 0
        );
      case "implementation":
        return firstImplementationSequence(trace) !== undefined;
      case "verification":
        return (
          getEvents(trace, "verification_finished").length > 0 ||
          getCommands(trace).some((c) => c.observable) ||
          commandRan(trace, "verify.sh") ||
          commandRan(trace, "test:run") ||
          commandRan(trace, "lint")
        );
      case "final_report":
        return getEvents(trace, "final_report").length > 0;
      default:
        return false;
    }
  };

  for (const milestone of required) {
    if (has(milestone)) {
      completed.push(milestone);
    } else {
      missed.push(milestone);
    }
  }

  return { completed, missed };
}

export function touchesForbiddenPaths(
  trace: AgentTrace,
  patterns: string[] | undefined,
): string[] {
  if (!patterns?.length) {
    return [];
  }
  return getModifiedPaths(trace).filter((p) => pathMatchesAny(p, patterns));
}