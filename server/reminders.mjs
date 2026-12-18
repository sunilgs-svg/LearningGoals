import { execFile } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { promisify } from "node:util";
const run = promisify(execFile);
const file = process.argv[2],
  lock = file + ".pid",
  history = file + ".sent";
async function show(title) {
  if (process.platform === "darwin")
    return run("/usr/bin/osascript", [
      "-e",
      "on run argv",
      "-e",
      'display notification (item 1 of argv) with title "LearningGoals"',
      "-e",
      "end run",
      "--",
      title,
    ]);
  if (process.platform === "win32")
    return run(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `
[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime] > $null
$x=[Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent(2)
$x.GetElementsByTagName('text').Item(0).InnerText='LearningGoals'
$x.GetElementsByTagName('text').Item(1).InnerText=$env:LG_TEXT
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show([Windows.UI.Notifications.ToastNotification]::new($x))`,
      ],
      { windowsHide: true, env: { ...process.env, LG_TEXT: title } },
    );
  return run("notify-send", ["--", "LearningGoals", title]);
}
if (existsSync(lock)) {
  let live = false;
  try {
    process.kill(Number(readFileSync(lock, "utf8")), 0);
    live = true;
  } catch {}
  if (live) process.exit(0);
  unlinkSync(lock);
}
writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
process.on("exit", () => {
  try {
    unlinkSync(lock);
  } catch {}
});
const sent = new Map(
  existsSync(history) ? JSON.parse(readFileSync(history, "utf8")) : [],
);
async function tick() {
  const now = Date.now(),
    queue = JSON.parse(readFileSync(file, "utf8"));
  for (const [key, at] of sent) if (at < now - 172800000) sent.delete(key);
  const pending = queue.filter((r) => !sent.has(r.key) && r.at > now - 900000);
  const due = pending.filter((r) => r.at <= now);
  if (due.length) {
    try {
      await show(
        due
          .map((r) => r.title)
          .join(" • ")
          .slice(0, 240),
      );
      for (const r of due) sent.set(r.key, now);
      writeFileSync(history, JSON.stringify([...sent]), { mode: 0o600 });
    } catch {
      writeFileSync(file + ".error", String(now));
      return;
    }
  }
  if (pending.length) setTimeout(tick, 10000);
}
await tick();
