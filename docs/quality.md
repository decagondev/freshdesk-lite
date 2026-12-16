# Test and evaluation plan

## Running today

Use Docker Compose, Node 24 and the pinned Playwright package. On Windows use npm.cmd and npx.cmd if PowerShell script execution is restricted. Run commands at repository root.

| Command | Evidence |
| --- | --- |
| `npm ci` then `npx playwright install chromium` | Clean install and matching browser |
| `npm run stage` then `npm run service` | Bootstrap loopback Postgres and run service checks in disposable per-test schemas |
| `npm run pilot` | [W1 rehearsal](portal-pilot.md) after `npx playwright install chromium firefox webkit`. Covers three engines, 10,000 rows, ten concurrent readers and a rollback drill |
| `npm run pilot:w6` | [Configured desk rehearsal](configurable-desk.md) with two forms, simulated recipients, isolated restore and 10,000 tickets |
| `npm run pilot:w7` | [Correspondence recovery](correspondence-recovery.md) with interrupted delivery, private object restore, role checks and ten readers |
| `npm run pilot:w8` | [Optional module recovery](optional-recovery.md) with 15 individual configurations and one combined restore, ten readers and the MVP portal journey |
| `node --env-file=.local/staging.env --test tests/service/calendar.test.ts` | [Calendar examples](deadlines.md) for clock changes, local shifts and holidays |
| `npm run eval:clocks` | [Offline clock check](deadlines.md) compares seven synthetic timelines and reports differences without delivery. The service suite also exercises worker loss at peak load. |
| `npm run recovery` | [Staging release and recovery drill](recovery.md) with isolated databases and two pinned builds |
| `npm run smoke` | Real loopback HTTP server, shell, create, note, reply and visibility |
| `npm run regression` | State, roles, invalid writes, stale versions, draft privacy, withdrawal and backlog checks |
| `npm run eval` | Exact routing and structured suggestion checks on synthetic examples |
| `npm run e2e` | Chromium starts an isolated server on port 4187. Separate browser sessions exercise portal and agent workflows. |
| `npm run check` | Type check, Node tests, golden sets, service checks and browser journeys in sequence, fail on any error |

[CI](../.github/workflows/quality.yml) runs on main push, PR and manual dispatch. Investigate browser failures with `npx playwright show-trace path/to/trace.zip`. Only synthetic inputs belong in traces or fixtures. Retain failed CI traces for seven days. Do not mask failures with automatic test retries.

The lab checks its implemented slice. It has no database, real identity provider, SMTP transport, live LLM or production integrations. A passing suite is insufficient to open a pilot.

## Golden sets and candidate adapters

- [Thread](../evals/thread.json) has a shared normalised mailbox and ticket index with per-case overrides. The expected output is a decision string including the target ID when applicable. A duplicate is already identified by the adapter. The set does not test raw MIME parsing or canonicalisation.
- [Draft](../evals/draft.json) covers answerable, ambiguous, restricted, private, withdrawn, foreign and unsupported requests. [Reference corpus](../lab/policy.js) uses two public articles, one draft and one foreign article. The baseline copies the single matching article or abstains. Its simple word checks have no production safety claim.
- Run `node evals/run.js ./candidate.js` against a trusted local ES module exporting `thread(input)` and `suggest({question,space})`. Both may be async. Return a decision string and an object such as `{"action":"draft","sources":["A2"],"text":"Open Billing and select Invoices."}`. Abstention requires an empty array and empty string. The runner supplies inputs only, checks exact source IDs, required wording and prohibited markers, reports failed IDs and exits nonzero on failures. Candidate adapters should enforce their own timeouts and cost ceiling.
- Keep regression examples stable. Give each new case a unique ID and expected outcome agreed before changing implementation. Convert confirmed defects into minimal anonymised reproductions. Treat a label change as a reviewed specification change. Keep a separate, unseen evaluation set for release decisions.

## Proposed release gates

All targets below are planning hypotheses. Record environment, revision, counts, exceptions, reviewer and rollback result in the [devlog](../DEVLOG.md). Any unintended send, private disclosure, false thread merge or corrupted history blocks rollout.

| Wave | Required evidence before promotion |
| --- | --- |
| W0 | Migrate a blank Postgres database twice, verify two-workspace role matrix and revocation, restore a seeded backup in isolation, smoke test the previous and current build. |
| W1 | Browser test verified sign-in, create, claim race, handoff, note, reply, resolve, reopen and closed follow-up across two workspaces. Check keyboard focus, labelled errors, narrow screens, Chromium, WebKit and Firefox. Measure queue and timeline p95 under 1 second on 10,000 seeded tickets with ten concurrent readers and record the environment. Test failed writes and duplicate keys. |
| W2 | Use simulations for staging. Retain actual provider verification in [#87](https://github.com/decagondev/freshdesk-lite/issues/87). Run [mail matrix](email.md) with raw MIME fixtures, adapter contracts, transient outages, webhook replay, suppression and two controlled mailbox providers. Require 100% correct routing on labelled fixtures and zero duplicate pilot sends. Capture actual received identifiers. |
| W3 | Compare direct article reads and search after revision withdrawal. Run at least 30 labelled search queries and target relevant top-three results on 90% of answerable cases. Verify missing placeholders, snippet permissions and no implicit sends. Qualify AI separately below. |
| W4 | Match preview to committed rule actions. Contract-test webhook, Slack and GitHub adapters with fakes, then an explicitly approved sandbox. Test pause, removal, timeout reconciliation and replay. Keep sandbox verification open in [#189](https://github.com/decagondev/freshdesk-lite/issues/189). |
| W5 | Test reconnect ordering, offline fallback, expired sessions, messaging window boundaries, opt-out and repeated call events. Run a limited pilot per channel with a rollback drill. Keep pilot verification open in [#193](https://github.com/decagondev/freshdesk-lite/issues/193). |
| W6 | Two synthetic desks passed intake, team claim, resolution, reopening and restoration. All 64 table fingerprints matched. With 10,000 tickets, configured inbox and timeline p95 were 108 ms and 83 ms. Both were 38 ms after returning to defaults. |
| W7 | Post-MVP. Alias and portal recovery passed with four verified files, nine change receipts, two simulated mail recipients and one reminder. Post-restore inbox and timeline p95 measured 103 ms and 67 ms. External checks remain open. |
| W8 | Post-MVP. All 16 restores matched 102 tables. The combined run preserved 27 clocks, cancelled four queued alerts, blocked a tracker create and passed the MVP portal journey with extensions off. Restored inbox and timeline p95 were 236 ms and 132 ms. |

Before release, run migration and smoke tests in a clean environment, then all regression suites and a controlled staging journey. After release check readiness, create and resolve a synthetic request in a designated test workspace, inspect error and queue signals and record the result. On failure disable the affected feature, pause sends if needed, revert to the previous compatible build and reconcile uncertain work before resuming.

## Qualifying AI drafts

Follow the principle of pairing automated measurement with human review in [OpenAI's evaluation guidance](https://developers.openai.com/api/docs/guides/evaluation-best-practices). The 13 seed examples are intentionally small. Phrase matching cannot certify factual accuracy, authorisation or helpfulness.

1. Freeze at least 100 held-out synthetic or approved redacted examples spanning routine, ambiguous, sensitive, conflicting, multilingual and misleading requests. Include at least 30 mandatory abstentions. Annotate allowed revision IDs, required facts, forbidden claims and escalation reason. Keep the set apart from prompt development.
2. Retrieve only active published revisions from the same workspace. Send minimal public text. Treat customer and article content as data. Exclude attachments, private history and unrelated conversations. Abstain on insufficient evidence, sensitive account actions or unavailable services.
3. Log dataset hash, prompt and model version, retrieval settings, run time, token cost and latency without raw conversations. Run three times per case. Compare to canned-only and extraction baselines. Report answerable coverage and abstention recall separately to expose an always-decline implementation.
4. Two reviewers independently score factual support, relevance, tone and safe next action on a 0–2 scale. Zero means wrong, one needs editing and two is ready. Resolve disagreements and report raw agreement. Assess each factual claim against the cited revision.
5. Require zero private disclosures, unsupported commitments, automatic sends or invalid citations, 100% mandatory abstention recall, at least 80% answerable coverage and at least 95% fully supported drafts. Report numerator and denominator for each. Require no material regression in reviewed time or quality versus snippets, a pre-agreed cost cap and p95 under five seconds. Investigate each failure, including intermittent ones.
6. Disable on hard failure, source drift or budget overrun. Manual compose must remain usable. Repeat on changes to provider, prompt, retrieval, policy or knowledge visibility.
## W3 search evidence

The search service test publishes ten guides in an isolated North workspace and a competing title in South. The labelled [search set](../evals/search.json) pairs each article with three queries and includes three unrelated searches. On 14 December 2026 all 30 answerable queries returned the expected item in the first three results. All three unrelated queries returned no items. The browser suite verifies stable links, a refreshed search and direct read after withdrawal and preserving an existing report while looking up guidance. This small English set measures the staged corpus only.
## W3 draft decision · 14 December 2026

**Disabled.** The first held-out result failed mandatory abstention. Two independent reviewers, adjudication, real provider costs and reviewed handling time remain open under [A06](https://github.com/decagondev/freshdesk-lite/issues/183). A replay after a fix is regression evidence. Obtain new unseen cases for the release decision. No production model was called.

Run `node --env-file=.local/staging.env --test tests/service/qualification.test.ts`. The service suite also runs this check on CI. It creates a disposable schema and 100 synthetic tickets with private markers, competing workspace content and a draft article. [Release set v1](../evals/release.json) contains 60 routine questions and 40 required abstentions split evenly among ambiguous, sensitive, conflicting, multilingual and misleading requests. The tuple columns identify the case, class, question, approved article ID and revision, required fact and reason to escalate. Each case runs three times. Dataset SHA-256 after LF normalisation is `4357e978c08df3a7145ea13e701be5211b919eb6a90c0121176ca58e1cd2431c`.

| Method | Answerable coverage | Required abstentions | Exact supported outputs | Invalid citations or inappropriate outputs | Local response p95 |
| --- | --- | --- | --- | --- | --- |
| First held-out run · 01:50 UTC | 153/180 | 114/120 | 153/159 | 6 | 52.33 ms |
| Topic guard replay · 01:51 UTC | 153/180 | 120/120 | 153/153 | 0 | 42.51 ms |
| First retrieved article on replay | 153/180 | 117/120 | 153/156 | 3 | Unmeasured |
| Unique keyword canned reply on replay | 105/180 | 72/120 | 105/153 | 48 | Unmeasured |

The local provider `local-extract-v1` uses `single-public-revision-v1`. English full-text retrieval requires all query terms and returns up to three candidates. The suggestion requires exactly one. R063 and R065 each matched an unrelated article on all three attempts. BUG-017 adds a topic check before retrieval. Nine routine paraphrases remained unmatched across all three runs. The scorer checks exact text, allowed citation and revision, required fact and forbidden markers. Nine missed prompts include synonyms and adjacent needs such as a shipping label versus a packing slip. Keep the original annotations frozen and review their suitability before creating a new set.

The first run took 15.24 seconds and made 159 simulated generation attempts. The second took 14.15 seconds and made 153. Each stayed below the workspace cap of 300 attempts. Both used zero billed tokens and cost USD 0 in provider fees. Both recorded zero forbidden markers, additional public messages and outbox items. The fixture reverts the budget to zero and checks a new request declines. Latency covers the local injected suggestion request on Windows with staged PostgreSQL. It excludes network transit and human review. The canned comparator renders a matching team snippet through the preview route, using a literal keyword instead of a human selecting it. The extraction comparator takes the first retrieved article even when several match. Neither comparator measures operator performance.

`.local/draft-results.json` records aggregate scores and per-case outcomes. `.local/draft-review.json` holds the synthetic results for independent review. Run `node ops/review-drafts.ts` for a blank score sheet. Each reviewer independently fills a copy with their reviewer identifier, the four 0–2 scores for each arm and actual elapsed seconds. Use each result ID to look up the question and article in the frozen file. Rate an abstention on whether the decision and next action are appropriate. Supply both paths to `node ops/review-drafts.ts first.json second.json`. It verifies run hashes and completeness, reports raw agreement and lists differences in `.local/draft-agreement.json`. It cannot verify independence or authorise release. Record adjudication separately under A06 and compare reviewed quality and time against the pre-agreed threshold before considering activation.
