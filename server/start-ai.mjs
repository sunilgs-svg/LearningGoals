import { loadEnv } from "vite";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
const isolated =
  loadEnv("development", process.cwd(), "LG_").LG_OLLAMA_PORT === "11437";
const host = "127.0.0.1:" + (isolated ? "11437" : "11434");
const command = isolated ? resolve("../../work/ollama/ollama") : "ollama";
if (isolated && !existsSync(command))
  throw Error(
    "Workspace runtime unavailable. Install Ollama and use LG_OLLAMA_PORT=11434 in .env.local.",
  );
const home = resolve("../../work/local-ai");
const env = {
  ...process.env,
  OLLAMA_NO_CLOUD: "1",
  OLLAMA_HOST: host,
  OLLAMA_NUM_PARALLEL: "1",
  ...(isolated ? { HOME: home, OLLAMA_MODELS: resolve(home, "models") } : {}),
};
const up = await fetch("http://" + host + "/api/tags", {
  signal: AbortSignal.timeout(2500),
})
  .then((r) => r.ok)
  .catch(() => false);
if (up) console.log("Ollama is already listening at " + host);
else {
  const child = spawn(command, ["serve"], { env, stdio: "inherit" });
  child.on("error", () => {
    console.error("Install Ollama first. See README.");
    process.exitCode = 1;
  });
  child.on("exit", (code) => (process.exitCode = code ?? 0));
}
