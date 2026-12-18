import { useState } from "react";
import { post } from "./calendar";
import { parseCourse, type Course } from "./course";
type Hit = { title: string; url: string; source: string };
export default function Live({ choose }: { choose: (c: Course) => void }) {
  const [q, edit] = useState(""),
    [hits, set] = useState<Hit[]>([]),
    [loading, lock] = useState(false),
    [msg, say] = useState(""),
    [sessions, count] = useState(4);
  const [url, setUrl] = useState(""),
    [active, busy] = useState("");
  async function extract(page: string) {
    busy(page);
    say("");
    try {
      const course = parseCourse(await post("extract", page));
      choose(course);
      say(
        course.modules.length === 50 ||
          course.modules.flatMap((m) => m.lessons).length === 100
          ? "Extraction limit reached. Check the source for additional lessons before importing."
          : "Outline found. Verify lesson titles, links and estimated times before import.",
      );
    } catch {
      say(
        "No usable public outline found. Try a direct syllabus URL or create linked sessions using Preview.",
      );
    } finally {
      busy("");
    }
  }
  return (
    <div className="live">
      <h3>Extract a syllabus</h3>
      <small>
        Use a public course page. Extraction stops at 100 entries or 50 modules.
        Review the outline before import. Lessons default to 30 minutes when
        timing is unavailable.
      </small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          extract(url.trim());
        }}
      >
        <input
          type="url"
          required
          aria-label="Public course URL"
          placeholder="https://…/course"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <button disabled={!!active} className="primary">
          {active ? "Reading page…" : "Extract syllabus"}
        </button>
      </form>
      <h3>Search the web</h3>
      <small>
        Search terms go to Bing and GitHub. Check the provider, access and fees
        before enrolling. Preview creates editable study sessions linked to the
        result.
      </small>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          lock(true);
          set([]);
          say("");
          try {
            const rows: Hit[] = JSON.parse(await post("search", q));
            const clean = rows
              .filter((x) => {
                try {
                  return (
                    new URL(x.url).protocol === "https:" && !!x.title.trim()
                  );
                } catch {
                  return false;
                }
              })
              .sort(
                (a, b) =>
                  Number(
                    /course|learn|tutorial|class|training|lecture/i.test(
                      b.title,
                    ),
                  ) -
                  Number(
                    /course|learn|tutorial|class|training|lecture/i.test(
                      a.title,
                    ),
                  ),
              );
            set(clean);
            if (!clean.length)
              say(
                "No results available. Try another topic or open web search.",
              );
          } catch {
            say("Live search unavailable. Try again or use the catalog below.");
          } finally {
            lock(false);
          }
        }}
      >
        <input
          aria-label="Web search"
          placeholder="e.g. photography for beginners"
          maxLength={120}
          value={q}
          onChange={(e) => {
            edit(e.target.value);
            set([]);
          }}
          disabled={loading}
        />
        <button disabled={loading || !q.trim()} className="primary">
          {loading ? "Searching…" : "Search online"}
        </button>
      </form>
      {msg && <p role="status">{msg}</p>}
      {q.trim() && (
        <a
          target="_blank"
          rel="noopener noreferrer"
          href={
            "https://www.google.com/search?q=" +
            encodeURIComponent(q + " free online course")
          }
        >
          Open web search ↗
        </a>
      )}
      {hits.length > 0 && (
        <>
          <label>
            30-minute study sessions
            <select value={sessions} onChange={(e) => count(+e.target.value)}>
              {[1, 2, 3, 4, 5, 6, 8, 10, 12, 20].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <div className="hits">
            {hits.map((x, n) => (
              <article key={n}>
                <div className="grow">
                  <a target="_blank" rel="noopener noreferrer" href={x.url}>
                    {x.title} ↗
                  </a>
                  <small>
                    {new URL(x.url).hostname} · {x.source}
                  </small>
                </div>
                <button disabled={!!active} onClick={() => extract(x.url)}>
                  Extract
                </button>
                <button
                  onClick={() =>
                    choose({
                      title: x.title.trim().slice(0, 100),
                      modules: [
                        {
                          title: new URL(x.url).hostname.slice(0, 100),
                          lessons: Array.from(
                            { length: sessions },
                            (_, index) => ({
                              title:
                                "Session " +
                                (index + 1) +
                                " · " +
                                q.slice(0, 78),
                              minutes: 30,
                              url: x.url,
                              notes:
                                "Continue from your last checkpoint. Record a takeaway and where to resume.",
                            }),
                          ),
                        },
                      ],
                    })
                  }
                >
                  Preview
                </button>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
