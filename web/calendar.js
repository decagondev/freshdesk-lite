import { $, api, bind, h, notice, retryKey } from "./common.js";
const path = "admin/calendar";
const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const initial = {
  zone: "Europe/London",
  shifts: Array.from({ length: 5 }, (_, i) => ({
    day: i + 1,
    start: "09:00",
    end: "17:00",
  })),
  holidays: [],
};
function shiftRow(shift) {
  const box = document.createElement("div");
  box.className = "row spaced";
  box.innerHTML = `<label>Day<select>${weekdays.map((day, i) => `<option value="${i + 1}" ${i + 1 === shift.day ? "selected" : ""}>${day}</option>`).join("")}</select></label>
 <label>Start<input required type="time" value="${h(shift.start)}"></label>
 <label>End<input required type="time" value="${h(shift.end === "24:00" ? "00:00" : shift.end)}"></label>
 <button class="secondary" type="button">Remove shift</button>`;
  box.querySelector("button").onclick = () => {
    box.remove();
    invalidate();
  };
  $("#shifts").append(box);
}
function holidayRow(value = "") {
  const box = document.createElement("div");
  box.className = "row";
  box.innerHTML = `<label>Closed date<input type="date" min="2000-01-01" max="2099-12-31" value="${h(value)}" required></label>
 <button class="secondary" type="button">Remove holiday</button>`;
  box.querySelector("button").onclick = () => {
    box.remove();
    invalidate();
  };
  $("#holidays").append(box);
}
function invalidate() {
  $("#calendar-preview").replaceChildren();
  $("#calendar-submit").textContent = "Preview week";
}
export async function calendar(feedback = "") {
  const current = await api(path);
  const saved = current.definition ?? initial;
  const zones = ["UTC", ...Intl.supportedValuesOf("timeZone")];
  $("#inbox").innerHTML =
    `<section class="intake"><a href="/?workflow">← Workflows</a>
 <h1>Business calendar</h1>
 <p role="status" id="calendar-feedback" tabindex="-1">${h(feedback)} ${current.enabled ? "Enabled" : "Off"} · Revision ${current.revision}</p>
 <p>Use local time. Earlier end times continue into the next day. Use midnight to midnight for a full day. A holiday closes the entire date, including incoming overnight hours. The separate waiting reminders still use elapsed hours.</p>
 <form id="calendar-editor" class="panel">
 <label>Time zone<input list="zones" name="zone" required value="${h(saved.zone)}"></label>
 <datalist id="zones">${zones.map((z) => `<option value="${h(z)}"></option>`).join("")}</datalist>
 <label class="row"><input type="checkbox" name="enabled" ${current.enabled ? "checked" : ""}>Enable business calendar</label>
 <h2>Weekly shifts</h2><div id="shifts"></div>
 <button type="button" class="secondary" id="add-shift">Add shift</button>
 <h2>Holidays</h2><div id="holidays"></div>
 <button type="button" class="secondary" id="add-holiday">Add holiday</button>
 <label>Week starting<input type="date" min="2000-01-01" max="2099-12-31" name="from" required value="${new Date().toISOString().slice(0, 10)}"></label>
 <div id="calendar-preview" aria-live="polite"></div>
 <button id="calendar-submit">Preview week</button></form></section>`;
  if (feedback) $("#calendar-feedback").focus();
  saved.shifts.forEach(shiftRow);
  saved.holidays.forEach(holidayRow);
  $("#add-shift").onclick = () => {
    invalidate();
    shiftRow({ day: 6, start: "09:00", end: "12:00" });
    $("#shifts").lastElementChild.querySelector("select").focus();
  };
  $("#add-holiday").onclick = () => {
    invalidate();
    holidayRow();
    $("#holidays").lastElementChild.querySelector("input").focus();
  };
  const key = retryKey();
  const form = $("#calendar-editor");
  form.oninput = invalidate;
  let last;
  bind(form, async ({ zone, enabled, from }) => {
    const shifts = Array.from(
      document.querySelectorAll("#shifts .row"),
      (row) => {
        const [start, end] = row.querySelectorAll("input");
        return {
          day: Number(row.querySelector("select").value),
          start: start.value,
          end:
            start.value === "00:00" && end.value === "00:00"
              ? "24:00"
              : end.value,
        };
      },
    );
    if (!shifts.length) return notice("Add a weekly shift first.");
    const holidays = Array.from(
      document.querySelectorAll("#holidays input"),
      (i) => i.value,
    );
    const definition = { zone: zone.trim(), shifts, holidays };
    const input = {
      revision: current.revision,
      enabled: Boolean(enabled),
      definition,
    };
    const root = $("#calendar-preview");
    const fingerprint = JSON.stringify([input, from]);
    if (!root.childElementCount || last !== fingerprint) {
      const rows = await api(path + "/preview", "POST", { definition, from });
      root.innerHTML = `<h2>Review ${h(definition.zone)}</h2>
 <p>${input.enabled ? "Calendar will be enabled." : "Calendar will be off."} Local dates with actual working minutes and UTC intervals.</p>
 ${rows.map((r) => `<p><strong>${r.date} · ${r.holiday ? "Holiday" : r.minutes + " min"}</strong>${r.windows.map((w) => `<br>${w.start.slice(0, 16).replace("T", " ")} → ${w.end.slice(0, 16).replace("T", " ")} UTC`).join("")}</p>`).join("")}`;
      last = fingerprint;
      $("#calendar-submit").textContent = "Publish calendar";
      return;
    }
    await api(path, "POST", input, key(input));
    await calendar("Calendar saved.");
  });
}
