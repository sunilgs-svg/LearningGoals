import { useState, useEffect, useRef } from "react";
import { Pause, Play, Timer } from "lucide-react";
import { day, type Data, type Session } from "./model";
import { stats } from "./personal";
import { shift } from "./schedule";
const key = "lg.timer.v1";
export function initialTimer(minutes: number) {
  return {
    id: crypto.randomUUID(),
    duration: minutes,
    rest: 5,
    mode: "Focus",
    title: "Independent study",
    left: minutes * 60,
    until: 0,
  };
}
export type TimerState = ReturnType<typeof initialTimer>;
export function remaining(t: TimerState, ms: number) {
  return t.until ? Math.max(0, Math.ceil((t.until - ms) / 1000)) : t.left;
}
export default function Focus({
  data,
  visible,
  go,
  record,
}: {
  data: Data;
  visible: boolean;
  go: () => void;
  record: (s: Session) => Promise<unknown>;
}) {
  const [t, set] = useState<TimerState>(() => {
    try {
      return (
        JSON.parse(localStorage.getItem(key) || "null") ||
        initialTimer(data.profile?.duration ?? 25)
      );
    } catch {
      return initialTimer(25);
    }
  });
  const [now, tick] = useState(Date.now()),
    [msg, say] = useState(""),
    writing = useRef(false);
  const focus = t.mode === "Focus",
    length = 60 * (focus ? t.duration : t.rest),
    left = remaining(t, now),
    elapsed = length - left;
  const stamp =
    String(Math.floor(left / 60)).padStart(2, "0") +
    ":" +
    String(left % 60).padStart(2, "0");
  const change = (n: TimerState) => {
    localStorage.setItem(key, JSON.stringify(n));
    set(n);
  };
  useEffect(() => {
    if (t.until) {
      const timer = setInterval(() => tick(Date.now()), 500);
      return () => clearInterval(timer);
    }
  }, [t.until]);
  useEffect(() => {
    if (
      !t.until &&
      elapsed === 0 &&
      focus &&
      data.profile &&
      localStorage.getItem(key) === null
    )
      set(initialTimer(data.profile.duration));
  }, [data.profile]);
  async function finish() {
    if (writing.current) return;
    writing.current = true;
    const end = new Date(t.until && left === 0 ? t.until : Date.now());
    if (focus && elapsed && !data.sessions?.some((s) => s.id === t.id)) {
      const saved = await record({
        id: t.id,
        date: day(end),
        hour: end.getHours(),
        seconds: elapsed,
        title: t.title,
      });
      if (!saved) {
        writing.current = false;
        say("Could not log this session. Try saving again.");
        return;
      }
    }
    const text = focus
      ? "Session logged. Time for a break."
      : "Break finished. Ready to focus?";
    say(text);
    if ("Notification" in window && Notification.permission === "granted")
      try {
        new Notification("LearningGoals", { body: text });
      } catch {}
    change({
      ...t,
      id: crypto.randomUUID(),
      mode: focus ? "Break" : "Focus",
      until: 0,
      left: (focus ? t.rest : t.duration) * 60,
    });
    writing.current = false;
  }
  useEffect(() => {
    if (t.until && left === 0) void finish();
  }, [left, t.until]);
  const choices = data.items.filter(
    (i) =>
      i.kind === "Task" &&
      !i.done &&
      !data.items.some((g) => g.id === i.parent && g.paused),
  );
  if (!visible)
    return t.until || elapsed || msg ? (
      <aside className="mini">
        <Timer />
        {msg || t.mode + " · " + stamp + " · " + t.title}
        <button onClick={go}>Open timer</button>
        {msg && <button onClick={() => say("")}>Dismiss</button>}
      </aside>
    ) : null;
  return (
    <div className="focusGrid">
      <section className="timer">
        <small>{focus ? "FOCUS SESSION" : "TAKE A BREAK"}</small>
        <h2>{t.title}</h2>
        <div
          className="ring"
          style={{
            background:
              "conic-gradient(#64bd92 " +
              (100 * elapsed) / length +
              "%,var(--line) 0)",
          }}
        >
          <div>{stamp}</div>
        </div>
        <button
          className="primary"
          onClick={() => {
            const n = Date.now();
            tick(n);
            say("");
            change({
              ...t,
              left: remaining(t, n),
              until: t.until ? 0 : n + left * 1000,
            });
          }}
        >
          {t.until ? <Pause /> : <Play />}
          {t.until
            ? "Pause"
            : elapsed
              ? "Resume"
              : focus
                ? "Start focus"
                : "Start break"}
        </button>
        <button disabled={focus && !elapsed} onClick={finish}>
          {focus ? "Save & end" : "Skip break"}
        </button>
        <button
          onClick={() => {
            say("");
            change({ ...t, until: 0, left: length });
          }}
        >
          Reset
        </button>
        {msg && <p role="status">{msg}</p>}
      </section>
      <div>
        <section>
          <h2>Session settings</h2>
          <label>
            Study task
            <select
              disabled={!!t.until || !!elapsed}
              value={t.title}
              onChange={(e) => change({ ...t, title: e.target.value })}
            >
              {[
                ...new Set([
                  "Independent study",
                  t.title,
                  ...choices.map((i) => i.title),
                ]),
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {(["duration", "rest"] as const).map((k) => (
            <label key={k}>
              {k === "duration" ? "Focus minutes" : "Break minutes"}
              <select
                disabled={!!t.until || !!elapsed}
                value={t[k]}
                onChange={(e) =>
                  change({
                    ...t,
                    [k]: +e.target.value,
                    left:
                      focus === (k === "duration")
                        ? +e.target.value * 60
                        : t.left,
                  })
                }
              >
                {[...new Set([1, 5, 10, 15, 20, 25, 30, 45, 60, 90, 120, t[k]])]
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n}>{n}</option>
                  ))}
              </select>
            </label>
          ))}
          <p>
            Save partial sessions or finish the timer to log study time. Reset
            discards the current interval. Keep the tab open for break alerts.
          </p>
        </section>
        <section>
          <h2>Recent sessions</h2>
          {data.sessions?.length ? (
            data.sessions
              .slice(-5)
              .reverse()
              .map((s) => (
                <article key={s.id}>
                  <div>
                    {s.title}
                    <small>
                      {s.date} · {Math.floor(s.seconds / 60)}m {s.seconds % 60}s
                    </small>
                  </div>
                </article>
              ))
          ) : (
            <p>Your logged study time will appear here.</p>
          )}
        </section>
      </div>
    </div>
  );
}
export function Analytics({ data, today }: { data: Data; today: string }) {
  const [range, period] = useState(7),
    [metric, show] = useState<"tasks" | "seconds">("seconds");
  const previous = stats(data, shift(today, -range), range),
    summary = stats(data, today, range),
    max = Math.max(1, ...summary.rows.map((r) => r[metric]));
  return (
    <section>
      <header>
        <h2>Learning activity</h2>
        <div className="seg">
          {[7, 30].map((n) => (
            <button
              key={n}
              aria-pressed={range === n}
              onClick={() => period(n)}
            >
              {n} days
            </button>
          ))}
        </div>
      </header>
      <div className="metrics">
        {[
          [
            Math.floor(summary.seconds / 3600) +
              "h " +
              Math.floor((summary.seconds % 3600) / 60) +
              "m",
            "Focus time",
          ],
          [summary.tasks, "Tasks completed"],
          [summary.active + "/" + range, "Active days"],
          [summary.rows.reduce((n, r) => n + r.habits, 0), "Habit check-ins"],
        ].map(([v, label]) => (
          <div key={label}>
            <strong>{v}</strong>
            <small>{label}</small>
          </div>
        ))}
      </div>
      <div className="seg">
        <button
          aria-pressed={metric === "seconds"}
          onClick={() => show("seconds")}
        >
          Focus minutes
        </button>
        <button aria-pressed={metric === "tasks"} onClick={() => show("tasks")}>
          Completions
        </button>
      </div>
      <div className="bars">
        {summary.rows.map((r, n) => (
          <div
            key={r.date}
            title={
              r.date + " · " + r.tasks + " tasks · " + r.seconds + " seconds"
            }
          >
            <small>
              {r[metric]
                ? metric === "seconds"
                  ? Math.round(r.seconds / 60)
                  : r.tasks
                : ""}
            </small>
            <div
              style={{
                height: Math.max(2, (105 * r[metric]) / max),
                opacity: r[metric] ? 1 : 0.2,
              }}
            />
            <small>{range === 7 || n % 5 === 0 ? r.date.slice(-2) : ""}</small>
          </div>
        ))}
      </div>
      <small>
        {summary.rows[0].date} – {today} · Active days include tasks, habits or
        logged focus time.
      </small>
      <p>
        Compared with the previous {range} days, you completed{" "}
        {Math.abs(summary.tasks - previous.tasks)}{" "}
        {summary.tasks === previous.tasks
          ? "additional"
          : summary.tasks > previous.tasks
            ? "more"
            : "fewer"}{" "}
        tasks and logged{" "}
        {Math.abs(Math.round((summary.seconds - previous.seconds) / 60))}{" "}
        {summary.seconds >= previous.seconds ? "more" : "fewer"} minutes.
      </p>
      <p>
        {summary.peak >= 0
          ? "The most focus time came from sessions ending between " +
            summary.peak +
            ":00 and " +
            summary.peak +
            ":59."
          : "Start a focus session to see when you study most."}{" "}
        {summary.seconds > 0 &&
          "Average focus per active day: " +
            Math.round(summary.seconds / 60 / summary.active) +
            " min."}
      </p>
    </section>
  );
}
