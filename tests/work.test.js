import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as work from "../work.js";

const { today, items } = JSON.parse(readFileSync(new URL("../data/work-items.json", import.meta.url)));

test("counts match the data", () => {
  const s = work.summarise(items, today);
  assert.deepEqual(
    [s.open, s.done, s.late, s.worst, s.today, s.stuck, s.blocked, s.withClient],
    [41, 9, 10, 4, 5, 12, 4, 8],
  );
});

test("every item lands in exactly one section", () => {
  const sections = work.groupSections(items, today);
  assert.deepEqual(Object.values(sections).map((s) => s.length), [10, 5, 7, 12, 7, 9]);
  assert.equal(new Set(Object.values(sections).flat().map((i) => i.id)).size, 50);
});

test("finished work is never late", () => {
  assert.equal(work.sectionOf({ status: "done", due: "2020-01-01" }, today), "done");
  assert.equal(work.isLate({ status: "done", due: "2020-01-01" }, today), false);
});

test("missing or broken dates do not count as late", () => {
  for (const due of [undefined, null, "", "soon", "2026-99-99"]) {
    assert.equal(work.daysUntil(due, today), null);
    assert.equal(work.sectionOf({ status: "todo", due }, today), "later");
  }
});

test("the 7 day window includes day 7 but not day 8", () => {
  assert.equal(work.sectionOf({ status: "todo", due: "2026-11-27" }, today), "week");
  assert.equal(work.sectionOf({ status: "todo", due: "2026-11-28" }, today), "later");
});

test("same day sorts by priority", () => {
  const { late } = work.groupSections(items, today);
  assert.deepEqual(late.slice(2, 5).map((i) => i.id), ["WRD-104", "WRD-101", "WRD-136"]);
});

test("filters combine, and focus covers stuck work that is also late", () => {
  const sunrise = work.filterItems(items, { client: "Sunrise Foods", owner: "MK" });
  assert.deepEqual(sunrise.map((i) => i.id), ["WRD-104", "WRD-105"]);
  assert.equal(work.filterItems(items, { q: "wrd-12 bloom" }).length, 9);
  assert.equal(work.focusItems(items, "stuck", today).length, 12);
});

test("the sidebar views cover every job type", () => {
  const known = Object.values(work.VIEWS).flatMap((v) => v.types);
  assert.deepEqual(items.filter((i) => !known.includes(i.type)), []);
});

test("overload is 5x with unique IDs", () => {
  const big = work.overload(items);
  assert.equal(big.length, 250);
  assert.equal(new Set(big.map((i) => i.id)).size, 250);
});

test("no items gives zeros, not errors", () => {
  assert.equal(work.summarise([], today).worst, 0);
  assert.deepEqual(work.loadByOwner([], today), []);
  assert.deepEqual(work.overload([]), []);
});
