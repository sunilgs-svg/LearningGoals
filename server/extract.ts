import { parse, type DefaultTreeAdapterMap } from "parse5";
type Node = DefaultTreeAdapterMap["node"];
type Lesson = { title: string; url: string; minutes: number };
export function extract(html: string, page: string) {
  const root = parse(html);
  const groups: { title: string; lessons: Lesson[] }[] = [];
  let title = "",
    header = "",
    section = "Syllabus",
    inSection = false;
  const seen = new Set<string>();
  function children(n: Node) {
    return "childNodes" in n ? n.childNodes : [];
  }
  function text(n: Node): string {
    return ("value" in n ? n.value : children(n).map(text).join(" "))
      .replace(/\s+/g, " ")
      .trim();
  }
  function attr(n: Node, key: string) {
    return "attrs" in n ? n.attrs.find((a) => a.name === key)?.value || "" : "";
  }
  function link(n: Node): string {
    return attr(n, "href") || children(n).map(link).find(Boolean) || "";
  }
  function add(label: string, url: string, minutes = 30) {
    const name = label.trim().slice(0, 100);
    if (name.length < 3 || seen.has(name.toLowerCase()) || seen.size >= 100)
      return;
    let target = page;
    try {
      const u = new URL(url || page, page);
      if (
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        u.href.length <= 2048
      )
        target = u.href;
    } catch {}
    let g = groups.at(-1);
    if (!g || g.title !== section) {
      g = { title: section, lessons: [] };
      groups.push(g);
    }
    g.lessons.push({ title: name, url: target, minutes });
    seen.add(name.toLowerCase());
  }
  function structured(x: any) {
    if (Array.isArray(x)) {
      x.forEach(structured);
      return;
    }
    if (!x || typeof x !== "object") return;
    if (x["@graph"]) structured(x["@graph"]);
    if (
      !["Course", "CourseInstance", "LearningResource", "ItemList"].includes(
        x["@type"],
      )
    )
      return;
    if (x["@type"] === "Course" && typeof x.name === "string") title = x.name;
    const parts = x.syllabusSections || x.hasPart || x.itemListElement;
    if (parts)
      for (const obj of [parts].flat()) {
        const part = obj?.item || obj;
        if (part?.hasPart) {
          section = String(part.name || "Module").slice(0, 100);
          structured({ ...part, "@type": "LearningResource" });
          continue;
        }
        if (typeof part?.name === "string")
          add(
            part.name,
            part.url,
            Math.min(
              1440,
              Number(/^PT(\d+)M$/.exec(part.timeRequired || "")?.[1]) || 30,
            ),
          );
      }
    if (x.hasCourseInstance) structured(x.hasCourseInstance);
  }
  function visit(n: Node, inside = false) {
    const tag = n.nodeName;
    if (tag === "script" && attr(n, "type") === "application/ld+json") {
      try {
        const json = JSON.parse(
          children(n)
            .map((c) => ("value" in c ? c.value : ""))
            .join(""),
        );
        if (json?.["@type"] !== "ItemList") structured(json);
      } catch {}
      return;
    }
    if (["nav", "script", "style", "footer", "noscript", "aside"].includes(tag))
      return;
    if (tag === "title") header = text(n);
    if (tag === "h1" && !title) title = text(n);
    const region =
      /syllabus|curriculum|course[-_ ]?content|lesson[-_ ]?list|toctree|table[-_ ]of[-_ ]contents|chapter-list/i.test(
        attr(n, "class") + " " + attr(n, "id"),
      );
    const within = inside || region;
    if (/^h[2-5]$/.test(tag)) {
      const label = text(n);
      if (
        /syllabus|course content|curriculum|course outline|course schedule|table of contents/i.test(
          label,
        )
      ) {
        inSection = true;
        section = "Syllabus";
      } else if (/^(week|module|unit|chapter)\s*\d/i.test(label)) {
        section = label.slice(0, 100);
        inSection = true;
        add(label, link(n));
      } else if (
        /^(lesson|lecture|session|part)\s*\d/i.test(label) ||
        within ||
        (inSection && tag !== "h2")
      )
        add(label, link(n));
      else if (tag === "h2") inSection = false;
    }
    if (["li", "tr", "summary", "a"].includes(tag)) {
      const label = text(n);
      const numbered =
        /^(lecture|lesson|chapter|week|unit|module|session|part)\s*\d/i.test(
          label,
        );
      if (
        (within || inSection || numbered) &&
        label.length <= 160 &&
        label.length > 2 &&
        (!["li", "a"].includes(tag) ||
          !children(n).some((c) => ["ul", "ol"].includes(c.nodeName))) &&
        !/^(sign|log) in|^enroll|^download|^next$|^previous$/i.test(label)
      ) {
        add(
          label,
          link(n),
          Math.min(1440, Number(/(\d+)\s*min/i.exec(label)?.[1]) || 30),
        );
        return;
      }
    }
    for (const c of children(n)) visit(c, within);
  }
  visit(root);
  if (seen.size < 2) throw Error("No public outline");
  return {
    title: (title || header || new URL(page).hostname)
      .replace(/¶/g, "")
      .trim()
      .slice(0, 100),
    modules: groups.slice(0, 50),
  };
}
