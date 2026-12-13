# Development log

Keep newest entries first. Update at each meaningful merge, decision, incident and release. GitHub owns story status. This log records why the direction changed and how to resume.

## Current handover

- **Stage** · Discovery and local reference workflow complete. No production story closed.
- **Next** · [F01 — bootstrap service and Postgres](https://github.com/decagondev/freshdesk-lite/issues/11), then [F02 — verified roles](https://github.com/decagondev/freshdesk-lite/issues/12).
- **First exit** · Prove two-workspace isolation and restore in W0 before the W1 portal pilot.
- **Open decisions** · Pilot owner, hosting region, identity provider, retention and restore targets, test domain control and spend limits. Confirm before live data or external sends.

## 2026-12-13 · Baseline

- Studied Freshdesk, Omni, relevant email standards and provider interfaces. Chose a portal-first modular service and an optional one-mailbox trial. Deferred SLA logic and unrequested channels.
- Created a private repository and [delivery project](https://github.com/users/decagondev/projects/15). Published 10 epics and 38 child stories with six milestones and 47 native dependency links. Project fields reflect planned work.
- Added a loopback lab for requester and agent journeys, an API smoke check, regression suite, two Chromium journeys and synthetic routing and draft fixtures. The lab is deliberately separate from production acceptance.
- Local evidence on Windows with Node 24 includes seven Node tests, 17 routing cases, 13 draft cases and two browser journeys passing. [CI history](https://github.com/decagondev/freshdesk-lite/actions/workflows/quality.yml) records clean-run results by commit.
- [Known gaps and containment](BUGS_AND_MITIGATIONS.md) include selectable roles, volatile storage, simplified matching and manual refresh.

## Entry template

### YYYY-MM-DD · Wave and story · Short outcome

- **Change** · Behaviour delivered and issue or PR link
- **Decision** · Evidence, trade-off and any superseded assumption
- **Verification** · Build, environment, commands, counts and evidence link
- **Defects** · IDs, mitigation and residual risk
- **Next** · Next ready issue, owner, blockers and decision date
