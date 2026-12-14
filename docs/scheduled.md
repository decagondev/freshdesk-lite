# Scheduled actions

In **Workflows**, choose **Test the worker** and enter a ticket number from the current workspace. The check becomes due after a minute. It records acceptance without modifying the ticket or sending a notification. Run `npm.cmd run scheduled -- north` for a single pass of up to 25 jobs. Use `south` for the other workspace. This local worker runs on demand. Refresh actions to see the latest 20 by due date and totals for waiting, leased and failed work.

**Pause scheduled actions** prevents new leases and is checked again under lock before the effect. A pause after a job is claimed returns that job to waiting without charging an attempt. Once an action commits, pausing cannot unwind it. Pausing one workspace has no effect on the other.

## Failure and replay

Each workspace has distinct operation keys. Identical scheduling retries reuse the job, including its original due time. A different request with the same key fails. Workers take a fresh lease for sixty seconds. Only the current lease may apply or acknowledge an effect. A changed ticket version cancels unaccepted work.

Effect handlers use the worker's transaction. They may update application state or enqueue a durable delivery, never send over the network directly. The operation receipt commits with that change. On recovery the worker checks for the receipt before ticket version or attempt count. This allows acknowledgement after a crash without repeating the effect. An expired lease without acceptance can retry up to three total attempts. Another pass marks exhausted work failed.

For rollback pause the workspace and stop the worker. Retain migration 050, leases, receipts and audit records. Diagnose failed work using the operation and ticket version. Never delete receipts to force replay. Rehearse on a harmless check before resuming. See [the controlled-clock race](../tests/service/delayed-actions.test.ts) and [the administrator journey](../tests/journeys/schedule.test.ts).
