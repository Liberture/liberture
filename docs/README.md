# Liberture documentation

For local setup, start with the [repository README](../README.md). For the published REST and MCP reference, see the [API docs](https://liberture.com/docs).

## Operations

- [Releases and versioning](operations/releases.md) explains how to tag and publish a production release.
- [Production operations](operations/production.md) covers deployment, sign-in, third-party services, database backups and restore checks.
- [Reminders](operations/reminders.md) covers Web Push configuration, delivery and troubleshooting.

## Google Calendar

- [Technical specification](design/google-calendar.md) defines what syncs, whose credentials are used and how concurrent edits are handled.
- [Setup and recovery](operations/google-calendar.md) covers Google Cloud, OAuth scopes, server configuration and rollback.
- [Developer audit checklist](operations/google-calendar-audit.md) includes automated tests and the live acceptance checks required before enabling sync.
- [Full two-way sync proposal](design/google-calendar-full-sync.md) covers background updates, webhooks, conflict recovery, offline editing and optional todo and assistant scheduling. These features are planned.

## Assistants

- [Connector updates](assistants/connector-updates.md) explains when ChatGPT and Claude need to refresh their tool lists.
- [Catalog images](assistants/catalog-images.md) describes the image resources returned by MCP tools.
- [Assistant skills](../skills/README.md) documents the installable packages.

## Site and directory

- [Content and search](content/README.md) identifies the directory tools and the sources for search metadata.
- [Brand assets](design/brand.md) lists the logos, pillar icons and design tokens.
- [Screenshots](images/README.md) and [Reddit outreach notes](content/reddit.md) pair short project introductions with demo images.
- [Topographic patterns](design/patterns/topographic-pattern-guide.md) describes the six background illustrations.
