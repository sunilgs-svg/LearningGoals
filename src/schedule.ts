import { day, minutes, scheduled, type Data, type Item } from "./model";
export function clock(n: number) {
  return (
    String(Math.floor(n / 60)).padStart(2, "0") +
    ":" +
    String(n % 60).padStart(2, "0")
  );
}
export function shift(key: string, n: number) {
  const d = new Date(key + "T12:00");
  d.setDate(d.getDate() + n);
  return day(d);
}
export type Slot = { date: string; from: number; to: number; late: boolean };
export function schedule(data: Data, now = new Date()) {
  const today = day(now),
    start = minutes(data.start),
    end = minutes(data.end);
  const current = Math.ceil(
    (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 60,
  );
  const goals = new Map(
    data.items.filter((i) => i.kind === "Goal").map((i) => [i.id, i]),
  );
  const active = data.items.filter((i) => !goals.get(i.parent)?.paused);
  const habits = active.filter((i) => i.kind === "Habit");
  const slots = new Map<string, Slot>(),
    used = new Map<string, number>(),
    unplaced = new Set<string>();
  const dates = new Map<string, { from: number; to: number }[]>();
  for (const b of data.blocks || []) {
    if (!dates.has(b.date)) dates.set(b.date, []);
    dates.get(b.date)!.push(b);
  }
  function gaps(d: string) {
    const result: { from: number; to: number }[] = [];
    let pos = d === today ? Math.max(current, start) : start;
    for (const b of [...(dates.get(d) || [])].sort((a, b) => a.from - b.from)) {
      if (b.from > pos && pos < end)
        result.push({ from: pos, to: Math.min(b.from, end) });
      pos = Math.max(pos, b.to);
    }
    if (pos < end) result.push({ from: pos, to: end });
    return result;
  }
  function reserve(d: string, from: number, to: number) {
    if (!dates.has(d)) dates.set(d, []);
    dates.get(d)!.push({ from, to });
  }
  const available = gaps(today).reduce((sum, g) => sum + g.to - g.from, 0);
  function free(d: string) {
    if (!used.has(d)) {
      used.set(d, 1);
      for (const h of habits)
        if (scheduled(h, d) && !h.history.includes(d)) {
          const gap = gaps(d).find((g) => g.to - g.from >= h.minutes);
          if (!gap) {
            if (d === today) unplaced.add(h.id);
            continue;
          }
          const from = gap.from,
            to = from + h.minutes;
          reserve(d, from, to);
          if (d === today) slots.set(h.id, { date: d, from, to, late: false });
        }
    }
    return gaps(d);
  }
  for (const t of active) {
    const date = t.planned || t.due;
    if (
      t.kind !== "Task" ||
      t.done ||
      t.fixed === undefined ||
      !date ||
      date < today ||
      t.fixed + t.minutes > 1440
    )
      continue;
    if (date === today && t.fixed + t.minutes <= current) continue;
    const deadline = [t.due, goals.get(t.parent)?.due]
      .filter(Boolean)
      .sort()[0];
    reserve(date, t.fixed, t.fixed + t.minutes);
    slots.set(t.id, {
      date,
      from: t.fixed,
      to: t.fixed + t.minutes,
      late: !!deadline && date > deadline,
    });
  }
  free(today);
  const limit = (i: Item) =>
    [i.due, goals.get(i.parent)?.due].filter(Boolean).sort()[0] || today;
  const priority = ["High", "Medium", "Low"];
  // Reserve independent work first, then keep imported courses in insertion order.
  const pending = active.filter(
    (i) => i.kind === "Task" && !i.done && !slots.has(i.id),
  );
  const tasks = pending
    .filter((i) => !i.module && !i.practice)
    .sort(
      (a, b) =>
        limit(a).localeCompare(limit(b)) ||
        priority.indexOf(a.priority) - priority.indexOf(b.priority),
    );
  tasks.push(...pending.filter((i) => i.module || i.practice));
  const previous = new Map<string, string>();
  for (const task of tasks) {
    const due = limit(task);
    let base = (task.planned || due) < today ? today : task.planned || due;
    if (task.module && task.parent) {
      const last = previous.get(task.parent);
      if (last && last >= base) base = shift(last, 1);
    }
    function place(d: string) {
      if (
        d.length !== 10 ||
        d < today ||
        ((task.module || task.practice) && !scheduled(task, d))
      )
        return false;
      const from =
          free(d).find((g) => g.to - g.from >= task.minutes)?.from ?? end,
        to = from + task.minutes;
      if (to > end) return false;
      slots.set(task.id, {
        date: d,
        from,
        to,
        late: d > due && !!(task.due || goals.get(task.parent)?.due),
      });
      if (task.module && task.parent) previous.set(task.parent, d);
      reserve(d, from, to);
      return true;
    }
    if (task.minutes > end - start) {
      unplaced.add(task.id);
      continue;
    }
    if (place(base)) continue;
    let placed = false;
    // Backfill ordinary work. Keep course lessons in order on selected days.
    if (!task.module && !task.planned)
      for (let n = 1; n <= 365; n++) {
        const d = shift(base, -n);
        if (d < today) break;
        if (place(d)) {
          placed = true;
          break;
        }
      }
    if (!placed)
      for (let n = 1; n <= 365; n++)
        if (place(shift(base, n))) {
          placed = true;
          break;
        }
    if (!placed) unplaced.add(task.id);
  }
  return {
    slots,
    unplaced,
    free,
    end,
    today,
    available,
  };
}
export function fit(
  entries: Item[],
  data: Data,
  start: string,
  days: number[],
  deadline: string,
  now = new Date(),
  maxSession = 60,
) {
  const calendar = schedule(data, now);
  let d = start < calendar.today ? calendar.today : start;
  if (deadline && deadline < d)
    throw Error("Choose a deadline on or after the first available date.");
  const reserved = new Map<string, Slot>();
  let skipped = 0;
  if (!Number.isInteger(maxSession) || maxSession < 5 || maxSession > 1440)
    throw Error("Choose a session length of 5–1440 minutes.");
  const result = [entries[0]];
  for (const task of entries.slice(1)) {
    let left = task.minutes;
    const parts: Item[] = [];
    for (let n = 0; n < 366 && left; n++, d = shift(d, 1)) {
      if (d.length !== 10) throw Error("Choose an earlier start date.");
      if (!days.includes(new Date(d + "T12:00").getDay())) continue;
      const gaps = calendar.free(d);
      const target = Math.min(left, maxSession);
      const gap =
        gaps.find((g) => g.to - g.from >= target) ??
        gaps.find((g) => g.to - g.from >= Math.min(10, left, maxSession));
      if (!gap) {
        skipped++;
        continue;
      }
      const minutes = Math.min(target, gap.to - gap.from);
      const part = {
        ...task,
        id: crypto.randomUUID(),
        minutes,
        due: d,
        days: [...days],
      };
      reserved.set(part.id, {
        date: d,
        from: gap.from,
        to: gap.from + minutes,
        late: false,
      });
      parts.push(part);
      left -= minutes;
    }
    if (left)
      throw Error(
        "No available block for “" +
          task.title +
          "” within a year. Adjust hours or study days.",
      );
    parts.forEach((p, index) => {
      if (parts.length > 1)
        p.title =
          task.title.slice(0, 82) +
          " (" +
          (index + 1) +
          "/" +
          parts.length +
          ")";
      result.push(p);
    });
    if (result.length > 3001)
      throw Error("Too many sessions. Increase the session length.");
  }
  entries = result;
  const finish = entries[entries.length - 1].due;
  entries[0].due = deadline && deadline >= finish ? deadline : finish;
  return {
    entries,
    reserved,
    finish,
    skipped,
    missed: !!deadline && finish > deadline,
    conflicts:
      calendar.unplaced.size +
      [...calendar.slots.values()].filter((s) => s.late).length,
  };
}
