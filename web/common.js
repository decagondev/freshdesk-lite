const $ = (s) => document.querySelector(s);
const warning = $("#warning");
function notice(message = "") {
  warning.textContent = message;
}
function field(form, key) {
  return form.elements.namedItem(key);
}
async function api(path, method = "GET", body, headers = {}) {
  const res = await fetch("/v1/" + path, {
    method,
    headers: {
      ...headers,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? {} : await res.json();
  if (!res.ok) {
    if (res.status === 401 && document.body.dataset.actor) location.assign("/");
    throw Object.assign(new Error(data.error || "Request failed"), {
      status: res.status,
      data,
    });
  }
  return data;
}
function bind(form, submit) {
  if (!form) return;
  let busy = false;
  form.addEventListener("input", (e) => {
    e.target.removeAttribute("aria-invalid");
    if (e.target.getAttribute("aria-describedby") === "warning")
      e.target.removeAttribute("aria-describedby");
  });
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    notice();
    const inputs = Array.from(
      form.querySelectorAll("input:not([type=hidden]),textarea"),
    );
    for (const el of inputs) {
      if (el.required && !el.value.trim()) {
        el.setAttribute("aria-invalid", "true");
        el.setAttribute("aria-describedby", "warning");
        el.focus();
        notice(
          "Please enter " + el.labels[0].textContent.trim().toLowerCase() + ".",
        );
        return;
      }
    }
    const values = Object.fromEntries(new FormData(form));
    const controls = [...form.elements].filter((el) => !el.disabled);
    busy = true;
    controls.forEach((el) => (el.disabled = true));
    try {
      await submit(values);
    } catch (err) {
      notice(
        err.status
          ? err.message
          : "Connection interrupted. Retry with the same details.",
      );
    } finally {
      busy = false;
      controls.forEach((el) => (el.disabled = false));
    }
  };
}
function retryKey() {
  let last, key;
  return (payload) => {
    const next = JSON.stringify(payload);
    if (last !== next) {
      last = next;
      key = crypto.randomUUID();
    }
    return { "Idempotency-Key": key };
  };
}
export { $, notice, field, api, bind, retryKey };
export function h(value) {
  const span = document.createElement("span");
  span.textContent = String(value);
  return span.innerHTML.replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
export function date(value) {
  return new Date(value).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
export function status(value) {
  return `<span class="state ${h(value)}">${h(value)}</span>`;
}
export function messages(items, activity = []) {
  const updates = new Map();
  for (const event of activity ?? []) {
    const events = updates.get(event.after) ?? [];
    events.push(
      `<p class="event hint">Status changed to ${h(event.status)} · ${date(event.created_at)}</p>`,
    );
    updates.set(event.after, events);
  }
  return items
    .map(
      (
        m,
      ) => `<article class="message ${m.visibility === "private" ? "note" : ""}">
 <div class="line"><strong>${h(m.by)}${m.visibility === "private" ? " · Private note" : ""}</strong><time class="hint">${date(m.created_at)}</time></div>
 <p>${h(m.body)}</p>${m.delivery ? `<small class="delivery">Simulated email · ${h(m.delivery)}</small>` : ""}${m.feedback ? `<details><summary>Delivery history</summary><ol>${m.feedback.map((event) => `<li>${h(event.outcome)} · ${date(event.at)}</li>`).join("")}</ol></details>` : ""}</article>${updates.get(m.id)?.join("") ?? ""}`,
    )
    .join("");
}
export function showError(error) {
  $("#screen").innerHTML =
    '<section class="intake panel"><h1>Unable to open this page</h1><p><a href="/">Return to your workspace</a></p></section>';
  notice(error.status ? error.message : "Check your connection and try again.");
  $("#warning").focus();
}
