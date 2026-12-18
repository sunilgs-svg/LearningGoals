import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test, vi } from "vitest";
test("worker returns cached shell offline and excludes API responses", async () => {
  const handlers: Record<string, Function> = {};
  const fake = { addAll: vi.fn(), match: vi.fn(async () => "<app>") };
  runInNewContext(readFileSync("server/worker.js", "utf8"), {
    URL,
    version: "lg-shell-test",
    files: ["/index.html"],
    self: {
      location: { origin: "https://app.test" },
      addEventListener: (name: string, fn: Function) => (handlers[name] = fn),
      skipWaiting: vi.fn(),
    },
    caches: { open: async () => fake },
    fetch: async () => {
      throw Error("offline");
    },
  });
  let pending: Promise<unknown> | undefined;
  handlers.install({ waitUntil: (p: Promise<unknown>) => (pending = p) });
  await pending;
  expect(fake.addAll).toHaveBeenCalledWith(["/index.html"]);
  const respondWith = vi.fn();
  for (const path of ["/", "/lg/google/callback?code=private", "/lg/jobs"])
    handlers.fetch({
      request: {
        method: "GET",
        url: "https://app.test" + path,
        mode: "navigate",
      },
      respondWith,
    });
  expect(respondWith).toHaveBeenCalledTimes(1);
  expect(await respondWith.mock.calls[0][0]).toBe("<app>");
});
