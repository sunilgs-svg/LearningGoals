import { registerPlugin } from "@capacitor/core";
type RequestArgs = {
  op: "login" | "logout" | "sync";
  query?: string;
  body?: string;
};
type Answer = { status: number; text: string; ok?: boolean };
type Apple = {
  webkit?: {
    messageHandlers?: {
      plannerSync?: {
        postMessage: (req: RequestArgs) => Promise<Answer | boolean>;
      };
    };
  };
};
const android = registerPlugin<{
  call: (args: RequestArgs) => Promise<Answer>;
}>("PlannerSync");
export const native =
  typeof document !== "undefined" &&
  document.documentElement.dataset.native === "true";
export const deviceOnly =
  native && localStorage.getItem("lg.deviceOnly") === "1";
export function switchPlanner(device: boolean) {
  localStorage.setItem("lg.deviceOnly", device ? "1" : "0");
  location.reload();
}
async function send(args: RequestArgs) {
  const apple = (window as Apple).webkit?.messageHandlers?.plannerSync;
  return apple ? apple.postMessage(args) : android.call(args);
}
export async function authenticate(op: "login" | "logout") {
  const value = await send({ op });
  if (typeof value === "boolean" ? value : value.ok) location.reload();
}
export async function nativeRequest(query: string, body?: unknown) {
  if (query !== "" && query !== "?history" && !/^\?rev=\d+$/.test(query))
    throw Error("Invalid sync operation");
  const res = await send({
    op: "sync",
    query,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (typeof res === "boolean") throw Error("Invalid sync response");
  return new Response(res.status === 204 ? null : res.text, {
    status: res.status,
  });
}
