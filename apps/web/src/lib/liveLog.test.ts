import type { LogItem } from "@bytecraft/shared";
import { expect, test } from "vitest";
import { addItem, buffer, parseEvents, retryDelay } from "./liveLog";

const item = (id: string): LogItem => ({
  id,
  time: null,
  description: "up",
  properties: {},
  body: {},
  truncated: false,
});

test("parses complete server-sent events and keeps a partial one", () => {
  const [blocks, rest] = parseEvents(
    ': open\n\nevent: item\ndata: {"a":1}\n\n: ping\r\n\r\nevent: end\ndata: {"reason":"expired"}\n\nevent: it',
  );
  expect(blocks).toEqual([
    { event: "item", data: '{"a":1}' },
    { event: "end", data: '{"reason":"expired"}' },
  ]);
  expect(rest).toBe("event: it");
});

test("keeps the newest items, without replayed duplicates, up to the limit", () => {
  let items: LogItem[] = [];
  for (const id of ["1", "2", "3", "2", "4"])
    items = addItem(items, item(id), 3);
  expect(items.map((entry) => entry.id)).toEqual(["4", "3", "2"]);
});

test("counts items pushed out of the bounded buffer", () => {
  let state = { items: [] as LogItem[], dropped: 0 };
  for (const id of ["1", "2", "3", "3", "4", "5"])
    state = buffer(state, { type: "add", item: item(id), limit: 3 });
  expect(state.items.map((entry) => entry.id)).toEqual(["5", "4", "3"]);
  expect(state.dropped).toBe(2);
  expect(buffer(state, { type: "clear" })).toEqual({ items: [], dropped: 0 });
});

test("reconnect delays grow with jitter and stop at 30 seconds", () => {
  expect(retryDelay(0, () => 0)).toBe(500);
  expect(retryDelay(0, () => 1)).toBe(1000);
  expect(retryDelay(3, () => 1)).toBe(8000);
  expect(retryDelay(10, () => 1)).toBe(30_000);
  expect(retryDelay(10, () => 0)).toBe(15_000);
});
