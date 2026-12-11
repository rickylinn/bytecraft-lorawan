// Live frame/event views over the BFF's server-sent events (ADR 064). Uses
// fetch rather than EventSource so HTTP errors (429, 403, 404) are visible
// and nothing reconnects without the user seeing why. Items live only in
// component memory, bounded to STREAM_LIMITS.clientBuffer.
import { useQueryClient } from "@tanstack/react-query";
import {
  STREAM_LIMITS,
  errorBody,
  logItem,
  streamEnd,
} from "@bytecraft/shared";
import type { LogItem, StreamEndReason } from "@bytecraft/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./api";
import { meQuery } from "./queries";

export type LiveState =
  | { status: "connecting" }
  | { status: "live" }
  | { status: "stopped" }
  | { status: "ended"; reason: StreamEndReason }
  | { status: "failed"; error: ApiError };

type Block = { event: string; data: string };

/** Splits an SSE text buffer into complete blocks; returns the remainder. */
export function parseEvents(buffer: string): [Block[], string] {
  const blocks: Block[] = [];
  const parts = buffer.replace(/\r\n/g, "\n").split("\n\n");
  const rest = parts.pop() ?? "";
  for (const part of parts) {
    let event = "message";
    const data: string[] = [];
    for (const line of part.split("\n")) {
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (data.length) blocks.push({ event, data: data.join("\n") });
  }
  return [blocks, rest];
}

/** Newest first, without duplicates (history replays on reconnect). */
export function addItem(items: LogItem[], item: LogItem, limit: number) {
  if (items.some((existing) => existing.id === item.id)) return items;
  return [item, ...items].slice(0, limit);
}

/** Reasons that reconnect by themselves once, after a short pause. */
const RESUMABLE = new Set<StreamEndReason>(["expired", "upstream-closed"]);

async function failure(response: Response) {
  const parsed = errorBody.safeParse(await response.json().catch(() => null));
  return parsed.success
    ? new ApiError(
        response.status,
        parsed.data.error.code,
        parsed.data.error.message,
        parsed.data.error.requestId,
      )
    : new ApiError(
        response.status,
        "INTERNAL_ERROR",
        "The live view could not be opened.",
      );
}

export function useLiveLog(path: string, limit = STREAM_LIMITS.clientBuffer) {
  const queryClient = useQueryClient();
  const [items, setItems] = useState<LogItem[]>([]);
  const [state, setState] = useState<LiveState>({ status: "connecting" });
  const [generation, setGeneration] = useState(0);
  const running = useRef(true);
  // Automatic resumes since the last item: stops a tight reconnect loop.
  const resumes = useRef(0);

  useEffect(() => {
    if (!running.current) return;
    const controller = new AbortController();
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;
    setState({ status: "connecting" });
    void (async () => {
      let response: Response;
      try {
        response = await fetch(path, {
          headers: { accept: "text/event-stream" },
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
      } catch {
        if (controller.signal.aborted) return;
        setState({
          status: "failed",
          error: new ApiError(0, "OFFLINE", "Bytecraft could not be reached."),
        });
        return;
      }
      if (!response.ok || !response.body) {
        const error = await failure(response);
        if (error.status === 401) void queryClient.invalidateQueries(meQuery);
        setState({ status: "failed", error });
        return;
      }
      setState({ status: "live" });
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let buffer = "";
      let ended: StreamEndReason | undefined;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          const [blocks, rest] = parseEvents(buffer + value);
          buffer = rest;
          for (const block of blocks) {
            if (block.event === "item") {
              const parsed = logItem.safeParse(JSON.parse(block.data));
              if (parsed.success) {
                resumes.current = 0;
                setItems((current) => addItem(current, parsed.data, limit));
              }
            } else if (block.event === "end") {
              ended = streamEnd.parse(JSON.parse(block.data)).reason;
            }
          }
        }
      } catch {
        if (controller.signal.aborted) return;
      }
      if (controller.signal.aborted) return;
      const reason = ended ?? "upstream-unavailable";
      if (reason === "signed-out") void queryClient.invalidateQueries(meQuery);
      setState({ status: "ended", reason });
      if (RESUMABLE.has(reason) && resumes.current < 3) {
        resumes.current += 1;
        resumeTimer = setTimeout(() => setGeneration((n) => n + 1), 1000);
      }
    })();
    return () => {
      clearTimeout(resumeTimer);
      controller.abort();
    };
  }, [path, generation, limit, queryClient]);

  const stop = useCallback(() => {
    running.current = false;
    setState({ status: "stopped" });
    setGeneration((n) => n + 1);
  }, []);
  const start = useCallback(() => {
    running.current = true;
    resumes.current = 0;
    setGeneration((n) => n + 1);
  }, []);
  const clear = useCallback(() => setItems([]), []);

  return { items, state, start, stop, clear };
}
