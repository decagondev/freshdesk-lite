import {
  $,
  api,
  bind,
  date,
  field,
  h,
  messages,
  notice,
  retryKey,
  status,
} from "./common.js";
import { clocks, resolutions } from "./clocks.js";
import { presenceHints } from "./presence.js";
import { presetPanel } from "./presets.js";
import { suggestChoice } from "./classify.js";
import { proposals } from "./proposals.js";
import { classification, answerHistory, edits, restore } from "./answers.js";
import { showMissing } from "./answers.js";
import { mergePanel } from "./merge.js";
import { caseLinks } from "./case-links.js";
import { caseHistory } from "./case-history.js";
import { companyOptions } from "./companies.js";
import { availability } from "./chat.js";
import { tracker } from "./tracker.js";
import { escalation } from "./escalation.js";
import { suggestions } from "./suggestions.js";
import { references } from "./references.js";
import { savedReplies } from "./insert.js";
import { priorities, options } from "./inbox.js";

function changeList(t) {
  const items = (t.changes ?? []).map((c) => {
    const differences = [];
    if (c.values.tags?.added.length)
      differences.push("added " + c.values.tags.added.join(", "));
    if (c.values.tags?.removed.length)
      differences.push("removed " + c.values.tags.removed.join(", "));
    if ((c.before.type_id ?? null) !== (c.values.type_id ?? null))
      differences.push("request type");
    if (c.values.answer_keys?.length) differences.push("form answers");
    if (
      c.before.status !== c.values.status ||
      (c.before.status_id ?? null) !== (c.values.status_id ?? null)
    )
      differences.push(
        "status from " +
          (c.before.status_label ?? c.before.status) +
          " to " +
          (c.values.status_label ?? c.values.status),
      );
    for (const name of ["priority"]) {
      if (c.before[name] !== c.values[name])
        differences.push(
          name + " from " + c.before[name] + " to " + c.values[name],
        );
    }
    const company = (id) =>
      t.companies?.find((x) => x.id === id)?.name ?? "none";
    if ((c.before.company_id ?? null) !== (c.values.company_id ?? null))
      differences.push(
        "company from " +
          company(c.before.company_id) +
          " to " +
          company(c.values.company_id),
      );
    if ((c.before.group_id ?? null) !== (c.values.group_id ?? null))
      differences.push(
        "group from " +
          (c.before.group_name || "none") +
          " to " +
          (c.values.group_name || "none"),
      );
    if (c.before.assignee_id !== c.values.assignee_id)
      differences.push(
        "owner from " +
          (c.oldOwner || "unassigned") +
          " to " +
          (c.owner || "unassigned"),
      );
    return `<li>${h(c.by)} changed ${h(differences.join(", ") || "properties")}<br><time>${date(c.created_at)}</time></li>`;
  });
  return `<details><summary>Property history (${items.length})</summary><ol>${items.join("")}</ol></details>`;
}
function initialRoute(r) {
  if (!r || !r.version) return "";
  const rule = r.position ? "Rule " + r.position + " · " + r.name : "";
  const reason = {
    disabled: "Manual triage · routing off",
    no_match: "Manual triage · no matching rule",
    matched: rule,
    inactive_target:
      rule +
      " · " +
      (r.specialist?.fallback
        ? "Manual triage · " + r.specialist.fallback
        : "inactive assignee"),
  }[r.reason];
  return `<p class="hint" id="initial-route">At creation · v${r.version}<br>${h(reason)}${r.specialist?.team ? "<br>" + h([r.specialist.product, r.specialist.module, r.specialist.team, r.specialist.skill].filter(Boolean).join(" · ")) : ""}<br>${h(r.assignee || "Unassigned")} · ${h(r.priority)} priority</p>`;
}
function statusOptions(t) {
  const targets = [t.status, ...t.transitions];
  const custom = (t.statuses ?? []).filter((s) => targets.includes(s.state));
  return (
    options(targets, t.status_id ?? t.status) +
    custom
      .map(
        (s) =>
          `<option value="${s.id}" ${s.id === t.status_id ? "selected" : ""}>${h(s.label)} · ${s.state}${s.active ? "" : " (retired)"}</option>`,
      )
      .join("")
  );
}
function properties(t) {
  const owners = [{ id: "", name: "Unassigned" }, ...t.staff];
  if (t.assignee_id && !t.staff.some((x) => x.id === t.assignee_id))
    owners.push({ id: t.assignee_id, name: t.assignee + " (inactive)" });
  return `<aside class="panel properties">
 <h2>Request details</h2>
 <p>${t.contact ? `<a href="/?contacts=${t.contact.id}">${h(t.contact.name)}</a>` : h(t.requester)}<br>${h(t.email)}</p>
 <p class="hint">Via ${h(t.source)} · ${date(t.created_at)}</p>
 ${t.ticket_type ? `<p>Type · ${h(t.ticket_type.name)}${t.ticket_type.active ? "" : " (retired)"}</p>` : ""}
 ${initialRoute(t.routing)}
 <form id="properties">
 <label>Tags<input name="tags" value="${h(t.tags.join(", "))}" aria-describedby="tag-help"></label>
 <small id="tag-help" class="hint">Separate with commas. Up to 12 tags of 40 characters each. Delete a tag to remove it.</small>
 ${classification(t)}
 ${t.companies?.length ? `<label>Ticket company<select name="company_id">${companyOptions(t.companies, t.company_id)}</select></label>` : ""}
 ${t.groups?.length ? `<label>Support group<select name="group_id"><option value="">No group</option>${t.groups.map((g) => `<option value="${g.id}" ${g.id === t.group_id ? "selected" : ""}>${h(g.name)}${g.active ? "" : " (retired)"}</option>`).join("")}</select></label><span class="hint">Changing group clears an owner outside that team.</span>` : ""}
 <label>Assignee<select name="assignee_id">${owners.map((o) => `<option value="${o.id}" ${o.id === t.assignee_id ? "selected" : ""}>${h(o.name)}</option>`).join("")}</select></label>
 <label>Priority<select name="priority">${options(priorities, t.priority)}</select></label>
 <label>Status<select name="status">${statusOptions(t)}</select></label>
 <button>Save changes</button></form>${changeList(t)}${answerHistory(t)}</aside>`;
}
function composer(t) {
  return `<div class="composer">
 <div class="row" aria-label="Compose" role="group"><button type="button" data-mode="replies">Public reply</button><button type="button" data-mode="notes">Private note</button></div>
 <div id="reply-tools"></div><div id="note-tools" hidden></div>
 ${t.source === "email" ? `<p>From · ${h(t.reply_identity?.sender ?? "Unavailable")}<br>Receiving mailbox · ${h(t.mailbox ?? "Unavailable")}</p>` : ""}
 <form id="replies" ${t.source === "portal" ? "data-screenshot" : t.source === "email" ? "data-mail-files" : ""}>${t.source === "email" ? '<p class="hint">Local email simulation. Queue the reply, then refresh after the worker runs to check its status.</p>' : ""}${t.messaging ? `<p class="hint">Simulated messaging · ${t.messaging.reason ? h(t.messaging.reason) : "Eligible until " + date(t.messaging.until)}. Plain text only.</p>` : ""}<label>Reply to ${h(t.email)}<textarea required name="body" rows="5" maxlength="10000" autocomplete="off"></textarea></label>
 ${
   t.source === "email"
     ? `<label>CC (optional)<input id="copies" type="email" multiple maxlength="2560" autocomplete="off" aria-describedby="copy-help"></label>
 <p id="copy-help" class="hint">Enter up to 10 comma-separated .example addresses. Everyone sees the To and CC lists. Copies apply to this reply only.</p>
 <label>Quote a public message<select id="quote"><option value="">No quotation</option>${t.messages
   .filter((m) => m.visibility === "public")
   .reverse()
   .map(
     (m) =>
       `<option value="${m.id}">${h(m.by)} · ${h(m.body.slice(0, 60))}</option>`,
   )
   .join("")}</select></label>
 <p class="hint">Use **bold** and blank lines for paragraphs. Review who can receive a quotation before sending.</p>
 <div id="audience" role="status"></div>`
     : ""
 }
 <div><button>Send reply</button></div></form>
 <form id="notes" hidden><label>Private note · Staff only<textarea required name="body" rows="5" maxlength="10000" autocomplete="off"></textarea></label>
 <div><button>Add private note</button></div></form></div>`;
}
function switchMode(mode) {
  $("#reply-tools").hidden = mode !== "replies";
  $("#note-tools").hidden = mode !== "notes";
  for (const panel of document.querySelectorAll(
    ".composer [hidden] details[data-guides]",
  ))
    panel.open = false;
  for (const b of document.querySelectorAll("[data-mode]")) {
    const selected = b.dataset.mode === mode;
    b.setAttribute("aria-pressed", String(selected));
    b.classList.toggle("secondary", !selected);
    $("#" + b.dataset.mode).hidden = !selected;
  }
}
function patch(t, values) {
  const changes = {};
  if (Object.hasOwn(values, "tags")) {
    const labels = values.tags
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const key = (s) =>
      s.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
    const add = labels.filter(
      (s) => !t.tags.some((tag) => key(tag) === key(s)),
    );
    const remove = t.tags.filter(
      (tag) => !labels.some((s) => key(tag) === key(s)),
    );
    if (add.length || remove.length) changes.tags = { add, remove };
    delete values.tags;
  }
  for (const [name, value] of Object.entries(edits(t, values)))
    if (
      name === "form_version" ||
      (name === "status" ? (t.status_id ?? t.status) : (t[name] ?? "")) !==
        value
    )
      changes[name] = value || null;
  return changes;
}
export async function conversation(previous = {}, feedback = "") {
  const params = new URLSearchParams(location.search);
  const id = params.get("ticket");
  params.delete("ticket");
  if (!/^[0-9a-f-]{36}$/i.test(id))
    throw Object.assign(Error("Not found"), { status: 404 });
  const path = "agent/tickets/" + id;
  const t = await api(path);
  const root = $("#inbox");
  const closed = t.status === "closed";
  if (feedback.startsWith("This ticket changed"))
    feedback +=
      " Latest values are " +
      t.status +
      ", " +
      t.priority +
      " and " +
      (t.assignee || "unassigned") +
      ".";
  root.innerHTML = `<a href="/?${h(params.toString())}">← Inbox</a>
 <div class="thread"><section class="panel history"><div class="line"><span class="eyebrow">Ticket #${t.number}</span>${status(t.status)}</div>
 <h1>${h(t.subject)}</h1>${clocks(t)}${resolutions(t)}${t.follow_up ? "<p><strong>Follow-up due</strong> · Review this waiting request.</p>" : ""}${t.source === "chat" ? `<p id="live" role="status"></p>` : ""}
 ${t.follows_id ? `<p><a href="/?ticket=${t.follows_id}">View original request</a></p>` : ""}
 ${(t.merges ?? []).map((m) => `<p>${m.survivor ? "Merged into" : "Merged from"} <a href="/?ticket=${m.id}">#${m.number}</a> · ${h(m.reason)}</p>`).join("")}
 ${messages(t.messages)}<div id="escalation"></div><div id="tracker"></div><div id="proposals"></div>
 <p id="feedback" tabindex="-1" role="status">${h(feedback)}</p>
 ${closed ? "<p>Closed · This history is read-only.</p>" : ""}${composer(t)}</section>${properties(t)}</div>`;
  if (t.source === "chat") availability($("#live"), t);
  presenceHints(path, t.presence_enabled && !closed);
  caseHistory($(".properties"), t, path);
  if (t.links_enabled) caseLinks($(".properties"), path);
  if (t.merges_enabled) mergePanel($(".properties"), t, path);
  escalation(t, path);
  tracker(t, path);
  const props = $("#properties");
  for (const [name, value] of Object.entries(previous.properties ?? {})) {
    if (name === "tags") {
      field(props, "tags").value = [
        ...new Set([
          ...t.tags.filter((tag) => !value.remove.includes(tag)),
          ...value.add,
        ]),
      ].join(", ");
      continue;
    }
    const select = field(props, name);
    if (select && [...select.options].some((o) => o.value === (value ?? "")))
      select.value = value ?? "";
  }
  restore(props, t, previous.properties);
  const group = field(props, "group_id");
  const owner = field(props, "assignee_id");
  if (group && !closed) {
    const update = () => {
      const team = t.groups.find((g) => g.id === group.value);
      for (const option of owner.options) {
        option.disabled = Boolean(
          option.value && team && !team.members.includes(option.value),
        );
        if (option.disabled && option.selected) owner.value = "";
      }
    };
    group.onchange = update;
    update();
  }
  if (feedback) $("#feedback").focus();
  const modes = ["replies", "notes"];
  for (const name of modes)
    field($("#" + name), "body").value = previous[name] ?? "";
  switchMode(t.source === "phone" ? "notes" : (previous.mode ?? "replies"));
  if (t.source === "phone") {
    $('[data-mode="replies"]').hidden = true;
    $("#replies button").disabled = true;
  }
  for (const b of root.querySelectorAll("[data-mode]"))
    b.onclick = () => switchMode(b.dataset.mode);
  if (t.messaging?.reason) {
    $("#replies button").disabled = true;
    $("#replies textarea").readOnly = true;
  }
  const paused = t.source === "email" && !t.reply_identity?.active;
  if (paused) {
    $("#replies button").disabled = true;
    $("#replies textarea").readOnly = true;
    $("#replies .hint").textContent =
      "Receiving mailbox paused or unavailable. Queued replies will wait. Private notes are still available.";
  }
  if (t.suppressed) {
    $("#replies button").disabled = true;
    $("#replies textarea").readOnly = true;
    $("#replies .hint").textContent =
      "Email blocked after a " +
      t.suppressed +
      ". Ask an administrator to review the delivery history and verify a corrected address.";
  }
  if (closed) {
    $(".composer").hidden = !previous.replies && !previous.notes;
    for (const el of root.querySelectorAll("form button,select"))
      el.disabled = true;
    for (const el of root.querySelectorAll("textarea, #properties input"))
      el.readOnly = true;
    return;
  }
  references($("#note-tools"), path, "notes");
  const draft = $("#replies textarea");
  if (previous.suggestion) draft.dataset.suggestion = previous.suggestion;
  if (
    t.source !== "phone" &&
    !paused &&
    !t.suppressed &&
    !t.messaging?.reason
  ) {
    savedReplies($("#reply-tools"), path, draft);
    references($("#reply-tools"), path, "replies");
    if (t.assistance || previous.suggestion)
      suggestions($("#reply-tools"), path, draft, t.version);
  }
  const copies = $("#copies");
  const quote = $("#quote");
  let review;
  function resetReview() {
    if (!copies) return;
    review = null;
    $("#audience").replaceChildren();
    $("#replies button").textContent =
      copies.value.trim() ||
      quote.value ||
      $("#replies [data-files]")?.files.length
        ? "Review recipients"
        : "Send reply";
  }
  if (copies) {
    copies.readOnly = Boolean(paused || t.suppressed);
    copies.value = previous.copies ?? "";
    quote.disabled = copies.readOnly;
    quote.value = previous.quote ?? "";
    $("#replies").addEventListener("input", resetReview);
    resetReview();
  }
  let busy = false;
  function preserve() {
    const edits = {
      suggestion: draft.dataset.suggestion,
      mode: $("#notes").hidden ? "replies" : "notes",
      copies: copies?.value,
      quote: quote?.value,
      properties: patch(t, Object.fromEntries(new FormData(props))),
      documents: Object.fromEntries(
        modes.map((m) => [m, $("#" + m + " [data-files]")?.files]),
      ),
      files: Object.fromEntries(
        modes.map((m) => [m, field($("#" + m), "attachment")?.files]),
      ),
    };
    for (const m of modes) edits[m] = field($("#" + m), "body").value;
    return edits;
  }
  async function applyReviewed(perform, message, text = "") {
    if (busy) return;
    const pending = preserve();
    if (Object.keys(pending.properties).length)
      throw Error("Save your edits to request details before applying.");
    if (text) {
      if (draft.readOnly || draft.disabled || t.source === "phone")
        throw Error(
          "Reply unavailable. Choose a preset without a saved reply.",
        );
      pending.replies = [pending.replies, text].filter(Boolean).join("\n\n");
      if (pending.replies.length > draft.maxLength)
        throw Error("Shorten your draft before applying.");
      pending.mode = "replies";
    }
    busy = true;
    root.inert = true;
    try {
      await perform();
      await conversation(pending, message);
    } finally {
      root.inert = false;
      busy = false;
    }
  }
  if (t.presets_enabled)
    presetPanel($(".properties"), t, path, applyReviewed).catch((e) =>
      notice(e.message),
    );
  if (t.classification_enabled && t.type_id)
    suggestChoice($(".properties"), t, path, applyReviewed);
  proposals(t, path, async (perform) => {
    if (busy) return;
    const pending = preserve();
    busy = true;
    root.inert = true;
    try {
      const result = await perform();
      await conversation(
        pending,
        result.state === "declined"
          ? "Proposal declined."
          : t.source === "email"
            ? "Approved reply queued for simulated delivery."
            : "Approved reply posted.",
      );
    } finally {
      root.inert = false;
      busy = false;
    }
  });
  for (const name of ["properties", ...modes]) {
    const key = retryKey();
    bind($("#" + name), async (values) => {
      if (busy) return;
      const editing = name === "properties";
      const body = editing ? patch(t, values) : values;
      if (!Object.keys(body).length) {
        notice("Choose a change before saving.");
        return;
      }
      if (name === "replies" && draft.dataset.suggestion)
        body.suggestion = draft.dataset.suggestion;
      const pending = preserve();
      // The submitting form is disabled by bind, so read its submitted values directly.
      if (editing) {
        pending.properties = body;
        showMissing(props, {});
      }

      busy = true;
      root.inert = true;
      let message = editing
        ? "Changes saved."
        : name === "notes"
          ? "Private note added."
          : t.source === "email" || t.source === "messaging"
            ? "Reply queued for simulated delivery."
            : "Reply posted.";
      try {
        try {
          if (
            name === "replies" &&
            (copies?.value.trim() || quote?.value || (copies && body.documents))
          ) {
            const selection = {
              body: body.body,
              cc: copies.value.trim()
                ? copies.value.split(",").map((address) => address.trim())
                : [],
              quote: quote.value || undefined,
              documents: body.documents,
            };
            const fingerprint = JSON.stringify(selection);
            if (review?.fingerprint !== fingerprint) {
              resetReview();
              const preview = await api(path + "/audience", "POST", selection, {
                "If-Match": '"' + t.version + '"',
                "Idempotency-Key": crypto.randomUUID(),
              });
              review = { fingerprint, approval: preview.approval };
              const cc = preview.approval.cc.join(", ") || "None";
              $("#audience").innerHTML =
                `<p><strong>Review before sending</strong><br>To · ${h(preview.to)}<br>CC · ${h(cc)}</p>${preview.excluded.length ? `<p>Excluded (already addressed, mailbox or blocked) · ${h(preview.excluded.join(", "))}</p>` : ""}`;
              if (preview.files) {
                $("#audience").insertAdjacentHTML(
                  "beforeend",
                  `<p>Files for To and CC</p><ul>${preview.files.map((f) => `<li>${h(f.name)} · ${f.bytes} bytes</li>`).join("")}</ul>`,
                );
              }
              if (preview.quotation) {
                const { body, recipients } = preview.quotation;
                $("#audience").insertAdjacentHTML(
                  "beforeend",
                  `<p>Quotation only for · ${h(recipients.join(", "))}</p><blockquote>${h(body)}</blockquote>`,
                );
              }
              $("#replies button").textContent = "Confirm and send";
              return;
            }
            body.approval = review.approval;
            delete body.documents;
          }
          await api(
            path + (editing ? "" : "/" + name),
            editing ? "PATCH" : "POST",
            body,
            { "If-Match": '"' + t.version + '"', ...key(body) },
          );
          if (name === "replies") {
            delete pending.suggestion;
            delete pending.copies;
            delete pending.quote;
          }
          delete pending[name];
          delete pending.files[name];
          delete pending.documents[name];
        } catch (error) {
          if (name === "replies" && error.status === 409) resetReview();
          if (editing && error.data?.fieldErrors)
            showMissing(props, error.data.fieldErrors);
          if (error.status !== 412) throw error;
          message =
            "This ticket changed. Review the refreshed conversation and your unsent edits before submitting again.";
        }
        try {
          await conversation(pending, message);
        } catch {
          notice(
            "Reload failed. Retry with the same details to confirm the result.",
          );
        }
      } finally {
        busy = false;
        root.inert = false;
        if ($("#feedback")?.textContent) $("#feedback").focus();
      }
    });
    const documents = $("#" + name + " [data-files]");
    if (documents && previous.documents?.[name])
      documents.files = previous.documents[name];
    if (name === "replies" && copies && documents) {
      documents.disabled = copies.readOnly;
      resetReview();
    }
    const picker = field($("#" + name), "attachment");
    if (picker && previous.files?.[name]) picker.files = previous.files[name];
  }
}
