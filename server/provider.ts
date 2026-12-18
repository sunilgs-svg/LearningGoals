import { z } from "zod";
const prefix = "LearningGoals:";
const change = z.object({
  id: z.uuid(),
  title: z.string().max(100),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
});
const input = z.object({
  updates: z.array(change).max(3000),
  remove: z.array(z.uuid()),
  versions: z.record(z.string(), z.string()),
});
const tag = "String {f2333c2d-a833-4dbb-91d8-3c54a5fba917} Name LearningGoals";
export function eventBody(g: boolean, i: z.infer<typeof change>) {
  const marker = prefix + i.id;
  return g
    ? {
        summary: i.title,
        start: { dateTime: i.start },
        end: { dateTime: i.end },
        extendedProperties: { private: { learningGoals: marker } },
      }
    : {
        subject: i.title,
        start: { dateTime: i.start.slice(0, -1), timeZone: "UTC" },
        end: { dateTime: i.end.slice(0, -1), timeZone: "UTC" },
        singleValueExtendedProperties: [{ id: tag, value: marker }],
      };
}
function normalize(g: boolean, r: any) {
  const marker = g
    ? r.extendedProperties?.private?.learningGoals
    : r.singleValueExtendedProperties?.find((x: any) => x.id === tag)?.value;
  const time = (x: any) =>
    g ? x.dateTime || x.date : x.dateTime.replace(/Z?$/, "Z");
  return {
    key: r.id,
    id:
      typeof marker === "string" && marker.startsWith(prefix)
        ? marker.slice(prefix.length)
        : "",
    title: String(g ? r.summary || "" : r.subject || ""),
    start: time(r.start),
    end: time(r.end),
    version: g ? r.etag : r["@odata.etag"],
    free: g ? r.transparency === "transparent" : r.showAs === "free",
    allDay: g ? !!r.start.date : !!r.isAllDay,
    protected: !!(
      r.attendees?.length ||
      r.recurringEventId ||
      r.seriesMasterId
    ),
  };
}
export async function providerSync(
  g: boolean,
  token: string,
  raw: string,
  request = fetch,
) {
  const root = g
    ? "https://www.googleapis.com/calendar/v3/calendars/primary/events"
    : "https://graph.microsoft.com/v1.0/me/events";
  const from = new Date(Date.now() - 7 * 86400000).toISOString(),
    until = new Date(Date.now() + 366 * 86400000).toISOString();
  const list = g
    ? root +
      "?" +
      new URLSearchParams({
        timeMin: from,
        timeMax: until,
        singleEvents: "true",
        maxResults: "1000",
      })
    : "https://graph.microsoft.com/v1.0/me/calendarView?" +
      new URLSearchParams({
        startDateTime: from,
        endDateTime: until,
        $top: "500",
        $expand: "singleValueExtendedProperties($filter=id eq '" + tag + "')",
      });
  async function call(
    url: string,
    method = "GET",
    body?: unknown,
    version?: string,
  ) {
    if (new URL(url).origin !== new URL(root).origin) throw Error();
    const r = await request(url, {
      method,
      redirect: "error",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        ...(g ? {} : { Prefer: 'outlook.timezone="UTC"' }),
        ...(version ? { "If-Match": version } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw Error();
    return r.status === 204 ? null : r.json();
  }
  const events: ReturnType<typeof normalize>[] = [];
  let next = list;
  while (next) {
    const r = await call(next);
    for (const e of (g ? r.items : r.value) || [])
      if (e.status !== "cancelled" && !e.isCancelled)
        events.push(normalize(g, e));
    next = g
      ? r.nextPageToken
        ? list + "&pageToken=" + encodeURIComponent(r.nextPageToken)
        : ""
      : r["@odata.nextLink"];
    if (events.length > 20000) throw Error();
  }
  const { updates, remove, versions } = input.parse(JSON.parse(raw));
  const owned = events.filter((e) => e.id);
  const changed = [];
  for (const i of updates) {
    const existing = owned.find((e) => e.id === i.id);
    if (existing?.protected || existing?.version !== versions[i.id]) continue;
    const body = eventBody(g, i);
    const response = await call(
      existing ? root + "/" + encodeURIComponent(existing.key) : root,
      existing ? "PATCH" : "POST",
      body,
      existing?.version,
    );
    changed.push({
      id: i.id,
      version: g ? response.etag : response["@odata.etag"],
    });
  }
  for (const e of owned)
    if (
      !e.protected &&
      remove.includes(e.id) &&
      e.version &&
      e.version === versions[e.id]
    ) {
      await call(
        root + "/" + encodeURIComponent(e.key),
        "DELETE",
        undefined,
        e.version,
      );
      changed.push({ id: e.id, version: "" });
    }
  return {
    events: events
      .filter((e) => !e.free || e.id)
      .map((e) =>
        e.id ? e : { start: e.start, end: e.end, allDay: e.allDay },
      ),
    changed,
  };
}
