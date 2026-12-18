import { day, fresh, minutes, type Data, type Profile } from "./model";
import { fit, shift } from "./schedule";
export function starter(
  data: Data,
  p: Profile,
  goalId: string,
  now = new Date(),
) {
  const existing = data.items.find((i) => i.kind === "Goal" && i.id === goalId);
  const goal = { ...(existing || fresh("Goal", p.ambition)), due: p.target };
  if (
    !p.ambition.trim() ||
    !p.days.length ||
    p.target < day(now) ||
    p.duration > minutes(data.end) - minutes(data.start)
  )
    throw Error("Check your goal, study days, target and available time.");
  const actions = {
    Reading: [
      "Choose a text and mark a first milestone",
      "Read the first section and take notes",
      "Summarise the main idea from memory",
      "Read the next section and compare ideas",
      "Review your notes and set the next milestone",
    ],
    Video: [
      "Pick a lesson and define your outcome",
      "Watch the first lesson and note key steps",
      "Recreate the example without the video",
      "Watch the next lesson and test your understanding",
      "Teach back what you learned",
    ],
    "Hands-on": [
      "Define a small project and success criteria",
      "Build a first version",
      "Try a harder example",
      "Test and improve your work",
      "Review the result against your criteria",
    ],
    Mixed: [
      "Set one measurable milestone",
      "Study an introductory explanation",
      "Apply the idea in a small exercise",
      "Explain the result from memory",
      "Review gaps and choose your next step",
    ],
  }[p.method];
  const tasks = actions.map((title, index) => ({
    ...fresh("Task", title, goal.id),
    module: "Starter plan",
    minutes: p.duration,
    notes: p.ambition + " · " + p.method + " · Step " + (index + 1),
  }));
  const plan = fit(
    [goal, ...tasks],
    data,
    day(now),
    p.days,
    p.target,
    now,
    p.duration,
  );
  if (plan.missed)
    throw Error(
      "Five steps need until " +
        plan.finish +
        ". Extend the deadline or add study days.",
    );
  return {
    ...plan,
    goal,
    items: [...data.items.filter((i) => i.id !== goal.id), ...plan.entries],
  };
}
export function stats(data: Data, today: string, range: number) {
  const rows = Array.from({ length: range }, (_, i) => {
    const date = shift(today, i - range + 1);
    const seconds = (data.sessions || [])
      .filter((s) => s.date === date)
      .reduce((n, s) => n + s.seconds, 0);
    const tasks = data.items.filter(
      (i) => i.kind === "Task" && i.done && i.completedOn === date,
    ).length;
    const habits = data.items.filter(
      (i) => i.kind === "Habit" && i.history.includes(date),
    ).length;
    return { date, seconds, tasks, habits };
  });
  const active = rows.filter((r) => r.seconds || r.tasks || r.habits).length;
  const seconds = rows.reduce((n, r) => n + r.seconds, 0);
  const tasks = rows.reduce((n, r) => n + r.tasks, 0);
  const hours = Array(24).fill(0);
  for (const s of data.sessions || [])
    if (s.date >= rows[0].date && s.date <= today) hours[s.hour] += s.seconds;
  return {
    rows,
    active,
    seconds,
    tasks,
    peak: seconds ? hours.indexOf(Math.max(...hours)) : -1,
  };
}
