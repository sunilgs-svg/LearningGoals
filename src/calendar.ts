import ICAL from "ical.js";
import { day, type Item } from "./model";
import { clock, shift, type Slot } from "./schedule";
export type Block = { date: string; from: number; to: number };
export async function post(path: string, body: string) {
  const response = await fetch("/lg/" + path, {
    method: "POST",
    headers: { "X-LearningGoals": "1" },
    body,
  });
  if (!response.ok) throw Error("Service unavailable");
  return response.text();
}
export function readCalendar(text: string, now = new Date()) {
  if (text.length > 5000000 || !text.trimStart().startsWith("BEGIN:VCALENDAR"))
    throw Error("Invalid calendar");
  const root = new ICAL.Component(ICAL.parse(text));
  const first = day(now),
    last = shift(first, 365),
    blocks: Block[] = [];
  for (const c of root.getAllSubcomponents("vevent")) {
    if (
      c.getFirstPropertyValue("recurrence-id") ||
      String(c.getFirstPropertyValue("uid")).endsWith("@learninggoals.local")
    )
      continue;
    const event = new ICAL.Event(c);
    const iter = event.iterator();
    for (let n = 0; n < 20000; n++) {
      const t = iter.next();
      if (!t || day(t.toJSDate()) > last) break;
      if (n === 19999) throw Error("Too many occurrences");
      const occurrence = event.getOccurrenceDetails(t);
      const component = occurrence.item.component;
      if (
        component.getFirstPropertyValue("status") === "CANCELLED" ||
        component.getFirstPropertyValue("transp") === "TRANSPARENT"
      )
        continue;
      const a = occurrence.startDate.toJSDate(),
        b = occurrence.endDate.toJSDate();
      if (day(a) > last) break;
      if (day(b) < first || +b <= +a) continue;
      for (
        let d = day(a) < first ? first : day(a);
        d <= day(b) && d <= last;
        d = shift(d, 1)
      ) {
        const from = d === day(a) ? a.getHours() * 60 + a.getMinutes() : 0;
        const to =
          d === day(b)
            ? b.getHours() * 60 + b.getMinutes() + (b.getSeconds() ? 1 : 0)
            : 1440;
        if (to > from) blocks.push({ date: d, from, to });
        if (blocks.length > 20000) throw Error("Too many events");
      }
    }
  }
  return blocks;
}
export function exportCalendar(
  items: Item[],
  slots: Map<string, Slot>,
  lead: number,
  now = new Date(),
) {
  const root = new ICAL.Component("vcalendar");
  root.updatePropertyWithValue("version", "2.0");
  root.updatePropertyWithValue("prodid", "-//LearningGoals//Sprint 4//EN");
  for (const i of items) {
    const s = slots.get(i.id);
    if (!s) continue;
    const c = new ICAL.Component("vevent"),
      e = new ICAL.Event(c);
    root.addSubcomponent(c);
    e.uid = i.id + "@learninggoals.local";
    e.summary = i.title.replace(/[\r\n]/g, " ");
    e.startDate = ICAL.Time.fromJSDate(
      new Date(s.date + "T" + clock(s.from)),
      true,
    );
    e.endDate = ICAL.Time.fromJSDate(
      new Date(s.date + "T" + clock(s.to)),
      true,
    );
    c.updatePropertyWithValue("dtstamp", ICAL.Time.fromJSDate(now, true));
    if (lead >= 0) {
      const alarm = new ICAL.Component("valarm");
      alarm.updatePropertyWithValue("action", "DISPLAY");
      alarm.updatePropertyWithValue("description", e.summary);
      alarm.updatePropertyWithValue(
        "trigger",
        ICAL.Duration.fromSeconds(-lead * 60),
      );
      c.addSubcomponent(alarm);
    }
  }
  return root.toString() + "\r\n";
}
