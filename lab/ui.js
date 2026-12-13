const $ = (s) => document.querySelector(s);
const escape = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
let active,
  filter = "All",
  data,
  busy = false;
const role = () => $("#actor").value;
const staff = () => role() === "agent";

async function request(action = "list", fields = {}) {
  if (busy) return;
  busy = true;
  $("#actor").disabled = true;
  $("[role=alert]").textContent = "";
  try {
    const response = await fetch("/desk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: role(), action, id: active, ...fields }),
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    if (action === "suggest") {
      const out = $("output");
      out.textContent =
        result.action === "draft"
          ? "Source · " +
            data.articles.find((a) => a.id === result.sources[0]).title +
            "\n" +
            result.text
          : "No single approved answer. Write a reply manually.";
      if (result.action === "draft") {
        const insert = document.createElement("button");
        insert.textContent = "Insert draft";
        insert.onclick = () => {
          $("#reply").value += result.text;
          out.replaceChildren();
        };
        out.append(document.createElement("br"), insert);
      }
      return;
    }
    data = result;
    if (action === "create") active = data.tickets[0].id;
    if (action === "claim") filter = "Mine";
    render();
  } catch (error) {
    $("[role=alert]").textContent = error.message;
  } finally {
    busy = false;
    $("#actor").disabled = false;
  }
}

function render() {
  $("h1").textContent = staff() ? "Agent inbox" : "My requests";
  const queue = data.tickets.filter(
    (t) => filter === "All" || (filter === "Mine" ? t.claimed : !t.claimed),
  );
  if (staff() && !queue.some((t) => t.id === active)) active = queue[0]?.id;
  const t = queue.find((t) => t.id === active);
  $("aside").innerHTML =
    (staff()
      ? `<label>Queue <select id="filter">${["All", "Unassigned", "Mine"].map((f) => `<option ${f === filter ? "selected" : ""}>${f}</option>`).join("")}</select></label>`
      : '<button id="new">New request</button>') +
    `<h3>${queue.length} ${queue.length === 1 ? "conversation" : "conversations"}</h3>` +
    queue
      .map(
        (q) =>
          `<button class="ticket" aria-current="${active === q.id}" data-id="${q.id}"><small>#${q.id} · ${q.state} ${staff() ? (q.claimed ? "· Mine" : "· Unassigned") : ""}</small>${escape(q.subject)}</button>`,
      )
      .join("");
  if (staff())
    $("#filter").onchange = (e) => {
      filter = e.target.value;
      render();
    };
  else
    $("#new").onclick = () => {
      active = null;
      render();
    };
  for (const b of document.querySelectorAll("[data-id]"))
    b.onclick = () => {
      active = Number(b.dataset.id);
      render();
    };
  if (!t) {
    $("section").innerHTML = staff()
      ? "<h2>No requests in this queue</h2><p>Open a request as Maya, then return to the agent view.</p>"
      : `<h2>How can we help?</h2>${data.articles.map((a) => `<details><summary>${escape(a.title)}</summary><p>${escape(a.text)}</p></details>`).join("")}
      <form><label>Subject<input name="subject" required maxlength="120"></label>
      <label>Message<textarea name="body" required maxlength="3000"></textarea></label><button>Submit request</button></form>`;
    if ($("form"))
      $("form").onsubmit = (e) => {
        e.preventDefault();
        request("create", Object.fromEntries(new FormData(e.target)));
      };
    return;
  }
  $("section").innerHTML =
    `<div><div class="sub">#${t.id} · ${t.state} ${staff() ? "· " + data.actors[t.owner] : ""}</div><h2>${escape(t.subject)}</h2></div>
    ${staff() ? `<div class="row">${!t.claimed ? '<button id="claim">Claim</button>' : ""}${t.state !== "resolved" ? '<button class="muted" id="resolve">Resolve</button>' : ""}</div>` : ""}
    ${t.messages.map((m) => `<article class="${m.kind}"><h3>${m.by === role() ? "You" : staff() ? data.actors[m.by] : "Support"}${m.kind === "private" ? " · Private note" : ""}</h3>${escape(m.body)}</article>`).join("")}
    ${staff() ? '<div class="row"><button class="muted" id="template">Insert greeting</button><button class="muted" id="suggest">Suggest from articles</button></div><output></output>' : ""}
    <form><label>Public reply<textarea id="reply" maxlength="3000" required></textarea></label><button>Send reply</button></form>
    ${staff() ? '<details><summary>Add private note</summary><form id="internal"><label>Staff only<textarea maxlength="3000" required></textarea></label><button>Save note</button></form></details>' : ""}`;
  const submit = (action) => (e) => {
    e.preventDefault();
    request(action, {
      body: e.target.querySelector("textarea").value,
      version: t.version,
    });
  };
  $("form").onsubmit = submit("reply");
  if (staff()) {
    $("#internal").onsubmit = submit("note");
    for (const action of ["claim", "resolve", "suggest"]) {
      const button = $("#" + action);
      if (button)
        button.onclick = () => request(action, { version: t.version });
    }
    $("#template").onclick = () => {
      $("#reply").value +=
        data.templates[0]
          .replace("{name}", data.actors[t.owner])
          .replace("{id}", t.id) + " ";
    };
  }
}
$("#refresh").onclick = () => request();
$("#actor").onchange = () => {
  active = null;
  filter = "All";
  request();
};
request();
