# Freshdesk Lite

A small helpdesk built around one shared inbox. This public repository contains the local application, delivery plan, development journal and a separate workflow lab. It is an independent project with no Freshworks affiliation.

**Start with the [research and recommendations](docs/research.md)** · [Delivery board (private)](https://github.com/users/decagondev/projects/15/views/2) · [Epics (private)](https://github.com/users/decagondev/projects/15/views/3) · [First production story](https://github.com/decagondev/freshdesk-lite/issues/11)

## Product scope

Ship a verified customer portal and an agent inbox with assignment, public replies, private notes and resolution. Add one support mailbox after proving visibility and recovery. Follow with published guidance, reusable replies and optional agent-reviewed drafts. Gate rules, external connectors, web chat, messaging and voice on demand. SLA tracking and escalation timers are outside the MVP. The [post-MVP roadmap](docs/post-mvp.md) isolates optional service clocks in W8.

| Need | Read |
| --- | --- |
| Freshdesk behaviour, sources and product trade-offs | [Research](docs/research.md) |
| Six waves, vertical slices and definition of done | [Roadmap](docs/roadmap.md) |
| 38 MVP stories, [66 post-MVP stories](docs/post-mvp.md), baseline and process work | [Backlog](docs/backlog.md) |
| Module boundaries, permissions, state transitions and data contracts | [Architecture](docs/architecture.md) |
| Threading decisions, deliverability and mailbox recovery | [Email pilot](docs/email.md) |
| Private file staging, integrity checks and expiry | [Documents](docs/documents.md) |
| Worker controls, recovery and retries | [Scheduled actions](docs/scheduled.md) |
| Simulated client permissions and API | [Integration API](docs/integration.md) |
| Test commands, golden sets, model evaluation and release gates | [Quality](docs/quality.md) |
| Issue, branch, verification and PR workflow | [Ticket-first instructions](AGENTS.md) |
| Latest changes and next step | [Living devlog](DEVLOG.md) |
| Defects, known limitations and prevention | [Bugs and mitigations](BUGS_AND_MITIGATIONS.md) |

## Static development journal

The [public build journal](https://freshdesk-lite.tomtarpeydev.workers.dev/) updates at wave close through the Windows Wrangler session. The local preview checks for changes while you read. Downloaded copies are static. Run `npm.cmd run site` to refresh from GitHub with a CLI session that can read the private project. Open [site/index.html](site/index.html) directly or start `npm.cmd run journal` and visit [the local journal](http://127.0.0.1:4191). The site runs from disk with plain HTML, CSS and JavaScript. Only the reviewed journal files go to Cloudflare. The repository, issues, PRs and Actions logs are public. Keep support records, credentials and local configuration out of commits, issue reports and test output. See [how the journal works](docs/journal.md).

## Run the staged application

Use Node 24 and Docker Compose with Linux containers. From the checkout run

```powershell
npm.cmd ci
npm.cmd run stage
npm.cmd run serve
```

Open the [staged portal](http://127.0.0.1:4190/), enter `north` and `requester@north.example` and request a code. In another terminal run `npm.cmd run inbox -- north requester@north.example`. Enter the latest code and submit a support request. No mail leaves the machine. Use `npm.cmd run journeys` for the browser suite against disposable schemas.

For the team inbox use the same sign-in flow with `agent@north.example` or `admin@north.example`. Try the [widget demo](http://127.0.0.1:4190/support/demo) and **Calls**. See the [staging walkthroughs](docs/architecture.md#ordered-creation-rules) for optional routing, simulated connectors, messaging and voice. The external mail, draft review, connector and channel checks remain separate [release gates](docs/quality.md).

[Readiness](http://127.0.0.1:4190/ready) returns a build identifier and HTTP 200 only with the expected migrations. Set DESK_BUILD to the release identifier when deploying. The TypeScript service and its database are separate from the disposable lab.

The stage command starts PostgreSQL 17 on loopback port 55437, applies pending SQL in filename order and seeds synthetic North and South workspaces. Each has an administrator, an agent and a requester. Credentials generated on first run live in the ignored .local/staging.env file. Keep this file with the local volume and out of Git. Re-running the command preserves rows. Run npm.cmd run stage:stop to stop the local database without deleting it. Never point staging or fixture commands at a production service.


See the [staging recovery runbook](docs/recovery.md) for backup and rollback evidence.

See [local sign-in and member administration](docs/identity.md) for the simulated mailbox and API.

## Try the local lab

Use Node.js 24. From PowerShell in the repository root run

```powershell
npm.cmd ci
npm.cmd start
```

Open [the local desk](http://127.0.0.1:4173). As Maya submit “I need my invoice”. Switch to Alex, claim it, save a private note, insert a greeting and suggest an article answer. Edit and send, then resolve. Switch back to Maya and open the ticket to check the public history. Reply to reopen. Sam should see only Sam’s own requests.

The lab binds to loopback. Use synthetic data only. Roles are selectable, tickets reset on restart, refresh is manual and unsaved text can be lost on navigation. Suggestions copy approved sample text. No live AI, mail, customer login, database or external notifications are connected. Do not deploy the lab.

## Verify

```powershell
npm.cmd run stage
npx.cmd playwright install chromium
npm.cmd run check
```

The suite checks backlog consistency, HTTP smoke, regression, two offline evaluation sets and browser journeys. See [test scope and production gates](docs/quality.md).
## Public guidance on staging

A staff member can open Articles to save a draft. An admin approves the saved revision. Browse the [North help centre](http://127.0.0.1:4190/?help=north) without a login, or expand Search the help centre while entering a request. The other workspace has a separate [South help centre](http://127.0.0.1:4190/?help=south). Only published revisions are listed.
