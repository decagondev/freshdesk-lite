# Development journal

The standalone site is a private, readable export of the Freshdesk Lite repository. Keep its contents on a trusted local machine. It does not require a server, CDN, sign-in, live API connection or browser-side GitHub credentials.

## Continuous local updates

Use [the live local journal](http://127.0.0.1:4191/) while the build is underway. Start it with `npm.cmd run journal` if it is stopped. The Live badge distinguishes this preview from the portable copy.

While the tab is visible it checks every ten seconds. Tracked plan, handover, register and fixture changes trigger a fresh export. GitHub issue and project status changes are checked at least once per minute during normal operation. The Windows GH session stays on the server. The tab retains its route, search, expanded items and scroll position. A failed export shows Retrying and keeps the previous working content. A hidden tab checks again when it becomes visible. The gallery waits until the enlarged view closes.

The portable copy stays independent of the preview server. A successful local ticket closeout runs the issue export again. Main builds also produce a new downloadable snapshot. An already-open file or a downloaded archive is static.

## Refresh and read

1. From a checkout with Node 24 and Windows GH signed into decagondev run `npm.cmd run site`. The exporter uses GitHub issue states and the tracked story records. It emits only selected project data into site/content.js. No contact, ticket or mail database is read.
2. Open [site/index.html](../site/index.html). The date and source in the footer describe the snapshot. Refresh it after delivery changes. A copy of the entire site folder works offline. Evidence links require network access and appropriate repository permissions.
3. Without GH use `npm.cmd run site:offline` in a full clone. This derives completed work from first-parent numbered branch merges and the retrospective baseline. A shallow clone or alternative merge convention can undercount. Prefer the issue export for handovers. The browser tests exercise the offline version.

Product totals cover W0–W5 excluding workflow bookkeeping F06. B0 covers the original ten baseline items. D0 covers the journal itself. A stage can be complete locally while still requiring a live pilot.

## Reference decisions

- [Bugzooky](https://bugzooky-modernization.vortixwave.com/) informed the reading sections and reuse of source documents.
- [Burrow](https://burrow.vortixwave.com/progress.html) informed the calculation of progress from tracked work.
- [Keel](https://keel-lang.vortixwave.com/devlog.html) informed the link between a change, its reason and verification.
- [Deca Edit](https://deca-edit.vortixwave.com/devlog/index.html) informed chronological navigation and links to concrete delivery records.
- [c3code](https://c3code.vortixwave.com/devlog.html) informed short, plain-language updates and explicit next steps.

The visual design, illustration and subject are specific to Freshdesk Lite.
## Local preview and gallery

Run `npm.cmd run journal` and open [the loopback preview](http://127.0.0.1:4191). No content is published. The static files work equally well from disk. Use the hash links to bookmark a wave, a story, a dated entry or a defect.

To refresh the four prototype screenshots install Chromium via Playwright and run `npm.cmd run gallery`. This starts a separate temporary server on a random loopback port, enters synthetic data in a new browser context and checks that the staff note does not appear in the public timeline. It never touches the active lab session or staged database. Review the images in site/screens before committing any updates.

CI captures fresh images and tests the seven screens. Successful main builds attach a private development journal archive for seven days. Extract the entire archive and open index.html. The snapshot is derived from the checked-out history. Use the local issue export for subsequent status updates.
