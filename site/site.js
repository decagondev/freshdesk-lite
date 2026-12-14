"use strict";
let data = window.JOURNAL;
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
  quality: ["Quality", quality],
  gallery: ["Gallery", gallery],
  bugs: ["Bugs & fixes", bugs],
  guide: ["How it works", guide],
};
const complete = (list) => list.filter((s) => s.status === "Done").length;
const work = (wave) => data.stories.filter((s) => s.wave === wave);
const delivery = () =>
  data.stories.filter((s) => s.wave.startsWith("W") && s.id !== "F06");
function home() {
  const scope = delivery();
  const mvp = scope.filter((s) => /^W[0-5]$/.test(s.wave));
  const later = scope.filter((s) => /^W[6-8]$/.test(s.wave));
  const active = data.stories.find((s) => s.status === "In Progress");
  const upcoming =
    active ??
    scope.find(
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
 <section class="progress"><div class="row between"><h2>MVP delivery</h2><span class="count">${complete(mvp)} of ${mvp.length} stories complete</span></div>
 <div class="meter">${data.waves
   .filter((w) => /^W[0-5]$/.test(w.wave))
   .map((w, i) => {
     const items = scope.filter((s) => s.wave === w.wave);
     const count = complete(items);
     return `<a class="${upcoming?.wave === w.wave ? "current" : ""}" href="${pages.plan ? "#/plan/" + w.wave : repo + "/milestone/" + (i + 1)}"><progress aria-label="${esc(w.name)}" value="${count}" max="${items.length}"></progress><b>${["Foundation", "Portal", "Email", "Self-service", "Connectors", "Channels"][i] ?? esc(w.name)}</b><span>${w.wave} · ${count}/${items.length}</span></a>`;
   })
   .join("")}</div>
 ${
   later.length
     ? `<div class="later"><div class="row between"><h2>Post-MVP</h2><span class="later-count">${complete(later)} of ${later.length} stories complete</span></div>
 <div class="meter future">${data.waves
   .filter((w) => /^W[6-8]$/.test(w.wave))
   .map((w) => {
     const items = work(w.wave),
       count = complete(items);
     const title = esc(w.name.replace(/^Post-MVP · /, ""));
     return `<a class="${upcoming?.wave === w.wave ? "current" : ""}" href="#/plan/${w.wave}"><progress aria-label="${title}" value="${count}" max="${items.length}"></progress><b>${title}</b><span>${w.wave} · ${count}/${items.length}</span></a>`;
   })
   .join("")}</div></div>`
     : ""
 }
 <p class="fine">Waves run in order. Counts exclude website and process work. The <a href="${repo}/milestone/7">prototype and research</a> have their own record of ${complete(baseline)} completed items.</p></section>
 <div class="pair">
 <section><small>Delivered in staging</small>${latest ? `<h2>${esc(latest.feature)}</h2><p>${esc(latest.accept1)}.</p><a href="${issue(latest.number)}">View #${latest.number} and evidence ↗</a>` : "<p>No staging stories completed yet.</p>"}</section>
 <section><small>${active ? "In progress" : "Next in the plan"}</small>${upcoming ? `<h2>${esc(upcoming.feature)}</h2><p>${esc(upcoming.accept1)}.</p><a href="${issue(upcoming.number)}">See issue #${upcoming.number} ↗</a>` : "<p>Review remaining gates on the board.</p>"}</section>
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
  if ($(".filters")) filterItems();
  if (page === gallery) bindGallery();
  $("#stamp").textContent = "Snapshot · " + data.date + " · " + data.source;
  if (event && event !== "refresh") $("#main").focus({ preventScroll: true });
  if (event === "refresh") return;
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
    [
      "Status",
      "state",
      ["Done", "In Progress", "Open", "Deferred"].map((a) => [a, a]),
    ],
  ]);
  return (
    heading(
      "Delivery plan",
      "From request to resolution",
      "W0–W5 cover the MVP. W6–W8 follow it. A wave sets delivery order and an epic groups related work. For example, U01 is the first story in the customers and teams epic. Open a story to see its tests, dependencies and GitHub issue.",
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
     return `<details data-key="${s.id}" data-epic="${epic.epic}" data-wave="${w.wave}" data-state="${s.status}" class="item story ${pick === s.id ? "linked" : ""}" ${pick === s.id ? "open" : ""}>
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
        return `<article data-key="${esc(id)}" class="item entry ${selected ? "linked" : ""}" data-month="${entry.date.slice(0, 7)}">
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
function source(file, label) {
  return `<a href="${repo}/blob/main/${file}">${esc(label)} ↗</a>`;
}
function panels(rows) {
  return `<div class="panels">${rows.map(([label, title, body, link]) => `<section><small>${esc(label)}</small><h3>${esc(title)}</h3><p>${prose(body)}</p>${link ?? ""}</section>`).join("")}</div>`;
}
function quality() {
  return (
    heading(
      "Verification",
      "How we know it works",
      "A check can prove a specific behaviour. A live pilot needs more evidence. These counts describe the examples in the test suite, not a pass rate.",
    ) +
    panels([
      [
        "Routing",
        data.mail + " email cases",
        "Check whether a normalised message starts, joins or reopens a request. Ambiguous matches go to review.",
        source("evals/thread.json", "Thread fixtures"),
      ],
      [
        "Drafts",
        data.drafts + " reply cases",
        "Check source selection, abstention and private content markers against synthetic examples.",
        source("evals/draft.json", "Draft fixtures"),
      ],
      [
        "Release boundary",
        "Local staging",
        "A passing test run cannot establish inbox placement, production performance or the quality of a hosted model.",
        `<a href="${repo}/actions/workflows/quality.yml">Latest CI runs ↗</a>`,
      ],
    ]) +
    `<h2 class="topic">What runs on a change</h2><ol class="steps">
 <li><h3>Check the plan and types</h3><p>Verify ticket links, generated plans and TypeScript before exercising the service.</p></li>
 <li><h3>Smoke and regression tests</h3><p>Send real requests to the lab and check earlier failures. Service tests create isolated PostgreSQL schemas.</p></li>
 <li><h3>Golden sets and browser journeys</h3><p>Compare each routing and draft decision to a labelled answer, then exercise the interface as a user would.</p></li>
 </ol><h2 class="topic">Release gates</h2><p>Open a wave to see what the team must demonstrate before promotion.</p><div class="list">
 ${data.gates.map(([id, gate]) => `<details><summary>${esc(id)} · ${esc(data.waves.find((w) => w.wave === id)?.name)}</summary><p>${prose(gate)}</p><a href="#/plan/${esc(id)}">See the stories →</a></details>`).join("")}
 </div><div class="row">${source("docs/quality.md", "Test strategy")}${source("docs/email.md", "Mailbox pilot")}<a href="#/bugs">Bugs and mitigations →</a></div>`
  );
}
function bugs(pick) {
  const kinds = [
    ["Defect", "Confirmed defect"],
    ["Limit", "Lab limitation"],
    ["Risk", "Risk to test"],
  ];
  const states = [...new Set(data.defects.map((d) => d.row[5]))].map((s) => [
    s,
    s,
  ]);
  return (
    heading(
      "Engineering records",
      "Bugs and mitigations",
      "Separate observed defects from known lab limitations and risks to test. Each entry explains how the team contains the problem or checks for it.",
    ) +
    filters("Find a symptom, ID or check", [
      ["Category", "kind", kinds],
      ["Defect state", "state", states],
    ]) +
    `<section class="group"><h2 class="topic">Confirmed defects</h2><div class="list">
 ${[...data.defects]
   .reverse()
   .map(
     ({
       row: [id, build, severity, title, owner, state, fix, proof],
       section,
     }) => `<details data-key="${esc(id)}" class="item ${id === pick ? "linked" : ""}" data-kind="Defect" data-state="${esc(state)}" ${id === pick ? "open" : ""}>
 <summary>${esc(id)} · ${esc(title)} <span class="tag">${esc(state)}</span></summary>
 <small>${esc(severity)} · ${esc(build)}</small><p>${prose(section || fix)}</p>
 <p><b>Mitigation</b> · ${prose(fix)}</p><p><b>Verification</b> · ${prose(proof)}</p>
 <div class="row">${prose(owner)}<a href="#/bugs/${esc(id)}">Permalink</a></div></details>`,
   )
   .join("")}</div></section>
 <section class="group"><h2 class="topic">Lab limitations</h2><div class="list">${data.limits.map(([id, limit, action]) => `<details class="item" data-kind="Limit"><summary>${esc(id)} · ${esc(limit)}</summary><p>${prose(action)}</p></details>`).join("")}</div></section>
 <section class="group"><h2 class="topic">Risks to test</h2><div class="list">${data.risks.map(([risk, signal, action, proof]) => `<details class="item" data-kind="Risk"><summary>${esc(risk)}</summary><p><b>Watch for</b> · ${prose(signal)}</p><p>${prose(action)}</p><p><b>Check</b> · ${prose(proof)}</p></details>`).join("")}</div></section>
 ${source("BUGS_AND_MITIGATIONS.md", "Full register")}`
  );
}
const screenshots = [
  [
    "request",
    "Customer portal",
    "Ask about an invoice",
    "Maya can check a suggested article and still send a request. The subject and question stay together.",
    "P03",
  ],
  [
    "queue",
    "Agent inbox",
    "Pick up a conversation",
    "Alex sees the same request in Unassigned. Claiming it moves the conversation into Mine.",
    "I04",
  ],
  [
    "review",
    "Agent workspace",
    "Review before sending",
    "The yellow note is private. The suggested answer cites the invoice article and still needs a person to send it.",
    "A05",
  ],
  [
    "answer",
    "Customer timeline",
    "Read the public answer",
    "The customer sees two messages and the resolved state. The private staff note stays out of the customer timeline.",
    "T04",
  ],
];
function gallery() {
  return (
    heading(
      "Prototype gallery",
      "One conversation in four screens",
      "Real screenshots from the local workflow lab with synthetic data. Follow Maya and Alex through the same invoice question. Select any screen to enlarge it.",
    ) +
    `<div class="shots">${screenshots
      .map(
        ([file, who, name, caption, id], i) => `<figure>
 <button class="zoom" data-index="${i}" aria-label="Enlarge ${esc(name)}"><img src="screens/${file}.png" alt="${esc(name)}"><span aria-hidden="true">↗</span></button>
 <figcaption><small>0${i + 1} · ${who}</small><h2>${name}</h2><p>${caption}</p><a href="#/plan/${id}">Prototype story ${id} →</a></figcaption></figure>`,
      )
      .join("")}</div>
 <dialog id="viewer" aria-labelledby="shotTitle"><div class="row between"><h2 id="shotTitle"></h2><button id="close">Close</button></div><img alt=""><p></p><div class="row between"><button id="back">← Previous</button><span aria-live="polite"></span><button id="forward">Next →</button></div></dialog>`
  );
}
function bindGallery() {
  const dialog = $("#viewer");
  let index = 0;
  function show(i) {
    index = (i + screenshots.length) % screenshots.length;
    const [file, who, title, caption] = screenshots[index];
    $("#shotTitle").textContent = title;
    $("#viewer img").src = "screens/" + file + ".png";
    $("#viewer img").alt = who + " · " + title;
    $("#viewer p").textContent = caption;
    $("#viewer span").textContent = index + 1 + " / " + screenshots.length;
  }
  document.querySelectorAll(".zoom").forEach(
    (b) =>
      (b.onclick = () => {
        show(Number(b.dataset.index));
        dialog.showModal();
      }),
  );
  $("#close").onclick = () => dialog.close();
  $("#back").onclick = () => show(index - 1);
  $("#forward").onclick = () => show(index + 1);
  dialog.onkeydown = (e) => {
    if (e.key === "ArrowLeft") show(index - 1);
    if (e.key === "ArrowRight") show(index + 1);
  };
}
function guide() {
  return (
    heading(
      "Field guide",
      "One request, two views",
      "The customer sees a public conversation. Staff share the same history with room for private notes. This is the intended workflow, illustrated by the local prototype.",
    ) +
    `<ol class="steps">
 <li><h3>Maya opens a request</h3><p>She needs a copy of her invoice. If the article does not answer her question, she sends it to the desk and gets a ticket number.</p></li>
 <li><h3>Alex claims it</h3><p>It moves from Unassigned to Mine. Alex leaves a private note for the team. Maya cannot see that note.</p></li>
 <li><h3>A person reviews the answer</h3><p>Alex can insert a greeting and an article suggestion, edit the wording and send a public reply. A suggestion by itself sends nothing.</p></li>
 <li><h3>The conversation continues</h3><p>Alex resolves the ticket. A new question from Maya reopens it. The full design keeps closed tickets immutable and links later follow-ups.</p></li>
 </ol><div class="row"><a href="#/plan/T03">Follow the conversation story →</a>${source("docs/architecture.md", "Architecture and roles")}</div>
 <h2 class="topic">Inside the service</h2><p>One service owns the workflow. These planned modules keep responsibilities explicit. Check the plan for implementation status.</p>
 <div class="list">${data.modules.map(([name, owns, contract]) => `<details><summary>${esc(name)}</summary><p><b>Owns</b> · ${prose(owns)}</p><p>${prose(contract)}</p></details>`).join("")}</div>
 <h2 class="topic">How a change ships</h2>` +
    panels([
      [
        "01 · Plan",
        "Start with an issue",
        "Assign a child to its epic and move it into progress before editing.",
        `<a href="#/plan">Plan →</a>`,
      ],
      [
        "02 · Verify",
        "Build a small slice",
        "Use a numbered branch, include a failure case, update the devlog and run the quality checks.",
        `<a href="#/quality">Quality →</a>`,
      ],
      [
        "03 · Record",
        "Link the evidence",
        "Review the diff, wait for CI and merge the linked PR. Verify issue closure and the board status.",
        source("AGENTS.md", "Delivery rules"),
      ],
    ]) +
    `<div class="row">${source("README.md", "Run locally")}${source("docs/journal.md", "Refresh this journal")}${source("docs/research.md", "Research notes")}</div>`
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
  $(".skip").onclick = (event) => {
    event.preventDefault();
    $("#main").focus();
    $("#main").scrollIntoView();
  };
  window.addEventListener("hashchange", render);
  render();
}
// The local preview opts in. A downloaded snapshot never calls a server.
function applyUpdate(value) {
  if (!data) {
    data = value;
    window.location.reload();
    return;
  }
  if (JSON.stringify(value) === JSON.stringify(data)) return;
  const controls = () =>
    Array.from(document.querySelectorAll(".filters input,.filters select"));
  const previous = controls().map((el) => el.value);
  const focused = document.activeElement;
  const key = (el) =>
    el.closest("[data-key]")?.dataset.key ??
    el.querySelector("summary")?.textContent;
  const state = new Map(
    Array.from(document.querySelectorAll("main details"), (el) => [
      key(el),
      el.open,
    ]),
  );
  const position = scrollY;
  const focusKey = focused.closest("details")
    ? key(focused.closest("details"))
    : null;
  const sel = controls().indexOf(focused);
  const caret = focused.selectionStart;
  const href = focused.getAttribute("href");
  const anchor = Array.from(document.querySelectorAll("[data-key]")).find(
    (el) =>
      !el.hidden &&
      el.getBoundingClientRect().bottom > 0 &&
      el.getBoundingClientRect().height,
  );
  const delta = anchor?.getBoundingClientRect().top;
  data = value;
  window.JOURNAL = value;
  render("refresh");
  controls().forEach((el, i) => {
    el.value = previous[i] ?? "";
  });
  $(".filters")?.dispatchEvent(new Event("input"));
  for (const el of document.querySelectorAll("main details"))
    if (state.has(key(el))) el.open = state.get(key(el));
  const next =
    sel >= 0
      ? controls()[sel]
      : href
        ? Array.from(document.links).find(
            (el) => el.getAttribute("href") === href,
          )
        : focusKey
          ? Array.from(document.querySelectorAll("main details"))
              .find((el) => key(el) === focusKey)
              ?.querySelector("summary")
          : null;
  next?.focus({ preventScroll: true });
  if (next && caret != null && next.type === "search")
    next.setSelectionRange(caret, caret);
  const restored =
    anchor &&
    Array.from(document.querySelectorAll("[data-key]")).find(
      (el) => !el.hidden && el.dataset.key === anchor.dataset.key,
    );
  if (restored && restored.getBoundingClientRect().height)
    window.scrollBy(0, restored.getBoundingClientRect().top - delta);
  else window.scrollTo(0, position);
}

if (document.body.hasAttribute("data-live")) {
  const badge = document.createElement("span");
  badge.id = "live";
  badge.textContent = "Syncing";
  $(".utilities").prepend(badge);
  let tag = "",
    busy = false;
  async function sync() {
    if (busy || document.hidden || $("dialog[open]")) return;
    busy = true;
    try {
      const response = await fetch("live.json", {
        cache: "no-store",
        headers: tag ? { "If-None-Match": tag } : {},
        signal: AbortSignal.timeout(25000),
      });
      if (response.status !== 304) {
        if (!response.ok) throw Error("Update unavailable");
        const value = await response.json();
        if ($("dialog[open]")) return;
        applyUpdate(value);
        tag = response.headers.get("etag");
      }
      const checked = new Date(Number(response.headers.get("x-checked")));
      badge.textContent = "Live";
      badge.title = "Last checked " + checked.toLocaleTimeString();
      badge.className = "";
      $("#stamp").textContent =
        "Live · " + data.source + " · Checked " + checked.toLocaleTimeString();
    } catch {
      badge.className = "stale";
      badge.textContent = "Retrying";
      badge.title = "Showing the last available snapshot";
      $("#stamp").textContent =
        "Refresh unavailable · " +
        (data
          ? "Showing the last snapshot from " + data.date
          : "Waiting for the first snapshot");
    } finally {
      busy = false;
    }
  }
  sync();
  setInterval(sync, 10000);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("hashchange", sync);
}
