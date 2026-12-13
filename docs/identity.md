# Sign-in for local staging

Start with `npm run stage` and `npm run serve`. Local mail is simulated in the ignored .local/mail directory. Nothing goes to a real inbox. Keep the staging machine private. Live deployment would require a verified external transport, HTTPS with secure cookies, delivery monitoring and retention controls.

- Choose north or south and one of agent, requester or admin. For example the agent at North Studio uses `agent@north.example`.
- POST JSON `{"workspace":"north","email":"agent@north.example"}` to /v1/login. An unknown combination receives the same acknowledgement and no message.
- Use `npm run inbox -- north agent@north.example` at the local console to read the latest synthetic message. The mailbox can show a consumed or expired code until another is delivered.
- POST the same details plus the message's `code` to /v1/verify within ten minutes. Keep the HTTP-only, SameSite Strict session cookie in the client. GET /v1/me returns the current identity, role and workspace. POST an empty JSON object to /v1/logout to end the session. Sessions last at most eight hours.
- An admin can GET /v1/admin/members, POST name, email and role (agent or requester) to that collection, or DELETE /v1/admin/members/{id} with an empty JSON object. Re-inviting the same address and role restores the original membership. Previous sessions and unused invitations stay invalid.

The server derives workspace access from freshly checked membership on each protected request. Database rows store digests for sign-in codes and sessions. The test suite supplies an in-memory delivery port for independent workspaces.
