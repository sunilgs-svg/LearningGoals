import Discover from "./Discover";
import { clock, fit } from "./schedule";
import type { Data } from "./model";
import { useState, useMemo } from "react";
import { Copy, ExternalLink, CalendarDays } from "lucide-react";
import { day, type Item } from "./model";
import { parseCourse, plan, example } from "./course";
export default function Courses({
  data,
  now,
  busy,
  commit,
}: {
  data: Data;
  now: Date;
  busy: boolean;
  commit: (items: Item[]) => Promise<void>;
}) {
  const [maxSession, limit] = useState(data.profile?.duration ?? 60);
  const items = data.items;
  const [deadline, setDeadline] = useState("");
  const [topic, setTopic] = useState(""),
    [level, setLevel] = useState("Beginner"),
    [count, setCount] = useState(10),
    [duration, setDuration] = useState(data.profile?.duration ?? 30),
    [raw, setRaw] = useState(""),
    [start, setStart] = useState(day()),
    [days, setDays] = useState(data.profile?.days ?? [1, 2, 3, 4, 5]),
    [status, say] = useState(""),
    [error, warn] = useState("");
  const prompt =
    (data.profile
      ? "Preferred learning method: " + data.profile.method + ". "
      : "") +
    "Design a " +
    level +
    " course on " +
    (topic.trim() || "[your topic]") +
    " with exactly " +
    count +
    " lessons, each about " +
    duration +
    " minutes. Return only valid JSON matching this structure: " +
    JSON.stringify(example) +
    ". Replace the sample content. Group lessons in modules. Include a concrete exercise and success criterion in each notes field. Use titles of 1–100 characters, notes up to 2000 characters and integer minutes. Only include a url if you know a real public HTTPS learning resource. Otherwise omit url. No extra fields.";
  const preview = useMemo(() => {
    try {
      return {
        ...fit(
          plan(parseCourse(raw), start, days),
          data,
          start,
          days,
          deadline,
          now,
          maxSession,
        ),
        issue: undefined,
      };
    } catch (e) {
      return { entries: undefined, issue: (e as Error).message };
    }
  }, [raw, start, days, deadline, data, now, maxSession]);
  const entries = preview.entries,
    dup =
      entries &&
      items.some(
        (i) =>
          i.kind === "Goal" &&
          i.title.toLowerCase() === entries[0].title.toLowerCase(),
      );
  const valid =
    topic.trim() &&
    Number.isInteger(count) &&
    count >= 1 &&
    count <= 100 &&
    Number.isInteger(duration) &&
    duration >= 1 &&
    duration <= 240;
  return (
    <div className="courses">
      <Discover
        choose={(course) => {
          if (
            raw.trim() &&
            !confirm(
              "Replace the current course draft? Saved goals will stay unchanged.",
            )
          )
            return;
          warn("");
          setRaw(JSON.stringify(course, null, 2));
          requestAnimationFrame(() =>
            document
              .getElementById("schedule")
              ?.scrollIntoView({ behavior: "smooth" }),
          );
        }}
      />
      <section>
        <h2>Build a course with AI</h2>
        <p>
          Copy the prompt, open your preferred assistant and paste it into a new
          chat. Bring the JSON reply back here. Your planner stays private.
        </p>
        <label>
          Learning objective
          <input
            placeholder="e.g. Build a personal website with React"
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              say("");
            }}
          />
        </label>
        <div className="pair">
          <label>
            Level
            <select value={level} onChange={(e) => setLevel(e.target.value)}>
              {["Beginner", "Intermediate", "Advanced"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Lessons (1–100)
            <input
              type="number"
              min="1"
              max="100"
              value={count || ""}
              onChange={(e) => setCount(+e.target.value)}
            />
          </label>
        </div>
        <label>
          Minutes per lesson (1–240)
          <input
            type="number"
            min="1"
            max="240"
            value={duration || ""}
            onChange={(e) => setDuration(+e.target.value)}
          />
        </label>
        <details>
          <summary>Review prompt</summary>
          <textarea
            readOnly
            onFocus={(e) => e.target.select()}
            value={prompt}
          />
        </details>
        <button
          className="primary"
          disabled={!valid}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(prompt);
              say("Prompt copied. Paste it into your chat.");
            } catch {
              say("Open Review prompt and copy the text manually.");
            }
          }}
        >
          <Copy />
          Copy prompt
        </button>
        <small role="status">{status}</small>
        <div className="providers">
          {[
            ["ChatGPT", "https://chatgpt.com/"],
            ["Claude", "https://claude.ai/new"],
          ].map(([name, url]) => (
            <a key={name} href={url} target="_blank" rel="noopener noreferrer">
              {name} <ExternalLink />
            </a>
          ))}
        </div>
      </section>
      <section>
        <h2>Import a course</h2>
        <p>
          Use a saved course file or paste a reply. Review generated content and
          links before using them.
        </p>
        <input
          aria-label="Course file"
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setRaw("");
            warn("");
            try {
              if (f.size > 4000000) throw Error();
              setRaw(await f.text());
            } catch {
              warn("Could not read file. Choose a JSON file under 4 MB.");
            }
          }}
        />
        <label>
          Course JSON
          <textarea
            placeholder='{"title": "…", "modules": […]}'
            value={raw}
            onChange={(e) => {
              warn("");
              setRaw(e.target.value);
            }}
          />
        </label>
        <button
          onClick={() => {
            warn("");
            setRaw(JSON.stringify(example, null, 2));
          }}
        >
          Use example
        </button>
        {entries && (
          <a
            download="course.json"
            href={
              "data:application/json;charset=utf-8," +
              encodeURIComponent(JSON.stringify(parseCourse(raw), null, 2))
            }
          >
            Download JSON
          </a>
        )}
        <div id="schedule">
          <h3>Automatic schedule</h3>
          <label>
            Maximum minutes per session
            <input
              type="number"
              min="5"
              max="1440"
              value={maxSession || ""}
              onChange={(e) => limit(+e.target.value)}
            />
          </label>
          <small>
            Long lessons split across study days to fit available time.
          </small>
          <small>
            Available {data.start} – {data.end} · Existing tasks and habits take
            priority.
          </small>
          <label>
            Finish by (optional)
            <input
              type="date"
              min={start}
              max="9999-12-31"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </label>
          <label>
            Start date
            <input
              type="date"
              min={day(now)}
              max="9999-12-31"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <fieldset>
            <legend>Study days · one session per day</legend>
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, n) => (
              <button
                key={d}
                aria-pressed={days.includes(n)}
                onClick={() =>
                  setDays(
                    days.includes(n)
                      ? days.filter((x) => x !== n)
                      : [...days, n],
                  )
                }
              >
                {d}
              </button>
            ))}
          </fieldset>
        </div>
        {(error || (raw && preview.issue)) && (
          <p role="alert">{error || preview.issue}</p>
        )}
      </section>
      {entries && (
        <section className="preview">
          <header>
            <h2>{entries[0].title}</h2>
            <button
              className="primary"
              disabled={busy || dup || preview.missed}
              onClick={() => commit(entries)}
            >
              <CalendarDays />
              Import {entries.length - 1} lessons
            </button>
          </header>
          {dup && (
            <p role="alert">
              A goal with this title already exists. Change the course title
              before importing.
            </p>
          )}
          <p>
            One new goal · {entries.slice(1).reduce((s, t) => s + t.minutes, 0)}{" "}
            minutes · Earliest finish {preview.finish} · {preview.skipped} study
            days skipped for capacity
          </p>
          {preview.missed && (
            <p role="alert">
              This plan misses your deadline. Extend it to {preview.finish} or
              select more study days.
            </p>
          )}
          {!!preview.conflicts && (
            <p role="alert">
              {preview.conflicts} existing activities are late or cannot fit.
              Check Tasks and Today.
            </p>
          )}
          {entries.slice(1).map((i) => (
            <article key={i.id}>
              <div>
                <small>
                  {i.due} · {clock(preview.reserved.get(i.id)!.from)} –{" "}
                  {clock(preview.reserved.get(i.id)!.to)} · {i.module} ·{" "}
                  {i.minutes} min
                </small>
                <strong>{i.title}</strong>
                <div>{i.notes}</div>
                {i.url && <small>{i.url}</small>}
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
