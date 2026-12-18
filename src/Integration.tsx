import { useEffect, useRef, useState } from "react";
import { exportCalendar, post, readCalendar, type Block } from "./calendar";
import { day, type Item, type Data } from "./model";
import { clock, type Slot, shift, schedule } from "./schedule";
function cached(): Block[] {
  try {
    return JSON.parse(localStorage.getItem("lg.busy") || "[]");
  } catch {
    return [];
  }
}
export function useBusy() {
  const [blocks, set] = useState(cached),
    [url, change] = useState(localStorage.getItem("lg.url") || ""),
    [status, say] = useState(localStorage.getItem("lg.status") || ""),
    [loading, lock] = useState(false);
  const revision = useRef(0),
    initial = useRef(true);
  function store(b: Block[], source: string) {
    const msg =
      "Updated " +
      new Date().toLocaleString() +
      " · " +
      b.length +
      " busy intervals";
    localStorage.setItem("lg.busy", JSON.stringify(b));
    localStorage.setItem("lg.url", source);
    localStorage.setItem("lg.status", msg);
    set(b);
    change(source);
    say(msg);
  }
  async function sync(source: string, file?: File) {
    const id = ++revision.current;
    lock(true);
    try {
      if (file && file.size > 5000000) throw Error();
      const raw = file ? await file.text() : await post("calendar", source);
      if (id === revision.current) store(readCalendar(raw), source);
    } catch {
      if (id === revision.current)
        say(
          "Could not refresh. Previous blocks kept. Check the direct HTTPS iCalendar URL or .ics file.",
        );
    } finally {
      if (id === revision.current) lock(false);
    }
  }
  useEffect(() => {
    if (!url) return;
    if (initial.current) {
      initial.current = false;
      void sync(url);
    }
    const timer = setInterval(() => void sync(url), 900000);
    return () => {
      clearInterval(timer);
      revision.current++;
    };
  }, [url]);
  function disconnect() {
    revision.current++;
    lock(false);
    change("");
    set([]);
    say("");
    for (const key of ["url", "status", "busy"])
      localStorage.removeItem("lg." + key);
  }
  return { blocks, url, status, loading, sync, disconnect };
}
export function Integrations({
  planner,
  source,
  items,
  slots,
  now,
  show,
}: {
  planner?: Data;
  source: ReturnType<typeof useBusy>;
  items: Item[];
  slots: Map<string, Slot>;
  now: Date;
  show: boolean;
}) {
  const [draft, edit] = useState(""),
    [token, publish] = useState(localStorage.getItem("lg.token") || ""),
    [lead, remind] = useState(Number(localStorage.getItem("lg.lead") ?? -1)),
    [message, say] = useState(""),
    [feed, state] = useState(""),
    [alert, notify] = useState("");
  const [background, enable] = useState(
      localStorage.getItem("lg.bg") === "yes",
    ),
    [queueStatus, queued] = useState("");
  const previousQueue = useRef("");
  useEffect(() => {
    if (!background && previousQueue.current === "") return;
    const jobs =
      background && lead >= 0
        ? items.flatMap((i) => {
            const s = slots.get(i.id);
            if (!s) return [];
            return [
              {
                key: i.id + "-" + s.date,
                title: clock(s.from) + " · " + i.title,
                at: +new Date(s.date + "T" + clock(s.from)) - lead * 60000,
              },
            ];
          })
        : [];
    if (
      background &&
      lead >= 0 &&
      planner &&
      items.some((i) => i.kind === "Habit")
    ) {
      const recurring = items.filter(
        (i) => i.kind !== "Task" || i.fixed !== undefined,
      );
      for (let n = 1; n <= 30; n++) {
        const date = shift(day(now), n);
        const future = schedule(
          { ...planner, items: recurring },
          new Date(date + "T00:00:00"),
        );
        for (const i of recurring) {
          if (i.kind !== "Habit") continue;
          const s = future.slots.get(i.id);
          if (s)
            jobs.push({
              key: i.id + "-" + date,
              title: clock(s.from) + " · " + i.title,
              at: +new Date(date + "T" + clock(s.from)) - lead * 60000,
            });
        }
      }
    }
    const raw = JSON.stringify(jobs);
    if (previousQueue.current === raw) return;
    previousQueue.current = raw;
    post("jobs", raw)
      .then(queued)
      .catch(() => {
        previousQueue.current = "";
        queued("Queue update failed. Previous alerts may still run.");
      });
  }, [items, slots, background, lead]);
  const path = token + ".ics";
  const last = useRef("");
  const payload = () => exportCalendar(items, slots, lead);
  useEffect(() => {
    if (!token) return;
    const key = JSON.stringify([
      token,
      lead,
      items.map((i) => [i.title, i.id, slots.get(i.id)]),
      Math.floor(+now / 300000),
    ]);
    if (last.current === key) return;
    last.current = key;
    post(path, payload())
      .then(() => state("Local subscription active"))
      .catch(() => {
        last.current = "";
        state("Subscription unavailable. Retrying…");
      });
  }, [token, items, slots, lead, now]);
  useEffect(() => {
    if (lead < 0) return;
    const date = day(now),
      minute = now.getHours() * 60 + now.getMinutes();
    const sent = new Set<string>(
      JSON.parse(localStorage.getItem("lg.sent." + date) || "[]"),
    );
    const due = items.flatMap((i) => {
      const slot = slots.get(i.id);
      if (
        !slot ||
        slot.date !== date ||
        slot.from > minute + lead + (now.getSeconds() ? 1 : 0) ||
        sent.has(i.id)
      )
        return [];
      sent.add(i.id);
      return [clock(slot.from) + " · " + i.title];
    });
    if (!due.length) return;
    localStorage.setItem("lg.sent." + date, JSON.stringify([...sent]));
    const body = due.join(" • ");
    notify(body);
    try {
      if (
        !background &&
        "Notification" in window &&
        Notification.permission === "granted"
      )
        new Notification("LearningGoals · Study reminder", { body });
    } catch {
      say("Desktop alerts unavailable. In-app reminders are active.");
    }
  }, [now, items, lead, slots]);
  return (
    <>
      {alert && (
        <aside role="status">
          {alert}
          <button onClick={() => notify("")}>Dismiss</button>
        </aside>
      )}
      {show && (
        <>
          <section>
            <h2>External calendar</h2>
            <p>
              Reserve busy times from one private HTTPS iCalendar feed. Updates
              every 15 minutes while open. A file import replaces the feed with
              a snapshot. Only busy intervals and the feed address are saved in
              this browser.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void source.sync(draft.trim().replace(/^webcal:/i, "https:"));
                edit("");
              }}
            >
              <label>
                Calendar subscription URL
                <input
                  type="password"
                  autoComplete="off"
                  required
                  value={draft}
                  onChange={(e) => edit(e.target.value)}
                  placeholder="https://…/calendar.ics"
                />
              </label>
              <button className="primary" disabled={source.loading}>
                Connect calendar
              </button>
            </form>
            <label>
              Import .ics file
              <input
                type="file"
                accept=".ics,text/calendar"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void source.sync("", f);
                  e.target.value = "";
                }}
              />
            </label>
            <p role="status">
              {source.loading ? "Refreshing…" : source.status}
            </p>
            {source.url && (
              <button
                disabled={source.loading}
                onClick={() => source.sync(source.url)}
              >
                Refresh now
              </button>
            )}
            {source.status && (
              <button onClick={source.disconnect}>
                Disconnect and clear busy times
              </button>
            )}
            <h3>Study schedule</h3>
            <p>
              Subscribe in a desktop calendar on this computer. The local feed
              includes scheduled task titles, times and today’s habits. Keep its
              link private. Cloud calendars can use the downloaded snapshot.
            </p>
            <button
              onClick={() => {
                const a = document.createElement("a");
                a.href = URL.createObjectURL(
                  new Blob([payload()], { type: "text/calendar" }),
                );
                a.download = "LearningGoals.ics";
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 5000);
              }}
            >
              Download .ics
            </button>
            {token ? (
              <>
                <label>
                  Local subscription link
                  <input
                    readOnly
                    value={location.origin + "/lg/" + path}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <small>{feed}</small>
                <button
                  onClick={async () => {
                    try {
                      await post(path, "");
                      localStorage.removeItem("lg.token");
                      publish("");
                      state("");
                    } catch {
                      state("Could not disconnect. Retry or stop the server.");
                    }
                  }}
                >
                  Stop sharing locally
                </button>
              </>
            ) : (
              <button
                onClick={() => {
                  const t = crypto.randomUUID();
                  localStorage.setItem("lg.token", t);
                  publish(t);
                }}
              >
                Create local subscription
              </button>
            )}
          </section>
          <section>
            <h2>Reminders</h2>
            <p>
              Get one alert per scheduled item each day while the app is open.
              Download or subscribe to the calendar for alarms when closed, if
              supported by your calendar.
            </p>
            <label>
              Remind me
              <select
                value={lead}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  localStorage.setItem("lg.lead", String(v));
                  remind(v);
                  if (v < 0) notify("");
                }}
              >
                {[-1, 0, 5, 10, 15, 30].map((v) => (
                  <option key={v} value={v}>
                    {v < 0
                      ? "Off"
                      : v === 0
                        ? "At start"
                        : v + " minutes before"}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={lead < 0}
              onClick={async () => {
                try {
                  if (
                    !("Notification" in window) ||
                    (await Notification.requestPermission()) !== "granted"
                  )
                    throw Error();
                  new Notification("LearningGoals", {
                    body: "Desktop reminders enabled.",
                  });
                  say("Test notification sent.");
                } catch {
                  say(
                    "Desktop alerts unavailable or blocked. In-app reminders remain on.",
                  );
                }
              }}
            >
              Enable and test desktop alerts
            </button>
            <small>{message}</small>
            <h3>When the app is closed</h3>
            <p>
              Queue scheduled alerts on this computer. The local helper stores
              task titles and times plus 30 days of habits. It runs until the
              queue is empty. Allow system notifications. Reopen after a
              restart.
            </p>
            <button
              className="primary"
              disabled={!background && lead < 0}
              onClick={() => {
                localStorage.setItem("lg.bg", background ? "no" : "yes");
                enable(!background);
              }}
            >
              {background
                ? "Disable background alerts"
                : "Enable background alerts"}
            </button>
            <small role="status">{queueStatus}</small>
          </section>
        </>
      )}
    </>
  );
}
