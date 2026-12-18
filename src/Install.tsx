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
  const [offline, set] = useState(!navigator.onLine),
    [cached, cache] = useState(false),
    [prompt, ask] = useState(ready),
    [installed, done] = useState(
      window.matchMedia?.("(display-mode: standalone)").matches ?? false,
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
                ? "Install a shortcut to open LearningGoals in its own window."
                : "Use Install app in a compatible browser, or Share → Add to Home Screen on iPhone. Mobile installation needs an HTTPS copy of this app."}
          </p>
          {prompt && !installed && (
            <button
              className="primary"
              onClick={async () => {
                await prompt.prompt();
                done((await prompt.userChoice).outcome === "accepted");
                ready = undefined;
                ask(undefined);
              }}
            >
              Install app
            </button>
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
