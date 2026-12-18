import { expect, test } from "vitest";
import { readCalendar, exportCalendar } from "./calendar";
import { fresh, empty } from "./model";
import { fit, schedule } from "./schedule";
import { plan, example } from "./course";
const date = "2026-12-17",
  now = new Date(date + "T08:00:00");
const text = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "UID:a",
  "DTSTART:20261217T090000",
  "DTEND:20261217T093000",
  "RRULE:FREQ=DAILY;COUNT=3",
  "EXDATE:20261218T090000",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");
test("recurring feed respects exceptions and blocks appointment time", () => {
  const blocks = readCalendar(text, now);
  expect(blocks.map((b) => b.date)).toEqual([date, "2026-12-19"]);
  const item = { ...fresh("Task", "Test"), due: date };
  expect(
    schedule({ ...empty, blocks, items: [item] }, now).slots.get(item.id)?.from,
  ).toBe(570);
});
test("calendar alarms and stable identifiers round trip without self conflicts", () => {
  const item = { ...fresh("Task", "Test, demo"), due: date };
  const cal = schedule({ ...empty, items: [item] }, now);
  const ics = exportCalendar([item], cal.slots, 10, now);
  expect(ics).toContain("TRIGGER:-PT10M");
  expect(ics).toContain(item.id + "@learninggoals.local");
  expect(readCalendar(ics, now)).toEqual([]);
  expect(
    readCalendar(ics.replace("@learninggoals.local", "@external.test"), now),
  ).toEqual([{ date, from: 540, to: 570 }]);
});
test("gaps around meetings split work and preserve notes, totals and schedule", () => {
  const data = {
    ...empty,
    end: "10:00",
    blocks: [{ date, from: 555, to: 600 }],
  };
  const days = [1, 2, 3, 4, 5];
  const result = fit(plan(example, date, days), data, date, days, "", now, 20);
  const tasks = result.entries.slice(1);
  expect(tasks.map((i) => i.minutes)).toEqual([15, 10, 20, 15]);
  expect(tasks[0].url).toBe(tasks[1].url);
  expect(tasks[0].title).toContain("(1/2)");
  const saved = schedule({ ...data, items: result.entries }, now);
  for (const [id, s] of result.reserved) expect(saved.slots.get(id)).toEqual(s);
});
test("all-day and overlapping blocks do not double count", () => {
  const blocks = readCalendar(
    text
      .replace("DTSTART:20261217T090000", "DTSTART;VALUE=DATE:20261217")
      .replace("DTEND:20261217T093000", "DTEND;VALUE=DATE:20261218"),
    now,
  );
  expect(
    schedule({ ...empty, blocks: [...blocks, ...blocks] }, now).available,
  ).toBe(0);
});
