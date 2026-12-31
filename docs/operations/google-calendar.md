# Google Calendar setup and recovery

[Technical specification](../design/google-calendar.md) · [Developer audit checklist](google-calendar-audit.md) · [Production operations](production.md)

**Start in development or staging.** The main developer owns the OAuth project, secret installation, live acceptance tests and verification submission. This branch ships with two-way sync off. Publishing a release and enabling the integration are separate decisions.

This guide covers direct event access. The [background sync proposal](../design/google-calendar-full-sync.md#webhook-and-renewal) describes future webhook and worker requirements. Only register the OAuth callback for the current implementation.

## 1. Prepare an isolated environment

- Follow the [development instructions](../../README.md#development) with Node.js 24, pnpm 10 and a separate PostgreSQL database. Confirm `habit_users` and `tracker_private` exist. The feature reuses the current schema; no new migration, worker, scheduler or webhook is required. File-only tracker storage cannot persist this connection.
- Pick one canonical browser origin. Use HTTPS outside loopback. Keep login, the tracker and the Google callback on the same origin. For a custom host set `APP_ORIGIN` and, when managed authentication is enabled, `BETTER_AUTH_URL` consistently.
- Use synthetic data and test accounts. A shared Google calendar can expose new titles, times and locations to its other users. Keep staging credentials and encryption keys separate from production.

## 2. Configure Google Cloud

1. Create or select a dedicated project in [Google Cloud](https://console.cloud.google.com/). Enable **Google Calendar API** under **APIs & Services → Library**. Use separate test and production projects so testing or revoking a grant cannot affect another environment.
2. Open **Google Auth Platform**. Under **Branding**, set Liberture's name, support address, developer contacts, authorized domains and public home, privacy and terms URLs. The public routes are `/`, `/privacy#google-calendar` and `/terms`; the Spanish notice is `/es/privacidad#google-calendar`. Verify domain ownership for public use.
3. Under **Audience**, select **External** for personal Gmail and independent Workspace accounts. Keep the test project in **Testing** and explicitly add each test Google account. Workspace policy can still block a client. Test refresh tokens for these scopes generally expire after seven days in Testing.
4. Under **Data Access**, add the scopes for the modes you plan to offer. `GOOGLE_CALENDAR_SYNC=on` offers all three modes, so register the full set below. The server requests only the set for the user's choice.
5. Under **Clients**, create a **Web application** OAuth 2.0 client. Register the exact authorized redirect URI for that environment. This server-side flow needs no service account, Google API key, browser SDK or domain-wide delegation.

| Environment | Authorized redirect URI |
|---|---|
| Local | `http://localhost:3000/api/google-calendar/callback` |
| SSH development with a loopback tunnel | `http://127.0.0.1:3241/api/google-calendar/callback` if the browser uses `127.0.0.1:3241` |
| Staging | `https://<staging-host>/api/google-calendar/callback` with the actual host substituted |
| Production, after approval | `https://liberture.com/api/google-calendar/callback` |

The scheme, host, port and path must match exactly. Omit trailing slashes, locale prefixes, query parameters and fragments. `localhost` and `127.0.0.1` are different cookie origins. Redirect alternate hosts to the canonical origin before connecting.

### OAuth scopes

Prefix each scope below with `https://www.googleapis.com/auth/`. Example: `https://www.googleapis.com/auth/calendar.app.created`.

| Scope | Requested in | Why |
|---|---|---|
| `calendar.freebusy` | Busy only, dedicated | Read the user's primary availability and, for planning, availability on the dedicated calendar. |
| `calendar.app.created` | Dedicated | Create a secondary calendar owned by the user and manage events on app-created calendars. |
| `calendar.calendarlist.readonly` | Existing | List calendar names, IDs and roles for the picker and validate the submitted choice. |
| `calendar.events` | Existing | Read and write events, including on calendars shared with writer access. Google authorizes events across calendars. The server confines event requests to the selected ID. |
| `calendar.events.freebusy` | Existing | Query availability on primary and shared calendars without fetching titles for planner requests. |

The full `calendar` scope, profile, email, contacts and calendar-sharing permissions are unnecessary. Review [Calendar scopes](https://developers.google.com/workspace/calendar/api/auth), [web server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server) and [refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration).

## 3. Install server settings

Start from [`.env.example`](../../.env.example). Generate a dedicated encryption key **once per environment** with `openssl rand -base64 32` in a private terminal and put the result straight into the secret store. The key must decode to 32 bytes. Keep it stable across restarts, releases and all replicas, with a recovery copy separate from the database.

```dotenv
GOOGLE_CALENDAR_ID=<web-client-id>.apps.googleusercontent.com
GOOGLE_CALENDAR_SECRET=<web-client-secret>
GOOGLE_CALENDAR_CALLBACK=http://localhost:3000/api/google-calendar/callback
GOOGLE_CALENDAR_KEY=<persistent-base64-key>
GOOGLE_CALENDAR_SYNC=off
```

`GOOGLE_CALENDAR_ID` is the OAuth **client ID**. The user selects a calendar after consent. Never put a calendar ID, user's email, refresh token or a `NEXT_PUBLIC_` value in these settings. Keep secrets out of Git, CI output, screenshots, support tickets and logs.

| Runtime | Settings location and activation |
|---|---|
| Development | Git-ignored `.env.local` or process environment. Restart `pnpm dev`. |
| Docker Compose | Private `.env.liberture-habits` supplied with `--env-file` to [Compose](../../compose.liberture-habits.yaml). Recreate the `app` service to apply runtime changes. The migration service does not need Google secrets. |
| Approved production release | Root-only `/etc/liberture/app.env` per [production operations](production.md). Coordinate restart of `liberture.service` with the operator. No credentials are required during the build. |

| Configuration | Effective behavior after restart |
|---|---|
| Required setting missing, invalid callback or wrong key length | OAuth disabled. Users can still open independent Google drafts. |
| All four settings, switch absent or `off` | Primary busy times only. Existing grants stay stored. Event listing, calendar selection and writes are blocked. |
| All four settings and `GOOGLE_CALENDAR_SYNC=on` | Users can choose dedicated, existing or busy-only. Earlier busy-only users must disconnect and consent again to gain write access. Previously selected targets resume when the switch is restored. |

## 4. Verify before public use

Start with the switch off and a test user at `/tracker/calendar` → **Google Calendar**. Check busy-only access, then disconnect. Enable `on` on staging, restart and follow the [audit checklist](google-calendar-audit.md) with two different tracker accounts. Record the candidate commit, test environment, results and reviewer. Keep test data out of public screen recordings.

For external production use, check the **Verification Center** for the current classification of every requested scope. Complete required branding, sensitive-scope or other reviews before general access. Prepare a demo covering the consent screen, each scope's use, both target choices and disconnect. Explain why an existing shared calendar requires broader access than an app-created one. Confirm the published privacy notice, actual data handling, retention and assistant behavior meet Google's [User Data Policy](https://developers.google.com/terms/api-services-user-data-policy) and [verification requirements](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification). A passing test project does not establish production approval.

## Troubleshooting and rollback

| Symptom | Check or recovery |
|---|---|
| `redirect_uri_mismatch`, connection fails on return | Compare the registered URI and exact browser origin. Check proxy routing, cookies, clock and key consistency. Restart authorization in one tab with the same signed-in owner. The link expires in ten minutes and the return grant in at most two minutes. |
| Consent denied, partial grant or missing refresh token | Confirm External test-user membership, Workspace policy and all required scopes. Remove any stale grant under [Google Account connections](https://myaccount.google.com/connections) and consent again. |
| No writable calendar | Check the selected Google account and grants. Only `owner` and `writer` calendars qualify. Use dedicated mode if appropriate. |
| Creation pending after a timeout | Refresh first. Inspect Google for a newly created Liberture calendar before disconnecting. Reconnect in existing mode to select it, or start dedicated setup again only after confirming it is absent. |
| Google unavailable | Check provider status, revoked/expired credentials, removed calendars, permission changes, rate limits and large page counts. Try a smaller range and refresh. Planning falls back to tracker data. Disconnect and reconnect if needed. |
| Save conflict or uncertain write | Refresh and compare with Google. Reopen stale edits. Retrying an unchanged create in the same open draft reuses the event ID. A new draft has a new ID. |
| Revocation failed | Check the connection state in Liberture and remove access in Google Account. Revocation can affect other grants for the same Google project and account. Disconnect before deleting a tracker account or retiring credentials. |

For an immediate pause of two-way functionality set `GOOGLE_CALENDAR_SYNC=off` and restart all instances. Confirm event mutations fail and the board returns only primary availability. This preserves grants; it does not reduce previously granted scopes at Google. For a complete shutdown, disconnect/revoke grants and remove the OAuth settings. If compromise is suspected, disable the affected client promptly, review grants and rotate affected secrets. Replacing a lost encryption key makes old tokens unreadable; disconnect, revoke externally if necessary and reconnect. Reconcile any connections restored from a database backup before enabling traffic.
