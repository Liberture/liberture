# Optional calendar availability

Enable Calendar API in Google Cloud, configure the OAuth consent screen and test users, and create a Web application OAuth client. Register the exact redirect URI `https://liberture.com/api/google-calendar/callback` (local: `http://localhost:3000/api/google-calendar/callback`). Set server-only `GOOGLE_CALENDAR_CALLBACK` to that URI, `GOOGLE_CALENDAR_ID` and `GOOGLE_CALENDAR_SECRET` to the client credentials and `GOOGLE_CALENDAR_KEY` to a persistent random 32-byte base64 key (`openssl rand -base64 32`). Share the key across replicas. Changing it requires reconnection. Restart the server.

Calendar → Google Calendar → Connect Google Calendar requests only `https://www.googleapis.com/auth/calendar.freebusy`. Each connection stores an owner-bound AES-256-GCM encrypted refresh token in `tracker_private`. Access tokens and primary calendar busy intervals are transient. The board requests a week of busy times, or up to six weeks in month view. UI and MCP planning subtract these intervals; no event details are requested. Missing configuration disables sign-in. Refresh failures return `googleAvailability: unavailable` and local-only results.

The event editor’s **Add to Google Calendar** button works independently of this connection. It opens a Google Calendar draft with the title, time range and optional location in the URL. The user must save it in Google. Subsequent changes to either event stay separate.

Disconnect removes the local credential and requests Google revocation. If revocation fails, remove the connection under Google Account → Security → Third-party connections. Disconnect before retiring credentials or deleting the account (account deletion cascades local records).
