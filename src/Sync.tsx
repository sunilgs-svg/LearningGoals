import { native, deviceOnly, authenticate, nativeRequest } from "./nativeSync";
import { useState, useEffect, useRef } from "react";
import { schema, empty, table, db, type Data } from "./model";
export const hosted = native
  ? !deviceOnly
  : document.documentElement.dataset.hosted === "true";
class AuthError extends Error {}
const endpoint = "/lg/sync";
async function request(query = "", body?: unknown) {
  const res = native
    ? await nativeRequest(query, body)
    : await fetch(endpoint + query, {
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(15000),
        ...(body
          ? {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-LG-Write": "1",
              },
              body: JSON.stringify(body),
            }
          : {}),
      });
  if (res.type === "opaqueredirect" || [401, 403].includes(res.status))
    throw new AuthError("Sign in again with the original account.");
  if (!res.ok)
    throw Error(
      res.status === 409
        ? "Another device saved first. Retrying automatically."
        : res.status === 413
          ? "Planner exceeds the 1.5 MB sync limit."
          : res.status === 401
            ? "Sign in again to access your planner."
            : "Unable to reach your private planner.",
    );
  return res.status === 204 ? null : res.json();
}
const keys = () =>
  table.where(":id").startsWith("backup:").reverse().primaryKeys();
export async function saveLocal(data: Data) {
  await db.transaction("rw", table, async () => {
    const old = await table.get("state");
    if (old) {
      await table.put(old, "backup:" + Date.now() + ":" + crypto.randomUUID());
      await table.bulkDelete((await keys()).slice(30));
    }
    await table.put(data, "state");
  });
}
import { merge } from "./reconcile";
import Dexie from "dexie";
type Copy = {
  account: string;
  rev: number;
  data: Data;
  base: Data;
  pending: boolean;
  token: string;
};
const cache = new Dexie("LearningGoalsSync");
cache.version(1).stores({ copies: "" });
const copies = cache.table<Copy, string>("copies");
const read = () => copies.get("active");
async function replace(old: Copy | undefined, next: Copy) {
  return cache.transaction("rw", copies, async () => {
    if ((await read())?.token !== old?.token)
      throw Error("Another tab changed this planner. Sync before editing.");
    const updated = { ...next, token: crypto.randomUUID() };
    await copies.put(updated, "active");
    return updated;
  });
}
async function signout() {
  if (!navigator.onLine) return alert("Reconnect before signing out.");
  const ok = await cache.transaction("rw", copies, async () => {
    if ((await read())?.pending) return false;
    await copies.clear();
    return true;
  });
  if (!ok) return alert("Sync your pending edits before signing out.");
  localStorage.setItem("lg.signedOut", crypto.randomUUID());
  if (native) return authenticate("logout");
  location.assign("/signout-with-chatgpt?return_to=/");
}
export function usePlanner(paused: boolean) {
  const [snapshot, set] = useState<Copy>(),
    [status, label] = useState("Opening planner…"),
    [conflict, choose] = useState<Copy>();
  const working = useRef(false),
    blocked = useRef(false),
    writing = useRef(false);
  blocked.current = paused;
  async function refresh() {
    if (working.current || writing.current || blocked.current) return;
    working.current = true;
    let local: Copy | undefined;
    try {
      if (!hosted) {
        const data = schema.parse((await table.get("state")) ?? empty);
        set({
          data,
          base: data,
          rev: 0,
          account: "",
          pending: false,
          token: "",
        });
        return;
      }
      local = await read();
      if (!navigator.onLine) throw Error("offline");
      const result = await request();
      if (blocked.current || writing.current) return;
      if (!result?.account || !Number.isSafeInteger(result.rev))
        throw Error("Invalid server response");
      const data = schema.parse(result.data ?? empty);
      const remote: Copy = {
        account: result.account,
        data,
        base: data,
        pending: false,
        rev: result.rev,
        token: "",
      };
      if (local && local.account !== remote.account) {
        set(undefined);
        label("Different account. Sign in with the original account.");
        return;
      }
      if (local?.pending) {
        const merged = merge(local.base, local.data, data);
        if (!merged) {
          set(local);
          choose(remote);
          label("Conflicting edits. Choose which planner to keep.");
          return;
        }
        if (JSON.stringify(merged) !== JSON.stringify(data)) {
          const saved = await request("", {
            account: remote.account,
            rev: remote.rev,
            data: merged,
          });
          if (saved?.rev !== remote.rev + 1) throw Error("Save not confirmed");
          remote.rev = saved.rev;
          remote.base = remote.data = merged;
        }
      }
      if (writing.current) return;
      const final =
        local && !local.pending && local.rev === remote.rev
          ? local
          : await replace(local, remote);
      set((prev) => (prev?.token === final.token ? prev : final));
      choose(undefined);
      label("Synced at " + new Date().toLocaleTimeString());
    } catch (e) {
      if (!hosted) {
        label("Unable to open planner. Check browser storage.");
        return;
      }
      if (writing.current) return;
      if (e instanceof AuthError) {
        set(undefined);
        choose(undefined);
        label(e.message);
        return;
      }
      const latest = await read().catch(() => undefined);
      if (latest) set(latest);
      label(
        (latest?.pending
          ? "Saved on this device · Sync pending"
          : latest
            ? "Offline copy"
            : "Connect to open your planner") +
          (navigator.onLine
            ? " · " + String(e).replace("Error: ", "")
            : " · Offline"),
      );
    } finally {
      working.current = false;
    }
  }
  useEffect(() => {
    void refresh();
    if (!hosted) return;
    function check() {
      if (
        !document.hidden &&
        !document.activeElement?.matches("input,textarea,select") &&
        !document.querySelector('[role="dialog"],dialog[open]')
      )
        void refresh();
    }
    function logout(e: StorageEvent) {
      if (e.key === "lg.signedOut") {
        set(undefined);
        choose(undefined);
        label("Signed out on this device.");
        blocked.current = true;
        location.reload();
      }
    }
    window.addEventListener("storage", logout);
    const id = setInterval(check, 15000);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("storage", logout);
      clearInterval(id);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  async function commit(data: Data) {
    if (!snapshot || writing.current) throw Error("Save in progress");
    writing.current = true;
    try {
      if (hosted) {
        const next = await replace(snapshot, {
          ...snapshot,
          data,
          pending: true,
        });
        set(next);
        label(
          navigator.onLine
            ? "Sync pending"
            : "Saved on this device · Sync pending · Offline",
        );
      } else {
        await saveLocal(data);
        set({ ...snapshot, data });
      }
    } finally {
      writing.current = false;
    }
  }
  useEffect(() => {
    if (
      hosted &&
      snapshot?.pending &&
      !paused &&
      !conflict &&
      navigator.onLine
    ) {
      const id = setTimeout(refresh, 30);
      return () => clearTimeout(id);
    }
  }, [snapshot?.token, paused, conflict]);
  async function resolve(local: boolean) {
    if (
      !snapshot ||
      !conflict ||
      !confirm(
        local
          ? "Replace the cloud planner with this device’s version?"
          : "Discard pending edits and use the cloud planner? Download the draft first if needed.",
      )
    )
      return;
    try {
      const next = await replace(
        snapshot,
        local ? { ...conflict, data: snapshot.data, pending: true } : conflict,
      );
      set(next);
      choose(undefined);
      label(local ? "Sync pending" : "Cloud version loaded");
    } catch {
      label("Planner changed. Sync again.");
    }
  }
  return {
    data: snapshot?.data,
    status,
    commit,
    refresh,
    draft: conflict ? snapshot?.data : undefined,
    resolve,
  };
}
export function Versions({
  save,
  data,
}: {
  save: (d: Data, msg: string) => Promise<unknown>;
  data: Data;
}) {
  const [rows, list] = useState<{ rev: string | number; stamp: number }[]>([]),
    [error, warn] = useState("");
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const history = hosted
          ? (await request("?history")).slice(1)
          : (await keys()).map((rev) => ({
              rev,
              stamp: Number(rev.split(":")[1]),
            }));
        if (active) list(history);
      } catch {
        warn("Could not load version history.");
      }
    })();
    return () => {
      active = false;
    };
  }, [data]);
  return (
    <section className="versions">
      <h2>{hosted ? "Private sync" : "On this device"}</h2>
      {hosted ? (
        <>
          <p>
            Signed in with ChatGPT. Open this same private site on each device.
            This device keeps an offline copy. Use a trusted device. Saved
            changes sync when you reconnect or reopen the app. Sign out here to
            clear the copy. Calendar connections, local AI and background
            reminders run in the desktop app.
          </p>
          <button onClick={signout}>Sign out</button>
        </>
      ) : (
        <p>
          Export JSON to transfer your planner to another browser or your own private deployment.
        </p>
      )}
      <details>
        <summary>Automatic backups · {rows.length} available</summary>
        <p>
          Up to 30 earlier saves. Restoring also preserves your current version.
        </p>
        {rows.map((row) => (
          <p key={row.rev}>
            {new Date(row.stamp).toLocaleString()}{" "}
            <button
              onClick={async () => {
                if (!confirm("Restore this version across your planner?"))
                  return;
                try {
                  const prior = hosted
                    ? await request("?rev=" + row.rev)
                    : await table.get(String(row.rev));
                  await save(schema.parse(prior), "Version restored.");
                } catch {
                  warn("Version unavailable. Refresh and try again.");
                }
              }}
            >
              Restore
            </button>
          </p>
        ))}
      </details>
      {error}
    </section>
  );
}
