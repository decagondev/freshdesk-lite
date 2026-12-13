"use strict";
const data = window.JOURNAL;
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const repo = "https://github.com/decagondev/freshdesk-lite";
const issue = (n) => repo + "/issues/" + n;
const board = "https://github.com/users/decagondev/projects/15/views/2";
const pages = {
  "": ["Home", home],
  plan: ["Plan", plan],
  devlog: ["Devlog", timeline],
};
const complete = (list) => list.filter((s) => s.status === "Done").length;
const work = (wave) => data.stories.filter((s) => s.wave === wave);
const delivery = () =>
  data.stories.filter((s) => s.wave.startsWith("W") && s.id !== "F06");
function home() {
  const scope = delivery();
  const upcoming = scope.find(
    (s) =>
      s.status === "Open" &&
      s.deps.every((id) =>
        scope.some((x) => x.id === id && x.status === "Done"),
      ),
  );
  const latest = [...scope].reverse().find((s) => s.status === "Done");
  const baseline = work("B0");
  const planLink = pages.plan ? "#/plan" : board;
  const logLink = pages.devlog ? "#/devlog" : repo + "/blob/main/DEVLOG.md";
  return `<section class="hero"><div><div class="kicker">Development journal</div>
 <h1>Building a helpdesk,<br><em>one ticket at a time.</em></h1>
 <p class="lede">Freshdesk Lite brings customer requests, private notes and replies into one shared inbox. Follow the work from the first prototype to a working service.</p>
 <div class="row"><a class="action" href="${logLink}">Read the devlog <span>→</span></a><a href="${planLink}">Explore the plan</a></div></div>
 <img src="post.svg" alt="" width="510" style="height:auto"></section>
 <section class="progress"><div class="row between"><h2>Product delivery</h2><span class="count">${complete(scope)} of ${scope.length} stories complete</span></div>
 <div class="meter">${data.waves
   .filter((w) => w.wave.startsWith("W"))
   .map((w, i) => {
     const items = scope.filter((s) => s.wave === w.wave);
     const count = complete(items);
     return `<a class="${upcoming?.wave === w.wave ? "current" : ""}" href="${pages.plan ? "#/plan/" + w.wave : repo + "/milestone/" + (i + 1)}"><progress aria-label="${esc(w.name)}" value="${count}" max="${items.length}"></progress><b>${["Foundation", "Portal", "Email", "Self-service", "Connectors", "Channels"][i] ?? esc(w.name)}</b><span>${w.wave} · ${count}/${items.length}</span></a>`;
   })
   .join("")}</div>
 <p class="fine">Counts exclude website and process work. The <a href="${repo}/milestone/7">prototype and research</a> have their own record of ${complete(baseline)} completed items.</p></section>
 <div class="pair">
 <section><small>Delivered in staging</small>${latest ? `<h2>${esc(latest.feature)}</h2><p>${esc(latest.accept1)}.</p><a href="${issue(latest.number)}">View #${latest.number} and evidence ↗</a>` : "<p>No staging stories completed yet.</p>"}</section>
 <section><small>Next in the plan</small>${upcoming ? `<h2>${esc(upcoming.feature)}</h2><p>${esc(upcoming.accept1)}.</p><a href="${issue(upcoming.number)}">See issue #${upcoming.number} ↗</a>` : "<p>Review remaining gates on the board.</p>"}</section>
 </div><p class="fine">Local staging uses simulated providers. Live delivery and external pilot sign-off remain unverified.</p>`;
}
function theme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  $("#theme").setAttribute("aria-pressed", String(dark));
}
function render(event) {
  const [key, ...args] = location.hash.replace(/^#\/?/, "").split("/");
  const [name, page] = Object.hasOwn(pages, key) ? pages[key] : pages[""];
  $("nav").innerHTML = Object.entries(pages)
    .map(
      ([k, [label]]) =>
        `<a href="#/${k}" ${name === label ? 'aria-current="page"' : ""}>${label}</a>`,
    )
    .join("");
  document.title = name + " · Freshdesk Lite";
  $("#main").innerHTML = page(...args);
  if (page === plan || page === timeline) filterItems();
  $("#stamp").textContent = "Snapshot · " + data.date + " · " + data.source;
  if (event) $("#main").focus({ preventScroll: true });
  window.scrollTo(0, 0);
  $(".linked")?.scrollIntoView({ block: "center" });
}
function heading(kicker, title, intro) {
  return `<section class="sectionHead"><div class="kicker">${esc(kicker)}</div><h1>${esc(title)}</h1><p class="lede">${esc(intro)}</p></section>`;
}
function filters(placeholder, options = []) {
  return `<form class="filters" role="search"><label>Search<input type="search" id="find" placeholder="${esc(placeholder)}"></label>
 ${options.map(([label, key, rows]) => `<label>${esc(label)}<select name="${key}"><option value="">All</option>${rows.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join("")}</select></label>`).join("")}
 <button type="reset">Clear</button></form><div class="results fine" role="status"></div>`;
}
function filterItems() {
  const form = $(".filters");
  if (!form) return;
  const items = [...document.querySelectorAll(".item")];
  const update = () => {
    const needle = $("#find").value.trim().toLowerCase();
    const values = [...new FormData(form)];
    let total = 0;
    for (const item of items) {
      const match =
        values.every(([k, v]) => !v || item.dataset[k] === v) &&
        item.textContent.toLowerCase().includes(needle);
      item.hidden = !match;
      if (match) total++;
    }
    document
      .querySelectorAll(".group")
      .forEach((g) => (g.hidden = !g.querySelector(".item:not([hidden])")));
    $(".results").textContent = total
      ? total + " of " + items.length + " shown"
      : "No results. Clear the filters or try another term.";
  };
  form.oninput = update;
  form.onreset = () => setTimeout(update, 0);
  form.onsubmit = (e) => e.preventDefault();
  update();
}
function plan(pick) {
  const waves = data.waves.map((w) => [w.wave, w.wave + " · " + w.name]);
  const epics = data.epics.map((e) => [e.epic, e.name]);
  const wave = data.waves.find((w) => w.wave === pick);
  const form = filters("Ticket, topic or keyword", [
    ["Wave", "wave", waves],
    ["Epic", "epic", epics],
    ["Status", "state", ["Done", "Open", "Deferred"].map((a) => [a, a])],
  ]);
  return (
    heading(
      "Delivery plan",
      "From request to resolution",
      "Each wave has an outcome. Open a story for the customer need, acceptance criteria, dependencies and the test that proves it.",
    ) +
    (wave
      ? form.replace(
          'value="' + wave.wave + '"',
          'selected value="' + wave.wave + '"',
        )
      : form) +
    data.waves
      .map((w) => {
        const items = work(w.wave);
        return `<section class="group wave"><div class="row between"><h2>${w.wave} · ${esc(w.name)}</h2><span class="tag">${complete(items)} of ${items.length} done</span></div><p>${esc(w.exit)}</p>
 ${items
   .map((s) => {
     const epic = data.epics.find((e) => e.epic === s.id[0]);
     return `<details data-epic="${epic.epic}" data-wave="${w.wave}" data-state="${s.status}" class="item story ${pick === s.id ? "linked" : ""}" ${pick === s.id ? "open" : ""}>
 <summary><span class="ref">${s.id}</span><strong>${esc(s.feature)}</strong><span class="tag ${s.status}">${s.status}</span></summary>
 <div class="inside"><small>${esc(epic.name)} · ${s.priority} · Size ${s.size}</small>
 <p>As ${/^[aeiou]/.test(s.story) ? "an" : "a"} ${esc(s.story)}.</p>
 <h3>Acceptance criteria</h3><ul><li>${esc(s.accept1)}.</li><li>${esc(s.accept2)}.</li></ul>
 <p><b>Verification</b> · ${esc(s.verification)}.</p>
 ${s.deps.length ? `<p>Depends on ${s.deps.map((d) => `<a href="#/plan/${d}">${d}</a>`).join(", ")}</p>` : ""}
 <div class="row"><a href="${issue(s.number)}">Issue #${s.number} ↗</a><a href="${issue(data.ids[epic.epic])}">Epic #${data.ids[epic.epic]} ↗</a><a href="#/plan/${s.id}">Permalink</a></div></div></details>`;
   })
   .join("")}</section>`;
      })
      .join("")
  );
}
function prose(line) {
  // Render text, emphasis and local issue numbers. Only create links to this repository.
  return esc(
    line
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replaceAll(String.fromCharCode(96), ""),
  )
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/#(\d+)/g, '<a href="' + repo + '/issues/$1">#$1</a>');
}
function timeline(pick) {
  const months = [...new Set(data.entries.map((e) => e.date.slice(0, 7)))];
  return (
    heading(
      "Development log",
      "What changed and why",
      "Newest updates first. Follow a decision back to its ticket, see how it was checked and read the next step recorded at the time.",
    ) +
    filters("Search decisions and evidence", [
      ["Month", "month", months.map((m) => [m, m])],
    ]) +
    `<div class="timeline">${data.entries
      .map((entry, i) => {
        const s = data.stories.find((s) => s.number === entry.issue);
        const id =
          entry.issue || entry.title.toLowerCase().replaceAll(" ", "-");
        const selected = String(id) === pick;
        return `<article class="item entry ${selected ? "linked" : ""}" data-month="${entry.date.slice(0, 7)}">
 <div><small>${entry.date}</small>${s ? `<div><a href="#/plan/${s.id}">${s.wave} · ${s.id}</a></div>` : ""}</div>
 <div><h2><a href="#/devlog/${esc(id)}">${esc(entry.title)}</a></h2>
 <p>${prose(entry.bullets[0] || "")}</p>
 <details ${selected || i === 0 ? "open" : ""}><summary>Details and evidence</summary>
 ${entry.bullets
   .slice(1)
   .map((b) => `<p>${prose(b)}</p>`)
   .join("")}
 <a href="${s ? issue(s.number) : repo + "/blob/main/DEVLOG.md"}">${s ? "Issue #" + s.number : "Read the original log"} ↗</a>
 </details></div></article>`;
      })
      .join("")}</div>`
  );
}
if (data) {
  let dark = matchMedia("(prefers-color-scheme:dark)").matches;
  try {
    dark =
      (localStorage.getItem("desk-theme") ?? (dark ? "dark" : "light")) ===
      "dark";
  } catch {}
  theme(dark);
  $("#theme").onclick = () => {
    dark = !dark;
    theme(dark);
    try {
      localStorage.setItem("desk-theme", dark ? "dark" : "light");
    } catch {}
  };
  window.addEventListener("hashchange", render);
  render();
}
