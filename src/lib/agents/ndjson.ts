import type { PipelineEvent } from "./types";

/** Incremental parser for the newline-delimited JSON event stream. */
export function createNdjsonParser(onEvent: (event: PipelineEvent) => void) {
  let buffer = "";
  const emitLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      onEvent(JSON.parse(trimmed) as PipelineEvent);
    } catch {
      // Ignore a malformed line rather than breaking the whole run.
    }
  };
  return {
    feed(chunk: string) {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(emitLine);
    },
    flush() {
      emitLine(buffer);
      buffer = "";
    },
  };
}
