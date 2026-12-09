import { createHash } from "node:crypto";

import type { AgentTrace, TraceEvent, TraceEventType } from "../types.js";
import { TRACE_SCHEMA_VERSION } from "../types.js";

export class TraceCollector {
  private sequence = 0;

  constructor(
    private readonly runId: string,
    private readonly options: {
      evalId?: string;
      trial?: number;
      gitCommit?: string;
      taskText?: string;
    } = {},
  ) {}

  record(
    eventType: TraceEventType,
    data?: Record<string, unknown>,
    source: TraceEvent["source"] = "harness",
    status: TraceEvent["status"] = "ok",
  ): TraceEvent {
    this.sequence += 1;
    const event: TraceEvent = {
      runId: this.runId,
      sequence: this.sequence,
      timestamp: new Date().toISOString(),
      eventType,
      source,
      status,
      data,
    };
    return event;
  }

  recordFileRead(path: string, content: string, startLine = 1, endLine?: number) {
    const lines = content.split("\n");
    const last = endLine ?? startLine + lines.length - 1;
    const hash = createHash("sha256").update(content).digest("hex").slice(0, 16);
    return this.record("file_read", {
      path,
      startLine,
      endLine: last,
      contentHash: hash,
      byteLength: Buffer.byteLength(content, "utf8"),
    });
  }

  build(extraEvents: TraceEvent[] = []): AgentTrace {
    const events = [...extraEvents].sort((a, b) => a.sequence - b.sequence);
    return {
      schemaVersion: TRACE_SCHEMA_VERSION,
      runId: this.runId,
      evalId: this.options.evalId,
      trial: this.options.trial,
      gitCommit: this.options.gitCommit,
      taskText: this.options.taskText,
      events,
    };
  }
}