import type { LogItem } from "@bytecraft/shared";
import { expect, test } from "vitest";
import { addItem, parseEvents } from "./liveLog";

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
