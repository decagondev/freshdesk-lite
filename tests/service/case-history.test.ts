import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { emailTicket } from "./email.ts";
const key = () => ({ "idempotency-key": randomUUID() });
test("history counts permitted cases only and the cursor excludes arrivals during paging", async (t) => {
  const { login, call, db } = await staged(t);
  const staff = await login("agent"),
    admin = await login("admin"),
    customer = await login(),
    foreign = await login("agent", "south");
  const email = "second@north.example";
  await call("POST", "/v1/admin/members", admin, {
    role: "requester",
    email,
    name: "Casey",
  });
  const peer = await login("requester", "north", email);
  async function company(name: string) {
    return (
      await call(
        "POST",
        "/v1/agent/companies",
        staff,
        { action: "create", name },
        key(),
      )
    ).json().id;
  }
  const a = await company("First"),
    b = await company("Second");
  async function create(
    who: string,
    subject: string,
    company: string | null = null,
  ) {
    const item = (
      await call(
        "POST",
        "/v1/me/tickets",
        who,
        { subject, body: "Private content" },
        key(),
      )
    ).json();
    if (company)
      assert.equal(
        (
          await call(
            "PATCH",
            "/v1/agent/tickets/" + item.id,
            staff,
            { company_id: company },
            { ...key(), "if-match": '"1"' },
          )
        ).statusCode,
        200,
      );
    return item.id;
  }
  const root = await create(customer, "Root", a);
  const different = await create(customer, "Prior employer", b);
  for (let i = 0; i < 6; i++) await create(peer, "Colleague " + i, a);
  await create(peer, "Unrelated", b);
  await create(await login("requester", "south"), "Other tenant");
  const path = "/v1/agent/tickets/" + root + "/history?scope=";
  const read = async (scope: string) =>
    (await call("GET", path + scope, staff)).json();
  const first = await read("company");
  assert.equal(first.total, 6);
  assert.equal(first.items.length, 5);
  assert.equal(first.items[0].subject, "Colleague 5");
  assert.equal(first.items[0].status, "open");
  assert.doesNotMatch(
    JSON.stringify(first),
    /Private content|Unrelated|Prior employer|Other tenant/,
  );
  await create(peer, "New arrival", a);
  const next = await read("company&cursor=" + first.next);
  assert.equal(next.total, 6);
  assert.equal(next.items.length, 1);
  assert.equal(next.items[0].subject, "Colleague 0");
  assert.equal(next.next, null);
  assert.deepEqual(await read("company&cursor=" + first.next), next);
  assert.equal((await read("company")).total, 7);
  const person = await read("customer");
  assert.equal(person.total, 1);
  assert.equal(person.items[0].id, different);
  assert.equal((await call("GET", path + "company", customer)).statusCode, 403);
  assert.equal((await call("GET", path + "company", foreign)).statusCode, 404);
  assert.equal(
    (await call("GET", path + "customer&cursor=bad", staff)).statusCode,
    400,
  );
  assert.equal(
    (await call("GET", "/v1/me/tickets/" + root, peer)).statusCode,
    404,
  );
  assert.doesNotMatch(
    (await call("GET", "/v1/me/tickets/" + root, customer)).body,
    /company|Colleague|employer/,
  );
  const mail = await emailTicket(db, "requester@north.example");
  const contact = (await call("GET", "/v1/agent/tickets/" + mail, staff)).json()
    .contact;
  const url = "/v1/admin/contacts/" + contact.id + "/link";
  const member = (await call("GET", "/v1/me", customer)).json().id;
  for (const action of ["link", "unlink"]) {
    const { snapshot } = (await call("GET", url, admin)).json();
    assert.equal(
      (
        await call(
          "POST",
          url,
          admin,
          { action, member, snapshot, confirmed: true },
          key(),
        )
      ).statusCode,
      200,
    );
    assert.equal((await read("customer")).total, action === "link" ? 2 : 1);
    assert.equal(
      (await call("GET", "/v1/me/tickets/" + mail, customer)).statusCode,
      404,
    );
  }
});
