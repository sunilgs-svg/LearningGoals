import { generate, models } from "./server/ai";
import { authorize } from "./server/oauth";
import { providerSync } from "./server/provider";
import { enqueue } from "./server/queue";
import { extract } from "./server/extract";
import { defineConfig, type Plugin } from "vite";
import { XMLParser } from "fast-xml-parser";
import { lookup } from "node:dns/promises";
import { get } from "node:https";
import ip from "ipaddr.js";
import type { IncomingMessage, ServerResponse } from "node:http";
const published = new Map<string, { ics: string; at: number }>();
async function readPublic(raw: string, redirects = 0): Promise<string> {
  const url = new URL(raw);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !url.hostname.includes(".") ||
    url.hostname.includes(":")
  )
    throw Error();
  const { address } = await lookup(url.hostname, { family: 4 });
  if (ip.parse(address).range() !== "unicast") throw Error();
  return new Promise<string>((resolve, reject) => {
    const req = get(
      url,
      {
        agent: false,
        lookup: (_h, _o, cb) => cb(null, address, 4),
        family: 4,
        headers: { "User-Agent": "LearningGoals/1.0" },
        signal: AbortSignal.timeout(12000),
      },
      (res) => {
        if (
          redirects > 0 &&
          res.headers.location &&
          [301, 302, 303, 307, 308].includes(res.statusCode || 0)
        ) {
          res.resume();
          try {
            resolve(
              readPublic(
                new URL(res.headers.location, url).href,
                redirects - 1,
              ),
            );
          } catch {
            reject(Error());
          }
          return;
        }
        if (res.statusCode !== 200) {
          res.destroy();
          reject(Error());
          return;
        }
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (s) => {
          text += s;
          if (text.length > 5000000) res.destroy(Error());
        });
        res.on("error", reject);
        res.on("end", () => resolve(text));
      },
    );
    req.on("error", reject);
  });
}
async function api(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
) {
  if (!req.url?.startsWith("/lg/")) return next();
  res.setHeader("Cache-Control", "no-store");
  res.removeHeader("Access-Control-Allow-Origin");
  const fail = () => {
    res.statusCode = 400;
    res.end("Request unavailable");
  };
  try {
    const host = req.headers.host || "";
    if (!/^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host)) return fail();
    for (const [k, v] of published)
      if (Date.now() - v.at > 86400000) published.delete(k);
    const route =
      /^\/lg\/(google|outlook)\/(status|start|disconnect|callback|sync)(?:\?|$)/.exec(
        req.url,
      );
    if (route?.[2] === "callback" && req.method === "GET") {
      await authorize(req, res, route[1], "callback");
      return;
    }
    if (req.method === "GET") {
      const entry = published.get(req.url);
      if (!entry) return fail();
      res.setHeader("Content-Type", "text/calendar; charset=utf-8");
      res.end(entry.ics);
      return;
    }
    if (
      req.method !== "POST" ||
      req.headers.origin !== "http://" + host ||
      req.headers["x-learninggoals"] !== "1"
    )
      return fail();
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 3000000) throw Error();
    }
    if (req.url === "/lg/models" || req.url === "/lg/ai") {
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify(
          req.url === "/lg/models" ? await models() : await generate(body),
        ),
      );
      return;
    }
    if (route) {
      if (route[2] === "callback") throw Error();
      const token = await authorize(req, res, route[1], route[2]);
      if (token) {
        res.setHeader("Content-Type", "application/json");
        res.end(
          JSON.stringify(
            await providerSync(route[1] === "google", token, body),
          ),
        );
      }
      return;
    }
    if (req.url === "/lg/jobs") {
      res.end(enqueue(body));
      return;
    }
    if (req.url === "/lg/extract") {
      if (body.length > 2048) throw Error();
      const course = extract(await readPublic(body, 3), body);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(course));
      return;
    }
    if (req.url === "/lg/search") {
      const q = body.trim();
      if (!q || q.length > 140) throw Error();
      const query = encodeURIComponent(q + " free online course");
      const web = readPublic(
        "https://www.bing.com/search?format=rss&q=" + query,
      ).then((xml) => {
        const rows = new XMLParser({
          ignoreAttributes: true,
          processEntities: false,
        }).parse(xml).rss.channel.item;
        return [rows].flat().map((x) => ({
          title: String(x.title).replace(/&amp;/g, "&"),
          url: String(x.link).replace(/&amp;/g, "&"),
          source: "Bing",
        }));
      });
      const git = readPublic(
        "https://api.github.com/search/repositories?per_page=4&q=" +
          encodeURIComponent(q + " course"),
      ).then((t) =>
        JSON.parse(t).items.map(
          (x: { full_name: string; html_url: string }) => ({
            title: x.full_name,
            url: x.html_url,
            source: "GitHub",
          }),
        ),
      );
      const results = (await Promise.allSettled([web, git]))
        .flatMap((x) => (x.status === "fulfilled" ? x.value : []))
        .filter(
          (x) => /^https:\/\//i.test(x.url) && x.title && x.url.length <= 2048,
        );
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(results));
      return;
    }
    if (req.url === "/lg/calendar") {
      const ics = await readPublic(body);
      if (!ics.trimStart().startsWith("BEGIN:VCALENDAR")) throw Error();
      res.setHeader("Content-Type", "text/plain");
      res.end(ics);
      return;
    }
    if (/^\/lg\/[a-f0-9-]{36}\.ics$/.test(req.url)) {
      if (!body) published.delete(req.url);
      else if (body.startsWith("BEGIN:VCALENDAR"))
        published.set(req.url, { ics: body, at: Date.now() });
      else throw Error();
      res.end("ok");
      return;
    }
    fail();
  } catch {
    fail();
  }
}
const plugin: Plugin = {
  name: "learning-goals",
  configureServer(s) {
    s.middlewares.use(api);
  },
  configurePreviewServer(s) {
    s.middlewares.use(api);
  },
};
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks: { calendar: ["ical.js"], storage: ["dexie", "zod"] },
      },
    },
  },
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        "**/.git/**",
        "**/.lg-private/**",
        "*.{crt,pem}",
      ],
    },
    watch: { ignored: ["**/.lg-private/**"] },
  },
  plugins: [plugin],
});
