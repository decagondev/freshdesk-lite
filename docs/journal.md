# Development journal

The [public build journal](https://freshdesk-lite.tomtarpeydev.workers.dev/) is a static snapshot published to Cloudflare Workers. The local preview tracks each ticket. The published site changes at product wave boundaries. The repository, issues, pull requests and Actions logs are public. The delivery board remains private. A live export needs project access. Use synthetic fixtures for screenshots, tests and logs.

## Publish a wave from Windows

Use the usual Windows GH and Wrangler sign-ins on this checkout. The pinned Wrangler dependency is installed by npm ci. This workflow uses an existing Worker named freshdesk-lite. It does not create a Pages project, configure DNS or publish the helpdesk application.

1. Follow the [ticket-first workflow](../AGENTS.md). After merging, pull main and verify the last issue is Done. Run `npm.cmd run ticket -- --done N`, substituting the issue number. This command regenerates the GitHub export on every closeout. Only the last verified story of a W0–W8 product wave can trigger publication. A separate open Z0 verification gate stays visible. Check the current handover, plan, defects, quality tables and gallery for publication suitability during review. Keep personal information, secret material, local paths, actual support conversations and confidential details out of these sources.
2. The publisher checks the current GitHub handover, clean main tip, merge, board audit and active Worker. It copies the ten named files into a fresh directory under .local. The export rejects obvious contact or credential patterns as a backstop. GitHub issue bodies, runtime configuration and the database are excluded. The ten files are HTML, two scripts, one stylesheet, two SVGs and four synthetic screenshots.
3. Wrangler uploads a version, checks the active version again, then promotes the new assets to 100% of the existing Worker's traffic. Route settings stay in the dashboard. All ten remote files must match the staged bytes. A mismatch triggers a return to the prior version if this deployment is still active. The local .local/journal-Wn.json report records the IDs, bundle fingerprint and result. GitHub Actions runs offline tests without Cloudflare credentials.
4. Retry the same closeout after resolving an interruption. The same wave and commit label skips a second promotion. Inspect unexpected deployments or a split before proceeding. For a manual rollback use `npx.cmd --no-install wrangler versions deploy "VERSION_ID@100%" --name freshdesk-lite` with the previous ID from the report, check the deployment status and reopen the site. Check for an interrupted publisher before removing a stale .local/journal-publish.lock.

The first test deployment on 14 December 2026 used version `03d8bb57-dec3-4e07-86e6-66cc452d084f`. Its predecessor was `358b9b83-c03c-4aa0-8e3d-50a1856d1087`. All ten files matched and all seven pages rendered at 380 pixels. See [Cloudflare’s version deployment guide](https://developers.cloudflare.com/workers/versions-and-deployments/).

## Continuous local updates

Use [the live local journal](http://127.0.0.1:4191/) while the build is underway. Start it with `npm.cmd run journal` if it is stopped. The Live badge distinguishes this preview from the portable copy.

While the tab is visible it checks every ten seconds. Tracked plan, handover, register and fixture changes trigger a fresh export. GitHub issue and project status changes are checked at least once per minute during normal operation. The Windows GH session stays on the server. The tab retains its route, search, expanded items and scroll position. A failed export shows Retrying and keeps the previous working content. A hidden tab checks again when it becomes visible. The gallery waits until the enlarged view closes.

The portable copy stays independent of the preview server. A successful local ticket closeout runs the issue export again. Main builds also produce a new downloadable snapshot. An already-open file or a downloaded archive is static.

## Refresh and read

1. From a checkout with Node 24 and Windows GH signed into decagondev run `npm.cmd run site`. The exporter uses GitHub issue states and the tracked story records. It emits only selected project data into site/content.js. No contact, ticket or mail database is read.
2. Open [site/index.html](../site/index.html). The date and source in the footer describe the snapshot. Refresh it after delivery changes. A copy of the entire site folder works offline. Evidence links require network access and appropriate repository permissions.
3. Without GH use `npm.cmd run site:offline` in a full clone. This derives completed work from first-parent numbered branch merges and the retrospective baseline. A shallow clone or alternative merge convention can undercount. Prefer the issue export for handovers. The browser tests exercise the offline version.

MVP totals cover W0–W5 excluding workflow bookkeeping F06. W6–W8 have a separate post-MVP total and use the same release checks. B0 covers the original ten baseline items. D0 covers the journal itself. A stage can be complete locally while still requiring a live pilot.

## Reference decisions

- [Bugzooky](https://bugzooky-modernization.vortixwave.com/) informed the reading sections and reuse of source documents.
- [Burrow](https://burrow.vortixwave.com/progress.html) informed the calculation of progress from tracked work.
- [Keel](https://keel-lang.vortixwave.com/devlog.html) informed the link between a change, its reason and verification.
- [Deca Edit](https://deca-edit.vortixwave.com/devlog/index.html) informed chronological navigation and links to concrete delivery records.
- [c3code](https://c3code.vortixwave.com/devlog.html) informed short, plain-language updates and explicit next steps.

The visual design, illustration and subject are specific to Freshdesk Lite.
## Local preview and gallery

Run `npm.cmd run journal` and open [the loopback preview](http://127.0.0.1:4191). Starting the preview does not publish it. The static files work equally well from disk. Use the hash links to bookmark a wave, a story, a dated entry or a defect.

To refresh the four prototype screenshots install Chromium via Playwright and run `npm.cmd run gallery`. This starts a separate temporary server on a random loopback port, enters synthetic data in a new browser context and checks that the staff note does not appear in the public timeline. It never touches the active lab session or staged database. Review the images in site/screens before committing any updates.

CI captures fresh images and tests the seven screens. Successful main builds attach a development journal archive for seven days. Treat the archive as public even though its historical artifact name includes the word private. Extract the entire archive and open index.html. The snapshot is derived from the checked-out history. Use the local issue export for subsequent status updates.
