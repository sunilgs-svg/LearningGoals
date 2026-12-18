import { expect, test } from "vitest";
import { fit, schedule } from "./schedule";
import { fresh, empty } from "./model";
import { example, parseCourse, plan } from "./course";
import { catalog } from "./Discover";
const today = "2026-12-17",
  now = new Date(today + "T09:00:00"),
  days = [1, 2, 3, 4, 5];
const task = { ...fresh("Task", "Essay"), due: today, minutes: 35 };
const habit = { ...fresh("Habit", "Read"), minutes: 10 };
const data = { ...empty, end: "10:00", items: [task, habit] };
const lessons = () => plan(example, today, days);
test("reserves habits and work, skips weekend and blocks impossible target", () => {
  const result = fit(lessons(), data, today, days, "2026-12-21", now);
  expect(result.missed).toBe(true);
  expect(result.finish).toBe("2026-12-22");
  expect(result.skipped).toBe(0);
  expect(result.entries.slice(1, 3).map((i) => i.minutes)).toEqual([15, 10]);
  const feasible = fit(lessons(), data, today, days, result.finish, now);
  expect(feasible.missed).toBe(false);
  const saved = schedule(
    { ...data, items: [...data.items, ...feasible.entries] },
    now,
  );
  for (const [id, slot] of feasible.reserved)
    expect(saved.slots.get(id)).toEqual(slot);
});
test("late start excludes elapsed time, leaves completed work out", () => {
  const result = fit(
    lessons(),
    { ...data, items: [{ ...task, done: true }] },
    today,
    days,
    "",
    new Date(today + "T09:35:00"),
  );
  expect(result.reserved.get(result.entries[1].id)?.from).toBe(575);
});
test("a parent deadline moves work earlier and paused goals release capacity", () => {
  const goal = { ...fresh("Goal", "Read"), due: today };
  const linked = { ...task, parent: goal.id, due: "2026-12-23" };
  expect(
    schedule({ ...data, items: [goal, linked] }, now).slots.get(task.id)?.date,
  ).toBe(today);
  expect(
    schedule({ ...data, items: [{ ...goal, paused: true }, linked] }, now).slots
      .size,
  ).toBe(0);
});
test("backfills crowded deadlines and gives higher priority the first slot", () => {
  const a = { ...task, due: "2026-12-18" },
    b = { ...a, id: crypto.randomUUID(), priority: "High" as const };
  const cal = schedule({ ...data, items: [a, b] }, now);
  expect(cal.slots.get(a.id)?.date).toBe(today);
  expect(cal.slots.get(b.id)?.date).toBe(a.due);
});
test("impossible blocks are reported and overdue work marked late", () => {
  expect(() =>
    fit(lessons(), { ...data, end: "09:10" }, today, days, "", now),
  ).toThrow(/available block/);
  expect(
    schedule(data, new Date(today + "T17:00:00")).slots.get(task.id)?.late,
  ).toBe(true);
});
test("all catalog courses pass import validation", () => {
  for (const entry of catalog)
    expect(parseCourse(JSON.stringify(entry.course))).toEqual(entry.course);
});
test("new lessons cannot displace work backfilled from a crowded deadline", () => {
  const tomorrow = "2026-12-18";
  const work = {
    ...data,
    items: [
      { ...task, due: tomorrow, minutes: 50 },
      { ...task, due: tomorrow, id: crypto.randomUUID(), minutes: 25 },
    ],
  };
  const result = fit(lessons(), work, today, days, "", now);
  const existing = schedule(work, now),
    after = schedule(
      { ...work, items: [...work.items, ...result.entries] },
      now,
    );
  for (const [id, slot] of existing.slots)
    expect(after.slots.get(id)).toEqual(slot);
  for (const [id, slot] of result.reserved)
    expect(after.slots.get(id)).toEqual(slot);
});
