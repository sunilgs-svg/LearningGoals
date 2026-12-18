import { test, expect, vi } from "vitest";
import { generate } from "../server/ai";
import {
  adapt,
  grade,
  cloze,
  localSteps,
  practiceSteps,
  propose,
  questionsFromAI,
  recommendations,
} from "./learning";
import { schema, fresh, empty, type Attempt } from "./model";
import { schedule } from "./schedule";
const now = new Date("2026-12-17T08:00:00"),
  g = fresh("Goal", "Space science");
const notes =
  "Earth revolves around the Sun. The Moon orbits Earth every month. Jupiter has many satellites.";
const items = [g],
  data = { ...empty, items };
const questions = cloze(notes);
const result: Attempt = {
  topicId: g.id,
  topic: g.title,
  goal: g.id,
  id: crypto.randomUUID(),
  source: "Notes practice",
  score: 0,
  date: "2026-12-17",
  questions,
  answers: questions.map((q) => (q.correct + 1) % 3),
};
test("notes-based quizzes grade locally and persist with previous planner versions", () => {
  expect(questions.length).toBe(3);
  expect(grade(questions, result.answers)).toBe(0);
  expect(
    grade(
      questions,
      questions.map((q) => q.correct),
    ),
  ).toBe(100);
  expect(() => grade(questions, [])).toThrow();
  expect(schema.parse({ ...data, attempts: [result] }).attempts).toEqual([
    result,
  ]);
  expect(schema.parse(data)).toEqual(data);
});
test("rejects ambiguous model output", () => {
  expect(() =>
    questionsFromAI({
      questions: [1, 2, 3].map((n) => ({
        question: String(n),
        answer: "Paris",
        wrong: ["paris", "Berlin"],
        explanation: "Capital",
      })),
    }),
  ).toThrow();
});
test("repeated mastery lengthens review intervals, a missed quiz shortens them", () => {
  const pass = { ...result, score: 100 };
  expect(adapt([pass, pass]).intervals).toEqual([5, 14, 30]);
  expect(adapt([pass, result]).intervals).toEqual([1, 2, 4]);
  expect(localSteps(g.title, [result])[0].exercise).toContain(
    questions[0].prompt,
  );
  expect(adapt([{ ...result, score: 67 }]).level).toBe("Practise");
});
test("revision respects blocked dates, fixed tasks and completed work, without duplicate drafts", () => {
  const d = { ...data, blocks: [{ date: "2026-12-18", from: 540, to: 1020 }] };
  const steps = practiceSteps(g.title, [result]);
  const plan = propose(d, g, g.id, [result], "review", steps, now);
  expect(plan.added[0].due).toBe("2026-12-19");
  const [a, b, c] = plan.added;
  const next = propose(
    { ...d, items: [g, { ...a, done: true }, { ...b, fixed: 600 }, c] },
    g,
    g.id,
    [result],
    "review",
    steps,
    now,
  );
  expect(next.replaced).toBe(1);
  expect(next.items.some((i) => i.id === a.id)).toBe(true);
  expect(next.items.some((i) => i.id === b.id)).toBe(true);
  expect(next.items.some((i) => i.id === c.id)).toBe(false);
  expect(schema.parse({ ...d, items: next.items }).items.length).toBe(6);
});
test("goal deadline conflicts are visible without changing the goal", () => {
  const goal = { ...g, due: "2026-12-17" };
  const plan = propose(
    { ...data, items: [goal] },
    goal,
    g.id,
    [],
    "path",
    localSteps(g.title, []),
    now,
  );
  expect(plan.late).toBe(true);
  const d = { ...data, items: plan.items };
  expect(recommendations(d, goal, now).risk).toBe(true);
  expect(schedule(d, now).slots.get(plan.added[2].id)?.late).toBe(true);
});
test("Ollama endpoint rejects uninstalled or remote models before sending notes", async () => {
  const request = vi.fn(async () =>
    Response.json({
      models: [{ name: "remote", size: 1, remote_host: "elsewhere" }],
    }),
  );
  vi.stubGlobal("fetch", request);
  try {
    await expect(
      generate(
        JSON.stringify({
          mode: "coach",
          model: "remote",
          context: "private data",
          question: "How?",
        }),
      ),
    ).rejects.toThrow(/installed/);
    expect(request).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(request.mock.calls)).not.toContain("private data");
  } finally {
    vi.unstubAllGlobals();
  }
});
