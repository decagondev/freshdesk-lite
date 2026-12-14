import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { staged } from "./session.ts";
import { files } from "./documents.ts";
import {
  definition,
  preview,
  validate,
  dayIn,
} from "../../app/deadlines/calendar.ts";

test("working time golden set counts actual instants across holidays, overnight and clock changes", () => {
  const cases = JSON.parse(readFileSync("evals/calendar.json", "utf8"));
  assert.equal(cases.length, 9);
  for (const item of cases) {
    const calendar = validate(
      definition.parse({
        zone: item.zone,
        shifts: item.shifts.map(
          ([day, start, end]: [number, string, string]) => ({
            day,
            start,
            end,
          }),
        ),
        holidays: item.closed ? [item.closed] : item.holiday ? [item.date] : [],
      }),
    );
    const [row] = preview(calendar, item.date, 1);
    assert.equal(row.minutes, item.minutes, item.name);
    assert.deepEqual(
      row.windows.map((w) => [Date.parse(w.start), Date.parse(w.end)]),
      item.windows.map((pair: string[]) => pair.map((v) => Date.parse(v))),
      item.name,
    );
    for (const range of row.windows) {
      assert.equal(dayIn(item.zone, Date.parse(range.start)), item.date);
      assert.equal(dayIn(item.zone, Date.parse(range.end) - 1), item.date);
    }
  }
});
test("calendar starts disabled, previews without mutation and versions local definitions independently", async (t) => {
  const s = await staged(t);
  const admin = await s.login("admin"),
    staff = await s.login("agent"),
    other = await s.login("admin", "south");
  const { post } = files(s);
  const path = "/v1/admin/calendar";
  const get = (who = admin, suffix = "") => s.call("GET", path + suffix, who);
  assert.deepEqual((await get()).json(), {
    revision: 0,
    enabled: false,
    definition: null,
  });
  const shift = { day: 7, start: "22:00", end: "02:00" };
  const d = {
    zone: "Europe/London",
    shifts: [shift],
    holidays: ["2026-12-21"],
  };
  const input = { revision: 0, enabled: true, definition: d };
  const check = { definition: d, from: "2026-12-13" };
  assert.equal((await get(staff)).statusCode, 403);
  assert.equal((await post(path, staff, input)).statusCode, 403);
  assert.equal((await post(path + "/preview", staff, check)).statusCode, 403);
  for (const bad of [
    { ...d, zone: "Unknown/Zone" },
    { ...d, holidays: ["2026-02-29"] },
    { ...d, holidays: ["2026-12-01", "2026-12-01"] },
    { ...d, shifts: [] },
    { ...d, shifts: [{ ...shift, end: "22:00" }] },
    { ...d, shifts: [shift, { day: 1, start: "01:59", end: "08:00" }] },
    { ...d, shifts: [shift, { day: 7, start: "21:00", end: "22:01" }] },
  ]) {
    assert.equal(
      (await post(path, admin, { ...input, definition: bad })).statusCode,
      400,
    );
  }
  const week = await post(path + "/preview", admin, check);
  assert.equal(week.statusCode, 200, week.body);
  assert.deepEqual(
    (await post(path + "/preview", admin, check)).json(),
    week.json(),
  );
  assert.equal(week.json().length, 7);
  assert.deepEqual(
    week
      .json()
      .slice(0, 2)
      .map((r: { minutes: number }) => r.minutes),
    [120, 120],
  );
  assert.equal((await get()).json().revision, 0);
  const publish = () => post(path, admin, input, "v1");
  const [first, retry] = await Promise.all([publish(), publish()]);
  assert.equal(first.statusCode, 200);
  assert.deepEqual(first.json(), retry.json());
  assert.equal((await post(path, admin, input)).statusCode, 409);
  assert.equal(
    (await post(path, admin, { ...input, enabled: false }, "v1")).statusCode,
    409,
  );
  assert.equal((await get(other)).json().enabled, false);
  assert.equal((await get(other, "?revision=1")).statusCode, 404);
  const off = await post(path, admin, {
    revision: 1,
    enabled: false,
    definition: { ...d, zone: "UTC" },
  });
  assert.deepEqual(off.json(), { revision: 2, enabled: false });
  assert.equal((await get()).json().definition.zone, "UTC");
  assert.deepEqual((await get(admin, "?revision=1")).json().definition, d);
  assert.equal(
    (
      await s.db.query(
        "SELECT * FROM audit_events WHERE event LIKE 'calendar.%'",
      )
    ).rowCount,
    2,
  );
  assert.equal((await s.db.query("SELECT * FROM delayed_actions")).rowCount, 0);
});
