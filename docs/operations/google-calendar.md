# Optional calendar availability

Enable Calendar API in Google Cloud, configure the OAuth consent screen and test users, and create a Web application OAuth client. Register the exact redirect URI `https://liberture.com/api/google-calendar/callback` (local: `http://localhost:3000/api/google-calendar/callback`). Set server-only `GOOGLE_CALENDAR_CALLBACK` to that URI, `GOOGLE_CALENDAR_ID` and `GOOGLE_CALENDAR_SECRET` to the client credentials and `GOOGLE_CALENDAR_KEY` to a persistent random 32-byte base64 key (`openssl rand -base64 32`). Share the key across replicas. Changing it requires reconnection. Restart the server.

Calendar → Plan my day → Connect requests only `https://www.googleapis.com/auth/calendar.freebusy`. Each connection stores an owner-bound AES-256-GCM encrypted refresh token in `tracker_private`. Access tokens and primary calendar busy intervals are transient. UI and MCP planning subtract these intervals; no event details are requested. Missing configuration disables the integration. Refresh failures return `googleAvailability: unavailable` and local-only results.

Disconnect removes the local credential and requests Google revocation. If revocation fails, remove the connection under Google Account → Security → Third-party connections. Disconnect before retiring credentials or deleting the account (account deletion cascades local records).
