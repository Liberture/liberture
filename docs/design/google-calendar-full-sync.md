# Google Calendar: full two-way sync proposal

**Status: proposed on `feature/google-calendar`.** This document is for design review. The [current implementation](google-calendar.md) reads the visible range while the calendar is open and sends edits directly to Google. `GOOGLE_CALENDAR_SYNC=on` enables that behavior. The worker, database tables, webhook and preferences below still need implementation. Existing connections must keep their current behavior until the owner opts in.

**Goal:** after the server accepts an edit, the user can close Liberture and see it propagate to Google. A change made in Google should reach Liberture even if no tracker tab is open. The two copies may briefly differ. Show the last successful sync, pending changes, conflicts and any action needed to resume.

## User choices and expected behavior

Keep one selected calendar per database-backed tracker owner, independent of their sign-in method. Offer a dedicated Liberture calendar or a writable existing calendar. Show the destination and explain its sharing settings before uploading anything. Busy-only connections keep using `freeBusy` and never start a background event sync.

| Action or preference | Proposed behavior |
|---|---|
| Enable background sync | Ask for explicit consent to store selected calendar data and process changes while signed out. Enable two-way updates for eligible events after confirmation. Keep a Liberture-only destination. |
| Create, move, rename or edit an appointment in either app | Show one linked event in both. Sync title, location and start/end. Keep dates with exclusive ends for all-day events, and instants plus source time zone for timed events. Preserve unrelated Google fields. |
| Sync existing Liberture events | Ask first. Preview the date range, eligible count, individual choices and destination. Skip linked items and never match by title and time alone. Copies previously saved through **Add to Google Calendar** have no reliable link. |
| Delete a linked event | Propagate deletion by default. Explain the effect before a Liberture deletion. Offer a separate unlink action to stop future changes without deleting the other copy. A concurrent edit requires review. |
| Sync scheduled todos | Off until explicitly enabled. Each scheduled block gets its own link. Moving a block in Google reschedules that block in Liberture. Deleting it frees the time and leaves the todo, deadline, completion and other blocks intact. |
| Schedule through ChatGPT, Claude or another assistant | Local by default. Require both an owner opt-in for that integration and permission for the requested calendar operation. Never infer Google access from an existing tracker token. |
| Sync habits, reminders or private notes | Off. Keep notes, descriptions, tags, check-ins, project details and internal IDs out of the Google payload. Any expansion needs a separate privacy review. |
| Work offline | Show which changes are saved only on the device and which the server has accepted. Send device changes on reconnection with their original IDs and base versions. A closed offline device must reconnect before the server can process its edits. |
| Encounter a protected entry | Retain the [current edit restrictions](google-calendar.md#reading-and-writing-events). Recurring series and exceptions, invitations, locked and special events stay read-only. Stop pending writes if eligibility or calendar permissions change. |

## Architecture and ownership

```text
Outbound: Tracker / PWA / authorized assistant → PostgreSQL transaction → worker → Google API
Inbound:  Google webhook or scheduled check → queued pull → worker ↔ Google API
Refresh:  Worker commits changes → PostgreSQL NOTIFY → owner’s open tabs → refresh calendar
```

Start with a supervised Node worker and a PostgreSQL job queue. This uses the existing stack without requiring a separate message broker. The worker must run independently of browser sessions and web request lifetimes. Capacity, quotas and operating cost need measurement on staging.

### Proposed database changes

| Table | Responsibilities and constraints |
|---|---|
| `calendar_connections` | Tracker owner, connection UUID, selected calendar, consent version, settings, state, last successful pull, active sync token, query version and watch registrations including expiry. Allow an old and new channel to overlap during renewal. Keep the encrypted OAuth credential in [the existing private record](../../lib/habits/google-connection.ts). Validate the UUID and target against it before starting work. |
| `calendar_event_links` | Stable internal event ID, optional local event and todo block references, origin, Google event ID, last acknowledged ETag and local revision, minimum private event fields, pending changes, conflict versions and deletion markers. Enforce unique Google and local event IDs **within a connection**. Several blocks may reference one todo. |
| `calendar_sync_jobs` | Connection, operation, event link if applicable, expected revision, idempotency key, state, next attempt, lease expiry, attempt count and redacted error category. Index due work and enforce uniqueness for the same operation and revision. Keep credentials and event text out of job records. |

Use owner-scoped foreign keys and cascade account deletion. A reconnect gets a new UUID even if the calendar name is unchanged. Reject stale worker completions as well as stale requests. Check the owner, active grant, opt-ins and target again before sending a change. Never redirect queued work to another account or calendar.

### Privacy boundary

- Keep the Google copy and conflict history in owner-only storage. Serve it through the authenticated calendar view, outside `StorageData`, tracker recovery snapshots, ordinary exports, ICS and assistant event lists. Combine linked items by ID so one event renders once. Use the private copy for Google changes to a linked title or location; keep local-only metadata private to Liberture.
- Explain the scheduling exception at opt-in: moving a linked todo changes its local block times, which can be visible to authorized readers of the tracker. Do not copy a Google title, guest list or location into a todo. Keep [assistant planning](../../lib/habits/api/planner-mcp.ts) limited to derived slots and suggestions; account for pending local blocks and overlapping Google busy intervals once.
- Persisting Google appointments changes the [current privacy disclosure](../../app/(site)/privacy/page.tsx). Before enabling storage, review Google policy, update English and Spanish notices and consent, and approve the history range, encryption, retention and purge rules for server data, offline data and backups. Exclude event contents, resource URLs, channel tokens and credentials from logs and telemetry.

## Google to Liberture

1. **Start a watch and establish a baseline.** Reserve the channel ID before contacting Google. Start an initial [events.list](https://developers.google.com/workspace/calendar/api/v3/reference/events/list) for the selected calendar with a stable query, `singleEvents=false`, `showDeleted=true` and a minimum field list. Keep series and exception identities separate; the existing bounded range reader can still expand protected entries for display. Apply the approved retention policy before persisting details. Never reuse a moving week or month query as a sync cursor.
2. **Finish all pages.** Stage changes by connection and run. Follow `nextPageToken` even when a page has no items. For each new Google appointment, create one private record keyed by connection and Google event ID. Update existing records by the same key. Commit the completed changes and final `nextSyncToken` together. Until then retain the last committed cursor. A crash can replay pages without creating duplicate links or deleting unseen events.
3. **Pull changes.** Use the stored `syncToken` on every page of the next pull. Keep the query stable, adding only the page token as needed. Omit `timeMin`, `timeMax`, `updatedMin`, `orderBy`, `q`, `iCalUID` and extended-property filters. Apply cancellations by event ID even when other fields are absent. Reconcile by version before changing a locally edited row. Mark incoming writes as Google-originated so they cannot trigger an upload loop.
4. **Recover missed changes.** Schedule an incremental pull after initialization, on a valid notification, periodically even without notifications and on manual refresh. Coalesce requests per connection. If notified mid-pull, run another pass after commit. On `410 fullSyncRequired`, invalidate that connection's cursor and Google cache, recheck access, then rebuild from a full listing. Preserve pending user edits, link identities and deletion markers separately. An incomplete scan or lost access must never produce mass deletions.
5. **Refresh open trackers.** Extend the [PostgreSQL change channel](../../lib/habits/change-events.ts) and [owner's event stream](../../app/api/storage/events/route.ts) with a calendar invalidation after commit. Send only a change signal. The [calendar hook](../../components/habits/calendar/use-google-calendar.ts) refetches the current range. Retain refocus and reconnect recovery if a stream drops.

### Webhook and renewal

The proposed endpoint is `POST https://liberture.com/api/google-calendar/webhook`. Use a separate public HTTPS address on staging. This is distinct from the browser OAuth callback. The existing [OAuth scopes](../operations/google-calendar.md#oauth-scopes) include an accepted [events.watch](https://developers.google.com/workspace/calendar/api/v3/reference/events/watch) scope in each writable mode. Verify both modes with real accounts.

- Register a `web_hook` per selected calendar with a random UUID and an opaque high-entropy token. Store a token digest and the returned `resourceId` and expiration. Google's initial `sync` message can arrive before registration returns. Accept it only as a hint for a pending registration; confirm the resource from the watch response before processing work.
- For active channels check `X-Goog-Channel-ID`, `X-Goog-Channel-Token`, `X-Goog-Resource-ID`, state and expiry against the server record. Resolve the owner there. Ignore unknown or retired channels without scheduling work. Never follow a supplied resource URI. Notifications carry no event body. Durably enqueue a pull, then return `204` promptly. Duplicate, delayed or missing messages must be harmless.
- Renew before the returned expiration using a new ID and token. Allow overlap, confirm the replacement, then call `channels.stop` with the prior ID and resource ID. Retry renewal failures and continue periodic pulls. Google's message numbers can have gaps.
- Validate real delivery through TLS, the proxy and any firewall. Google's `APIs-Google` agent observes `robots.txt`; [current rules](../../app/robots.ts) disallow `/api/` and block all paths on non-indexable hosts. Plan a narrowly scoped exception for the receiver or a dedicated webhook hostname. Keep all other private paths protected.

## Liberture to Google

1. Route opted-in calendar edits, [tracker saves](../../app/api/storage/route.ts), [assistant writes](../../app/api/v1/calendar/route.ts) and [todo scheduling](../../app/api/v1/todos/[id]/schedule/route.ts) through one server-side mutation service. Check permissions for each source. Require explicit intent for uploads and deletes: a missing item in a tracker snapshot is insufficient. Preserve the existing [local deletion rules](../../lib/habits/calendar-utils.ts).
2. In one transaction write the local change, advance the link revision and enqueue the matching job. Return a pending status and operation ID. Use one write path per linked event so the current direct Google route and worker cannot both submit it. A separate durable device queue needs owner isolation, sign-out cleanup and a reviewed local storage policy before offline editing can ship.
3. Claim work with short database leases, serialize changes per link and keep Google calls outside transactions. Reserve a Google-compatible ID before the first create, reusing it across restarts and retries. On a lost response or `409 duplicate`, fetch that ID and compare with the submitted event before acknowledging success. Preserve subsequent edits as newer revisions.
4. Recheck event eligibility and use `If-Match` with the last acknowledged ETag for updates and deletes. Patch only approved fields. Record the resulting ETag or deletion marker and acknowledged revision atomically with job completion. An inbound event matching this version confirms the write. Preserve newer queued edits if an older response arrives late.

### Conflicts and recovery

| Condition | Required outcome |
|---|---|
| Both sides changed, edit versus delete, or `412` | Fetch the latest version. If the intended result is already present, acknowledge it. Otherwise pause this link, show both versions and ask the owner which to keep. Recheck the selected version before applying the decision. Never overwrite by comparing device clocks. |
| Confirmed deletion | Retain a deletion marker through the approved replay window. An already deleted event can satisfy a pending delete. Ambiguous `404` or lost calendar access requires verification before removing local data. |
| Timeout, `5xx`, `429` or rate-limit `403` | Use capped exponential backoff with jitter and honor `Retry-After`. Recover expired leases. After the retry budget, show the error and allow a safe retry. |
| Expired grant, permission loss or removed calendar | Try a token refresh for `401`. Pause on persistent authorization errors, withhold inaccessible cached data and ask the owner to reconnect or reselect. Invalid input needs correction. |
| Disconnect, owner deletion or change of target | Stop dispatch, invalidate the connection and cancel jobs. Stop channels while authorized, revoke the grant and purge provider data according to policy. Preserve unrelated local work and Google events. An in-flight request can still finish; discard stale results. |

## Implementation and rollout

1. **Agree on policy.** Approve consent, historical range, conflict and unlink behavior, offline storage lifetime and how linked local events appear in exports. Define a maximum acceptable sync delay and quota budget. Review the [current setup](../operations/google-calendar.md) and [audit](../operations/google-calendar-audit.md) first.
2. **Build the private store and worker.** Add the new tables through a backward-compatible migration. Package and supervise the worker with health checks and a separate switch that defaults to off. Test the initial scan and incremental pulls on staging without outbound writes. Confirm the deployment artifact includes the worker.
3. **Enable linked events for test users.** Add transaction-backed writes, conflict resolution, webhook renewal, reconciliation and owner notifications. Test both writable modes and keep busy-only accounts unchanged. Add backfill, todo scheduling, offline edits and assistant uploads in separate steps with independent consent checks.
4. **Review before rollout.** Track oldest pending job, time since last successful pull, watch expiry, retries, conflicts and quota errors using aggregate metrics. Stage a rollback: pause dispatch and intake, stop watches, preserve unresolved user changes and reconcile before re-enabling writes. Prevent the direct editor from bypassing pending changes. A restore from backup requires revalidating connections and rebuilding Google state before replaying jobs.

### Acceptance checklist for background sync

These checks are additional to the [direct-access review](../operations/google-calendar-audit.md#3-live-staging-acceptance). Record the candidate commit, reviewer, environment and redacted evidence for each.

- [ ] Close every tracker tab. Change an event in Google and confirm the private record updates before reopening. Close immediately after a server-accepted Liberture edit and verify it reaches Google. Confirm two open devices refresh without duplicating the event.
- [ ] Exercise a multi-page initial scan, a mid-page crash, changes during a scan, empty pages, a dropped webhook and `410` recovery. Verify no missed changes, phantom deletes or lost local edits.
- [ ] Test early `sync`, incorrect channel credentials, delayed notifications after reconnect, overlapping renewals, expiry and a blocked delivery path. Prove periodic pulls restore consistency.
- [ ] Interrupt a create after Google accepts it. Restart the worker, retry and confirm exactly one event. Exercise concurrent workers, edits during a write, simultaneous edits, edit versus delete and stale offline saves.
- [ ] Verify all-day dates across time zones, daylight saving changes, transparent events, series exceptions, invitations and shared writer access loss. Confirm protected entries remain read-only.
- [ ] Opt into existing events, todos and assistant scheduling separately. Check multiple blocks for one todo, moving and removing a block, and an unauthorized assistant. Confirm no notes, unrelated events or Google details escape through exports or assistant responses.
- [ ] Disconnect, change accounts, delete a disposable owner and restore a staging backup. Verify isolation, cleanup, stale-job rejection and rollback with pending work. Repeat essential controls in English and Spanish.

Google references: [incremental synchronization](https://developers.google.com/workspace/calendar/api/guides/sync), [push notifications](https://developers.google.com/workspace/calendar/api/guides/push), [conditional requests](https://developers.google.com/workspace/calendar/api/guides/version-resources) and [error handling](https://developers.google.com/workspace/calendar/api/guides/errors).
