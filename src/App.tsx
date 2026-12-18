import { native, authenticate, switchPlanner } from "./nativeSync";
import { hosted, usePlanner, Versions } from "./Sync";
import Coach from "./Coach";
import { adapt } from "./learning";
import Planner from "./Planner";
import Welcome from "./Welcome";
import Focus, { Analytics } from "./Focus";
import Install from "./Install";
import {
  CalendarRange,
  Timer,
  Moon,
  Sun,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import Cloud, { useCloudBlocks } from "./Cloud";
import { Integrations, useBusy } from "./Integration";
import { clock, schedule } from "./schedule";
import Courses from "./Courses";
import { fresh } from "./model";
import { useEffect, useState, useRef } from "react";
import {
  BookOpen,
  CalendarDays,
  Target,
  ListChecks,
  Repeat2,
  Settings,
  Plus,
  Pencil,
  Trash2,
  Pause,
  Play,
  Check,
  Flame,
  X,
  Download,
  Upload,
  Clock3,
  ChartNoAxesColumn,
} from "lucide-react";
import {
  day,
  empty,
  schema,
  scheduled,
  agenda,
  streak,
  toggle,
  minutes,
  remove,
  type Data,
  type Item,
} from "./model";
const nav = {
  Today: CalendarDays,
  Coach: Sparkles,
  Calendar: CalendarRange,
  Focus: Timer,
  Goals: Target,
  Courses: BookOpen,
  Tasks: ListChecks,
  Habits: Repeat2,
  Progress: ChartNoAxesColumn,
  Settings,
};
type Kind = Item["kind"];
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function samples() {
  const g = fresh("Goal", "Learn conversational Spanish"),
    b = fresh("Goal", "Master UI design");
  return [
    g,
    b,
    {
      ...fresh("Task", "Practice ordering at a café", g.id),
      priority: "High" as const,
    },
    fresh("Task", "Sketch three mobile layouts", b.id),
    {
      ...fresh("Task", "Review color theory notes", b.id),
      done: true,
      completedOn: day(),
    },
    { ...fresh("Habit", "Review flashcards", g.id), minutes: 10 },
    { ...fresh("Habit", "Read a design article", b.id), minutes: 15 },
  ];
}
export default function App() {
  const [welcome, guide] = useState(false),
    [hide, skip] = useState(localStorage.getItem("lg.skip") === "yes"),
    [dark, theme] = useState(localStorage.getItem("lg.theme") === "dark");
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("lg.theme", dark ? "dark" : "light");
  }, [dark]);
  const source = useBusy();
  const cloud = useCloudBlocks();
  const [page, go] = useState(
      location.hash === "#settings" ? "Settings" : "Today",
    ),
    [edit, open] = useState<Item>(),
    [now, tick] = useState(() => new Date()),
    [error, warn] = useState(""),
    [busy, lock] = useState(false),
    [notice, say] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const { data, commit, status, refresh, draft, resolve } = usePlanner(
    !!edit || busy || welcome,
  );
  useEffect(() => {
    const timer = setInterval(() => tick(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  if (!data)
    return (
      <main>
        {status}{" "}
        {native ? (
          <section>
            <h1>LearningGoals</h1>
            <p>
              Sign in to sync this device with your private planner. Your
              device-only entries stay separate.
            </p>
            <button
              className="primary"
              onClick={() =>
                authenticate("login").catch(() =>
                  warn("Unable to open sign-in. Please retry."),
                )
              }
            >
              Sign in with ChatGPT
            </button>{" "}
            <button onClick={() => switchPlanner(true)}>
              Use device planner
            </button>{" "}
            <button onClick={refresh}>Retry</button>
            {error}
          </section>
        ) : (
          hosted && (
            <a target="_top" href="/signin-with-chatgpt?return_to=/">
              Sign in with ChatGPT
            </a>
          )
        )}
      </main>
    );
  const { items, start, end } = data;
  const today = day(now),
    planner = {
      ...data,
      blocks: [...source.blocks, ...cloud.cloud.google, ...cloud.cloud.outlook],
    },
    calendar = schedule(planner, now);
  async function save(next: Data, msg = "", keepEditor = false) {
    if (busy) return;
    lock(true);
    try {
      const clean = schema.parse(next);
      await commit(clean);
      if (!keepEditor) open(undefined);
      warn("");
      say(msg);
      return true;
    } catch (e) {
      warn(
        hosted
          ? "Save failed. " + String(e)
          : "Could not save. Check available browser storage and try again.",
      );
    } finally {
      lock(false);
    }
  }
  const update = (list: Item[]) => save({ ...data, items: list });
  const put = (x: Item) =>
    update(
      items.some((i) => i.id === x.id)
        ? items.map((i) => (i.id === x.id ? x : i))
        : [...items, x],
    );
  const goals = items.filter((i) => i.kind === "Goal"),
    active = goals.filter((i) => !i.paused);
  const parent = (i: Item) => goals.find((g) => g.id === i.parent);
  const complete = (i: Item) =>
    i.kind === "Habit" ? i.history.includes(today) : i.done;
  const dueNow = agenda(items, today).filter(
    (i) =>
      i.done ||
      i.due === today ||
      !calendar.slots.has(i.id) ||
      calendar.slots.get(i.id)?.date === today,
  );
  const moved = items.filter(
    (i) =>
      i.kind === "Task" &&
      !i.done &&
      i.due &&
      calendar.slots.has(i.id) &&
      !i.planned &&
      (i.due < today || calendar.slots.get(i.id)!.late),
  );
  const nextTask = [...calendar.slots]
    .filter(([, s]) => s.date >= today)
    .sort(
      (a, b) => a[1].date.localeCompare(b[1].date) || a[1].from - b[1].from,
    )[0];
  const list = [
      ...dueNow,
      ...items.filter(
        (i) =>
          i.kind === "Task" &&
          calendar.slots.get(i.id)?.date === today &&
          !dueNow.includes(i),
      ),
    ].sort(
      (a, b) =>
        (calendar.slots.get(a.id)?.from ?? 9999) -
        (calendar.slots.get(b.id)?.from ?? 9999),
    ),
    count = list.filter(complete).length,
    remaining = list
      .filter((i) => !complete(i))
      .reduce((s, i) => s + i.minutes, 0),
    capacity = calendar.available;
  const add = (k: Kind) => (
    <button className="primary" onClick={() => open(fresh(k))}>
      <Plus />
      Add {k.toLowerCase()}
    </button>
  );
  function row(i: Item) {
    const slot = calendar.slots.get(i.id);
    const habit = i.kind === "Habit",
      goal = i.kind === "Goal",
      g = parent(i),
      done = complete(i),
      tasks = items.filter((t) => t.kind === "Task" && t.parent === i.id),
      n = tasks.filter(complete).length;
    return (
      <article key={i.id}>
        {goal ? (
          <span className="symbol">
            <Target />
          </span>
        ) : (
          <button
            className={"box " + (done ? "checked" : "")}
            aria-label={"Complete " + i.title}
            aria-pressed={done}
            disabled={!!g?.paused || (habit && !scheduled(i, today))}
            onClick={() => put(toggle(i, today))}
          >
            {done && <Check />}
          </button>
        )}
        <div className="grow">
          <strong className={done ? "done" : ""}>{i.title}</strong>
          <small>
            {g && g.title + (g.paused ? " (paused)" : "") + " · "}
            {goal
              ? (i.paused ? "Paused · " : "") +
                n +
                "/" +
                tasks.length +
                " tasks"
              : i.minutes + " min"}
            {habit &&
              " · " +
                (i.days.length === 7
                  ? "Daily"
                  : i.days.map((x) => weekdays[x]).join(", "))}
            {i.due && (
              <span className={i.due < today && !done ? "late" : ""}>
                {" "}
                · Due {i.due === today ? "today" : i.due}
              </span>
            )}
          </small>
          {slot && (
            <small className={slot.late ? "late" : "slot"}>
              {slot.date === today ? "Today" : slot.date} · {clock(slot.from)} –{" "}
              {clock(slot.to)}
              {slot.late ? " · After deadline" : ""}
            </small>
          )}
          {calendar.unplaced.has(i.id) && (
            <small className="late">
              No available block · shorten or split this activity
            </small>
          )}
          {i.module && <small>{i.module}</small>}
          {i.notes && (
            <details>
              <summary>Lesson notes</summary>
              {i.notes}
            </details>
          )}
          {i.url && (
            <a href={i.url} target="_blank" rel="noopener noreferrer">
              Open resource ↗
            </a>
          )}
          {goal && <progress value={n} max={tasks.length || 1} />}
        </div>
        {habit ? (
          <span className="fire" title="Scheduled-day streak">
            <Flame />
            {streak(i, today)}
          </span>
        ) : (
          <span className={"tag " + i.priority}>{i.priority}</span>
        )}
        {goal && (
          <button
            title={i.paused ? "Resume" : "Pause"}
            onClick={() => put({ ...i, paused: !i.paused })}
          >
            {i.paused ? <Play /> : <Pause />}
          </button>
        )}
        <button title={"Edit " + i.title} onClick={() => open(i)}>
          <Pencil />
        </button>
      </article>
    );
  }
  function panel(k: Kind, arr: Item[]) {
    return (
      <section>
        <header>
          <h2>
            {k}s <em>{arr.length}</em>
          </h2>
          <button title={"New " + k} onClick={() => open(fresh(k))}>
            <Plus />
          </button>
        </header>
        {arr.map(row)}
        {!arr.length && (
          <p>
            {page === "Today"
              ? {
                  Task: "No tasks scheduled today. Check Calendar for upcoming work.",
                  Habit: "No habits scheduled today.",
                  Goal: "No active goals yet.",
                }[k]
              : "No " + k.toLowerCase() + "s yet."}
          </p>
        )}
      </section>
    );
  }
  const kind = page === "Goals" ? "Goal" : page === "Habits" ? "Habit" : "Task";
  const existing = items.some((i) => i.id === edit?.id);
  return (
    <>
      <nav>
        <div className="brand">
          <BookOpen />
          LearningGoals
        </div>
        <div className="tabs">
          {Object.entries(nav).map(([key, Icon]) => (
            <button
              key={key}
              className={page === key ? "selected" : ""}
              onClick={() => {
                go(key);
                say("");
              }}
            >
              <Icon />
              {key}
            </button>
          ))}
        </div>
        <button
          className="theme"
          aria-label={dark ? "Light mode" : "Dark mode"}
          onClick={() => theme(!dark)}
        >
          {dark ? <Sun /> : <Moon />}
          <span>{dark ? "Light" : "Dark"} mode</span>
        </button>
      </nav>
      <main>
        <header>
          <div>
            <small className="date">
              {new Date(today + "T12:00").toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </small>
            <h1>{page}</h1>
          </div>
          {![
            "Settings",
            "Progress",
            "Courses",
            "Focus",
            "Calendar",
            "Coach",
          ].includes(page) && add(kind)}
        </header>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {hosted && (
          <div className="syncbar">
            {status}{" "}
            {draft ? (
              <>
                <a
                  download="unsaved-planner.json"
                  href={
                    "data:application/json;charset=utf-8," +
                    encodeURIComponent(JSON.stringify(draft))
                  }
                >
                  Download draft
                </a>
                <button onClick={() => resolve(true)}>Keep this device</button>
                <button onClick={() => resolve(false)}>Use cloud</button>
              </>
            ) : (
              <button onClick={refresh}>Sync now</button>
            )}
          </div>
        )}
        <Install show={page === "Settings"} />
        {page === "Settings" && <Versions data={data} save={save} />}
        <Focus
          data={data}
          visible={page === "Focus"}
          go={() => go("Focus")}
          record={(s) =>
            save({ ...data, sessions: [...(data.sessions || []), s] }, "", true)
          }
        />
        {page === "Settings" && (
          <section>
            <header>
              <h2>Personal study plan</h2>
              <button className="primary" onClick={() => guide(true)}>
                Personalise
              </button>
            </header>
            <p>
              {data.profile
                ? data.profile.ambition +
                  " · " +
                  data.profile.method +
                  " · " +
                  data.profile.duration +
                  " min sessions"
                : "Choose your goal, availability and learning preferences."}
            </p>
          </section>
        )}
        {!hosted && (
          <Cloud
            data={data}
            base={source.blocks}
            state={cloud}
            save={save}
            show={page === "Settings"}
          />
        )}
        {!hosted && (
          <Integrations
            planner={planner}
            source={source}
            items={items}
            slots={calendar.slots}
            now={now}
            show={page === "Settings"}
          />
        )}
        {page === "Coach" ? (
          <Coach
            data={data}
            planner={planner}
            now={now}
            save={save}
            go={go}
            create={() => open(fresh("Goal"))}
          />
        ) : page === "Calendar" ? (
          <Planner data={planner} now={now} put={put} open={open} />
        ) : page === "Focus" ? null : page === "Courses" ? (
          <Courses
            data={planner}
            now={now}
            busy={busy}
            commit={async (added) => {
              if (
                await save(
                  { ...data, items: [...items, ...added] },
                  "Course imported. Find its lessons in Tasks.",
                )
              )
                go("Goals");
            }}
          />
        ) : page === "Today" ? (
          <>
            <div className="hero">
              <div>
                <small>
                  {data.profile?.name
                    ? "WELCOME, " + data.profile.name.toUpperCase()
                    : "DAILY PROGRESS"}
                </small>
                <h2>
                  {count} of {list.length} completed
                </h2>
                <progress value={count} max={list.length || 1} />
                <small>
                  <Clock3 /> {remaining} min remaining · {start} – {end}
                </small>
              </div>
            </div>
            {!data.profile && !hide && (
              <aside className="onboard">
                <Sparkles />
                <div className="grow">
                  <strong>Make a plan that fits your day</strong>
                  <small>Choose a goal, study days and a learning style.</small>
                </div>
                <button className="primary" onClick={() => guide(true)}>
                  Get started <ArrowRight />
                </button>
                <button
                  onClick={() => {
                    skip(true);
                    localStorage.setItem("lg.skip", "yes");
                  }}
                >
                  Skip
                </button>
              </aside>
            )}
            <div className="quick">
              <button onClick={() => go("Calendar")}>
                <CalendarRange />
                <div>
                  <small>Up next</small>
                  <strong>
                    {nextTask
                      ? (nextTask[1].date === today
                          ? ""
                          : nextTask[1].date + " · ") +
                        clock(nextTask[1].from) +
                        " · " +
                        items.find((i) => i.id === nextTask[0])?.title
                      : "Open calendar"}
                  </strong>
                </div>
              </button>
              <button onClick={() => go("Focus")}>
                <Timer />
                <div>
                  <small>Focus today</small>
                  <strong>
                    {Math.floor(
                      (data.sessions || [])
                        .filter((s) => s.date === today)
                        .reduce((n, s) => n + s.seconds, 0) / 60,
                    )}{" "}
                    min · Start timer
                  </strong>
                </div>
              </button>
              <button onClick={() => go("Progress")}>
                <ChartNoAxesColumn />
                <div>
                  <small>Active goals</small>
                  <strong>{active.length} · View progress</strong>
                </div>
              </button>
            </div>
            {active.length > 0 && (
              <aside className="coachHint">
                <Sparkles />
                <div className="grow">
                  <strong>Study with your coach</strong>
                  <small>
                    {data.attempts?.length
                      ? "Latest assessment · " +
                        data.attempts.at(-1)!.topic +
                        " · " +
                        data.attempts.at(-1)!.score +
                        "%"
                      : "Ask a question, take a quiz or schedule spaced revision."}
                  </small>
                </div>
                <button onClick={() => go("Coach")}>
                  Open coach <ArrowRight />
                </button>
              </aside>
            )}
            {!!moved.length && (
              <details className="carry">
                <summary>
                  {moved.length} delayed {moved.length === 1 ? "task" : "tasks"}{" "}
                  automatically rescheduled
                </summary>
                {moved.map((i) => (
                  <p key={i.id}>
                    {i.title} · Due {i.due} → {calendar.slots.get(i.id)!.date}{" "}
                    at {clock(calendar.slots.get(i.id)!.from)}
                  </p>
                ))}
                <button onClick={() => go("Calendar")}>Review calendar</button>
              </details>
            )}
            {remaining > capacity && (
              <p className="late">
                Planned work exceeds your remaining hours by{" "}
                {remaining - capacity} minutes.
              </p>
            )}
            {!items.length && (
              <aside>
                Start with a goal or try an example.
                <button onClick={() => update(samples())}>
                  Load sample planner
                </button>
              </aside>
            )}
            <div className="grid">
              <div>
                {panel(
                  "Task",
                  list.filter((i) => i.kind === "Task"),
                )}
                {panel(
                  "Habit",
                  list.filter((i) => i.kind === "Habit"),
                )}
              </div>
              {panel("Goal", active)}
            </div>
          </>
        ) : page === "Settings" ? (
          <>
            <section>
              <h2>Working hours</h2>
              <form
                key={start + end}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget),
                    a = String(f.get("start")),
                    b = String(f.get("end"));
                  if (a >= b)
                    return warn(
                      "End must be later than start on the same day.",
                    );
                  save({ ...data, start: a, end: b }, "Working hours saved.");
                }}
              >
                <div className="pair">
                  <label>
                    Start
                    <input
                      required
                      type="time"
                      name="start"
                      defaultValue={start}
                    />
                  </label>
                  <label>
                    End
                    <input required type="time" name="end" defaultValue={end} />
                  </label>
                </div>
                <button className="primary">Save hours</button>
              </form>
            </section>
            <section>
              <h2>{hosted ? "Transfer planner" : "Local data"}</h2>
              <p>
                {hosted
                  ? "Import your desktop JSON here once."
                  : "Saved in this browser on this device. Export a backup before clearing site data."}{" "}
                Restoring replaces the entire planner.
              </p>
              <button
                onClick={() => {
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(
                    new Blob([JSON.stringify(data, null, 2)], {
                      type: "application/json",
                    }),
                  );
                  a.download = "LearningGoals-" + today + ".json";
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                }}
              >
                <Download />
                Export JSON
              </button>
              <button onClick={() => file.current?.click()}>
                <Upload />
                Restore backup
              </button>
              <input
                hidden
                ref={file}
                type="file"
                accept=".json"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  try {
                    const next = schema.parse(JSON.parse(await f.text()));
                    if (
                      confirm(
                        "Replace all current data with " +
                          next.items.length +
                          " saved entries and their settings?",
                      )
                    )
                      await save(next, "Backup restored.");
                  } catch {
                    warn("Invalid backup. Your planner is unchanged.");
                  }
                }}
              />
            </section>
          </>
        ) : page === "Progress" ? (
          <>
            <Analytics data={data} today={today} />
            <section>
              <header>
                <h2>Quiz performance</h2>
                <button onClick={() => go("Coach")}>Open coach</button>
              </header>
              {!data.attempts?.length && (
                <p>Complete a quiz to track your learning stage.</p>
              )}
              {[...new Set(data.attempts?.map((a) => a.topicId))].map((id) => {
                const rows = data.attempts!.filter((a) => a.topicId === id),
                  a = rows.at(-1)!;
                return (
                  <article key={id}>
                    <div className="grow">
                      <strong>{a.topic}</strong>
                      <small>
                        {rows.length} attempts · {a.date} · {adapt(rows).level}
                      </small>
                      <progress value={a.score} max={100} />
                    </div>
                    <strong>{a.score}%</strong>
                  </article>
                );
              })}
            </section>
            <section>
              <h2>
                {items.filter((i) => i.kind === "Task" && i.done).length} of{" "}
                {items.filter((i) => i.kind === "Task").length} tasks completed
                overall
              </h2>
              <p>
                Goal progress counts linked tasks. Habit streaks count
                consecutive scheduled days.
              </p>
            </section>
            {panel("Goal", goals)}
            {panel(
              "Habit",
              items.filter((i) => i.kind === "Habit"),
            )}
          </>
        ) : (
          <>
            {page === "Tasks" && (
              <aside>
                Auto-scheduled within {start} – {end}. Habits reserve time
                first. Open tasks are ordered by scheduled time. Deadlines stay
                unchanged.
              </aside>
            )}
            {panel(
              kind,
              items
                .filter((i) => i.kind === kind)
                .sort((a, b) => {
                  if (kind !== "Task") return 0;
                  const x = calendar.slots.get(a.id),
                    y = calendar.slots.get(b.id);
                  return (
                    (x?.date ?? "zz").localeCompare(y?.date ?? "zz") ||
                    (x?.from ?? 0) - (y?.from ?? 0)
                  );
                }),
            )}
          </>
        )}
      </main>
      {welcome && (
        <Welcome
          data={planner}
          close={() => guide(false)}
          finish={async (d) => {
            const { blocks, ...clean } = d;
            if (await save(clean, "Personal plan saved.")) {
              guide(false);
              go("Today");
            }
          }}
        />
      )}
      {edit && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => open(undefined)}
        >
          <header>
            <h2>
              {existing ? "Edit" : "Add"} {edit.kind.toLowerCase()}
            </h2>
            <button title="Close" onClick={() => open(undefined)}>
              <X />
            </button>
          </header>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const original = items.find((t) => t.id === edit.id);
              put({
                ...edit,
                planned: original?.due === edit.due ? edit.planned : undefined,
                fixed: edit.due || edit.planned ? edit.fixed : undefined,
              });
            }}
          >
            <label>
              Title
              <input
                autoFocus
                required
                maxLength={100}
                value={edit.title}
                onChange={(e) => open({ ...edit, title: e.target.value })}
              />
            </label>
            {edit.kind !== "Goal" && (
              <>
                <label>
                  Goal
                  <select
                    value={edit.parent}
                    onChange={(e) => open({ ...edit, parent: e.target.value })}
                  >
                    <option value="">Independent</option>
                    {goals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                        {g.paused ? " (paused)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Estimated minutes
                  <input
                    type="number"
                    required
                    min="1"
                    max="1440"
                    value={edit.minutes || ""}
                    onChange={(e) =>
                      open({ ...edit, minutes: Number(e.target.value) })
                    }
                  />
                </label>
              </>
            )}
            {edit.kind === "Task" && edit.due && (
              <label>
                Start time (optional, overrides automatic scheduling)
                <input
                  type="time"
                  value={edit.fixed === undefined ? "" : clock(edit.fixed)}
                  onChange={(e) =>
                    open({
                      ...edit,
                      fixed: e.target.value
                        ? minutes(e.target.value)
                        : undefined,
                    })
                  }
                />
              </label>
            )}
            {edit.kind === "Habit" ? (
              <fieldset>
                <legend>Repeat on</legend>
                {weekdays.map((w, x) => (
                  <button
                    type="button"
                    key={w}
                    aria-pressed={edit.days.includes(x)}
                    onClick={() =>
                      open({
                        ...edit,
                        days: edit.days.includes(x)
                          ? edit.days.filter((d) => d !== x)
                          : [...edit.days, x].sort(),
                      })
                    }
                  >
                    {w}
                  </button>
                ))}
              </fieldset>
            ) : (
              <div className="pair">
                <label>
                  Deadline
                  <input
                    type="date"
                    max="9999-12-31"
                    value={edit.due}
                    onChange={(e) => open({ ...edit, due: e.target.value })}
                  />
                </label>
                <label>
                  Priority
                  <select
                    value={edit.priority}
                    onChange={(e) =>
                      open({
                        ...edit,
                        priority: e.target.value as Item["priority"],
                      })
                    }
                  >
                    {["High", "Medium", "Low"].map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {error && <small role="alert">{error}</small>}
            <header>
              <button
                disabled={busy || !edit.title.trim() || !edit.days.length}
                className="primary"
              >
                Save {edit.kind.toLowerCase()}
              </button>
              {existing && (
                <button
                  type="button"
                  className="late"
                  onClick={() => {
                    if (
                      confirm(
                        "Delete " +
                          edit.title +
                          "? " +
                          (edit.kind === "Goal"
                            ? "Linked items will become independent."
                            : ""),
                      )
                    )
                      update(remove(items, edit.id));
                  }}
                >
                  <Trash2 />
                  Delete
                </button>
              )}
            </header>
          </form>
        </dialog>
      )}
    </>
  );
}
