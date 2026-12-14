import { $, h, notice } from "./common.js";
const params = new URLSearchParams(location.search);
const workspace = params.get("workspace");
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape")
    window.parent.postMessage("support.close", params.get("parent"));
});
async function request(path, body) {
  const res = await fetch("/v1/" + path, {
    credentials: "omit",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
function bind(form, submit) {
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (form.inert) return;
    notice();
    form.inert = true;
    try {
      await submit(Object.fromEntries(new FormData(form)));
    } catch (error) {
      notice(error.message || "Try the portal instead.");
    } finally {
      form.inert = false;
    }
  };
}
const hits = $("#hits");
bind($("#lookup"), async ({ q }) => {
  const rows = await request(
    "articles?" + new URLSearchParams({ workspace, q }),
  );
  hits.innerHTML =
    rows
      .map(
        (r) =>
          `<a class="request" href="/?help=${encodeURIComponent(workspace)}&article=${r.id}" rel="noopener" target="_blank">${h(r.title)}</a>`,
      )
      .join("") ||
    "<p>No matching guidance. You can still leave a message.</p>";
});
const code = $("#code"),
  message = $("#message");
let address;
bind(code, async ({ email }) => {
  await request("widget/code", { workspace, email });
  address = email;
  code.hidden = true;
  message.hidden = false;
  message.querySelector("input").focus();
});
$("#reset").onclick = () => {
  message.reset();
  message.hidden = true;
  code.hidden = false;
  address = null;
  notice();
  code.querySelector("input").focus();
};
bind(message, async ({ code, subject, body }) => {
  const response = await request("widget/request", {
    workspace,
    email: address,
    code,
    request: { subject, body },
  });
  $("#offline").innerHTML =
    `<h2 tabindex="-1">Request #${response.number} received</h2><p>Sign in to the portal to follow up.</p>`;
  $("#offline h2").focus();
});
