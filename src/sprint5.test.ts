import { expect, test, vi } from "vitest";
import { extract } from "../server/extract";
import { providerSync, eventBody } from "../server/provider";
import { reconcile } from "./Cloud";
import { empty, fresh } from "./model";
import { schedule } from "./schedule";
const now = new Date("2026-12-17T08:00:00");
const task = { ...fresh("Task", "Study"), due: "2026-12-17" };
const data = { ...empty, items: [task] };
const at = (hour: number) => new Date(2026, 11, 17, hour).toISOString();
const remote = {
  id: task.id,
  title: "New session",
  start: at(11),
  end: at(12),
  version: "new",
};
test("public syllabus respects links, minute estimates and deduplication", () => {
  const c = extract(
    '<h1>Art</h1><h2>Syllabus</h2><ol><li><a href="/line">Line 25 min</a></li><li>Color</li><li>Color</li></ol>',
    "https://example.org/course",
  );
  expect(c.modules[0].lessons).toHaveLength(2);
  expect(c.modules[0].lessons[0]).toMatchObject({
    url: "https://example.org/line",
    minutes: 25,
  });
});
test("structured modules and invalid pages", () => {
  const html =
    '<script type="application/ld+json">' +
    JSON.stringify({
      "@type": "Course",
      name: "Biology",
      hasPart: [
        { name: "Unit A", hasPart: [{ name: "Cells" }, { name: "Tissues" }] },
      ],
    }) +
    "</script>";
  expect(extract(html, "https://example.com/").modules[0].title).toBe("Unit A");
  expect(() => extract("<nav>Login</nav>", "https://example.com")).toThrow();
});
test("external edits pin times and titles while unrelated meetings only block time", () => {
  const result = reconcile(
    data,
    [remote, { ...remote, id: undefined, start: at(9), end: at(10) }],
    { [task.id]: "old" },
    [],
    now,
  );
  expect(result.items[0]).toMatchObject({
    title: remote.title,
    fixed: 660,
    minutes: 60,
  });
  expect(result.updates).toHaveLength(0);
  expect(result.blocks).toEqual([{ date: task.due, from: 540, to: 600 }]);
  expect(
    schedule({ ...data, items: result.items }, now).slots.get(task.id)?.from,
  ).toBe(660);
});
test("local changes flow out, remote deletion suppresses recreation", () => {
  expect(
    reconcile(data, [remote], { [task.id]: "new" }, [], now).updates[0].title,
  ).toBe("Study");
  expect(
    reconcile(data, [], { [task.id]: "new" }, [], now).updates,
  ).toHaveLength(0);
  expect(
    reconcile({ ...data, items: [] }, [remote], { [task.id]: "new" }, [], now)
      .remove,
  ).toEqual([task.id]);
});
for (const google of [true, false]) {
  test(
    (google ? "Google" : "Outlook") +
      " creates, patches and deletes linked events only",
    async () => {
      const i = { id: task.id, title: "Study", start: at(9), end: at(10) };
      const event = {
        ...eventBody(google, i),
        id: "remote",
        etag: "v1",
        "@odata.etag": "v1",
      };
      const calls: string[] = [];
      let exists = false;
      const request = vi.fn(async (_url: any, init: any) => {
        calls.push(init.method);
        if (init.method === "GET") {
          const rows = exists ? [event] : [];
          return Response.json(google ? { items: rows } : { value: rows });
        }
        if (init.method === "DELETE")
          return new Response(null, { status: 204 });
        return Response.json(event);
      });
      async function apply(
        updates: unknown[],
        remove: string[],
        versions: Record<string, string>,
      ) {
        return providerSync(
          google,
          "fake",
          JSON.stringify({ updates, remove, versions }),
          request,
        );
      }
      expect((await apply([i], [], {})).changed[0].version).toBe("v1");
      exists = true;
      await apply([i], [], { [task.id]: "v1" });
      await apply([], [task.id], { [task.id]: "stale" });
      await apply([], [task.id], { [task.id]: "v1" });
      expect(calls).toEqual([
        "GET",
        "POST",
        "GET",
        "PATCH",
        "GET",
        "GET",
        "DELETE",
      ]);
    },
  );
}
