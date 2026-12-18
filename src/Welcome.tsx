import { useState } from "react";
import { day, type Data, type Profile } from "./model";
import { shift, clock } from "./schedule";
import { starter } from "./personal";
export default function Welcome({
  data,
  finish,
  close,
}: {
  data: Data;
  finish: (d: Data) => void;
  close: () => void;
}) {
  const [p, change] = useState<Profile>(
    data.profile || {
      name: "",
      ambition: "",
      method: "Mixed",
      duration: 25,
      days: [1, 2, 3, 4, 5],
      target: shift(day(), 30),
    },
  );
  const [goal, select] = useState(""),
    [step, next] = useState(0),
    [start, a] = useState(data.start),
    [end, b] = useState(data.end),
    [make, generate] = useState(!data.profile);
  const goals = data.items.filter((i) => i.kind === "Goal" && !i.paused);
  let result: ReturnType<typeof starter> | undefined, issue;
  if (step === 2 && make)
    try {
      result = starter({ ...data, start, end }, p, goal);
    } catch (e) {
      issue = (e as Error).message;
    }
  const allowed =
    !!p.ambition.trim() && p.target >= day() && p.target.length === 10;
  return (
    <dialog
      className="welcome"
      ref={(d) => {
        if (d && !d.open) d.showModal();
      }}
      onCancel={close}
    >
      <header>
        <small>YOUR STUDY PLAN · {step + 1} / 3</small>
        <button onClick={close}>Skip for now</button>
      </header>
      <progress value={step + 1} max={3} />
      <h2>
        {
          [
            "What do you want to achieve?",
            "Find your rhythm",
            "Review your plan",
          ][step]
        }
      </h2>
      {step === 0 && (
        <>
          <label>
            Preferred name (optional)
            <input
              value={p.name}
              maxLength={50}
              onChange={(e) => change({ ...p, name: e.target.value })}
            />
          </label>
          {goals.length > 0 && (
            <label>
              Start from
              <select
                value={goal}
                onChange={(e) => {
                  select(e.target.value);
                  const g = goals.find((i) => i.id === e.target.value);
                  change({
                    ...p,
                    ambition: g?.title || "",
                    target: g?.due || p.target,
                  });
                }}
              >
                <option value="">New ambition</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Learning goal
            <input
              disabled={!!goal}
              placeholder="Read 10 books"
              maxLength={100}
              value={p.ambition}
              onChange={(e) => change({ ...p, ambition: e.target.value })}
            />
          </label>
          <label>
            Target date
            <input
              type="date"
              min={day()}
              value={p.target}
              onChange={(e) => change({ ...p, target: e.target.value })}
            />
          </label>
        </>
      )}
      {step === 1 && (
        <>
          <label>
            How do you learn best?
            <select
              value={p.method}
              onChange={(e) =>
                change({ ...p, method: e.target.value as Profile["method"] })
              }
            >
              {["Mixed", "Reading", "Video", "Hands-on"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <div className="pair">
            <label>
              Available from
              <input
                type="time"
                value={start}
                onChange={(e) => a(e.target.value)}
              />
            </label>
            <label>
              Until
              <input
                type="time"
                value={end}
                onChange={(e) => b(e.target.value)}
              />
            </label>
          </div>
          <label>
            Session length
            <select
              value={p.duration}
              onChange={(e) => change({ ...p, duration: +e.target.value })}
            >
              {[10, 15, 20, 25, 30, 45, 60, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m} minutes
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend>Study days</legend>
            {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((x, n) => (
              <button
                key={x}
                aria-pressed={p.days.includes(n)}
                onClick={() =>
                  change({
                    ...p,
                    days: p.days.includes(n)
                      ? p.days.filter((d) => d !== n)
                      : [...p.days, n],
                  })
                }
              >
                {x}
              </button>
            ))}
          </fieldset>
          {(!start || !end || start >= end || !p.days.length) && (
            <p role="alert">
              Choose a valid daily window and at least one day.
            </p>
          )}
        </>
      )}
      {step === 2 && (
        <>
          <h3>{p.ambition}</h3>
          <p>
            {p.method} · {p.duration} min · {start} – {end} · Target {p.target}
          </p>
          <label className="checkline">
            <input
              type="checkbox"
              checked={make}
              onChange={(e) => generate(e.target.checked)}
            />
            Add a five-step starter plan{" "}
            {goal ? "and update this goal’s deadline" : "as a new goal"}
          </label>
          {issue && <p role="alert">{issue}</p>}
          {result?.entries.slice(1).map((t) => (
            <article key={t.id}>
              <div>
                <small>
                  {t.due} · {clock(result!.reserved.get(t.id)!.from)} ·{" "}
                  {t.minutes} min
                </small>
                {t.title}
              </div>
            </article>
          ))}
          <p>
            These hours apply to the whole planner. Your preferences also set
            defaults for courses and focus sessions.
          </p>
        </>
      )}
      <header>
        {step > 0 && <button onClick={() => next(step - 1)}>Back</button>}
        <button
          className="primary"
          disabled={
            !allowed ||
            (step > 0 && (!start || !end || start >= end || !p.days.length)) ||
            !!issue
          }
          onClick={() =>
            step < 2
              ? next(step + 1)
              : finish({
                  ...data,
                  start,
                  end,
                  items: result?.items || data.items,
                  profile: p,
                })
          }
        >
          {step === 2 ? "Save plan" : step === 1 ? "Preview plan" : "Continue"}
        </button>
      </header>
    </dialog>
  );
}
