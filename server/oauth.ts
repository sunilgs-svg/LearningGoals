import { randomBytes, createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { loadEnv } from "vite";
const random = () => randomBytes(32).toString("base64url");
type Token = { access: string; refresh: string; expires: number };
type Session = {
  state?: string;
  verifier?: string;
  created: number;
  token?: Token;
};
const sessions = new Map<string, Session>();
const base = "http://localhost:5173";
export function settings(provider: string) {
  const env = loadEnv("development", process.cwd(), ["GOOGLE_", "OUTLOOK_"]);
  const google = provider === "google",
    prefix = google ? "GOOGLE" : "OUTLOOK";
  return {
    google,
    client_id: env[prefix + "_CLIENT_ID"],
    client_secret: env[prefix + "_CLIENT_SECRET"],
    redirect_uri: base + "/lg/" + provider + "/callback",
    scope: google
      ? "https://www.googleapis.com/auth/calendar.events"
      : "offline_access https://graph.microsoft.com/Calendars.ReadWrite",
    auth: google
      ? "https://accounts.google.com/o/oauth2/v2/auth"
      : "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: google
      ? "https://oauth2.googleapis.com/token"
      : "https://login.microsoftonline.com/common/oauth2/v2.0/token",
  };
}
async function exchange(
  s: Session,
  c: ReturnType<typeof settings>,
  params: Record<string, string>,
) {
  const response = await fetch(c.token, {
    method: "POST",
    body: new URLSearchParams({
      client_id: c.client_id,
      client_secret: c.client_secret,
      ...params,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error();
  const r = await response.json();
  s.token = {
    access: r.access_token,
    refresh: r.refresh_token || s.token?.refresh,
    expires: Date.now() + r.expires_in * 1000,
  };
}
export async function authorize(
  req: IncomingMessage,
  res: ServerResponse,
  provider: string,
  action: string,
) {
  if (req.headers.host !== "localhost:5173") throw Error();
  const c = settings(provider),
    cookie = "lg_" + provider;
  const key =
    req.headers.cookie
      ?.split("; ")
      .find((k) => k.startsWith(cookie + "="))
      ?.split("=")[1] || "";
  const s = sessions.get(key);
  const ready = !!(c.client_id && c.client_secret);
  const json = (data: unknown) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  };
  if (action === "status") {
    json({ ready, connected: !!s?.token });
    return;
  }
  if (action === "disconnect") {
    sessions.delete(key);
    res.setHeader(
      "Set-Cookie",
      cookie +
        "=; Path=/lg/" +
        provider +
        "/; Max-Age=0; HttpOnly; SameSite=Lax",
    );
    json({});
    return;
  }
  if (!ready) throw Error();
  if (action === "start") {
    const id = random(),
      verifier = random(),
      state = random();
    sessions.set(id, { state, verifier, created: Date.now() });
    res.setHeader(
      "Set-Cookie",
      cookie +
        "=" +
        id +
        "; Path=/lg/" +
        provider +
        "/; HttpOnly; SameSite=Lax",
    );
    const p = new URLSearchParams({
      client_id: c.client_id,
      redirect_uri: c.redirect_uri,
      response_type: "code",
      scope: c.scope,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      prompt: "consent",
    });
    if (c.google) p.set("access_type", "offline");
    json({ url: c.auth + "?" + p });
    return;
  }
  if (!s) throw Error();
  if (action === "callback") {
    const p = new URL(req.url!, base).searchParams;
    if (
      !s.state ||
      s.state !== p.get("state") ||
      !p.get("code") ||
      Date.now() - s.created > 600000
    )
      throw Error();
    delete s.state;
    await exchange(s, c, {
      grant_type: "authorization_code",
      code: p.get("code")!,
      code_verifier: s.verifier!,
      redirect_uri: c.redirect_uri,
    });
    delete s.verifier;
    res.setHeader("Referrer-Policy", "no-referrer");
    res.writeHead(303, { Location: "/#settings" });
    res.end();
    return;
  }
  if (!s.token) throw Error();
  if (s.token.expires < Date.now() + 60000)
    await exchange(s, c, {
      grant_type: "refresh_token",
      refresh_token: s.token.refresh,
    });
  return s.token.access;
}
