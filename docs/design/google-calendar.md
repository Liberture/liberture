# Google Calendar: two-way event access

**Review scope:** `feature/google-calendar` against `master`. [Setup and recovery](../operations/google-calendar.md) · [Audit checklist](../operations/google-calendar-audit.md)

## What a user can expect

One signed-in Liberture user can connect one Google account and select one calendar. The Google account can be different from the identity used for Liberture. This works with database-backed tracker accounts, including Nostr sessions and legacy API keys. Google Workspace administrators can restrict access.

Google holds the authoritative copy of each Google appointment. Creating, editing, moving or deleting an eligible event in Liberture calls Google immediately. Creating, changing or deleting it in Google changes the next calendar view returned to Liberture. The visible board refreshes approximately every minute. There is no background replication, offline write queue, import of history or automatic upload of existing tracker events.

See the [full two-way sync proposal](google-calendar-full-sync.md) for the planned background worker, persistent event links, Google notifications and optional todo and assistant scheduling. Those changes require separate consent and review.

| User choice | Google operations | Planning |
|---|---|---|
| Create a Liberture calendar | After confirmation, create a secondary calendar in the user's Google account. Read and write its events. | Check the primary calendar's busy times and the new calendar. |
| Use an existing Google calendar | Show writable calendars, require an explicit selection and restrict event requests to that ID. A shared calendar follows its existing sharing rules. | Check primary and selected calendars, counting the primary once. |
| Show busy times only | Query primary availability. No calendar list, event details or writes. Existing availability connections keep this behavior. | Exclude primary busy intervals. |
| Disconnected or unconfigured | No OAuth-based access. **Add to Google Calendar** in a local event opens a separate Google draft with title, location and UTC dates in the URL. | Use tracker data. |

With an active target, the quick and full editors default new events to **Google · calendar name** and offer **Liberture only**. The target and retry ID are fixed when the draft opens. A draft opened while Google is loading or unavailable is labeled local. A failed Google save leaves the editor open. It never silently creates a local copy.

Local events retain their existing storage, notes, tags and todo links. Scheduled todos, habits, assistant-created events and local backups stay in the tracker. Saving a copy through Google's separate draft editor creates an independent event; if saved to the selected calendar, the copy can appear alongside the original.

## Authorization and connection lifecycle

1. The [owner route](../../app/api/google-calendar/route.ts) resolves the authenticated tracker ID through [withTrackerOwner](../../lib/habits/api/with-tracker-owner.ts). It accepts no caller-supplied owner. Mutations require JSON, an `Origin` matching the configured callback origin and no cross-site fetch indication. Assistant credentials cannot manage connections or events.
2. `connect` records a fresh random state for the owner. The browser receives the Google consent URL and a sealed, HttpOnly `calendar-link` cookie scoped to the callback. The cookie carries the owner, mode, PKCE verifier and ten-minute deadline; the state authenticates the cookie. Google gets the S256 challenge, offline access request and mode-specific [scopes](../operations/google-calendar.md#oauth-scopes).
3. The [callback](../../app/api/google-calendar/callback/route.ts) validates the returned state, cookie and code. It clears the link cookie and redirects to `/tracker/calendar?google=finish` or `?google=failed`. The successful redirect sets a sealed HttpOnly `calendar-grant` cookie for `/api/google-calendar` for at most two minutes within the original deadline. Cookies use `SameSite=Lax` and `Secure` on HTTPS. The callback uses `no-referrer` and `private, no-store`.
4. The tracker consumes the URL marker and posts `finish` with its own session or bearer key. This accommodates OAuth redirects that cannot carry the tracker's authorization header. The server checks the current owner and pending state, exchanges the code with the verifier, requires a refresh token and all requested scopes, then checks state again under a row lock. A new attempt or disconnect invalidates an outstanding flow. The callback alone cannot link an account.
5. On success the [connection service](../../lib/habits/google-connection.ts) mints a connection UUID. Busy-only is ready immediately. Other modes use primary availability until the user confirms setup. Existing mode re-lists calendars and accepts only a current `owner` or `writer` entry. Dedicated mode reserves one insert attempt under lock before calling Google. An uncertain result requires checking Google before reconnecting. No network operation runs inside the database transaction.
6. To change accounts, calendars or modes, disconnect and authorize again. Disconnect checks the connection UUID, clears local credentials and selection, then requests revocation. Failure to confirm revocation leaves the local link cleared. Deleting a tracker account cascades its private records. Neither operation removes calendars or events from Google. An already submitted provider operation may still complete.

## Data boundaries

| Location | Contents and lifetime |
|---|---|
| PostgreSQL `tracker_private`, `(owner, kind='google')` | JSON with AES-256-GCM encrypted refresh token bound to `google:<owner>`, mode, connection UUID and selected calendar ID, display name and primary flag. Setup can also hold a pending random state or creation flag. Calendar metadata can identify a user and is **not encrypted** by the token key. The existing [schema](../../prisma/schema.prisma) needs no migration. Old token-only rows mean busy-only. |
| Server memory | Each operation obtains an access token on demand. Event and free/busy responses are short-lived. Google requests avoid the Next.js data cache; tracker responses use `private, no-store`. No public endpoint returns either Google token. |
| Browser | Active calendar data, editor state, and short-lived OAuth cookies. The service worker bypasses `/api/`. The view combines sources in memory with namespaced Google IDs. No Google event is written to `StorageData`, local drafts for tracker recovery or tracker exports. |
| Database infrastructure | Full PostgreSQL dumps include private rows and calendar metadata. Protect them separately from encryption keys. Tracker exports exclude these rows. |
| [Assistant planning](../../lib/habits/api/planner-mcp.ts) | `find_free_slots` and `plan_day` require the existing `read` permission. [Availability](../../lib/habits/google-availability.ts) uses only `freeBusy`. Assistants receive availability status, derived free slots and optional suggestions. They can infer occupied time. Google titles, attendees, locations, raw event records, selected calendar and connection identifiers stay outside assistant responses. |

## Internal HTTP contract

The browser uses the following endpoints, separate from `/api/v1/calendar` and MCP. See the [event service and strict schemas](../../lib/habits/google-calendar.ts) and [mutation route](../../app/api/google-calendar/events/route.ts).

| Method and path | Request | Success |
|---|---|---|
| `GET /api/google-calendar` | `date=YYYY-MM-DD&days=7&zone=America%2FNew_York`; `days` defaults to 1, range 1–42 | `200` board: `status`, `syncEnabled`, `events`, `busy`, optional `mode`, `connectionId`, `creating`, `choices`, `target` |
| `POST /api/google-calendar` | `action: connect` and `mode: busy`, `dedicated` or `existing` | `200 {url}` and link cookie |
| `GET /api/google-calendar/callback` | Google redirect with `code` and `state` or denial | Redirect to the configured site; `404` if disabled |
| `POST /api/google-calendar` | `action: finish` with grant cookie; `action: select` with `connectionId`, `zone` and, for existing calendars, `calendarId`; or `action: disconnect` with `connectionId` (absent for legacy rows) | `200 {}`; reload the board |
| `POST /api/google-calendar/events` | `action: create`, `connectionId`, `requestId` (UUID), `draft` | `204`; reload the board |
| `POST /api/google-calendar/events` | `action: update` or `delete`, `connectionId`, Google event `id` and quoted `etag`; updates also take `draft` | `204`; reload the board |

`draft` accepts only `title` (trimmed, 1–1,024 characters), `location` (up to 2,048; empty clears it), `start` and `end`. Both times must be UTC ISO instants or both must be calendar dates, with a strictly later end. Mutations derive the calendar ID from the authenticated owner's selection. Client-provided calendar IDs are rejected on event writes.

`400` means invalid input, `401` missing owner, `403` rejected origin, grant, permission or protected operation, `409` a stale connection, event or duplicate conflict, and `502` an unconfirmed provider operation. Board reads represent unavailable Google data with `status: unavailable` and empty arrays. Other statuses are `disabled`, `disconnected` and `connected`. A connected grant can still need target selection.

## Reading and writing events

- The [view hook](../../components/habits/calendar/use-google-calendar.ts) fetches on activation, range changes, manual refresh and after mutations. Visible, connected or unavailable views refresh every 60 seconds and on focus, visibility restoration and reconnection. Stale reads are aborted. Results are scoped to the request range and current session.
- Each read replaces a week (day, week and daily agenda) or six weeks (month) starting at local midnight in the browser zone. The end is the next local midnight after the last day. Both boundaries are converted separately to UTC for daylight saving changes. No `syncToken` is stored: Google's [incremental sync](https://developers.google.com/workspace/calendar/api/guides/sync) excludes moving `timeMin` and `timeMax` filters.
- Google expands recurring instances. Lists follow `nextPageToken` for up to ten pages (1,000 events or 250 calendars per page). A failed or truncated read discards the range to avoid showing incomplete results. Cancelled events and declined invitations are hidden. Events marked free are visible and do not block planning. When primary is selected, the board uses its events in place of a duplicate busy overlay.
- Timed events use UTC instants and display in the browser zone. All-day events use local calendar dates with an exclusive end. Editable all-day items use date fields. Only eligible timed Google events can be dragged or resized. Updates preserve the event's time kind and any original time-zone metadata.
- Editable events must be standalone, default type, organized by the selected calendar, unlocked, without attendees or an omitted attendee list. Repeats, invitations and special entries open read-only. The server fetches the latest event before each update or deletion, checks editability and ETag, and sends `If-Match` with `PATCH` or `DELETE`. Only summary, location, start and end are patched. Missing, deleted or changed versions force a refresh and manual review.
- A create reuses one draft UUID without hyphens as the Google event ID. A duplicate response succeeds only when a subsequent lookup finds the matching editable event, including times and location. Closing the draft ends that retry guarantee. Inspect Google after ambiguous writes before opening a new draft.
