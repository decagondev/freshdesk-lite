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
  form.addEventListener("input", (e) =>
    e.target.removeAttribute("aria-invalid"),
  );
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
function loginScreen() {
  const form = $("#login");
  let target;
  bind(form, async ({ workspace, email, code }) => {
    if (!target) {
      await api("login", "POST", { workspace, email });
      target = { workspace, email };
      field(form, "workspace").readOnly = true;
      field(form, "email").readOnly = true;
      $("#verify").hidden = false;
      $("#reset").hidden = false;
      field(form, "code").required = true;
      $("#continue").textContent = "Verify and sign in →";
      requestAnimationFrame(() => field(form, "code").focus());
    } else {
      await api("verify", "POST", { ...target, code });
      location.assign("/");
    }
  });
  $("#reset").onclick = () => location.reload();
}
function newRequest() {
  const key = retryKey();
  bind($("#intake"), async (values) => {
    const result = await api("me/tickets", "POST", values, key(values));
    $("#screen").innerHTML =
      `<section class="panel login"><span class="eyebrow">Request #${result.number}</span>
  <h1 tabindex="-1">Request received</h1><p>Your reference is #${result.number}. The team can now review your question.</p>
  <p><a href="/">Open another request</a></p></section>`;
    $("h1").focus();
  });
}
if ($("#login")) loginScreen();
if ($("#intake")) newRequest();
if ($("#logout"))
  $("#logout").onclick = async () => {
    try {
      await api("logout", "POST", {});
      location.assign("/");
    } catch {
      notice("Sign out failed. Please retry.");
    }
  };
