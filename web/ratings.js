import { api, bind, field, retryKey, date } from "./common.js";
export async function configureRatings(host) {
  const { mode } = await api("admin/ratings");
  host.innerHTML = `<h2>Suggestion feedback</h2><p>Agents can correct their ratings. The simulated connector receives only the suggestion ID, version, rating and reason. No external delivery.</p>
 <form><label>Collect ratings<select name="mode"><option value="off">Off</option><option value="local">Local only</option><option value="simulated">Local and simulated connector</option></select></label><button>Save feedback mode</button></form><p role="status"></p>`;
  const form = host.querySelector("form"),
    key = retryKey();
  field(form, "mode").value = mode;
  bind(form, async (data) => {
    await api("admin/ratings", "POST", data, key(data));
    host.querySelector("p[role]").textContent = "Feedback settings saved.";
  });
}
export function ratingPanel(host, path) {
  const panel = document.createElement("details");
  panel.hidden = true;
  host.append(panel);
  let generation = 0;
  async function refresh(selected) {
    const token = ++generation;
    const items = await api(path + "/ratings").catch(() => []);
    if (token !== generation || !panel.isConnected) return;
    panel.hidden = !items.length;
    if (!items.length) return;
    panel.innerHTML = `<summary>Rate a suggestion</summary>
 <form><label>Your recent suggestions<select name="suggestion"></select></label>
 <label>Usefulness<select required name="rating"><option value="">Choose</option><option value="helpful">Helpful</option><option value="unhelpful">Unhelpful</option></select></label>
 <label>Rating reason<select name="reason" required><option value="">Choose</option>${["accurate", "clear", "incomplete", "incorrect", "irrelevant", "tone"].map((v) => `<option>${v}</option>`).join("")}</select></label>
 <button>Save rating</button></form><p role="status"></p>`;
    const form = panel.querySelector("form"),
      select = field(form, "suggestion"),
      state = panel.querySelector("p"),
      key = retryKey();
    for (const row of items)
      select.add(
        new Option(
          date(row.created_at) +
            " · " +
            row.state +
            " · " +
            row.suggestion.slice(0, 8),
          row.suggestion,
        ),
      );
    if (items.some((i) => i.suggestion === selected)) select.value = selected;
    const current = () => items.find((i) => i.suggestion === select.value);
    function show() {
      const row = current();
      field(form, "rating").value = row.rating ?? "";
      field(form, "reason").value = row.reason ?? "";
      state.textContent = row.version
        ? "Rating saved · v" + row.version + ". Change and save to correct."
        : "Only a rating and a listed reason are recorded.";
    }
    show();
    select.onchange = show;
    bind(form, async (values) => {
      const row = current(),
        data = { ...values, version: row.version };
      const saved = await api(path + "/ratings", "POST", data, key(data));
      Object.assign(row, values, saved);
      show();
    });
  }
  refresh();
  return refresh;
}
