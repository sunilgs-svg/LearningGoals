import { expect, test } from "vitest";
import { example, plan, parseCourse } from "./course";
import { empty, schema, toggle } from "./model";
test("fenced response schedules linked lessons around weekends and retains resources", () => {
  const c = parseCourse("```json\n" + JSON.stringify(example) + "\n```");
  const [goal, ...tasks] = plan(c, "2026-12-18", [1, 2, 3, 4, 5]);
  expect(tasks.map((t) => t.due)).toEqual([
    "2026-12-18",
    "2026-12-21",
    "2026-12-22",
  ]);
  expect(tasks.every((t) => t.parent === goal.id)).toBe(true);
  expect(goal.due).toBe("2026-12-22");
  const done = toggle(tasks[0], tasks[0].due);
  expect(
    schema.parse({ ...empty, items: [goal, done] }).items[1].url,
  ).toContain("mozilla.org");
});
test("rejects invalid lessons, unsafe links and empty schedules", () => {
  for (const raw of [
    "{}",
    "bad",
    JSON.stringify(example).replace("https:", "javascript:"),
    JSON.stringify(example).replace("25", "-1"),
  ])
    expect(() => parseCourse(raw)).toThrow();
  expect(() => plan(example, "2026-12-17", [])).toThrow();
});
