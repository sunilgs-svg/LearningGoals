import { z } from "zod";
import { day, fresh, resource, type Item } from "./model";
const title = z.string().trim().min(1).max(100);
const course = z.strictObject({
  title,
  modules: z
    .array(
      z.strictObject({
        title,
        lessons: z
          .array(
            z.strictObject({
              title,
              minutes: z.int().min(1).max(1440),
              notes: z.string().max(2000).optional(),
              url: resource.optional(),
            }),
          )
          .min(1)
          .max(100),
      }),
    )
    .min(1)
    .max(50),
});
export type Course = z.infer<typeof course>;
export const example: Course = {
  title: "HTML foundations",
  modules: [
    {
      title: "The first page",
      lessons: [
        {
          title: "Build a page with a heading and paragraph",
          minutes: 25,
          notes: "Create index.html and open it in your browser.",
          url: "https://developer.mozilla.org/en-US/docs/Web/HTML",
        },
        {
          title: "Link two pages together",
          minutes: 20,
          notes: "Use an anchor element and verify both directions.",
        },
      ],
    },
    {
      title: "Accessibility",
      lessons: [
        {
          title: "Add meaningful image descriptions",
          minutes: 15,
          notes: "Write alt text and test with images disabled.",
        },
      ],
    },
  ],
};
export function parseCourse(raw: string) {
  if (raw.length > 1000000) throw Error("Course exceeds 1 million characters.");
  let value;
  try {
    value = JSON.parse(
      raw
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, ""),
    );
  } catch {
    throw Error("Paste only the JSON object or use the example format.");
  }
  const result = course.safeParse(value);
  if (!result.success) {
    const e = result.error.issues[0];
    throw Error((e.path.join(".") || "Course") + " — " + e.message);
  }
  if (result.data.modules.reduce((n, m) => n + m.lessons.length, 0) > 365)
    throw Error("Limit each course to 365 lessons.");
  return result.data;
}
export function plan(c: Course, start: string, days: number[]): Item[] {
  if (
    !z.iso.date().safeParse(start).success ||
    !days.some((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  )
    throw Error("Choose a start date and at least one study day.");
  const goal = fresh("Goal", c.title),
    date = new Date(start + "T12:00");
  const tasks = c.modules.flatMap((m) =>
    m.lessons.map((l) => {
      while (!days.includes(date.getDay())) date.setDate(date.getDate() + 1);
      const due = day(date);
      if (due.length !== 10) throw Error("Choose an earlier start date.");
      date.setDate(date.getDate() + 1);
      return {
        ...fresh("Task", l.title, goal.id),
        module: m.title,
        notes: l.notes,
        url: l.url,
        minutes: l.minutes,
        due,
      };
    }),
  );
  goal.due = tasks[tasks.length - 1].due;
  return [goal, ...tasks];
}
