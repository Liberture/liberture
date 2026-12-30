# <img src="public/media-kit/logos/liberture-logo-static.svg" width="38" alt=""> Liberture

**An open-source habit tracker you can update by hand or by voice.** Check off a walk in the week grid, or tell ChatGPT or Claude, “I walked yesterday after lunch.” Both update the same history. Connecting an assistant is optional.

**[Open the tracker](https://liberture.com/tracker/habits)** · [Getting started](https://liberture.com/get-started) · [Browse protocols](https://liberture.com/protocols) · [Run locally](#development) · [API & MCP](https://liberture.com/docs)

[![Liberture Week view with daily checkmarks, schedules and streaks](docs/images/week.png)](https://liberture.com/tracker/habits)

## Try one routine

1. [Open Habits](https://liberture.com/tracker/habits). Sign in with an existing Nostr key or create one in the app. If you generate a key, save a private backup so you can sign in again.
2. Add **Walk after lunch** with a goal of three times a week. Or start with a [protocol](https://liberture.com/protocols) and edit the habits it creates.
3. Check off today in **Day**, fill in yesterday in **Week**, then open **Matrix** to see which days you tend to miss.

Liberture runs in a browser and can be installed on a phone. The interface is available in English and Spanish.

## Beyond the daily checklist

| [Habits](https://liberture.com/tracker/habits) · Look for patterns | [Ledger](https://liberture.com/tracker/habits) · Follow your spending |
|---|---|
| [![Completion matrix grouped by six areas of life](docs/images/matrix.png)](docs/images/matrix.png) | [![Combined account balances, a 30-day trend and an allocation chart](docs/images/ledger.png)](docs/images/ledger.png) |
| Compare completion rates across sleep, nutrition, exercise, work, mind and finance. Select a day to log it or a habit to edit it. | Record expenses, transfers and recurring bills. See totals in USD, ARS, BTC or sats. The chart values past balances at **current** exchange rates. |
| **Learn · Practice a question** | **Calendar · Plan the week** |
| [![Learn flashcard asking why a bond can lose value](docs/images/learn.png)](docs/images/learn.png) | [![Calendar with scheduled tasks, habits and events](public/screenshots/en/calendar.webp)](public/screenshots/en/calendar.webp) |
| Reveal the answer and example, save a card or queue it for review. A daily batch ends after 12 cards. | Schedule tasks and projects alongside habits. [Connect Google Calendar](docs/operations/google-calendar.md) to avoid busy times or manage events on one selected calendar when two-way sync is enabled. |

Find **Learn** and **Ledger** on either side of the view selector in Habits. Screenshots use example accounts and transactions.

<details>
<summary>More screenshots: statistics, protocols, permissions and mobile</summary>

| Statistics | Todos |
|---|---|
| ![Habit statistics with completion rate per habit](public/screenshots/en/statistics.webp) | ![Todo list with due dates and priorities](public/screenshots/en/todos.webp) |
| **Protocol catalog** | **Connected assistants and permissions** |
| ![Catalog of 53 evidence-backed protocols with filters](public/screenshots/en/protocol-catalog.webp) | ![ChatGPT and Claude connected, with permission switches](public/screenshots/en/assistant-permissions.webp) |

<p align="center">
  <img src="public/screenshots/en/mobile-today.webp" width="240" alt="The tracker on a phone">
  <img src="public/screenshots/en/mobile-statistics.webp" width="240" alt="Statistics on a phone">
  <img src="public/screenshots/en/mobile-todos.webp" width="240" alt="Todos on a phone">
</p>

</details>

## Connect ChatGPT or Claude

The hosted app exposes a [Model Context Protocol (MCP)](https://liberture.com/docs) server at `https://liberture.com/mcp`. Connect with OAuth, then choose what the assistant can do under **Settings → Assistants**. Ledger access and habit deletion are off by default.

- **Claude:** Settings → Connectors → Add custom connector, paste the URL, press Connect and approve. [Guide](https://liberture.com/guides/connect-claude-to-your-habit-tracker)
- **ChatGPT:** Settings → Apps → Advanced, turn on developer mode, Create, paste the URL, choose OAuth and approve. [Guide](https://liberture.com/guides/track-habits-with-chatgpt)

Try a read first: **“What's left today?”** Then enable completion logging and ask **“Mark Walk after lunch done for yesterday.”** Keep Week open to see the change. The [API reference](https://liberture.com/docs) covers tools, scopes, REST endpoints and OpenAPI.

When new tools ship, ChatGPT and Claude keep their old tool list until you refresh the connector. Settings → Assistants shows when each one is behind; steps: [/docs/updates](https://liberture.com/docs/updates). How the tracking works: [connector updates](docs/assistants/connector-updates.md).

## Tech stack

- **Next.js 16** (App Router), React 19, Tailwind CSS 4, Radix UI, Framer Motion
- **PostgreSQL**, accessed through Prisma for the content and through the `postgres` client for the habit tracker
- **Nostr** sign-in (NIP-07 extensions, NIP-46 remote signers, nsec)
- **MCP and OAuth 2.1** (dynamic client registration, PKCE) for ChatGPT and Claude
- **Live updates:** Postgres `LISTEN/NOTIFY` pushed to the browser over Server-Sent Events

## Development

Use Node.js 24, pnpm 10 and a dedicated PostgreSQL database. From a fresh clone:

```bash
git clone https://github.com/Liberture/liberture.git
cd liberture
pnpm install
cp .env.example .env          # set DATABASE_URL (PostgreSQL)
```

Set `DATABASE_URL` in `.env` to your local database before running:

```bash
pnpm exec prisma db push      # create/update tables
pnpm exec tsx scripts/seed-marketplace-protocols.ts   # protocol library
pnpm dev
```

Open [localhost:3000/tracker/habits](http://localhost:3000/tracker/habits). Run `pnpm test` for the test suite and `pnpm exec tsc --noEmit` for type checking.

Directory records and article bodies live in PostgreSQL. Use the Directory section in the admin panel to create and edit entries, or restore a database backup for a populated local preview.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (shared by Prisma and the tracker) |
| `APP_ORIGIN` | Set the public origin on other hosts so Nostr sign-in can verify the request URL |
| `ADMIN_NOSTR_PUBKEYS` | Optional. Comma-separated hex pubkeys allowed into `/admin` |
| `ADMIN_SECRET` | Optional. Bearer secret for the tracker's admin endpoints |
| `HABIT_TRACKER_TIME_ZONE` | Optional. Default time zone for "today" in the assistant API |
| `RESEND_API_KEY` | Optional. Transactional email |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional. Web Push for reminders and coach check-ins with the app closed (`node scripts/generate-vapid-keys.mjs`). See [push reminders](docs/operations/reminders.md) |
| `REMINDER_SCHEDULER` | Optional. `off` disables the server reminder scheduler |
| `GOOGLE_CALENDAR_ID`, `GOOGLE_CALENDAR_SECRET`, `GOOGLE_CALENDAR_CALLBACK`, `GOOGLE_CALENDAR_KEY`, `GOOGLE_CALENDAR_SYNC` | Optional. [Google Calendar setup](docs/operations/google-calendar.md). Two-way sync requires explicit opt-in on the server and by each user. |

Repository guides for operators, contributors and integration maintainers are in the [documentation index](docs/README.md).

## Project layout

```
app/(site)/        public pages: landing, guides, docs, protocols, directory, pillars…
app/tracker/       the habit tracker
app/api/v1/        assistant REST API (also exposed as MCP tools at /mcp)
app/oauth/         OAuth authorize/token/register for ChatGPT and Claude
components/habits/ tracker, landing, docs and sign-in UI
lib/habits/        tracker logic: storage, streaks, protocols, MCP, OAuth, Nostr
messages/           English and Spanish translations
prisma/            schema (content and habit tables)
```

## Deployment

For production configuration, backup scheduling, and restore checks, see [Production operations](docs/operations/production.md).

Publishing a stable GitHub Release deploys its tagged commit to liberture.com. See the [release procedure](docs/operations/releases.md) and [changelog](CHANGELOG.md). A Docker setup (`Dockerfile`, `compose.liberture-habits.yaml`) runs the same app with its own Postgres.

Reminders that arrive with the app closed need VAPID keys in the server environment; setup, behaviour and testing are in [push reminders](docs/operations/reminders.md).

## Contributing

Browse [open issues](https://github.com/Liberture/liberture/issues) and [milestones](https://github.com/Liberture/liberture/milestones). For a bug, include the steps, expected result, browser and screen size. Use sample data in screenshots and keep private keys and tokens out of reports. See [AGENTS.md](AGENTS.md) for repository conventions.

## License

Liberture is open-source software licensed under the [GNU General Public License v3.0](LICENSE).
