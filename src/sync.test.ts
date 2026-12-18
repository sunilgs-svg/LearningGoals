// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { table, empty } from "./model";
import { saveLocal } from "./Sync";
test("local saves retain prior versions and preserve the current record", async () => {
  await table.clear();
  for (let i = 0; i <= 32; i++)
    await saveLocal({ ...empty, start: "08:" + String(i).padStart(2, "0") });
  expect(await table.count()).toBe(31);
  expect((await table.get("state"))?.start).toBe("08:32");
  expect((await table.toArray()).some((row) => row.start === "08:31")).toBe(
    true,
  );
});
