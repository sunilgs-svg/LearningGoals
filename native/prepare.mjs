import {
  copyFileSync,
  cpSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
const out = "mobile-dist";
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
cpSync("dist/assets", out + "/assets", { recursive: true });
for (const f of ["icon-192.png", "icon-512.png", "manifest.webmanifest"])
  copyFileSync("dist/" + f, out + "/" + f);
writeFileSync(
  out + "/index.html",
  readFileSync("dist/index.html", "utf8").replace(
    "<html ",
    '<html data-native="true" ',
  ),
);
