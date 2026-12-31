# Google Calendar developer audit

[Specification](../design/google-calendar.md) · [Google Cloud setup and recovery](google-calendar.md)

Use this as a sign-off sheet for a specific commit. The automated suite uses simulated Google responses. Real Google consent, token renewal, calendar writes, quota behavior and production approval require separate evidence. Keep the production switch off until the checks below pass and activation is approved.

This review covers direct access while the calendar is open. The proposed worker, offline queue and Google webhook have a [separate acceptance checklist](../design/google-calendar-full-sync.md#acceptance-checklist-for-background-sync) for use after implementation.

**Branch verification, December 30, 2026:** implementation `69d5e92`, based on `master` at `3386bcb`. On the development server, TypeScript and the production build passed, including the three Calendar routes. Vitest passed 386 tests across 56 files with four disposable PostgreSQL databases; the external Cashu mint test was skipped. Next.js reported the repository's TypeScript 5.0.2 version below its recommended 5.1.0. Google Cloud setup and live acceptance remain open.

The browser check passed against that build in English (320 and 1,430 px) and Spanish (360 and 1,350 px). Both privacy pages rendered. Without credentials, the built app returned `401` for unauthenticated tracker operations and `404` for the disabled callback. Compose validation confirmed that the Google settings reach the app service only and sync defaults to `off`.

| Review record | Fill in during review |
|---|---|
| Candidate commit / base commit | |
| Reviewer, date, staging origin | |
| Google project, audience, verification status | |
| Automated results / redacted evidence | |
| Outstanding issues, owner, decision | |

## 1. Reproduce the checks without Google credentials

Use a clean `feature/google-calendar` checkout with Node 24, pnpm 10 and a generated Prisma client. Keep real OAuth credentials out of this test environment.

```bash
git diff --check origin/master...HEAD
pnpm install --frozen-lockfile
pnpm test google-calendar google-availability calendar-planning planner-mcp --maxWorkers=2
pnpm test --maxWorkers=3 --reporter=dot
pnpm exec tsc --noEmit --pretty false
DATABASE_URL=postgresql://build:build@127.0.0.1:1/build RESEND_API_KEY=re_localbuild \
  NEXT_TELEMETRY_DISABLED=1 REMINDER_SCHEDULER=off pnpm build
```

The database tests are opt-in. Run the [calendar integration test](../../lib/habits/__tests__/google-calendar.integration.test.ts) against a new empty loopback database. It creates test tables, identities and private records. The example assumes local PostgreSQL tools and a development role with permission to create databases. Use your local PostgreSQL authentication settings.

```bash
db="liberture_calendar_test_$$"
createdb -h 127.0.0.1 "$db"
LIBERTURE_CALENDAR_TEST_URL="postgresql://127.0.0.1:5432/$db" \
  pnpm test google-calendar.integration --maxWorkers=1 --reporter=verbose
dropdb -h 127.0.0.1 "$db"
```

Check the result before cleanup; destroy only the database created for this run. For the other opt-in suites use separate disposable databases named `liberture_auth_test_*`, `liberture_challenge_test_*`, `liberture_directory_test_*` with the corresponding `LIBERTURE_AUTH_TEST_URL`, `LIBERTURE_CHALLENGE_TEST_URL`, `LIBERTURE_DIRECTORY_TEST_URL`. For managed sessions set `DATABASE_URL` to the disposable auth URL **before** starting Vitest so Prisma initializes against it. Leave `TEST_CASHU_MINT` unset for calendar testing.

For the [browser check](../../scripts/check-google-calendar.cjs), run the built app on loopback (`REMINDER_SCHEDULER=off pnpm start -H 127.0.0.1 -p 3242`). In another terminal with Chrome installed:

```bash
tools=$(mktemp -d)
npm install --prefix "$tools" --no-save playwright-core
NODE_PATH="$tools/node_modules" PORT=3242 node scripts/check-google-calendar.cjs
```

The script uses synthetic tracker data and intercepts API calls in the browser. It checks English and Spanish on phones and desktop, all three connection modes, read-only entries, focus and timer refresh, edits, deletion confirmation, conflicts and separation of saved local data. It does not exercise Google OAuth or require a real user. When the app runs remotely, forward the loopback port to the browser machine.

## 2. Audit the implementation

- [ ] **Owner boundary:** review [authentication](../../lib/habits/app-auth.ts) and the [owner wrapper](../../lib/habits/api/with-tracker-owner.ts). Require an active database-backed owner, reject assistant credentials and ignore caller-supplied ownership. Check `private, no-store` and same-origin JSON mutations on both routes.
- [ ] **OAuth:** review [linking](../../lib/habits/google-connection.ts) and [callback](../../app/api/google-calendar/callback/route.ts). Check PKCE, state binding, expiry, host-only cookies, fixed return origin, owner recheck, scope checks and replay rejection. Confirm a failed or cancelled attempt cannot replace a valid connection.
- [ ] **Authorization:** review [selection and event writes](../../lib/habits/google-calendar.ts). Verify the calendar list is rechecked at selection, the destination comes from the owner's record and stale IDs fail after reconnect. Confirm protected events are rejected server-side and event updates and deletes use `If-Match`.
- [ ] **Privacy:** verify event fields in the network response and [view mapping](../../components/habits/calendar/calendar-utils.ts). Inspect a synthetic tracker save, export, application cache, browser storage and [MCP planner output](../../lib/habits/api/planner-mcp.ts). Exclude Google titles, locations, event IDs, calendar IDs and credentials. Review the English and Spanish privacy notice with the person responsible for policy.
- [ ] **Storage:** verify the refresh token is encrypted and owner-bound; inspect metadata access and database backup retention. Check deletion cascades and key recovery. Verify no Google credentials appear in static JS. Redact callback query strings, `Authorization`, cookies, Google paths containing account IDs, request bodies and event content from proxy, analytics, tracing and error logs.
- [ ] **Failure behavior:** review [service tests](../../lib/habits/__tests__/google-calendar.test.ts), [availability tests](../../lib/habits/__tests__/google-availability.test.ts) and the [refresh hook](../../components/habits/calendar/use-google-calendar.ts). Check lost responses, incomplete pages, revoked access, stale drafts, multiple tabs and server flag rollback. An unconfirmed write must never be reported as a local success.

## 3. Live staging acceptance

Use dedicated test calendars and distinguishable synthetic titles. Prepare two tracker owners in separate browser profiles, a personal Google account and, where allowed, a Workspace account. Include a shared writer calendar and a reader-only calendar. Keep both calendar apps visible when checking propagation. Repeat the event operations for **each** two-way mode.

| Check | Expected evidence |
|---|---|
| [ ] Sign-in and denial | Nostr and legacy key users can authorize independently. Test managed sessions where enabled. Cancel consent, deny a scope, switch tracker owner on return, then retry. No binding is made to the wrong user. |
| [ ] Busy only | With the switch off and again with it on, only primary busy blocks appear. A known busy slot disappears from planner suggestions. There are no Google event titles, event writes or calendar list requests. |
| [ ] Dedicated | Consent requests `app.created` and `freebusy`. Confirm once. Exactly one secondary calendar appears, owned by the user. A second browser tab cannot create a second calendar on the same grant. Primary titles remain hidden. |
| [ ] Existing | Verify the broader consent warning. The picker requires selection, lists writable calendars and excludes the reader-only one. Choose a shared writer calendar and verify the other calendars remain unchanged. Repeat with primary; no duplicate busy overlay appears. |
| [ ] Liberture → Google | Create from quick and full editors, change title, location and time, drag/resize a timed event and confirm a deletion. Inspect the correct Google account and calendar after each step. Unrelated Google descriptions and reminders survive edits. |
| [ ] Google → Liberture | Create, move, rename and delete an appointment in Google. Verify changes after manual refresh, refocus, navigation and one visible polling interval. Check day, week, month and agenda. No duplicate or deleted event remains. |
| [ ] Time and event types | Check an overnight appointment, a DST boundary, a multi-day all-day event with exclusive end, a transparent event and a declined invitation. Repeats, guest meetings, locked and special events must have no edit/delete or drag controls. |
| [ ] Conflicts and retries | Edit the same event in Google while the Liberture editor is open. Save and delete with the stale editor: preserve Google's version. Simulate losing the response to a create, then retry the unchanged open draft; verify one event. |
| [ ] Isolation | Give both owners different calendars. Verify neither sees the other's data. Disconnect and change target in a second tab while a draft is open. The old save must fail without touching either target. |
| [ ] Local data and assistants | Create a Liberture-only event, schedule a todo, add an event through an assistant and check a tracker export. No automatic Google upload occurs. Test the independent Google draft separately. Compare `find_free_slots` and `plan_day` before and after booking a Google slot. Only derived availability and suggestions change. |
| [ ] Renewal and outage | Check again after the Google access token expires and after a server restart. Remove writer access, revoke the Google grant and test loss of connectivity. The user sees an unavailable state, can still work locally and can disconnect/reconnect. |
| [ ] Rollback and deletion | Switch sync off and restart. Verify no event reads or writes and primary availability still works. Re-enable on staging. Disconnect, check Google's grant list and verify events remain. Delete a disposable tracker owner and confirm its private record disappears. |

## 4. Activation decision

- [ ] Compare actual consent screens with the [scope table](google-calendar.md#oauth-scopes). Complete Google's required reviews and domain verification. Confirm external users outside the test list will be eligible and document Workspace restrictions.
- [ ] Estimate provider traffic: one token exchange per refresh, one event list per page and an extra primary free/busy request for a secondary target. Allow for multiple tabs, focus changes, edits and assistant requests. Check quotas and alerts for 401, 403, 429 and 5xx errors without logging user data. Assess rate limiting and backoff before a large rollout.
- [ ] Confirm a named operator can pause two-way access, revoke a grant and recover the encryption key. Record unresolved issues and explicit approval separately from the code review. No release or production activation is part of these checks.
