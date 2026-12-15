# Feedback and reporting

## Invite a requester to rate a resolution

Surveys start off. As an administrator, open **Workflows → Resolution surveys**. Select **Offer resolution surveys**, choose 1–30 days and save. The default is seven days. An invitation lasts that many 24-hour periods. Changing the duration affects future invitations only.

- Each new transition to Resolved creates at most one invitation for an active requester with a portal account. Channel-only identities do not get invitations. Enabling surveys does not backfill past resolutions.
- Sign in as the requester and open the resolved conversation from **My requests**. Choose a rating from 1 (very dissatisfied) to 5 (very satisfied). A comment of up to 1,000 characters is optional. Submit once or skip the form. Reply separately to ask for more help.
- A closed request can still be rated before expiry. Reopening retires the invitation and invalidates any submitted result for that resolution. A later resolution starts afresh. Past rows stay available as evidence.
- Clear **Offer resolution surveys** and save to stop invitations. This retires unanswered invitations, including when the feature is later re-enabled. Existing answers stay recorded. To resume, turn the switch back on.

### Access and evidence

There is no public survey link or outbound message. The authenticated requester reads `GET /v1/me/tickets/:id/survey`, which returns a pending invitation ID and expiry or a null invitation. Submit `score` and optionally `comment` to `POST /v1/me/surveys/:id` with an idempotency key. A repeat of the same answer returns the same acknowledgement. A different answer conflicts. An expired or retired invitation cannot receive a new answer. Sign-in, ownership and workspace checks apply. Comments are excluded from the conversation, audit events and acknowledgement.

The [service tests](../tests/service/surveys.test.ts) exercise expiry, simultaneous submissions, reopening, permission checks and disabling. The [mobile journey](../tests/journeys/surveys.test.ts) covers opt-in and rating a request.
