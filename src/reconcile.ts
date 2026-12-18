import { schema, type Data } from "./schema";
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
function pick(base: unknown, local: unknown, remote: unknown) {
  if (same(local, base)) return remote;
  if (same(remote, base) || same(local, remote)) return local;
  throw Error("Overlapping edits");
}
export function merge(base: Data, local: Data, remote: Data): Data | undefined {
  try {
    const result: Record<string, unknown> = {};
    for (const key of new Set([
      ...Object.keys(base),
      ...Object.keys(local),
      ...Object.keys(remote),
    ]) as Set<keyof Data>) {
      if (key === "items") {
        const [b, l, r] = [base, local, remote].map(
          (d) => new Map(d.items.map((i) => [i.id, i])),
        );
        result.items = [...new Set([...r.keys(), ...l.keys(), ...b.keys()])]
          .map((id) => pick(b.get(id), l.get(id), r.get(id)))
          .filter(Boolean);
      } else result[key] = pick(base[key], local[key], remote[key]);
    }
    return schema.parse(result);
  } catch {
    return undefined;
  }
}
