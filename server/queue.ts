import {
  mkdirSync,
  writeFileSync,
  renameSync,
  existsSync,
  unlinkSync,
} from "node:fs";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { z } from "zod";
const schema = z
  .array(
    z.object({
      at: z.number().finite(),
      key: z.string().max(100),
      title: z.string().min(1).max(160),
    }),
  )
  .max(10000);
export function enqueue(raw: string) {
  const jobs = schema.parse(JSON.parse(raw));
  const dir = resolve(".lg-private"),
    file = resolve(dir, "jobs.json");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(file + ".tmp", JSON.stringify(jobs), { mode: 0o600 });
  renameSync(file + ".tmp", file);
  const failed = existsSync(file + ".error");
  if (failed) unlinkSync(file + ".error");
  if (jobs.length)
    spawn(process.execPath, [resolve("server/reminders.mjs"), file], {
      detached: true,
      windowsHide: true,
      stdio: "ignore",
      env: {
        ...process.env,
        GOOGLE_CLIENT_SECRET: "",
        OUTLOOK_CLIENT_SECRET: "",
      },
    }).unref();
  return failed
    ? "Last notification failed. Check system settings."
    : jobs.length + " background reminders queued.";
}
