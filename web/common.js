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
const transfers = new WeakMap();
async function stageFile(file) {
  let transfer = transfers.get(file);
  if (!transfer) {
    transfer = { reserve: crypto.randomUUID(), complete: crypto.randomUUID() };
    transfers.set(file, transfer);
  }
  if (transfer.id) return transfer.id;
  const bytes = await file.arrayBuffer();
  const digest = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  const { id } = await api(
    "documents",
    "POST",
    {
      name: file.name,
      mime: file.type || "application/octet-stream",
      bytes: file.size,
      digest,
    },
    { "Idempotency-Key": transfer.reserve },
  );
  const base64 = await new Promise((ok, fail) => {
    const reader = new FileReader();
    reader.onload = () => ok(reader.result.split(",")[1]);
    reader.onerror = fail;
    reader.readAsDataURL(file);
  });
  const { screening } = await api(
    "documents/" + id + "/complete",
    "POST",
    { base64 },
    { "Idempotency-Key": transfer.complete },
  );
  if (screening !== "clean") {
    transfer.complete = crypto.randomUUID();
    throw Object.assign(
      Error(
        file.name +
          " withheld · " +
          screening +
          ". Review the file before retrying.",
      ),
      { status: 422 },
    );
  }
  transfer.id = id;
  return id;
}
function bind(form, submit) {
  if (!form) return;
  if (
    document.body.dataset.screenshots === "true" &&
    (["intake", "reply", "notes"].includes(form.id) ||
      form.hasAttribute("data-screenshot"))
  ) {
    const picker = document.createElement("label");
    picker.innerHTML =
      'Screenshot (optional)<input name="attachment" type="file" accept="image/png,image/jpeg"><span class="hint">PNG or JPEG up to 512 KiB. Local simulated screening only. Use synthetic images.</span>';
    form.lastElementChild.before(picker);
  }
  let documents;
  if (
    document.body.dataset.documents &&
    (["intake", "reply", "notes"].includes(form.id) ||
      form.hasAttribute("data-screenshot") ||
      form.hasAttribute("data-mail-files"))
  ) {
    const label = document.createElement("label");
    label.innerHTML = `Documents (optional)<input type="file" data-files multiple><span class="hint">Up to 3 synthetic files · ${h(document.body.dataset.documents)} · ${Number(document.body.dataset.documentLimit).toLocaleString()} bytes each. ${form.id === "notes" ? "Private to staff." : "Shared with this conversation."}</span>`;
    documents = label.querySelector("input");
    documents.accept = document.body.dataset.documents;
    form.lastElementChild.before(label);
  }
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
      const file = values.attachment;
      if (file instanceof File) {
        if (!file.name) delete values.attachment;
        else if (file.size > 524288) {
          notice("Screenshot too large. Choose a file up to 512 KiB.");
          return;
        } else {
          const base64 = await new Promise((ok, fail) => {
            const reader = new FileReader();
            reader.onload = () => ok(reader.result.split(",")[1]);
            reader.onerror = fail;
            reader.readAsDataURL(file);
          });
          values.attachment = { mime: file.type, base64 };
        }
      }
      if (documents?.files.length) {
        if (
          documents.files.length > 3 ||
          Array.from(documents.files).some(
            (f) =>
              !f.size || f.size > Number(document.body.dataset.documentLimit),
          )
        ) {
          notice("Choose up to three non-empty files within the size limit.");
          return;
        }
        values.documents = [];
        for (const file of documents.files)
          values.documents.push(await stageFile(file));
      }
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
 ${
   m.participants
     ? ["to", "cc"]
         .map((kind) => {
           const addresses = m.participants
             .filter((p) => p.kind === kind)
             .map((p) => p.address);
           return addresses.length
             ? `<p class="hint participants">${kind === "to" ? "To" : "CC"} · ${h(addresses.join(", "))}</p>`
             : "";
         })
         .join("")
     : ""
 }
 <p>${h(m.body)}</p>${(m.documents ?? []).map((f) => `<p><button type="button" class="secondary" data-document="${f.id}" data-name="${h(f.name)}">Download ${h(f.name)}</button> <small>${f.bytes} bytes</small></p>`).join("")}${m.attachment === "available" ? `<button type="button" class="secondary" data-image="${m.id}">Download screenshot</button>` : m.attachment ? `<span class="hint">Screenshot withheld · ${h(m.attachment)}</span>` : ""}${m.call ? `<p class="hint">${m.call.confirmed ? "Confirmed reference" : "Unlinked caller"}${m.call.callback ? " · Callback " + date(m.call.callback) + (m.call.completed ? " · completed" : "") : ""} · <a href="/?calls">View calls</a></p>` : ""}${m.messaging ? `<small class="delivery">Simulated messaging · ${h(m.messaging)}</small>` : ""}${m.delivery ? `<small class="delivery">Simulated email · ${h(m.delivery)}</small>` : ""}${(m.copies ?? []).map((copy) => `<small class="delivery">CC · ${h(copy.address)} · ${h(copy.state)}</small>`).join("")}${m.feedback ? `<details><summary>Delivery history</summary><ol>${m.feedback.map((event) => `<li>${h(event.outcome)} · ${date(event.at)}</li>`).join("")}</ol></details>` : ""}</article>${updates.get(m.id)?.join("") ?? ""}`,
    )
    .join("");
}
export function showError(error) {
  $("#screen").innerHTML =
    '<section class="intake panel"><h1>Unable to open this page</h1><p><a href="/">Return to your workspace</a></p></section>';
  notice(error.status ? error.message : "Check your connection and try again.");
  $("#warning").focus();
}
