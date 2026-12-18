import { readdirSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const paths = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && e.name !== "sw.js")
  .map((e) =>
    ("/" + e.parentPath.slice(4) + "/" + e.name)
      .replaceAll("\\", "/")
      .replace(/^\/+/, "/"),
  );
const hash = createHash("sha256");
for (const path of paths) hash.update(readFileSync("dist" + path));
const version = "lg-shell-" + hash.digest("hex").slice(0, 16);
writeFileSync(
  "dist/sw.js",
  "const version=" +
    JSON.stringify(version) +
    ",files=" +
    JSON.stringify(paths) +
    ";\n" +
    readFileSync("server/worker.js", "utf8"),
);
