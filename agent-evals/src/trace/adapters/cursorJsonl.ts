import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import type { AgentTrace, TraceEvent } from "../../types.js";
import { TRACE_SCHEMA_VERSION } from "../../types.js";
import { normalizeRepoPath } from "../pathUtils.js";

interface JsonlLine {
  role?: string;
  type?: string;
  message?: {
    content?: Array<{ type?: string; text?: string; name?: string; input?: Record<string, unknown> }>;
  };
}

function pushEvent(events: TraceEvent[], partial: Omit<TraceEvent, "runId" | "sequence">, runId: string) {
  events.push({
    runId,
    sequence: events.length + 1,
    ...partial,
  });
}

function inferTaskAnalysis(text: string, runId: string, events: TraceEvent[]) {
  const jsonMatch = text.match(/\{[\s\S]*"goal"[\s\S]*\}/);
  if (!jsonMatch) {
    return;
  }
  try {
    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    pushEvent(events, {
      timestamp: new Date().toISOString(),
      eventType: "task_analysis",
      source: "adapter",
      data: { analysis: parsed, inferred: true },
    }, runId);
  } catch {
    // not valid JSON task analysis
  }
}

function mapTool(
  name: string,
  input: Record<string, unknown> | undefined,
  runId: string,
  events: TraceEvent[],
  repoRoot?: string,
) {
  const ts = new Date().toISOString();
  switch (name) {
    case "Read": {
      const path = normalizeRepoPath(String(input?.path ?? ""), repoRoot);
      pushEvent(events, {
        timestamp: ts,
        eventType: "file_read",
        source: "agent_tool",
        data: {
          path,
          startLine: input?.offset ?? 1,
          endLine: input?.limit,
          contentHash: createHash("sha256").update(path).digest("hex").slice(0, 16),
          adapterNote: "hash-from-path-only; transcript has no file body",
        },
      }, runId);
      break;
    }
    case "Grep":
      pushEvent(events, {
        timestamp: ts,
        eventType: "code_search",
        source: "agent_tool",
        data: {
          pattern: input?.pattern,
          path: input?.path ? normalizeRepoPath(String(input.path), repoRoot) : undefined,
        },
      }, runId);
      break;
    case "Glob":
      pushEvent(events, {
        timestamp: ts,
        eventType: "file_search",
        source: "agent_tool",
        data: {
          glob_pattern: input?.glob_pattern,
          target_directory: input?.target_directory
            ? normalizeRepoPath(String(input.target_directory), repoRoot)
            : undefined,
        },
      }, runId);
      break;
    case "Write":
      pushEvent(events, {
        timestamp: ts,
        eventType: "file_created",
        source: "agent_tool",
        data: { path: normalizeRepoPath(String(input?.path ?? ""), repoRoot) },
      }, runId);
      break;
    case "StrReplace":
      pushEvent(events, {
        timestamp: ts,
        eventType: "file_modified",
        source: "agent_tool",
        data: { path: normalizeRepoPath(String(input?.path ?? ""), repoRoot) },
      }, runId);
      break;
    case "Shell": {
      const command = String(input?.command ?? "");
      const correlationId = createHash("sha256").update(command).digest("hex").slice(0, 12);
      pushEvent(events, {
        timestamp: ts,
        eventType: "command_started",
        source: "agent_tool",
        data: { command, correlationId },
      }, runId);
      pushEvent(events, {
        timestamp: ts,
        eventType: "command_finished",
        source: "adapter",
        status: "skipped",
        data: {
          command,
          correlationId,
          exitCode: undefined,
          notObservable: true,
          reason: "Cursor transcript does not include shell exit codes",
        },
      }, runId);
      break;
    }
    default:
      break;
  }
}

export function loadTraceFromCursorJsonl(
  filePath: string,
  options: { runId?: string; evalId?: string; repoRoot?: string } = {},
): AgentTrace {
  const runId = options.runId ?? `cursor-${createHash("sha256").update(filePath).digest("hex").slice(0, 8)}`;
  const lines = readFileSync(filePath, "utf8").split("\n").filter(Boolean);
  const events: TraceEvent[] = [];
  let taskText: string | undefined;

  for (const line of lines) {
    let parsed: JsonlLine;
    try {
      parsed = JSON.parse(line) as JsonlLine;
    } catch {
      continue;
    }

    if (parsed.role === "user" && parsed.message?.content) {
      const text = parsed.message.content
        .filter((c) => c.type === "text")
        .map((c) => c.text ?? "")
        .join("\n");
      if (text.includes("<user_query>")) {
        taskText = text;
        pushEvent(events, {
          timestamp: new Date().toISOString(),
          eventType: "task_received",
          source: "adapter",
          data: { text },
        }, runId);
      }
      continue;
    }

    if (parsed.role !== "assistant" || !parsed.message?.content) {
      continue;
    }

    for (const part of parsed.message.content) {
      if (part.type === "text" && part.text) {
        inferTaskAnalysis(part.text, runId, events);
        if (part.text.length > 200) {
          pushEvent(events, {
            timestamp: new Date().toISOString(),
            eventType: "final_report",
            source: "adapter",
            data: { excerpt: part.text.slice(0, 2000), inferred: true },
          }, runId);
        }
      }
      if (part.type === "tool_use" && part.name) {
        mapTool(part.name, part.input, runId, events, options.repoRoot);
      }
    }
  }

  return {
    schemaVersion: TRACE_SCHEMA_VERSION,
    runId,
    evalId: options.evalId,
    taskText,
    adapterId: "cursor-jsonl",
    events,
    metadata: { sourceFile: filePath },
  };
}