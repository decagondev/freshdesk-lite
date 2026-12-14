import { api, h, status } from "./common.js";
export function caseHistory(root, ticket, path) {
  const company = ticket.companies?.find((c) => c.id === ticket.company_id);
  const scopes = [["customer", "Customer history"]];
  if (company) scopes.push(["company", "Company history · " + company.name]);
  for (const [scope, label] of scopes) {
    const panel = document.createElement("details");
    panel.innerHTML = `<summary>${h(label)}</summary><p class="hint" role="status"></p><div></div><button type="button" class="secondary" hidden>Load older cases</button>`;
    root.append(panel);
    const count = panel.querySelector("p"),
      list = panel.querySelector("div"),
      button = panel.querySelector("button");
    let cursor,
      busy = false;
    async function load() {
      if (busy) return;
      busy = true;
      button.disabled = true;
      count.textContent = "Loading cases…";
      try {
        const query = new URLSearchParams({
          scope,
          ...(cursor ? { cursor } : {}),
        });
        const page = await api(path + "/history?" + query);
        count.textContent =
          page.total +
          " other " +
          (page.total === 1 ? "case" : "cases") +
          " · newest first";
        const start = list.children.length;
        list.insertAdjacentHTML(
          "beforeend",
          page.items
            .map(
              (t) =>
                `<a class="request" target="_blank" rel="noopener" href="/?ticket=${t.id}"><strong>#${t.number} · ${h(t.subject)}</strong>${status(t.status)}</a>`,
            )
            .join(""),
        );
        if (cursor) list.children[start]?.focus();
        cursor = page.next;
        button.hidden = !cursor;
        button.textContent = "Load older cases";
      } catch {
        count.textContent = "Cases unavailable.";
        button.hidden = false;
        button.textContent = "Retry history";
      } finally {
        busy = false;
        button.disabled = false;
      }
    }
    button.onclick = load;
    panel.ontoggle = () => {
      if (panel.open && cursor === undefined) load();
    };
  }
}
