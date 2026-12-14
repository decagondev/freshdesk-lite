# Local integration API

All examples use synthetic data on loopback. External provider activation remains separate.

## Service identities

In **Connectors → Service identities**, issue a named client and choose a specific team or explicitly select the whole workspace. Grant only the required permissions. Set a lifetime from 1 to 90 days. Read, note and reply are independent. A reply permission alone cannot send a message. To change scope, issue a replacement and revoke the original.

Copy the new value directly to the intended local test client and dismiss the display. Avoid pasting it in tickets, logs, screenshots or source files. The value is shown once on issue or rotation. If the response was lost, reload the list and rotate. A replay returns the existing management receipt without the value. Rotation invalidates the previous value immediately. Revocation removes the stored digest and is permanent. A retired group disables access. Usage shows the count and time of successful requests.

The administrator interface uses `GET /v1/admin/clients` and idempotent `POST /v1/admin/clients`. Management needs a live administrator session. The service uses a Bearer authorization header on `/v1/service/{workspace}/`. Access checks require the current workspace, unexpired credential, active group and requested permission. Use `GET access/read`, `GET access/note` or `GET access/reply` to confirm a grant without reading or writing ticket data. Successful checks record usage. Credentials cannot substitute for staff sign-in.

A generated value uses 32 random bytes. Only its SHA-256 digest is persisted. Lists omit the digest. Command receipts contain the identity and revision. Audit entries use the administrator and client IDs, and diagnostics use route templates. The [service checks](../tests/service/clients.test.ts) cover concurrent issuance, replay, retirement and isolation. The [browser journey](../tests/journeys/clients.test.ts) exercises the one-time display without capturing it in a gallery.

For rollback revoke the client, confirm that its access check is refused and preserve audit records. Disable service routes and stop local callers before removing integration code. Never restore old credentials as a way to re-enable a client.
