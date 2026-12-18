import fs from "node:fs";
import { build } from "esbuild";
import path from "node:path";
const assets = {};
for (const f of fs.readdirSync("dist", { recursive: true })) {
  const type = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css",
    ".js": "text/javascript",
    ".png": "image/png",
    ".webmanifest": "application/manifest+json",
  }[path.extname(f)];
  if (!type || f === "worker.mjs") continue;
  let b = fs.readFileSync(path.join("dist", f));
  if (f === "index.html")
    b = Buffer.from(
      b.toString().replace("<html ", '<html data-hosted="true" '),
    );
  assets["/" + f.replaceAll("\\", "/")] = [type, b.toString("base64")];
}
await build({
  entryPoints: ["hosting/worker.mjs"],
  bundle: true,
  format: "esm",
  platform: "browser",
  minify: true,
  banner: { js: "const ASSETS=" + JSON.stringify(assets) + ";" },
  outfile: "dist/worker.mjs",
});
