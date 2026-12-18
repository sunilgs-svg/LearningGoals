// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { test, expect, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
} from "@testing-library/react";
import { starter, stats } from "./personal";
import { empty, schema, fresh, type Profile } from "./model";
import { dates, moveTask } from "./Planner";
import { schedule } from "./schedule";
import Focus, { initialTimer, remaining } from "./Focus";
import Welcome from "./Welcome";
const date = "2026-12-17",
  now = new Date(date + "T08:00:00");
const profile: Profile = {
  name: "Sam",
  ambition: "Study art",
  days: [1, 3, 5],
  method: "Reading",
  target: "2027-02-03",
  duration: 25,
};
const task = { ...fresh("Task", "Essay"), due: date };
const data = { ...empty, items: [task] };
test("earlier backups work and personalised plan respects blocks, preferences and deadline", () => {
  expect(schema.parse(data)).toEqual(data);
  const r = starter(
    { ...data, blocks: [{ date: "2026-12-18", from: 540, to: 1020 }] },
    profile,
    "",
    now,
  );
  expect(r.entries[1].due).toBe("2026-12-21");
  expect(r.entries[1].title).toContain("text");
  expect(r.entries.slice(1).every((t) => t.minutes === 25)).toBe(true);
  expect(schema.parse({ ...data, items: r.items, profile }).profile).toEqual(
    profile,
  );
  expect(() => starter(data, { ...profile, target: date }, "", now)).toThrow(
    /Extend/,
  );
});
test("calendar ranges span year boundaries and cover leap day", () => {
  expect(dates("2027-01-01", "Week")[0]).toBe("2026-12-28");
  expect(dates("2028-02-10", "Month")).toContain("2028-02-29");
  expect(dates(date, "Day")).toEqual([date]);
});
test("manual moves preserve original deadlines and prevent overlaps", () => {
  const planner = { ...data, blocks: [{ date, from: 540, to: 600 }] };
  expect(() => moveTask(planner, task.id, date, "09:10", now)).toThrow(/free/);
  const moved = moveTask(planner, task.id, "2026-12-18", "10:15", now);
  expect(moved.due).toBe(date);
  expect(
    schedule({ ...planner, items: [moved] }, now).slots.get(task.id),
  ).toEqual({ date: "2026-12-18", from: 615, to: 645, late: true });
});
test("missed lessons redistribute sequentially around full days and paused work", () => {
  const g = fresh("Goal", "Course");
  const l = {
    ...task,
    parent: g.id,
    module: "First",
    due: "2026-12-14",
    days: [1, 2, 3, 4, 5],
  };
  const next = { ...l, id: crypto.randomUUID(), due: "2026-12-15" };
  const cal = schedule(
    { ...empty, items: [g, l, next], blocks: [{ date, from: 540, to: 1020 }] },
    now,
  );
  expect(cal.slots.get(l.id)?.date).toBe("2026-12-18");
  expect(cal.slots.get(next.id)?.date).toBe("2026-12-21");
  expect(cal.slots.get(l.id)?.late).toBe(true);
  expect(
    schedule({ ...empty, items: [{ ...g, paused: true }, l] }, now).slots.size,
  ).toBe(0);
});
test("analytics combine logged time, tasks and habits without double counting active days", () => {
  const r = stats(
    {
      ...empty,
      items: [
        { ...task, done: true, completedOn: date },
        { ...fresh("Habit"), history: [date, "2026-12-16"] },
      ],
      sessions: [
        {
          id: crypto.randomUUID(),
          date,
          title: "Study",
          seconds: 1500,
          hour: 10,
        },
      ],
    },
    date,
    7,
  );
  expect([r.active, r.tasks, r.seconds, r.peak]).toEqual([2, 1, 1500, 10]);
});
test("focus timer survives remount, records exactly once and prompts a break", async () => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  });
  vi.useFakeTimers();
  vi.setSystemTime(now);
  try {
    const record = vi.fn().mockResolvedValue(true);
    const ui = (
      <Focus
        data={{ ...data, profile }}
        visible
        go={() => {}}
        record={record}
      />
    );
    const view = render(ui);
    fireEvent.click(screen.getByText("Start focus"));
    view.unmount();
    vi.advanceTimersByTime(60000);
    render(ui);
    expect(screen.getByText("24:00")).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(24 * 60000);
    });
    expect(record).toHaveBeenCalledTimes(1);
    expect(record.mock.calls[0][0].seconds).toBe(1500);
    expect(screen.getByText("Start break")).toBeTruthy();
    expect(remaining(initialTimer(15), 1000)).toBe(900);
  } finally {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
test("onboarding preview writes nothing before confirmation", () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  const save = vi.fn();
  render(<Welcome data={empty} close={() => {}} finish={save} />);
  fireEvent.change(screen.getByLabelText("Learning goal"), {
    target: { value: "Drawing" },
  });
  fireEvent.click(screen.getByText("Continue"));
  fireEvent.click(screen.getByText("Preview plan"));
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Save plan"));
  expect(save.mock.calls[0][0].items).toHaveLength(6);
  cleanup();
});
