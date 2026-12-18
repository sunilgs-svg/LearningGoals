import fs from "node:fs";
const url = new URL(
  process.env.LG_SITE_URL ||
    "https://configure-your-site.chatgpt.site",
);
if (
  url.protocol !== "https:" ||
  url.port ||
  url.username ||
  url.password ||
  url.pathname !== "/" ||
  !url.hostname.endsWith(".chatgpt.site")
)
  throw Error("Expected a private HTTPS Sites origin");
const read = (p) => fs.readFileSync(p, "utf8"),
  write = (p, v) => fs.writeFileSync(p, v.replaceAll("__SITE__", url.origin));
fs.mkdirSync("android/app/src/main/java/app/learninggoals/planner", {recursive:true});
write(
  "android/app/src/main/java/app/learninggoals/planner/MainActivity.java",
  read("native/MainActivity.java"),
);
const manifest = "android/app/src/main/AndroidManifest.xml";
write(
  manifest,
  read(manifest).replace('allowBackup="true"', 'allowBackup="false"'),
);
write(
  "ios/App/App/AppDelegate.swift",
  ["AppDelegate.swift", "AppleSync.swift", "iPad.swift"]
    .map((n) => read("native/" + n))
    .join("\n"),
);
const story = "ios/App/App/Base.lproj/Main.storyboard";
write(
  story,
  read(story).replace(
    'customClass="CAPBridgeViewController" customModule="Capacitor"',
    'customClass="PlannerController" customModule="App" customModuleProvider="target"',
  ),
);
write(
  "native/site.generated.swift",
  'import Foundation\nlet home = URL(string:"__SITE__")!\n',
);
