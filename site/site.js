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
const pages = { "": ["Home", home] };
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
  $("#stamp").textContent = "Snapshot · " + data.date + " · " + data.source;
  if (event) $("#main").focus({ preventScroll: true });
  window.scrollTo(0, 0);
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
