// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { test, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import App from "./App";
import {
  schema,
  empty,
  agenda,
  remove,
  streak,
  toggle,
  type Item,
  table,
} from "./model";
const memory = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, v: string) => memory.set(key, v),
  removeItem: (key: string) => memory.delete(key),
});
const task: Item = {
  id: crypto.randomUUID(),
  title: "Practice",
  kind: "Task",
  parent: "",
  due: "2026-12-14",
  priority: "High",
  paused: false,
  minutes: 20,
  done: false,
  days: [1, 3, 5],
  history: [],
};
test("streak skips weekends and allows an unfinished current day", () => {
  const h: Item = {
    ...task,
    kind: "Habit",
    history: ["2026-12-09", "2026-12-11"],
  };
  expect(streak(h, "2026-12-14")).toBe(2);
  expect(streak(h, "2026-12-15")).toBe(0);
  expect(streak(toggle(h, "2026-12-14"), "2026-12-14")).toBe(3);
});
test("pause hides linked work and deleting a goal releases it", () => {
  const goal: Item = {
    ...task,
    kind: "Goal",
    paused: true,
    id: crypto.randomUUID(),
  };
  const items = [goal, { ...task, parent: goal.id }];
  expect(agenda(items, "2026-12-15")).toHaveLength(0);
  expect(agenda(remove(items, goal.id), "2026-12-15")).toEqual([task]);
  expect(agenda([task], "2026-12-13")).toHaveLength(0);
});
test("backup roundtrip and malformed imports", () => {
  const data = { ...empty, items: [task] };
  expect(schema.parse(JSON.parse(JSON.stringify(data)))).toEqual(data);
  for (const bad of [
    { version: 2 },
    { end: "08:00" },
    { items: [task, task] },
    { items: [{ ...task, parent: crypto.randomUUID() }] },
    { items: [{ ...task, due: "2026-02-30" }] },
  ])
    expect(schema.safeParse({ ...data, ...bad }).success).toBe(false);
});
test("create and complete a task and reload from IndexedDB", async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  const view = render(<App />);
  fireEvent.click(await screen.findByText("Add task"));
  fireEvent.change(screen.getByLabelText("Title"), {
    target: { value: "Learn React" },
  });
  fireEvent.click(screen.getByText("Save task"));
  fireEvent.click(await screen.findByLabelText("Complete Learn React"));
  await waitFor(async () =>
    expect((await table.get("state"))?.items[0].done).toBe(true),
  );
  view.unmount();
  render(<App />);
  expect(
    (await screen.findByLabelText("Complete Learn React")).getAttribute(
      "aria-pressed",
    ),
  ).toBe("true");
});
test("finished tasks leave Today at midnight", () => {
  const finished = toggle(task, "2026-12-14");
  expect(agenda([finished], "2026-12-14")).toHaveLength(1);
  expect(agenda([finished], "2026-12-15")).toHaveLength(0);
});
test("import adds scheduled tasks alongside existing data and blocks repeat imports", async () => {
  const { cleanup } = await import("@testing-library/react");
  cleanup();
  await table.put({ ...empty, items: [task] }, "state");
  render(<App />);
  fireEvent.click(await screen.findByText("Courses"));
  fireEvent.click(screen.getByText("Use example"));
  fireEvent.click(screen.getByText("Import 3 lessons"));
  await screen.findByText("Course imported. Find its lessons in Tasks.");
  const saved = await table.get("state");
  expect(saved?.items).toHaveLength(5);
  expect(saved?.items[0]).toEqual(task);
  fireEvent.click(screen.getByText("Courses"));
  fireEvent.click(screen.getByText("Use example"));
  expect(screen.getByText("Import 3 lessons").hasAttribute("disabled")).toBe(
    true,
  );
  cleanup();
});
test("reminder appears only once for each scheduled item and day", async () => {
  const { Integrations } = await import("./Integration");
  memory.set("lg.lead", "10");
  const source = {
    blocks: [],
    url: "",
    status: "",
    loading: false,
    sync: async () => {},
    disconnect: () => {},
  };
  const props = {
    source,
    items: [task],
    slots: new Map([
      [task.id, { date: "2026-12-17", from: 540, to: 570, late: false }],
    ]),
    now: new Date("2026-12-17T08:50:00"),
    show: false,
  };
  const view = render(<Integrations {...props} />);
  expect(screen.getByRole("status").textContent).toContain(task.title);
  fireEvent.click(screen.getByText("Dismiss"));
  view.rerender(
    <Integrations {...props} now={new Date("2026-12-17T08:51:00")} />,
  );
  expect(screen.queryByRole("status")).toBeNull();
  view.unmount();
});
