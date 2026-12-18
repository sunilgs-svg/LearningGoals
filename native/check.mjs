import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import assert from "node:assert/strict";
const server = createServer((req, res) => {
  try {
    const name = new URL(req.url, "http://localhost").pathname;
    res.setHeader(
      "Content-Type",
      { ".js": "text/javascript", ".css": "text/css", ".png": "image/png" }[
        extname(name)
      ] || "text/html",
    );
    res.end(
      readFileSync("mobile-dist" + (name === "/" ? "/index.html" : name)),
    );
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({ channel: "chrome" });
try {
  let state = { rev: 0, account: "test", data: null };
  for (const width of [820, 360]) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    await p.exposeFunction("mockSync", (args) => {
      if (args.op !== "sync") throw Error("unexpected operation");
      if (args.body) {
        const next = JSON.parse(args.body);
        assert.equal(next.rev, state.rev);
        state = { ...state, rev: state.rev + 1, data: next.data };
      }
      return { status: 200, text: JSON.stringify(state) };
    });
    await p.addInitScript(() => {
      window.webkit = {
        messageHandlers: { plannerSync: { postMessage: window.mockSync } },
      };
    });
    await p.goto("http://127.0.0.1:" + server.address().port);
    await p.getByRole("heading", { name: "Today" }).waitFor({ timeout: 6000 });
    if (width === 820) {
      await p.context().setOffline(true);
      await p.getByText("Load sample planner").click();
      await p.getByText(/Sync pending/).waitFor({ timeout: 5000 });
      await p.context().setOffline(false);
      await p
        .locator(".syncbar")
        .filter({ hasText: "Synced at" })
        .waitFor({ timeout: 6000 });
      assert(state.data.items.length > 0);
    } else assert.equal(await p.getByText("Load sample planner").count(), 0);
    await p.close();
  }
  console.log("PASS simulated native bridge, offline replay and second device");
  for (const width of [360, 820]) {
    const p = await browser.newPage({ viewport: { width, height: 840 } });
    await p.goto("http://127.0.0.1:" + server.address().port);
    await p.getByText("Sign in with ChatGPT").waitFor({ timeout: 5000 });
    await p.getByText("Use device planner").click();
    await p.getByText("Load sample planner").click({ timeout: 5000 });
    await p
      .getByText("Load sample planner")
      .waitFor({ state: "hidden", timeout: 5000 });
    await p.reload();
    await p.getByRole("heading", { name: "Today" }).waitFor({ timeout: 5000 });
    assert.equal(await p.getByText("Load sample planner").count(), 0);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log("PASS native assets, device restore and layout at " + width);
    await p.close();
  }
} finally {
  await browser.close();
  server.close();
}
