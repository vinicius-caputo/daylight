import { test } from "node:test";
import assert from "node:assert/strict";
import { localDate, nextDate, taskGroups, isTask } from "../src/tasks.ts";
import type { Task } from "../src/types.ts";

const task = (id: string, due: string, completed = false): Task => ({
  id,
  title: id,
  due,
  completed,
  createdAt: Number(id) || 1,
});

test("tomorrow crosses month and year boundaries in local time", () => {
  assert.equal(nextDate(new Date(2026, 11, 31, 23, 59)), "2027-01-01");
  assert.equal(nextDate(new Date(2028, 1, 28, 10)), "2028-02-29");
  assert.equal(localDate(new Date(2026, 0, 2, 0, 1)), "2026-01-02");
});

test("unfinished tasks remain overdue and tomorrow rolls into today without rewriting dates", () => {
  const tasks = [
    task("1", "2026-11-15"),
    task("2", "2026-11-16"),
    task("3", "2026-11-17"),
    task("4", "2026-11-15", true),
    task("5", "2026-11-20"),
  ];
  const first = taskGroups(tasks, "2026-11-16", "2026-11-17");
  assert.deepEqual(
    first.overdue.map((t) => t.id),
    ["1"],
  );
  assert.deepEqual(
    first.today.map((t) => t.id),
    ["2"],
  );
  assert.deepEqual(
    first.tomorrow.map((t) => t.id),
    ["3"],
  );
  assert.deepEqual(
    first.upcoming.map((t) => t.id),
    ["5"],
  );
  const next = taskGroups(tasks, "2026-11-17", "2026-11-18");
  assert.deepEqual(
    next.today.map((t) => t.id),
    ["3"],
  );
  assert.deepEqual(
    next.overdue.map((t) => t.id),
    ["1", "2"],
  );
  assert.equal(tasks[2].due, "2026-11-17");
});

test("completed tasks sort after incomplete tasks and stay in the archive", () => {
  const tasks = [task("1", "2026-11-16", true), task("2", "2026-11-16")];
  const groups = taskGroups(tasks, "2026-11-16", "2026-11-17");
  assert.deepEqual(
    groups.today.map((t) => t.id),
    ["2", "1"],
  );
  assert.deepEqual(
    groups.completed.map((t) => t.id),
    ["1"],
  );
});

test("invalid persisted data is rejected rather than silently replaced", () => {
  assert.equal(isTask(task("1", "2026-11-16")), true);
  assert.equal(isTask({ ...task("1", "2026-11-16"), title: "" }), false);
  assert.equal(isTask({ ...task("1", "2026-11-16"), completed: "yes" }), false);
  assert.equal(isTask({ ...task("1", "2026-11-16"), due: "tomorrow" }), false);
  assert.equal(isTask(null), false);
  assert.equal(isTask(task("1", "2026-02-30")), false);
});
