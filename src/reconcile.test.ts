import { test, expect } from "vitest";
import { merge } from "./reconcile";
import { empty, fresh } from "./model";
test("separate changes survive a merge and acknowledged retries do not duplicate entries", () => {
  const a = fresh("Goal", "first"),
    b = fresh("Goal", "second");
  const local = { ...empty, items: [a] },
    remote = { ...empty, items: [b] };
  expect(merge(empty, local, remote)?.items).toEqual([b, a]);
  expect(merge(empty, local, local)).toEqual(local);
});
test("delete versus edit and invalid merged working hours require a choice", () => {
  const a = fresh("Goal", "first");
  expect(
    merge({ ...empty, items: [a] }, empty, {
      ...empty,
      items: [{ ...a, title: "edited" }],
    }),
  ).toBeUndefined();
  expect(
    merge(empty, { ...empty, start: "15:00" }, { ...empty, end: "13:00" }),
  ).toBeUndefined();
});
