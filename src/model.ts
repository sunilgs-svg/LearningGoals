import Dexie from "dexie";
export * from "./schema";
import type { Data, Item } from "./schema";
export const db = new Dexie("LearningGoals");
db.version(1).stores({ planner: "" });
export const table = db.table<Data, string>("planner");
export function day(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function scheduled(i: Item, d: string) {
  return i.days.includes(new Date(d + "T12:00").getDay());
}
export function streak(i: Item, today: string) {
  const stamps = new Set(i.history);
  let n = 0,
    d = new Date(today + "T12:00");
  while (Number.isFinite(+d) && i.days.length) {
    const key = day(d);
    if (scheduled(i, key)) {
      if (stamps.has(key)) n++;
      else if (key !== today) break;
    }
    d.setDate(d.getDate() - 1);
  }
  return n;
}
export function toggle(i: Item, d: string): Item {
  return i.kind === "Habit"
    ? {
        ...i,
        history: i.history.includes(d)
          ? i.history.filter((x) => x !== d)
          : [...i.history, d],
      }
    : { ...i, done: !i.done, completedOn: i.done ? undefined : d };
}
export function agenda(items: Item[], d: string) {
  const paused = new Set(
    items.filter((i) => i.paused && i.kind === "Goal").map((i) => i.id),
  );
  return items
    .filter(
      (i) =>
        !paused.has(i.parent) &&
        (i.kind === "Task"
          ? i.done
            ? i.completedOn === d
            : !i.due || i.due <= d
          : i.kind === "Habit" && scheduled(i, d)),
    )
    .sort(
      (a, b) =>
        Number(a.done) - Number(b.done) ||
        (a.due || "9999").localeCompare(b.due || "9999") ||
        ["High", "Medium", "Low"].indexOf(a.priority) -
          ["High", "Medium", "Low"].indexOf(b.priority),
    );
}
export function remove(items: Item[], id: string) {
  return items
    .filter((i) => i.id !== id)
    .map((i) => (i.parent === id ? { ...i, parent: "" } : i));
}
export function minutes(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function fresh(kind: Item["kind"], title = "", parent = ""): Item {
  return {
    id: crypto.randomUUID(),
    title,
    kind,
    parent,
    due: kind === "Task" ? day() : "",
    priority: "Medium",
    minutes: 30,
    paused: false,
    done: false,
    days: [0, 1, 2, 3, 4, 5, 6],
    history: [],
  };
}
