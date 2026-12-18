import { z } from "zod";
const date = z.iso.date(),
  time = z.iso.time({ precision: -1 });
export const resource = z.url({ protocol: /^https$/ }).max(2048);
const item = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1).max(100),
  kind: z.enum(["Goal", "Task", "Habit"]),
  parent: z.union([z.uuid(), z.literal("")]),
  due: z.union([date, z.literal("")]),
  priority: z.enum(["High", "Medium", "Low"]),
  minutes: z.number().int().min(1).max(1440),
  paused: z.boolean(),
  done: z.boolean(),
  module: z.string().max(100).optional(),
  notes: z.string().max(2000).optional(),
  url: resource.optional(),
  practice: z.enum(["path", "review"]).optional(),
  topicId: z.string().max(100).optional(),
  planned: date.optional(),
  fixed: z.int().min(0).max(1439).optional(),
  completedOn: date.optional(),
  days: z.array(z.int().min(0).max(6)).min(1).max(7),
  history: z.array(date),
});
export type Item = z.infer<typeof item>;
export const profileSchema = z.object({
  name: z.string().trim().max(50),
  ambition: z.string().trim().min(1).max(100),
  method: z.enum(["Reading", "Video", "Hands-on", "Mixed"]),
  days: z.array(z.int().min(0).max(6)).min(1).max(7),
  duration: z.int().min(5).max(120),
  target: date,
});
export type Profile = z.infer<typeof profileSchema>;
export const sessionSchema = z.object({
  id: z.uuid(),
  date,
  seconds: z.int().min(1).max(86400),
  title: z.string().max(100),
  hour: z.int().min(0).max(23),
});
export type Session = z.infer<typeof sessionSchema>;
export const questionSchema = z
  .object({
    prompt: z.string().min(1).max(500),
    options: z.array(z.string().max(240)).min(2).max(5),
    correct: z.int().min(0).max(4),
    why: z.string().max(600),
  })
  .refine((q) => q.correct < q.options.length);
export type Question = z.infer<typeof questionSchema>;
const attemptSchema = z
  .object({
    id: z.uuid(),
    topicId: z.string().max(100),
    goal: z.uuid(),
    topic: z.string().max(100),
    date,
    score: z.int().min(0).max(100),
    source: z.string().max(180),
    questions: z.array(questionSchema).min(1).max(10),
    answers: z.array(z.int().min(0).max(4)).min(1).max(10),
  })
  .refine(
    (a) =>
      a.questions.length === a.answers.length &&
      a.questions.every((q, i) => a.answers[i] < q.options.length),
  );
export type Attempt = z.infer<typeof attemptSchema>;
export const schema = z
  .object({
    version: z.literal(1),
    attempts: z.array(attemptSchema).optional(),
    coaching: z
      .array(
        z.object({
          topicId: z.string().max(100),
          question: z.string().max(1500),
          reply: z.string().max(6000),
          source: z.string().max(180),
        }),
      )
      .optional(),
    profile: profileSchema.optional(),
    sessions: z.array(sessionSchema).optional(),
    start: time,
    end: time,
    blocks: z
      .array(
        z.object({
          date,
          from: z.int().min(0).max(1439),
          to: z.int().min(1).max(1440),
        }),
      )
      .optional(),
    items: z.array(item),
  })
  .refine(
    (s) =>
      s.start < s.end &&
      new Set(s.items.map((i) => i.id)).size === s.items.length &&
      s.items.every(
        (i) =>
          !i.parent ||
          (i.kind !== "Goal" &&
            s.items.some((g) => g.kind === "Goal" && g.id === i.parent)),
      ),
  );
export type Data = z.infer<typeof schema>;
export const empty: Data = {
  version: 1,
  start: "09:00",
  end: "17:00",
  items: [],
};
