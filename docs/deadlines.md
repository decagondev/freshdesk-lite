# Optional service deadlines

## Business calendar

Open **Workflows → Business calendar** as an administrator. Each workspace starts with revision zero and no active calendar. The editor suggests weekday hours in London. Nothing is saved until you preview the week and publish it. Select the enable checkbox to make the calendar available to deadline policies. Scheduled reminders and automatic closure continue to use elapsed hours.

- Choose a named time zone. Set local start and end times for each weekly shift. Add another row for a split shift. Touching shifts are allowed. Overlap is rejected even across Sunday and Monday.
- An earlier end continues into the next day. The editor represents midnight to midnight as a full day. API clients use 00:00 to 24:00 for this. Equal start and end values in API requests are rejected.
- A holiday closes the entire local date and prevents any shift starting that day from carrying into tomorrow. Holiday dates do not repeat automatically. Use up to 70 weekly shifts and 366 unique dates between 2000 and 2099.
- Preview from a chosen date. The seven local dates show actual working minutes and the corresponding UTC ranges. A missing hour counts zero and both occurrences of a repeated hour count. For example, the London shift from midnight to 04:00 lasts three hours on 29 March 2026 and five hours on 25 October 2026.
- Publish creates a new revision and records the actor. Editing a preview requires another preview in the editor. If a colleague publishes first, reload and compare the definitions. To disable, clear the checkbox, preview and publish. To roll back hours, publish the earlier definition as a new revision. Retain old revisions for audit.

### API and evidence

`GET /v1/admin/calendar` returns the current revision, enable flag and definition. Use `?revision=1` for an earlier revision. `POST /v1/admin/calendar/preview` takes a definition and a local `from` date. This preview never publishes or schedules work. Publish with `POST /v1/admin/calendar` and an idempotency key. The revision in this example is the current revision before saving. Monday is day 1 and Sunday is day 7.

```json
{
  "revision": 0,
  "enabled": true,
  "definition": {
    "zone": "Europe/London",
    "shifts": [{ "day": 1, "start": "09:00", "end": "17:00" }],
    "holidays": ["2026-12-28"]
  }
}
```

[Golden examples](../evals/calendar.json) cover gaps, repeated hours, fractional offsets, holidays and the week boundary. [Service checks](../tests/service/calendar.test.ts) verify approval rights, overlap, isolation and replay. [Mobile journey](../tests/journeys/calendar.test.ts) checks preview invalidation and disabling. Time zone rules come from the Node runtime. Rerun the golden cases after a runtime update.
