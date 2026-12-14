import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { validValue, type Field, type Definition } from "../../app/fields.ts";
import { staged } from "./session.ts";
const base = {
  label: "Field",
  position: 1,
  active: true,
  visibility: "staff" as const,
};
const choice = {
  ...base,
  kind: "choice" as const,
  options: [{ key: "blue", label: "Blue" }],
};
const number = { ...base, kind: "number" as const, min: 0, max: 10 };
test("Typed fields match the labelled boundary cases", () => {
  const defs: Definition[] = [
    choice,
    number,
    { ...base, kind: "text", maxLength: 3 },
    { ...base, kind: "date" },
    { ...base, kind: "checkbox" },
  ];
  const cases = JSON.parse(
    readFileSync(new URL("../../evals/fields.json", import.meta.url), "utf8"),
  );
  for (const fixture of cases)
    assert.equal(
      validValue(
        defs.find((d) => d.kind === fixture.kind)!,
        fixture.value,
      ),
      fixture.valid,
      JSON.stringify(fixture),
    );
});
test("Definitions isolate workspaces, preserve keys and reject edits invalidating answers", async (t) => {
  const { login, db, call } = await staged(t);
  const admin = await login("admin"),
    south = await login("admin", "south"),
    agent = await login("agent");
  const type = async (cookie: string) =>
    (
      await call(
        "POST",
        "/v1/admin/forms",
        cookie,
        {
          action: "create",
          version: 0,
          form: {
            name: "Service",
            position: 1,
            layout: "subject-first",
            instructions: "",
          },
        },
        { "idempotency-key": "type" },
      )
    ).json().types[0].id;
  const type_id = await type(admin),
    other = await type(south);
  const input = { type_id, version: 1, field: choice };
  const save = (
    body: Record<string, unknown>,
    cookie = admin,
    key: string = randomUUID(),
  ) =>
    call("POST", "/v1/admin/fields", cookie, body, { "idempotency-key": key });
  assert.equal((await save(input, agent)).statusCode, 403);
  assert.equal((await save(input, south)).statusCode, 422);
  assert.equal(
    (await save({ ...input, field: { ...number, min: 20 } })).statusCode,
    400,
  );
  for (const key of ["bad key", "blue"])
    assert.equal(
      (
        await save({
          ...input,
          field: {
            ...choice,
            options: [...choice.options, { key, label: "Green" }],
          },
        })
      ).statusCode,
      400,
    );
  const created = await save(input, admin, "once");
  assert.equal(created.statusCode, 200, created.body);
  assert.deepEqual((await save(input, admin, "once")).json(), created.json());
  const id = created.json().fields[0].id;
  assert.equal((await save(input)).statusCode, 409);
  const amount = { ...number, label: "Units", position: 2 };
  const more = await save({ ...input, version: 2, field: amount });
  const fields: Field[] = more.json().fields;
  assert.deepEqual(
    fields.map((f) => f.label),
    ["Field", "Units"],
  );
  const request = await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "Parts", body: "Details" },
    { "idempotency-key": "one" },
  );
  await db.query(
    `INSERT INTO ticket_answers(workspace_id,ticket_id,field_id,value,form_version)
 SELECT workspace_id,$1,id,CASE WHEN id=$2 THEN '"blue"'::jsonb ELSE '0'::jsonb END,3 FROM ticket_fields WHERE type_id=$3`,
    [request.json().id, id, type_id],
  );
  const change = { ...input, id, version: 3 };
  assert.equal(
    (await save({ ...change, field: { ...choice, visibility: "public" } }))
      .statusCode,
    422,
  );
  assert.equal(
    (
      await save({
        ...change,
        field: { ...choice, options: [{ key: "green", label: "Green" }] },
      })
    ).statusCode,
    422,
  );
  assert.equal(
    (await save({ ...change, id: fields[1].id, field: { ...amount, min: 1 } }))
      .statusCode,
    422,
  );
  assert.equal(
    (await save({ ...change, field: { ...base, kind: "date" } })).statusCode,
    422,
  );
  const renamed = { ...choice, options: [{ key: "blue", label: "Ocean" }] };
  assert.equal(
    (await save({ ...change, field: renamed })).json().fields[0].id,
    id,
  );
  const retired = (
    await save({ ...change, version: 4, field: { ...renamed, active: false } })
  ).json().fields[0];
  assert.equal(retired.active, false);
  assert.equal(retired.options[0].label, "Ocean");
  assert.equal(
    (await db.query("SELECT value FROM ticket_answers WHERE field_id=$1", [id]))
      .rows[0].value,
    "blue",
  );
  assert.equal(
    (await save({ ...input, type_id: other }, south)).statusCode,
    200,
  );
});
