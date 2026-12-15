import { ratingPanel } from "./ratings.js";
import { api, h } from "./common.js";
import { insertText } from "./insert.js";

const reasons = {
  ambiguous: "Several guides may apply.",
  no_match: "No published guide matches.",
  restricted: "This topic needs staff review.",
  budget: "The daily suggestion limit has been reached.",
  stale: "The conversation or guidance has changed.",
  disabled: "Assistance is off.",
};

export function suggestions(host, path, area, version) {
  const panel = document.createElement("div");
  panel.className = "suggestion";
  panel.innerHTML = `<button type="button" class="secondary">Suggest a reply</button>
 <div role="status"></div>`;
  host.append(panel);
  const refreshRatings = ratingPanel(host, path);
  const button = panel.querySelector("button"),
    status = panel.querySelector("div");
  function idle(message = "") {
    status.textContent = message;
    button.disabled = Boolean(area.dataset.suggestion);
  }
  area.addEventListener("input", () => {
    if (!area.value && area.dataset.suggestion) {
      delete area.dataset.suggestion;
      idle();
    }
  });
  if (area.dataset.suggestion)
    idle("Clear the reply to start again without the suggestion.");
  button.onclick = async () => {
    button.disabled = true;
    status.textContent = "Checking public guidance…";
    try {
      const draft = await api(path + "/suggestions", "POST", {});
      if (!panel.isConnected) return;
      if (draft.action !== "draft")
        return idle(
          (reasons[draft.reason] || "No reliable suggestion available.") +
            " Write manually.",
        );
      if (version !== draft.ticketVersion)
        return idle("Conversation changed. Refresh before reviewing.");
      refreshRatings(draft.id);
      const source =
        "/?help=" +
        encodeURIComponent(document.body.dataset.workspace) +
        "&article=" +
        encodeURIComponent(draft.sources[0]);
      status.innerHTML = `<p class="eyebrow">Generated locally · Simulated provider</p>
 <p class="preview">${h(draft.text)}</p>
 <p>Check the source · <a href="${source}" target="_blank" rel="noopener">${h(draft.title)} · revision ${draft.revision}</a></p>
 <p class="hint">Review before sending. Inserting only edits your public draft.</p>
 <div class="row"><button type="button" data-decision="insert">Insert suggestion</button>
 <button type="button" data-decision="discard" class="secondary">Discard suggestion</button></div>`;
      const choices = status.querySelectorAll("button");
      for (const choice of choices)
        choice.onclick = async () => {
          for (const other of choices) other.disabled = true;
          const action = choice.dataset.decision;
          try {
            await api(path + "/suggestions/review", "POST", {
              id: draft.id,
              action,
            });
            refreshRatings(draft.id);
            if (action === "discard") return idle("Suggestion discarded.");
            if (host.hidden || !insertText(area, draft.text))
              return idle("Nothing inserted. Request another suggestion.");
            area.dataset.suggestion = draft.id;
            idle(
              "Review the edited reply before sending. Clear it to start again.",
            );
          } catch (e) {
            idle(e.message);
          }
        };
    } catch (e) {
      idle(e.message);
    }
  };
}
