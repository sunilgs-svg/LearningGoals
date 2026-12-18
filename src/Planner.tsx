import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { day, minutes, scheduled, type Data, type Item } from "./model";
import { clock, schedule, shift } from "./schedule";
export function dates(anchor: string, mode: string) {
  const d = new Date(anchor + "T12:00");
  if (mode === "Day") return [anchor];
  if (mode === "Month") d.setDate(1);
  const first = shift(day(d), -(d.getDay() + 6) % 7);
  return Array.from({ length: mode === "Week" ? 7 : 42 }, (_, i) =>
    shift(first, i),
  );
}
export function moveTask(
  data: Data,
  id: string,
  date: string,
  time: string,
  now: Date,
) {
  const t = data.items.find((i) => i.kind === "Task" && i.id === id && !i.done);
  if (!t || date < day(now) || date.length !== 10)
    throw Error("Choose an open task and a current or future date.");
  const cal = schedule(
    { ...data, items: data.items.filter((i) => i.id !== id) },
    now,
  );
  const from = time
    ? minutes(time)
    : cal.free(date).find((g) => g.to - g.from >= t.minutes)?.from;
  if (
    from === undefined ||
    !cal.free(date).some((g) => from >= g.from && from + t.minutes <= g.to)
  )
    throw Error("No free block there. Try a different time or day.");
  return { ...t, planned: date, fixed: from };
}
export default function Planner({
  data,
  now,
  put,
  open,
}: {
  data: Data;
  now: Date;
  put: (t: Item) => Promise<unknown>;
  open: (i: Item) => void;
}) {
  const today = day(now),
    [anchor, set] = useState(today),
    [mode, view] = useState("Week"),
    [selected, choose] = useState(""),
    [date, pick] = useState(today),
    [time, at] = useState(""),
    [msg, say] = useState("");
  const datesShown = dates(anchor, mode),
    calendar = schedule(data, now);
  const paused = new Set(data.items.filter((i) => i.paused).map((i) => i.id));
  const active = data.items.filter((i) => !paused.has(i.parent));
  const tasks = active.filter((i) => i.kind === "Task" && !i.done);
  const selectedTask = tasks.find((i) => i.id === selected);
  function navigate(n: number) {
    if (mode !== "Month")
      return set(shift(anchor, n * (mode === "Week" ? 7 : 1)));
    const d = new Date(anchor + "T12:00");
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    set(day(d));
  }
  async function move(id: string, d: string, time: string) {
    try {
      const t = moveTask(data, id, d, time, now);
      if (await put(t)) {
        choose("");
        say(
          "Moved to " + d + " at " + clock(t.fixed!) + ". Deadline unchanged.",
        );
        set(d);
      }
    } catch (e) {
      say((e as Error).message);
    }
  }
  const label = (s: string) =>
    new Date(s + "T12:00").toLocaleDateString("en", {
      month: "short",
      day: "numeric",
    });
  return (
    <section className="planner">
      <header>
        <div className="tools">
          <button aria-label="Previous" onClick={() => navigate(-1)}>
            <ChevronLeft />
          </button>
          <h2>
            {mode === "Week"
              ? label(datesShown[0]) + " – " + label(datesShown[6])
              : new Date(anchor + "T12:00").toLocaleDateString("en", {
                  month: "long",
                  year: "numeric",
                  day: mode === "Day" ? "numeric" : undefined,
                })}
          </h2>
          <button aria-label="Next" onClick={() => navigate(1)}>
            <ChevronRight />
          </button>
          <button onClick={() => set(today)}>Today</button>
        </div>
        <div className="seg">
          {["Day", "Week", "Month"].map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => view(m)}>
              {m}
            </button>
          ))}
        </div>
      </header>
      <p>
        Drag a task to a free day, or select it to set a date and time.
        Deadlines stay unchanged.
      </p>
      <div className="move">
        <label>
          Task
          <select
            value={selected}
            onChange={(e) => {
              choose(e.target.value);
              say("");
            }}
          >
            <option value="">Choose a task</option>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Move to
          <input
            type="date"
            min={today}
            value={date}
            onChange={(e) => pick(e.target.value)}
          />
        </label>
        <label>
          Time · optional
          <input
            type="time"
            value={time}
            onChange={(e) => at(e.target.value)}
          />
        </label>
        <button
          className="primary"
          disabled={!selectedTask}
          onClick={() => move(selected, date, time)}
        >
          Move
        </button>
        {selectedTask && (
          <>
            <button onClick={() => open(selectedTask)}>Edit</button>
            <button
              onClick={async () => {
                if (
                  await put({
                    ...selectedTask,
                    planned: undefined,
                    fixed: undefined,
                  })
                ) {
                  say("Automatic scheduling restored.");
                  choose("");
                }
              }}
            >
              Auto
            </button>
          </>
        )}
      </div>
      {msg && <p role="status">{msg}</p>}
      <div className="calScroll">
        <div className={"calendar " + mode}>
          {datesShown.map((d) => {
            const entries = active
              .filter((i) =>
                i.kind === "Task"
                  ? i.done
                    ? i.completedOn === d
                    : calendar.slots.get(i.id)?.date === d
                  : i.kind === "Habit"
                    ? d < today
                      ? i.history.includes(d)
                      : scheduled(i, d)
                    : i.due === d && !i.paused,
              )
              .sort(
                (a, b) =>
                  (calendar.slots.get(a.id)?.from ?? 0) -
                  (calendar.slots.get(b.id)?.from ?? 0),
              );
            return (
              <div
                key={d}
                className={
                  "cell " +
                  (d === today ? "current " : "") +
                  (mode === "Month" && anchor.slice(0, 7) !== d.slice(0, 7)
                    ? "other"
                    : "")
                }
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  move(e.dataTransfer.getData("text/plain"), d, "");
                }}
              >
                <button
                  className="datebtn"
                  onClick={() => {
                    set(d);
                    pick(d);
                    view("Day");
                  }}
                >
                  {new Date(d + "T12:00").toLocaleDateString("en", {
                    weekday: "short",
                    day: "numeric",
                  })}
                </button>
                {data.blocks
                  ?.filter((b) => b.date === d)
                  .map((b, n) => (
                    <small key={n} className="event blocked">
                      {clock(b.from)} – {clock(b.to)} Busy
                    </small>
                  ))}
                {entries.map((i) => {
                  const slot = calendar.slots.get(i.id),
                    canMove = i.kind === "Task" && !i.done;
                  return (
                    <button
                      key={i.id}
                      draggable={canMove}
                      onDragStart={(e) =>
                        e.dataTransfer.setData("text/plain", i.id)
                      }
                      onClick={() => {
                        if (!canMove) return open(i);
                        choose(i.id);
                        pick(d);
                        at("");
                        say(
                          "Selected " + i.title + ". Choose a new date above.",
                        );
                      }}
                      className={
                        "event " + i.kind + (i.id === selected ? " chosen" : "")
                      }
                    >
                      <small>
                        {i.kind === "Goal"
                          ? "Deadline"
                          : i.done || i.history.includes(d)
                            ? "✓ Done"
                            : slot?.date === d
                              ? clock(slot.from) + " – " + clock(slot.to)
                              : "Habit"}
                      </small>
                      {i.title}
                    </button>
                  );
                })}
                {mode === "Day" && !entries.length && (
                  <p>No planned activities.</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {!!calendar.unplaced.size && (
        <p className="late">
          {calendar.unplaced.size} activities need more time. Shorten them or
          adjust working hours.
        </p>
      )}
    </section>
  );
}
