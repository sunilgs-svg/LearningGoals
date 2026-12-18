import { createRoot } from "react-dom/client";
import App from "./App";
import "./style.css";
createRoot(document.getElementById("root")!).render(<App />);
import "./six.css";
if (
  !document.documentElement.dataset.native &&
  "serviceWorker" in navigator &&
  import.meta.env.PROD
) {
  navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .catch(() => console.warn("Offline cache unavailable"));
}
