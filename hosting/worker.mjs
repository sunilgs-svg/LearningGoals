import { schema } from "../src/schema.ts";
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
};
const json = (value, status = 200) => Response.json(value, { status, headers });
async function sync(req, db, url, owner) {
  const account = Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(owner)),
    ),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  const get = (sql, ...args) => db.prepare(sql).bind(owner, ...args);
  if (req.method === "GET") {
    if (url.searchParams.has("history"))
      return json(
        (
          await get(
            "SELECT rev,stamp FROM revisions WHERE owner=? ORDER BY rev DESC",
          ).all()
        ).results,
      );
    const rev = url.searchParams.get("rev");
    if (rev !== null) {
      const row = await get(
        "SELECT body FROM revisions WHERE owner=? AND rev=?",
        Number(rev),
      ).first();
      return row ? json(JSON.parse(row.body)) : json(null, 404);
    }
    const row = await get(
      "SELECT rev,body FROM revisions WHERE owner=? ORDER BY rev DESC LIMIT 1",
    ).first();
    if (String(row?.rev ?? 0) === url.searchParams.get("since"))
      return new Response(null, { status: 204, headers });
    return json({
      account,
      rev: row?.rev ?? 0,
      data: row ? JSON.parse(row.body) : null,
    });
  }
  if (req.method !== "POST") return json(null, 405);
  if (
    req.headers.get("origin") !== url.origin ||
    req.headers.get("x-lg-write") !== "1" ||
    req.headers.get("content-type") !== "application/json"
  )
    return json(null, 403);
  const limit = 1500000;
  if (Number(req.headers.get("content-length")) > limit) return json(null, 413);
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > limit) return json(null, 413);
  let input;
  try {
    input = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return json(null, 400);
  }
  if (input?.account !== account) return json(null, 403);
  const rev = input?.rev,
    clean = schema.safeParse(input?.data);
  if (!Number.isSafeInteger(rev) || rev < 0 || !clean.success)
    return json(null, 400);
  const [insert] = await db.batch([
    get(
      "INSERT INTO revisions(owner,rev,stamp,body) SELECT ?,?,?,? WHERE (SELECT COALESCE(MAX(rev),0) FROM revisions WHERE owner=?)=?",
      rev + 1,
      Date.now(),
      JSON.stringify(clean.data),
      owner,
      rev,
    ),
    get(
      "DELETE FROM revisions WHERE owner=? AND rev <= (SELECT MAX(rev)-31 FROM revisions WHERE owner=?)",
      owner,
    ),
  ]);
  return insert.meta.changes === 1 ? json({ rev: rev + 1 }) : json(null, 409);
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url),
      owner = req.headers.get("oai-authenticated-user-id");
    if (!owner)
      return url.pathname === "/"
        ? new Response(
            '<a target="_top" href="/signin-with-chatgpt?return_to=/">Sign in with ChatGPT</a>',
            { headers: { ...headers, "Content-Type": "text/html" } },
          )
        : json(null, 401);
    if (url.pathname === "/lg/sync") return sync(req, env.DB, url, owner);
    const asset = ASSETS[url.pathname === "/" ? "/index.html" : url.pathname];
    if (!Array.isArray(asset)) return json(null, 404);
    return new Response(
      Uint8Array.from(atob(asset[1]), (c) => c.charCodeAt(0)),
      { headers: { ...headers, "Content-Type": asset[0] } },
    );
  },
};
