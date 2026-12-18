import { useEffect, useRef, useState } from "react";
import { post, type Block } from "./calendar";
import { day, type Data, type Item } from "./model";
import { clock, schedule, shift } from "./schedule";
type Remote = {
  id?: string;
  title: string;
  start: string;
  end: string;
  version: string;
  protected?: boolean;
  allDay?: boolean;
};
type Links = Record<string, string>;
function intervals(e: Remote) {
  const a = new Date(e.start.length === 10 ? e.start + "T00:00" : e.start),
    b = new Date(e.end.length === 10 ? e.end + "T00:00" : e.end);
  const blocks: Block[] = [];
  for (let d = day(a); d <= day(b) && blocks.length < 400; d = shift(d, 1)) {
    const from = d === day(a) ? a.getHours() * 60 + a.getMinutes() : 0,
      to = d === day(b) ? b.getHours() * 60 + b.getMinutes() : 1440;
    if (to > from) blocks.push({ date: d, from, to });
  }
  return blocks;
}
export function reconcile(
  data: Data,
  events: Remote[],
  links: Links,
  other: Block[],
  now = new Date(),
) {
  const blocks = events
    .filter(
      (e) => !e.id || e.protected || !data.items.some((i) => i.id === e.id),
    )
    .flatMap(intervals);
  const versions: Links = {},
    next = { ...links };
  const items = data.items.map((i) => {
    if (i.kind !== "Task" || i.done) return i;
    const e = events.find((r) => r.id === i.id);
    if (!e) {
      if (links[i.id]) next[i.id] = "removed";
      return i;
    }
    versions[i.id] = e.version;
    next[i.id] = e.version;
    if (e.protected || e.allDay || links[i.id] === e.version) return i;
    const times = intervals(e);
    if (times.length !== 1) return i;
    const t = times[0];
    return {
      ...i,
      title: e.title.trim().slice(0, 100) || i.title,
      minutes: t.to - t.from,
      due: i.due || t.date,
      planned: t.date,
      fixed: t.from,
    };
  });
  const { slots } = schedule(
    { ...data, items, blocks: [...other, ...blocks] },
    now,
  );
  const updates = items.flatMap((i) => {
    const s = slots.get(i.id);
    if (!s || i.kind !== "Task" || next[i.id] === "removed") return [];
    const e = events.find((r) => r.id === i.id);
    if (e?.protected || e?.allDay) return [];
    const start = new Date(s.date + "T" + clock(s.from)),
      end = new Date(s.date + "T" + clock(s.to));
    if (e && links[i.id] !== e.version) return [];
    if (
      start.getTime() > +now + 365 * 86400000 ||
      end.getTime() < +now - 6 * 86400000
    )
      return [];
    if (
      e &&
      e.title === i.title &&
      +new Date(e.end) - +new Date(e.start) === i.minutes * 60000 &&
      (+new Date(e.start) === +start ||
        (+new Date(e.start) <= +now &&
          +start <= +now + 60000 &&
          day(new Date(e.start)) === day(start)))
    )
      return [];
    return [
      {
        id: i.id,
        title: i.title,
        start: start.toISOString(),
        end: end.toISOString(),
      },
    ];
  });
  const remove = events.flatMap((e) => {
    if (!e.id || !links[e.id] || links[e.id] !== e.version || e.protected)
      return [];
    const task = items.find((i) => i.id === e.id);
    if (
      task &&
      !task.done &&
      !items.some((g) => g.id === task.parent && g.paused)
    )
      return [];
    versions[e.id] = e.version;
    return [e.id];
  });
  return { blocks, items, next, updates, remove, versions };
}
const providers = ["google", "outlook"];
const blank = () => ({ google: [] as Block[], outlook: [] as Block[] });
type Provider = keyof ReturnType<typeof blank>;
export function useCloudBlocks() {
  const [cloud, update] = useState(blank);
  return { cloud, update };
}
export default function Cloud({
  data,
  base,
  state,
  save,
  show,
}: {
  data: Data;
  base: Block[];
  state: ReturnType<typeof useCloudBlocks>;
  save: (d: Data) => Promise<unknown>;
  show: boolean;
}) {
  const [status, set] = useState<
      Record<string, { ready: boolean; connected: boolean }>
    >({}),
    [msg, say] = useState<Record<string, string>>({}),
    [working, lock] = useState(false);
  const latest = useRef(data);
  latest.current = data;
  const running = useRef(false);
  function message(p: string, m: string) {
    say((v) => ({ ...v, [p]: m }));
  }
  useEffect(() => {
    for (const p of providers)
      post(p + "/status", "")
        .then((r) => set((v) => ({ ...v, [p]: JSON.parse(r) })))
        .catch(() => message(p, "Start the local server on localhost:5173."));
  }, []);
  async function sync(p: Provider) {
    if (running.current) return;
    running.current = true;
    lock(true);
    const key = "lg.links." + p;
    try {
      const read = JSON.parse(
        await post(
          p + "/sync",
          JSON.stringify({ updates: [], remove: [], versions: {} }),
        ),
      );
      if (latest.current !== data) throw Error();
      const plan = reconcile(
        data,
        read.events,
        JSON.parse(localStorage.getItem(key) || "{}"),
        [...base, ...state.cloud[p === "google" ? "outlook" : "google"]],
      );
      state.update((old) => ({ ...old, [p]: plan.blocks }));
      if (
        plan.items.some((x, n) => x !== data.items[n]) &&
        !(await save({ ...data, items: plan.items }))
      )
        throw Error();
      if (plan.updates.length || plan.remove.length) {
        const { changed } = JSON.parse(
          await post(
            p + "/sync",
            JSON.stringify({
              updates: plan.updates,
              remove: plan.remove,
              versions: plan.versions,
            }),
          ),
        );
        for (const c of changed)
          if (c.version) plan.next[c.id] = c.version;
          else delete plan.next[c.id];
      }
      localStorage.setItem(key, JSON.stringify(plan.next));
      localStorage.setItem("lg.auto." + p, "yes");
      message(
        p,
        "Synced " +
          new Date().toLocaleTimeString() +
          " · " +
          plan.blocks.length +
          " busy intervals · refreshes every 5 minutes",
      );
    } catch {
      message(
        p,
        "Sync incomplete. Check account permission and retry. Reconnect after restarting the server.",
      );
    } finally {
      running.current = false;
      lock(false);
    }
  }
  const syncRef = useRef(sync);
  syncRef.current = sync;
  useEffect(() => {
    const run = async () => {
      for (const p of providers)
        if (
          status[p]?.connected &&
          localStorage.getItem("lg.auto." + p) === "yes"
        )
          await syncRef.current(p as Provider);
    };
    void run();
    const timer = setInterval(run, 300000);
    return () => clearInterval(timer);
  }, [status]);
  if (!show) return null;
  return (
    <section>
      <h2>Two-way calendars</h2>
      <p>
        Connect your primary calendar, then start sync. This shares scheduled
        task names and times and reads busy intervals. Moving or renaming a
        linked event updates your task. Completing, pausing or deleting work
        removes its linked event. Sync runs while LearningGoals is open.
      </p>
      {providers.map((name) => {
        const p = name as Provider,
          s = status[p];
        return (
          <article key={p}>
            <div className="grow">
              <strong>
                {p === "google" ? "Google Calendar" : "Microsoft Outlook"}
              </strong>
              <small>
                {!s
                  ? "Checking configuration…"
                  : !s.ready
                    ? "Setup required · see README and .env.example"
                    : s.connected
                      ? "Connected"
                      : "Ready for sign-in"}
              </small>
              <small>{msg[p]}</small>
            </div>
            {s?.connected ? (
              <>
                <button disabled={working} onClick={() => sync(p)}>
                  Sync now
                </button>
                <button
                  disabled={working}
                  onClick={async () => {
                    await post(p + "/disconnect", "");
                    localStorage.removeItem("lg.auto." + p);
                    state.update((old) => ({ ...old, [p]: [] }));
                    set((old) => ({ ...old, [p]: { ...s, connected: false } }));
                    message(p, "Disconnected. Calendar events retained.");
                  }}
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                disabled={!s?.ready}
                onClick={async () => {
                  try {
                    const r = JSON.parse(await post(p + "/start", ""));
                    localStorage.removeItem("lg.auto." + p);
                    localStorage.removeItem("lg.links." + p);
                    location.assign(r.url);
                  } catch {
                    message(p, "Unable to start sign-in. Check setup.");
                  }
                }}
              >
                Connect
              </button>
            )}
          </article>
        );
      })}
    </section>
  );
}
