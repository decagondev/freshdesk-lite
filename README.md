# Freshdesk Lite

A small helpdesk planned around one shared inbox. This private repository contains research, a delivery plan and an executable workflow lab. It is an independent project with no Freshworks affiliation.

**Start with the [research and recommendations](docs/research.md)** · [Delivery board](https://github.com/users/decagondev/projects/15/views/2) · [Epics](https://github.com/users/decagondev/projects/15/views/3) · [First production story](https://github.com/decagondev/freshdesk-lite/issues/11)

## What to build first

Ship a verified customer portal and an agent inbox with assignment, public replies, private notes and resolution. Add one support mailbox after proving visibility and recovery. Follow with published guidance, reusable replies and optional agent-reviewed drafts. Gate rules, external connectors, web chat, messaging and voice on demand. SLA tracking and escalation timers are out of scope.

| Need | Read |
| --- | --- |
| Freshdesk behaviour, sources and product trade-offs | [Research](docs/research.md) |
| Six waves, vertical slices and definition of done | [Roadmap](docs/roadmap.md) |
| 10 epics, 38 production stories, baseline work and delivery process | [Backlog](docs/backlog.md) |
| Module boundaries, permissions, state transitions and data contracts | [Architecture](docs/architecture.md) |
| Threading decisions, deliverability and mailbox recovery | [Email pilot](docs/email.md) |
| Test commands, golden sets, model evaluation and release gates | [Quality](docs/quality.md) |
| Issue, branch, verification and PR workflow | [Ticket-first instructions](AGENTS.md) |
| Latest changes and next step | [Living devlog](DEVLOG.md) |
| Defects, known limitations and prevention | [Bugs and mitigations](BUGS_AND_MITIGATIONS.md) |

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
npx.cmd playwright install chromium
npm.cmd run check
```

The suite checks backlog consistency, HTTP smoke, regression, two offline evaluation sets and browser journeys. See [test scope and production gates](docs/quality.md).
