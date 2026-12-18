import { chromium } from "playwright-core";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import worker from "../dist/worker.mjs";
const sqlite = new DatabaseSync(":memory:");
sqlite.exec(readFileSync("hosting/drizzle/0000_planner.sql", "utf8"));
const DB = {
  prepare(sql) {
    const stmt = sqlite.prepare(sql);
    return {
      bind(...params) {
        return {
          first: () => stmt.get(...params),
          all: () => ({ results: stmt.all(...params) }),
          run: () => ({ meta: stmt.run(...params) }),
        };
      },
    };
  },
  batch(queries) {
    return queries.map((q) => q.run());
  },
};
const server = createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const headers = new Headers(req.headers);
    headers.delete("oai-authenticated-user-id");
    if (headers.get("cookie") === "test=a") headers.set("x-test-user", "a");
    if (headers.get("x-test-user"))
      headers.set("oai-authenticated-user-id", headers.get("x-test-user"));
    const result = await worker.fetch(
      new Request(base + req.url, {
        headers,
        method: req.method,
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      }),
      { DB },
    );
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  } catch (e) {
    console.error(e.message);
    res.writeHead(500);
    res.end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  const api = base + "/lg/sync";
  assert.equal((await fetch(api)).status, 401);
  const post = async (
    rev,
    origin = base,
    data = { version: 1, start: "08:00", end: "17:00", items: [] },
  ) =>
    fetch(api, {
      method: "POST",
      headers: {
        "x-test-user": "a",
        origin,
        "content-type": "application/json",
        "x-lg-write": "1",
      },
      body: JSON.stringify({
        rev,
        data,
        account: (
          await (await fetch(api, { headers: { "x-test-user": "a" } })).json()
        ).account,
      }),
    });
  assert.equal((await post(0, "https://other.example")).status, 403);
  assert.equal((await post(0, base, {})).status, 400);
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = async (width) => {
    const p = await browser.newPage({
      viewport: { width, height: 850 },
      extraHTTPHeaders: { "x-test-user": "a" },
    });
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => console.error(e.message));
    await p.context().addCookies([{ name: "test", value: "a", url: base }]);
    await p.goto(base);
    await p.getByText("Load sample planner").waitFor();
    return p;
  };
  const desktop = await page(1250),
    phone = await page(375);
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).click();
  const fit = async (p) =>
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
  await fit(phone);
  await click(desktop, "Load sample planner");
  await desktop.getByText("Load sample planner").waitFor({ state: "hidden" });
  await desktop.locator(".syncbar").filter({ hasText: "Synced at" }).waitFor();
  assert.equal((await post(0)).status, 409);
  assert.equal(
    (await (await fetch(api, { headers: { "x-test-user": "b" } })).json()).data,
    null,
  );
  assert.equal(
    (await fetch(api + "?rev=1", { headers: { "x-test-user": "b" } })).status,
    404,
  );
  await click(phone, "Sync now");
  await phone.getByText("Load sample planner").waitFor({ state: "hidden" });
  await fit(phone);
  await click(phone, "Settings");
  await fit(phone);
  await phone.locator("input[name=start]").fill("08:00");
  await click(phone, "Save hours");
  await phone.getByText("Working hours saved.").waitFor();
  await phone.locator(".syncbar").filter({ hasText: "Synced at" }).waitFor();
  await click(desktop, "Sync now");
  await click(desktop, "Settings");
  await desktop.getByText(/Automatic backups · 1 available/).click();
  assert.equal(
    await desktop.locator("input[name=start]").inputValue(),
    "08:00",
  );
  desktop.once("dialog", (d) => d.accept());
  await click(desktop, "Restore");
  await desktop.getByText("Version restored.").waitFor();
  await desktop.locator(".syncbar").filter({ hasText: "Synced at" }).waitFor();
  await phone.reload();
  await click(phone, "Settings");
  assert.equal(await phone.locator("input[name=start]").inputValue(), "09:00");
  const synced = (p) =>
    p.locator(".syncbar").filter({ hasText: "Synced at" }).waitFor();
  const change = async (p, key, time) => {
    await p.locator("input[name=" + key + "]").fill(time);
    await click(p, "Save hours");
    await p.locator(".syncbar").filter({ hasText: "Sync pending" }).waitFor();
  };
  await phone.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await phone.context().setOffline(true);
  await change(phone, "start", "07:00");
  await phone.reload();
  await click(phone, "Settings");
  assert.equal(await phone.locator("input[name=start]").inputValue(), "07:00");
  await desktop.locator("input[name=end]").fill("18:00");
  await click(desktop, "Save hours");
  await desktop.getByText("Working hours saved.").waitFor();
  await synced(desktop);
  await phone.context().setOffline(false);
  await synced(phone);
  await desktop.reload();
  await click(desktop, "Settings");
  assert.equal(
    await desktop.locator("input[name=start]").inputValue(),
    "07:00",
  );
  assert.equal(await desktop.locator("input[name=end]").inputValue(), "18:00");
  await phone.context().setOffline(true);
  await change(phone, "start", "06:00");
  await desktop.locator("input[name=start]").fill("08:00");
  await click(desktop, "Save hours");
  await desktop.getByText("Working hours saved.").waitFor();
  await synced(desktop);
  await phone.context().setOffline(false);
  await phone.getByText("Keep this device").waitFor();
  phone.once("dialog", (d) => d.accept());
  await click(phone, "Keep this device");
  await synced(phone);
  assert.equal(
    JSON.parse(
      sqlite
        .prepare("SELECT body FROM revisions ORDER BY rev DESC LIMIT 1")
        .get().body,
    ).start,
    "06:00",
  );
  console.log(
    "PASS offline reload, queued changes, reconnect, merge and conflict resolution",
  );
  for (let i = 7; i < 36; i++) assert.equal((await post(i)).status, 200);
  assert.equal(
    sqlite.prepare("SELECT count(*) AS n FROM revisions").get().n,
    31,
  );
  console.log(
    "PASS Chrome desktop + phone sync, layout, restore, retention, isolation, CSRF and conflict checks",
  );
} finally {
  await browser?.close();
  server.close();
  sqlite.close();
}
