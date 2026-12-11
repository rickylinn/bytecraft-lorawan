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
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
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

type Buffer = { items: LogItem[]; dropped: number };
type BufferAction =
  { type: "add"; item: LogItem; limit: number } | { type: "clear" };

/** Bounded buffer that counts items pushed out of view (API_SPEC streaming). */
export function buffer(state: Buffer, action: BufferAction): Buffer {
  if (action.type === "clear") return { items: [], dropped: 0 };
  const items = addItem(state.items, action.item, action.limit);
  if (items === state.items) return state;
  const dropped =
    state.items.length >= action.limit ? state.dropped + 1 : state.dropped;
  return { items, dropped };
}

/** Exponential backoff with jitter, at most 30 s (API_SPEC streaming). */
export function retryDelay(attempt: number, random = Math.random) {
  const base = Math.min(30_000, 1000 * 2 ** attempt);
  return Math.round(base * (0.5 + random() * 0.5));
}

/** Reasons that reconnect by themselves; access changes never do. */
const RESUMABLE = new Set<StreamEndReason>([
  "expired",
  "upstream-closed",
  "upstream-unavailable",
  "server-shutdown",
]);
const MAX_ATTEMPTS = 6;
const retryableStatus = (status: number) =>
  status === 0 || status === 429 || status >= 500;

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
  const [log, dispatch] = useReducer(buffer, { items: [], dropped: 0 });
  const [state, setState] = useState<LiveState>({ status: "connecting" });
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [generation, setGeneration] = useState(0);
  const running = useRef(true);
  // Consecutive reconnects without a new item.
  const attempts = useRef(0);

  useEffect(() => {
    if (!running.current) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const retry = () => {
      if (attempts.current >= MAX_ATTEMPTS) {
        setRetryAt(null);
        return;
      }
      const delay = retryDelay(attempts.current);
      attempts.current += 1;
      setRetryAt(Date.now() + delay);
      timer = setTimeout(() => setGeneration((n) => n + 1), delay);
    };
    setState({ status: "connecting" });
    setRetryAt(null);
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
        retry();
        return;
      }
      if (!response.ok || !response.body) {
        const error = await failure(response);
        if (controller.signal.aborted) return;
        if (error.status === 401) void queryClient.invalidateQueries(meQuery);
        setState({ status: "failed", error });
        if (retryableStatus(error.status)) retry();
        return;
      }
      setState({ status: "live" });
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let pending = "";
      let ended: StreamEndReason | undefined;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          const [blocks, rest] = parseEvents(pending + value);
          pending = rest;
          for (const block of blocks) {
            if (block.event === "item") {
              const parsed = logItem.safeParse(JSON.parse(block.data));
              if (parsed.success) {
                attempts.current = 0;
                dispatch({ type: "add", item: parsed.data, limit });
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
      if (RESUMABLE.has(reason)) retry();
    })();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, generation, limit, queryClient]);

  const stop = useCallback(() => {
    running.current = false;
    setState({ status: "stopped" });
    setRetryAt(null);
    setGeneration((n) => n + 1);
  }, []);
  const start = useCallback(() => {
    running.current = true;
    attempts.current = 0;
    setGeneration((n) => n + 1);
  }, []);
  const clear = useCallback(() => dispatch({ type: "clear" }), []);

  return {
    items: log.items,
    dropped: log.dropped,
    state,
    retryAt,
    start,
    stop,
    clear,
  };
}
