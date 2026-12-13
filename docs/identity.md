# Sign-in for local staging

Start with `npm run stage` and `npm run serve`. Local mail is simulated in the ignored .local/mail directory. Nothing goes to a real inbox. Keep the staging machine private. Live deployment would require a verified external transport, HTTPS with secure cookies, delivery monitoring and retention controls.

- Choose north or south and one of agent, requester or admin. For example the agent at North Studio uses `agent@north.example`.
- POST JSON `{"workspace":"north","email":"agent@north.example"}` to /v1/login. An unknown combination receives the same acknowledgement and no message.
- Use `npm run inbox -- north agent@north.example` at the local console to read the latest synthetic message. The mailbox can show a consumed or expired code until another is delivered.
- POST the same details plus the message's `code` to /v1/verify within ten minutes. Keep the HTTP-only, SameSite Strict session cookie in the client. GET /v1/me returns the current identity, role and workspace. POST an empty JSON object to /v1/logout to end the session. Sessions last at most eight hours.
- An admin can GET /v1/admin/members, POST name, email and role (agent or requester) to that collection, or DELETE /v1/admin/members/{id} with an empty JSON object. Re-inviting the same address and role restores the original membership. Previous sessions and unused invitations stay invalid.

The server derives workspace access from freshly checked membership on each protected request. Database rows store digests for sign-in codes and sessions. The test suite supplies an in-memory delivery port for independent workspaces.

## Trace a change

Each HTTP response carries a server-generated X-Correlation-Id. The staged service writes one JSON record with this ID, the route pattern, method, response status and duration in milliseconds. Raw URLs, names, addresses, headers and message bodies are excluded.

Administrators can request GET /v1/admin/audit for the latest 50 events in their workspace and use the returned next value as the before parameter. The event stores a workspace, actor, target, timestamp and correlation ID. A login challenge request has a system actor because the caller has yet to prove identity. Successful verification, logout, invitations and removals record the acting member. Events and their database writes commit together. The local mailbox receives notifications after commit.
## Submit a ticket

A requester posts `{"subject":"Invoice needed","body":"For November."}` to /v1/me/tickets with an Idempotency-Key. Reuse the key only for a retry of that action. A changed payload with the same key receives 409. An accepted submission returns its opaque ID, workspace-local number, version and open status. Staff cannot submit on another person's behalf through this route.
## Manage ownership and status

Agents and admins can PATCH /v1/agent/tickets/{id} with an Idempotency-Key, a quoted numeric If-Match such as `"1"`, and one or more of assignee_id, priority or status. Assign to the acting staff ID to claim, to another active colleague to transfer or to null to release. Omit unchanged status. A stale edit returns 412 and the current version. Reload and seek confirmation before retrying with a new key.
## Read and continue a conversation

GET /v1/me/tickets/{id} returns only the requester's own public history. GET /v1/agent/tickets/{id} also includes staff notes and editing metadata. Append /replies to either path to post a body with a fresh Idempotency-Key. Staff also send If-Match. Internal notes use a separate /notes endpoint on the agent path and accept no recipient fields. Requester replies to closed tickets return a linked new ID.
## Inbox lookup

Sign in as an agent or admin and enter a reference such as #12 or 12 to look up an exact ticket number. Other text matches part of the subject, ignoring case. Special characters are literal. Select a queue, priority and status to narrow the results. Back returns to the same search. Keep identifying information out of searches because the browser stores the query in its history.
