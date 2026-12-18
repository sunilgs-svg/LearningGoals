import { useState, useEffect, useRef } from "react";
import { Sparkles, RefreshCw, BookOpen, ArrowRight, Check } from "lucide-react";
import { post } from "./calendar";
import {
  day,
  type Data,
  type Item,
  type Attempt,
  type Question,
} from "./model";
import {
  adapt,
  missed,
  recommendations,
  localSteps,
  practiceSteps,
  propose,
  questionsFromAI,
  cloze,
  grade,
  type Step,
} from "./learning";
import { clock, schedule } from "./schedule";
import "./coach.css";
type Mode = "coach" | "quiz" | "path" | "review";
const labels: Record<Mode, string> = {
  coach: "Ask coach",
  quiz: "Quiz",
  path: "Learning path",
  review: "Revision",
};
type Props = {
  data: Data;
  planner: Data;
  now: Date;
  save: (d: Data, msg?: string) => Promise<unknown>;
  create: () => void;
  go: (p: string) => void;
};
export default function Coach(props: Props) {
  const goals = props.data.items.filter((i) => i.kind === "Goal" && !i.paused);
  const [goalId, select] = useState(""),
    [lessonId, pick] = useState(""),
    [models, list] = useState<string[]>([]),
    [model, choose] = useState(""),
    [checking, check] = useState(true),
    [online, connect] = useState(false);
  const goal = goals.find((g) => g.id === goalId) || goals[0];
  const lessons = props.data.items.filter(
    (i) => i.kind === "Task" && i.parent === goal?.id && !i.practice,
  );
  const lesson = lessons.find((i) => i.id === lessonId) || goal;
  async function refresh() {
    check(true);
    try {
      const names: string[] = JSON.parse(await post("models", ""));
      if (!Array.isArray(names)) throw Error();
      list(names);
      connect(true);
      const preferred = localStorage.getItem("lg.model");
      choose(
        preferred !== null && (preferred === "" || names.includes(preferred))
          ? preferred
          : names.find((n) => n.startsWith("qwen3:")) || names[0] || "",
      );
    } catch {
      connect(false);
      choose("");
      list([]);
    } finally {
      check(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <>
      <section className="coachbar">
        <header>
          <div>
            <h2>
              <Sparkles /> Personal learning coach
            </h2>
            <small>
              {checking
                ? "Checking local models…"
                : model
                  ? "Ollama connected · Runs on this computer"
                  : online && !models.length
                    ? "Ollama is running. Download a local model to enable AI."
                    : !online
                      ? "Ollama unavailable · Offline practice is available."
                      : "Offline practice · No model selected"}
            </small>
          </div>
          <div className="tools">
            <select
              aria-label="Coach engine"
              value={model}
              disabled={checking}
              onChange={(e) => {
                choose(e.target.value);
                localStorage.setItem("lg.model", e.target.value);
              }}
            >
              <option value="">Offline practice</option>
              {models.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <button
              disabled={checking}
              onClick={refresh}
              title="Refresh local models"
            >
              <RefreshCw />
            </button>
          </div>
        </header>
        {!model && !checking && (
          <details>
            <summary>Enable local AI</summary>
            <p>
              Start Ollama on this computer, then run{" "}
              <code>ollama pull qwen3:1.7b</code> if you need a model. Refresh
              the model list above. For the isolated Mac setup see the
              installation guide. The hosted static copy supports offline
              practice only.
            </p>
          </details>
        )}
        {goal ? (
          <div className="pair">
            <label>
              Active goal
              <select
                value={goal.id}
                onChange={(e) => {
                  select(e.target.value);
                  pick("");
                }}
              >
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Study topic
              <select value={lesson.id} onChange={(e) => pick(e.target.value)}>
                <option value={goal.id}>Whole goal</option>
                {lessons.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <>
            <p>
              Create or resume a goal to get recommendations and start a quiz.
            </p>
            <button className="primary" onClick={props.create}>
              Add goal
            </button>
            <button onClick={() => props.go("Goals")}>Manage goals</button>
          </>
        )}
      </section>
      {goal && (
        <Study
          key={lesson.id}
          {...props}
          goal={goal}
          topic={lesson}
          lessons={lessons}
          model={model}
          checking={checking}
        />
      )}
    </>
  );
}
function Study({
  goal,
  topic,
  lessons,
  model,
  checking,
  data,
  planner,
  now,
  save,
  go,
}: Props & {
  goal: Item;
  topic: Item;
  lessons: Item[];
  model: string;
  checking: boolean;
}) {
  const [mode, tab] = useState<Mode>("coach"),
    [notes, write] = useState(topic.notes || ""),
    [query, ask] = useState(""),
    [waiting, wait] = useState(false),
    [error, warn] = useState(""),
    [quiz, test] = useState<Question[]>([]),
    [answers, answer] = useState<number[]>([]),
    [source, origin] = useState(""),
    [result, show] = useState<Attempt>(),
    [draft, preview] = useState<{
      kind: "path" | "review";
      steps: Step[];
      source: string;
    }>(),
    [status, say] = useState("");
  const current = useRef(data);
  current.current = data;
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const history = (data.attempts || []).filter((a) => a.topicId === topic.id),
    last = history.at(-1),
    policy = adapt(history);
  const messages = (data.coaching || []).filter((c) => c.topicId === topic.id);
  const info = recommendations(planner, goal, now);
  const suggested = info.next
    ? "Start with “" +
      info.next +
      "”" +
      (info.date ? " on " + info.date : "") +
      "."
    : "Choose a concrete milestone for “" +
      goal.title +
      "” and add your first study session.";
  const context = JSON.stringify({
    goal: goal.title,
    topic: topic.title,
    material: notes.trim().slice(0, 2800),
    lessons:
      topic.id === goal.id
        ? lessons.slice(0, 8).map((l) => [l.title, l.notes?.slice(0, 160)])
        : undefined,
    progress: info,
    difficulty: policy.level,
    lastScore: last?.score,
    missedConcepts: missed(last).map((q) => q.slice(0, 170)),
    recent:
      mode === "coach"
        ? messages
            .slice(-2)
            .map((m) => [m.question.slice(0, 200), m.reply.slice(0, 490)])
        : undefined,
  });
  const upcoming = data.items
    .filter(
      (i) =>
        i.topicId === topic.id && i.parent === goal.id && i.practice && !i.done,
    )
    .sort((a, b) => a.due.localeCompare(b.due));
  const calendar = schedule(planner, now);
  const offlineNotes =
    notes.trim() ||
    (topic === goal ? lessons.map((i) => i.notes || i.title).join("\n") : "");
  async function run(kind: Mode, question = "") {
    wait(true);
    warn("");
    say("");
    try {
      if (kind === "coach" && !model)
        throw Error(
          "Select a local Ollama model for chat. The recommendations below work without AI.",
        );
      const r = model
        ? JSON.parse(
            await post(
              "ai",
              JSON.stringify({ model, mode: kind, context, question }),
            ),
          )
        : null;
      if (!active.current) return;
      if (kind === "coach") {
        const latest = current.current;
        if (
          await save({
            ...latest,
            coaching: [
              ...(latest.coaching || []),
              { topicId: topic.id, question, reply: r.reply, source: model },
            ].slice(-80),
          })
        )
          ask("");
      } else if (kind === "quiz") {
        const qs = model ? questionsFromAI(r) : cloze(offlineNotes);
        if (!qs.length)
          throw Error(
            "Add a few sentences of study notes above to create a fill-in-the-blank quiz.",
          );
        test(qs);
        origin(model || "Notes practice");
        answer(qs.map(() => -1));
        show(undefined);
      } else {
        const steps: Step[] = model
          ? r.steps
          : kind === "path"
            ? localSteps(topic.title, history)
            : practiceSteps(topic.title, history);
        preview({ kind, steps, source: model || "Offline template" });
      }
    } catch (e) {
      warn(
        !model
          ? (e as Error).message
          : "The local model did not return a usable response. Retry, choose a different model or use offline practice. Your plan is unchanged.",
      );
    } finally {
      wait(false);
    }
  }
  async function exclude(index: number) {
    const qs = quiz.filter((_, n) => n !== index),
      choices = answers.filter((_, n) => n !== index);
    if (result) {
      const revised = qs.length
        ? {
            ...result,
            questions: qs,
            answers: choices,
            score: grade(qs, choices),
          }
        : undefined;
      const attempts = (data.attempts || []).flatMap((a) =>
        a.id === result.id ? (revised ? [revised] : []) : [a],
      );
      if (!(await save({ ...data, attempts }))) return;
      show(revised);
      preview(undefined);
    }
    test(qs);
    answer(choices);
    say(
      "Question excluded. Only remaining questions count toward your learning stage.",
    );
  }
  async function submit() {
    const a: Attempt = {
      topicId: topic.id,
      topic: topic.title,
      goal: goal.id,
      score: grade(quiz, answers),
      date: day(),
      id: crypto.randomUUID(),
      questions: quiz,
      answers,
      source,
    };
    wait(true);
    say("");
    if (await save({ ...data, attempts: [...(data.attempts || []), a] })) {
      show(a);
      preview(undefined);
    }
    wait(false);
  }
  let proposal, issue;
  if (draft && draft.kind === mode)
    try {
      proposal = propose(
        planner,
        goal,
        topic.id,
        history,
        draft.kind,
        draft.steps,
        now,
      );
    } catch (e) {
      issue = (e as Error).message;
    }
  const plan = proposal;
  const change = (m: Mode) => {
    tab(m);
    warn("");
    say("");
  };
  const disabled = waiting || checking;
  return (
    <div className="studyLayout">
      <div>
        <section className="studio">
          <div className="seg">
            {(Object.keys(labels) as Mode[]).map((m) => (
              <button
                disabled={waiting}
                key={m}
                aria-pressed={mode === m}
                onClick={() => change(m)}
              >
                {labels[m]}
              </button>
            ))}
          </div>
          <label>
            Study notes · optional
            <textarea
              placeholder="Paste an excerpt or a few facts for the coach and quizzes. Links are not read automatically."
              maxLength={2800}
              value={notes}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <small>
            {model
              ? "AI runs locally. It uses your notes, lesson details, recent messages and progress. Check generated answers against your source."
              : "Offline practice uses your notes and score history. No model requests."}
          </small>
          {mode === "coach" && (
            <>
              <h2>What should I work on?</h2>
              <p>
                {suggested} {policy.action}
              </p>
              {messages.slice(-5).map((m, i) => (
                <div key={i} className="exchange">
                  <strong>{m.question}</strong>
                  <div>{m.reply}</div>
                  <small>{m.source}</small>
                </div>
              ))}
              {messages.length > 0 && (
                <button
                  onClick={() => {
                    if (confirm("Remove saved chat for this topic?"))
                      save({
                        ...data,
                        coaching: data.coaching?.filter(
                          (m) => m.topicId !== topic.id,
                        ),
                      });
                  }}
                >
                  Clear topic chat
                </button>
              )}
              {model ? (
                <>
                  <div className="prompts">
                    {[
                      "Explain this simply",
                      "Give me a practice exercise",
                      "Help me meet my deadline",
                    ].map((x) => (
                      <button key={x} onClick={() => ask(x)}>
                        {x}
                      </button>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      run("coach", query.trim());
                    }}
                  >
                    <textarea
                      aria-label="Message your coach"
                      placeholder="What would you like help with?"
                      value={query}
                      maxLength={1500}
                      onChange={(e) => ask(e.target.value)}
                    />
                    <button
                      className="primary"
                      disabled={disabled || !query.trim()}
                    >
                      Ask my coach <ArrowRight />
                    </button>
                  </form>
                </>
              ) : (
                <button className="primary" onClick={() => change("quiz")}>
                  Practise from notes
                </button>
              )}
            </>
          )}
          {mode === "quiz" && (
            <>
              <h2>Check your understanding</h2>
              <p>
                {model
                  ? "Generate three questions based on the selected topic and your latest results."
                  : "Fill in missing words from your study notes."}
              </p>
              <button
                disabled={disabled}
                className="primary"
                onClick={() => run("quiz")}
              >
                {quiz.length ? "New quiz" : "Generate quiz"}
              </button>
              {quiz.map((q, i) => (
                <fieldset key={i} className="question" disabled={waiting}>
                  <legend>
                    {i + 1}. {q.prompt}
                  </legend>
                  {q.options.map((opt, j) => (
                    <button
                      className={
                        result
                          ? j === q.correct
                            ? "right"
                            : answers[i] === j
                              ? "wrong"
                              : ""
                          : ""
                      }
                      disabled={!!result}
                      aria-pressed={answers[i] === j}
                      key={j}
                      onClick={() =>
                        answer(answers.map((a, k) => (k === i ? j : a)))
                      }
                    >
                      {String.fromCharCode(65 + j)} · {opt}{" "}
                      {result && j === q.correct && <Check />}
                    </button>
                  ))}
                  {result && (
                    <p>
                      {answers[i] === q.correct
                        ? "Correct."
                        : "Review this answer."}{" "}
                      {q.why}
                    </p>
                  )}
                  <button className="exclude" onClick={() => exclude(i)}>
                    Exclude question from score
                  </button>
                </fieldset>
              ))}
              {!!quiz.length && !result && (
                <button
                  className="primary"
                  disabled={waiting || answers.includes(-1)}
                  onClick={submit}
                >
                  Grade quiz
                </button>
              )}
              {result && (
                <aside>
                  <div>
                    <strong>
                      {result.score}% · {policy.level}
                    </strong>
                    <small>{policy.action}</small>
                  </div>
                  <button onClick={() => change("review")}>
                    Plan revision
                  </button>
                </aside>
              )}
              {history.length > 0 && (
                <>
                  <h3>Past assessments</h3>
                  {history
                    .slice(-8)
                    .reverse()
                    .map((a) => (
                      <details key={a.id}>
                        <summary>
                          {a.date} · {a.score}% · {a.source}
                        </summary>
                        {a.questions.map((q, n) => (
                          <p key={n}>
                            {q.prompt}
                            <br />
                            Your answer: {q.options[a.answers[n]]}
                            <br />
                            Correct: {q.options[q.correct]} · {q.why}
                          </p>
                        ))}
                        <button
                          onClick={() => {
                            test(a.questions);
                            answer(a.questions.map(() => -1));
                            show(undefined);
                            origin(a.source);
                          }}
                        >
                          Retake questions
                        </button>
                      </details>
                    ))}
                </>
              )}
            </>
          )}
          {(mode === "path" || mode === "review") && (
            <>
              <h2>
                {mode === "path" ? "Your next three steps" : "Spaced revision"}
              </h2>
              <p>
                {mode === "path"
                  ? policy.action
                  : "Review after " +
                    policy.intervals.join(", ") +
                    " days from your latest quiz or today. Sessions move to the next available study day."}
              </p>
              {missed(last).length > 0 && (
                <details open>
                  <summary>What needs practice</summary>
                  {missed(last).map((q, i) => (
                    <p key={i}>{q}</p>
                  ))}
                </details>
              )}
              <button
                className="primary"
                disabled={disabled}
                onClick={() => run(mode)}
              >
                {mode === "path"
                  ? "Build learning path"
                  : "Generate revision schedule"}
              </button>
              {issue && <p role="alert">{issue}</p>}
              {plan && (
                <>
                  <p>
                    {draft?.source} · {plan.replaced} unfinished, unpinned{" "}
                    {mode === "path" ? "path" : "revision"} tasks will be
                    replaced for this topic.
                  </p>
                  {plan.added.map((t, i) => (
                    <article key={i}>
                      <div>
                        <small>
                          {t.due} · {t.minutes} min
                        </small>
                        <strong>{t.title}</strong>
                        <p>{t.notes}</p>
                      </div>
                    </article>
                  ))}
                  {plan.late && (
                    <p className="late">
                      Some sessions fall after the goal deadline. Adjust it in
                      Goals or accept these dates.
                    </p>
                  )}
                  <button
                    className="primary"
                    disabled={disabled}
                    onClick={async () => {
                      wait(true);
                      if (await save({ ...data, items: plan.items })) {
                        preview(undefined);
                        say(
                          "Three sessions saved. Check Calendar for scheduled times.",
                        );
                      }
                      wait(false);
                    }}
                  >
                    Add to planner
                  </button>
                  <button onClick={() => preview(undefined)}>Discard</button>
                </>
              )}
            </>
          )}
          {waiting && (
            <p role="status">
              Working locally…{" "}
              {model ? "The first response may take a minute." : ""}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          {status && <p role="status">{status}</p>}
        </section>
      </div>
      <div>
        <section>
          <small>LEARNING STAGE</small>
          <h2>{policy.level}</h2>
          <p>
            {last
              ? "Latest quiz · " + last.score + "%"
              : "Take a quiz to adapt your plan."}
          </p>
          <div className="scoreline">
            {history.slice(-6).map((a) => (
              <span key={a.id}>{a.score}%</span>
            ))}
          </div>
          <p>
            {info.completed} tasks completed · {info.remaining} open
            <br />
            {info.focusMinutes} focus minutes this week across all goals
          </p>
          {info.risk && (
            <p className="late">
              Some work may miss the target. Review the deadline or free up more
              time.
            </p>
          )}
          {info.late > 0 && (
            <p>{info.late} overdue · Clear a short task first.</p>
          )}
          <button onClick={() => go("Focus")}>
            Open focus timer <ArrowRight />
          </button>
        </section>
        <section>
          <h2>
            <BookOpen /> Study queue
          </h2>
          {!upcoming.length && (
            <p>
              Preview and add a path or revision schedule to see your next
              sessions.
            </p>
          )}
          {upcoming.map((i) => {
            const s = calendar.slots.get(i.id);
            return (
              <article key={i.id}>
                <div>
                  <strong>{i.title}</strong>
                  <small>
                    {s ? s.date + " · " + clock(s.from) : "No available time"}
                  </small>
                </div>
              </article>
            );
          })}
          <button onClick={() => go("Calendar")}>
            View calendar <ArrowRight />
          </button>
        </section>
      </div>
    </div>
  );
}
