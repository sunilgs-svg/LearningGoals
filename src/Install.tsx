import { native, deviceOnly, switchPlanner } from "./nativeSync";
import { useEffect, useState } from "react";
type Prompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
let ready: Prompt | undefined;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  ready = e as Prompt;
  window.dispatchEvent(new Event("lginstall"));
});
export default function Install({ show }: { show: boolean }) {
  const [help, toggle] = useState(false);
  const [offline, set] = useState(!navigator.onLine),
    [cached, cache] = useState(false),
    [prompt, ask] = useState(ready),
    [installed, done] = useState(
      window.matchMedia?.("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone ||
        false,
    );
  useEffect(() => {
    const net = () => set(!navigator.onLine),
      install = () => ask(ready),
      complete = () => done(true);
    if ("serviceWorker" in navigator && import.meta.env.PROD)
      navigator.serviceWorker.ready.then(() => cache(true));
    window.addEventListener("offline", net);
    window.addEventListener("online", net);
    window.addEventListener("lginstall", install);
    window.addEventListener("appinstalled", complete);
    return () => {
      window.removeEventListener("offline", net);
      window.removeEventListener("online", net);
      window.removeEventListener("lginstall", install);
      window.removeEventListener("appinstalled", complete);
    };
  }, []);
  if (native)
    return show || deviceOnly ? (
      <section>
        <h2>{deviceOnly ? "Device only" : "Connected planner"}</h2>
        <p>
          {deviceOnly
            ? "These entries stay on this device. Export JSON to transfer them."
            : "Your offline changes sync automatically when connected."}
        </p>
        <button onClick={() => switchPlanner(!deviceOnly)}>
          {deviceOnly ? "Return to synced planner" : "View device-only entries"}
        </button>
      </section>
    ) : null;
  return (
    <>
      {offline && (
        <aside>
          Offline · Your saved plan and timer are available. Web search and
          calendar updates need a connection.
        </aside>
      )}
      {show && (
        <section>
          <h2>Install LearningGoals</h2>
          <p>
            {installed
              ? "Running as an installed app."
              : prompt
                ? "Open LearningGoals in its own window."
                : "Save the planner to your home screen or Dock."}
          </p>
          {!installed && (
            <button
              className="primary"
              onClick={async () => {
                if (!prompt) {
                  toggle(!help);
                  return;
                }
                await prompt.prompt();
                done((await prompt.userChoice).outcome === "accepted");
                ready = undefined;
                ask(undefined);
              }}
            >
              Install LearningGoals
            </button>
          )}
          {help && (
            <div>
              <p>
                <b>Android</b> · Open this page directly in Chrome, sign in,
                then choose ⋮ → Add to Home screen → Install. A shortcut may
                open a browser tab if installation is unavailable.
              </p>
              <p>
                <b>iPad or iPhone</b> · Safari → Share → Add to Home Screen →
                Open as Web App → Add.
              </p>
              <p>
                <b>Mac</b> · Safari → File → Add to Dock.
              </p>
            </div>
          )}
          <small>
            {cached
              ? "Offline planner ready on this device."
              : "Offline cache unavailable or still preparing. Use the installed build in a browser that supports service workers."}
          </small>
        </section>
      )}
    </>
  );
}
