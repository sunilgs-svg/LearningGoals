import {
  fresh,
  day,
  type Data,
  type Item,
  type Attempt,
  type Question,
} from "./model";
import { schedule, shift } from "./schedule";

export type Step = { title: string; exercise: string };
export type QuizRaw = {
  questions: {
    question: string;
    answer: string;
    wrong: string[];
    explanation: string;
  }[];
};
export function shuffle<T>(values: T[]) {
  const list = [...values];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
function distinct(values: string[]) {
  return (
    new Set(
      values.map((x) =>
        x
          .toLowerCase()
          .trim()
          .replace(/[.?!]+$/, ""),
      ),
    ).size === values.length
  );
}
export function questionsFromAI(raw: QuizRaw): Question[] {
  if (
    raw.questions.length !== 3 ||
    !distinct(raw.questions.map((q) => q.question))
  )
    throw Error("Repeated question");
  return raw.questions.map((q) => {
    const options = shuffle([q.answer, ...q.wrong]);
    if (!distinct(options) || options.length !== 3)
      throw Error("Duplicate options");
    return {
      prompt: q.question,
      options,
      correct: options.indexOf(q.answer),
      why: q.explanation,
    };
  });
}
export function cloze(notes: string): Question[] {
  const sentences = notes
    .split(/(?:[.!?]\s+|\n+)/)
    .map((x) => x.trim())
    .filter((x) => x.length > 10 && x.length <= 420);
  const words = (s: string) => s.match(/[\p{L}\p{N}][\p{L}\p{N}-]{3,}/gu) || [];
  const pool = [
    ...new Set(sentences.flatMap(words).map((w) => w.toLowerCase())),
  ].filter(
    (w) =>
      ![
        "that",
        "this",
        "which",
        "will",
        "with",
        "from",
        "these",
        "have",
        "into",
        "than",
        "your",
        "they",
        "when",
      ].includes(w),
  );
  if (pool.length < 3) return [];
  const result: Question[] = [];
  for (const s of sentences) {
    const candidates = words(s).filter(
      (w) =>
        pool.includes(w.toLowerCase()) &&
        s.toLowerCase().split(w.toLowerCase()).length === 2,
    );
    const key = shuffle(candidates)[0];
    if (!key) continue;
    const answer = key.toLowerCase();
    const options = shuffle([
      answer,
      ...shuffle(pool.filter((w) => w !== answer)).slice(0, 2),
    ]);
    result.push({
      prompt: "Complete the note: " + s.replace(key, "_____"),
      options,
      correct: options.indexOf(answer),
      why: s,
    });
    if (result.length === 3) break;
  }
  return result;
}
export function grade(questions: Question[], answers: number[]) {
  if (
    !questions.length ||
    questions.length !== answers.length ||
    questions.some(
      (q, i) =>
        !Number.isInteger(answers[i]) ||
        answers[i] < 0 ||
        answers[i] >= q.options.length,
    )
  )
    throw Error("Answer each question.");
  return Math.round(
    (questions.filter((q, i) => answers[i] === q.correct).length * 100) /
      questions.length,
  );
}
export function missed(a?: Attempt) {
  return a
    ? a.questions
        .filter((q, i) => q.correct !== a.answers[i])
        .map((q) => q.prompt)
    : [];
}
export function adapt(history: Attempt[]) {
  const last = history.at(-1),
    score = last?.score;
  if (score === undefined)
    return {
      level: "Explore",
      intervals: [1, 3, 7],
      minutes: 20,
      action: "Start with an example, then check your understanding.",
    };
  if (score < 60)
    return {
      level: "Rebuild",
      intervals: [1, 2, 4],
      minutes: 10,
      action:
        "Revisit the missed concepts in short sessions before moving forward.",
    };
  if (score < 85)
    return {
      level: "Practise",
      intervals: [1, 4, 9],
      minutes: 15,
      action:
        "Practise missed questions, then apply the idea to a new example.",
    };
  if ((history.at(-2)?.score ?? 0) >= 85)
    return {
      level: "Extend",
      intervals: [5, 14, 30],
      minutes: 30,
      action:
        "Try an independent project and explain your solution to someone else.",
    };
  return {
    level: "Apply",
    intervals: [3, 7, 14],
    minutes: 25,
    action: "Try a harder problem without notes, then compare your approach.",
  };
}
export function recommendations(data: Data, g: Item, now: Date) {
  const today = day(now),
    cal = schedule(data, now);
  const pending = data.items.filter(
    (t) => t.parent === g.id && t.kind === "Task" && !t.done,
  );
  const next = pending.sort(
    (a, b) =>
      (cal.slots.get(a.id)?.date || "9999").localeCompare(
        cal.slots.get(b.id)?.date || "9999",
      ) ||
      (cal.slots.get(a.id)?.from ?? 1440) - (cal.slots.get(b.id)?.from ?? 1440),
  )[0];
  const late = pending.filter((t) => t.due && t.due < today).length;
  const focus = (data.sessions || [])
    .filter((s) => s.date >= shift(today, -6))
    .reduce((n, s) => n + s.seconds, 0);
  const completed = data.items.filter(
    (t) => t.parent === g.id && t.done,
  ).length;
  const slot = next && cal.slots.get(next.id);
  const risk = pending.some(
    (t) => !cal.slots.has(t.id) || (g.due && cal.slots.get(t.id)!.date > g.due),
  );
  return {
    completed,
    remaining: pending.length,
    late,
    focusMinutes: Math.round(focus / 60),
    next: next?.title,
    date: slot?.date,
    risk,
    deadline: g.due || "Open",
    method: data.profile?.method || "Mixed",
    session: data.profile?.duration || 25,
  };
}
export function localSteps(topic: string, history: Attempt[]): Step[] {
  const a = adapt(history),
    weak = missed(history.at(-1))[0] || topic;
  const verbs =
    a.level === "Rebuild"
      ? ["Revisit the basics", "Explain the mistake", "Retry from memory"]
      : a.level === "Practise"
        ? ["Review the gap", "Compare two examples", "Check your recall"]
        : a.level === "Apply" || a.level === "Extend"
          ? ["Choose a challenge", "Build a solution", "Teach your approach"]
          : ["Explore the topic", "Try one example", "Explain from memory"];
  return verbs.map((v, n) => ({
    title: (v + " · " + topic).slice(0, 100),
    exercise: [
      a.action + " Focus on " + weak,
      "Write one example and a counterexample for " +
        topic +
        ". Explain the difference.",
      "Close your notes and explain " +
        topic +
        " in three sentences. Check each claim against the source.",
    ][n],
  }));
}
export function practiceSteps(topic: string, history: Attempt[]): Step[] {
  const last = history.at(-1),
    weak = missed(last);
  const content = (
    weak.length ? weak : last?.questions.map((q) => q.prompt) || [topic]
  ).join("\n");
  return ["Recall", "Apply", "Retest"].map((verb, n) => ({
    title: (verb + " · " + topic).slice(0, 100),
    exercise:
      [
        "Answer from memory, then check the source.",
        "Use the concept in a different example.",
        "Retake the quiz in Coach.",
      ][n] +
      "\n" +
      content,
  }));
}
export function propose(
  data: Data,
  goal: Item,
  topicId: string,
  history: Attempt[],
  kind: "path" | "review",
  steps: Step[],
  now: Date,
) {
  const today = day(now),
    policy = adapt(history),
    days = data.profile?.days ?? [0, 1, 2, 3, 4, 5, 6];
  const replace = data.items.filter(
    (i) =>
      i.parent === goal.id &&
      i.topicId === topicId &&
      i.practice === kind &&
      !i.done &&
      i.fixed === undefined,
  );
  const base = data.items.filter((i) => !replace.includes(i));
  const cal = schedule({ ...data, items: base }, now);
  const added: Item[] = [];
  let candidate = today;
  for (const [index, step] of steps.entries()) {
    const earliest =
      kind === "review"
        ? shift(history.at(-1)?.date ?? today, policy.intervals[index])
        : today;
    if (candidate < earliest) candidate = earliest;
    const duration = Math.min(
      data.profile?.duration ?? 30,
      kind === "review" ? 10 : policy.minutes,
    );
    let found = false;
    for (let n = 0; n < 366; n++, candidate = shift(candidate, 1)) {
      if (!days.includes(new Date(candidate + "T12:00").getDay())) continue;
      if (!cal.free(candidate).some((g) => g.to - g.from >= duration)) continue;
      added.push({
        ...fresh("Task", step.title.slice(0, 100), goal.id),
        due: candidate,
        planned: candidate,
        days,
        topicId,
        practice: kind,
        minutes: duration,
        notes: step.exercise.slice(0, 2000),
        priority: policy.level === "Rebuild" ? "High" : "Medium",
      });
      candidate = shift(candidate, 1);
      found = true;
      break;
    }
    if (!found)
      throw Error("No study block fits. Adjust your hours or study days.");
  }
  return {
    added,
    items: [...base, ...added],
    replaced: replace.length,
    late: !!goal.due && added.some((t) => t.due > goal.due),
  };
}
