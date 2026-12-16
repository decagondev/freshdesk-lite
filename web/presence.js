import { api, bind, retryKey } from "./common.js";
export async function presenceSettings(host) {
  const { enabled } = await api("admin/presence");
  const key = retryKey();
  host.innerHTML = `<h2>Collision hints</h2><p>Show colleagues who is viewing or composing for up to 18 seconds after the last update. Draft text stays in the browser.</p>
 <form><button>${enabled ? "Disable" : "Enable"} collision hints</button></form>`;
  bind(host.querySelector("form"), async () => {
    const data = { enabled: !enabled };
    await api("admin/presence", "POST", data, key(data));
    await presenceSettings(host);
  });
}
const tab = crypto.randomUUID();
let sequence = 0,
  dispose;
export function presenceHints(path, enabled) {
  dispose?.();
  if (!enabled) return;
  const host = document.querySelector(".composer");
  const hint = document.createElement("p");
  hint.id = "collision";
  hint.className = "hint";
  hint.setAttribute("role", "status");
  host.prepend(hint);
  const events = new AbortController(),
    opts = { signal: events.signal };
  let closed = false,
    typingUntil = 0,
    last,
    expiry;
  function state() {
    if (document.hidden || !navigator.onLine) return "away";
    return typingUntil > Date.now() ? "composing" : "viewing";
  }
  const send = async (force = false) => {
    if (closed) return;
    if (!host.isConnected) {
      dispose?.();
      return;
    }
    const current = state();
    if (!force && last === current) return;
    last = current;
    const n = ++sequence;
    if (current === "away") hint.textContent = "";
    if (!navigator.onLine) {
      hint.textContent = "Hints offline. Version checks still apply.";
      return;
    }
    try {
      const res = await fetch("/v1/" + path + "/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tab, sequence: n, state: current }),
        signal: AbortSignal.timeout(4500),
      });
      if (closed || n !== sequence) return;
      if ([401, 403, 404].includes(res.status)) {
        hint.textContent = "";
        dispose();
        return;
      }
      if (!res.ok) throw Error();
      const { peers } = await res.json();
      if (closed || n !== sequence || current === "away") return;
      hint.textContent = peers
        .map(
          (p) =>
            p.name +
            (p.state === "composing" ? " is composing" : " is viewing"),
        )
        .join(" · ");
      clearTimeout(expiry);
      expiry = setTimeout(() => (hint.textContent = ""), 18000);
    } catch {
      if (!closed && n === sequence)
        hint.textContent = "Hints unavailable. Version checks still apply.";
    }
  };
  const interval = setInterval(() => {
    if (!document.hidden) send(true);
  }, 5000);
  dispose = () => {
    closed = true;
    clearInterval(interval);
    clearTimeout(expiry);
    events.abort();
  };
  host.addEventListener(
    "input",
    (e) => {
      if (!e.target.matches("textarea[name=body]")) return;
      typingUntil = e.target.value.trim() ? Date.now() + 12000 : 0;
      send();
    },
    opts,
  );
  document.addEventListener("visibilitychange", () => send(true), opts);
  for (const event of ["online", "offline", "pageshow"])
    window.addEventListener(event, () => send(true), opts);
  send(true);
}
