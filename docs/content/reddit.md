# Sharing Liberture on Reddit

Start with one community and answer questions before trying another. Check the linked rules and pinned threads on posting day. Use your own wording, disclose that you built Liberture, and attach at most one screenshot. Where links are allowed, add [source](https://github.com/Liberture/liberture) for developers or [the tracker](https://liberture.com/tracker/habits) for testers.

## First picks

### [r/SideProject](https://www.reddit.com/r/SideProject/about/rules) · [Week](../images/week.png)

**I built a habit tracker that lets me check off yesterday’s walk by voice**

I made Liberture so I could say “I walked after lunch yesterday” to Claude or ChatGPT and see the right box ticked. You can also just tap the grid. Which would you actually use?

### [r/mcp](https://www.reddit.com/r/mcp/about/) · Showcase flair · [Permissions](../../public/screenshots/en/assistant-permissions.webp)

**My MCP server lets an assistant log a habit without permission to delete it**

I built Liberture’s OAuth connector. Try asking “What’s left today?” then “Mark yesterday’s walk done.” The week grid updates while it’s open. Would you give an assistant permission to edit past days separately from today? [Tool reference](https://liberture.com/docs)

### [r/alphaandbetausers](https://www.reddit.com/r/alphaandbetausers/about/rules) · [Matrix](../images/matrix.png)

**Can you log a missed check-in without a walkthrough?**

I’m testing onboarding for Liberture, my open-source habit tracker. Sign in with a Nostr key (you can create one in the app), add a habit, then mark it done yesterday. Where did you hesitate?

## More targeted audiences

Confirm project posts are welcome first, especially in the regional and productivity communities. Use a dedicated feedback thread if provided.

### [r/productivityapps](https://www.reddit.com/r/productivityapps/about/rules) · [Matrix](../images/matrix.png)

**Would you rather see a streak or three months of check-ins?**

I built both into Liberture. A streak tells me I missed yesterday, but the grid can show me I miss almost every Thursday. Which view would you open first?

### [r/devsarg](https://www.reddit.com/r/devsarg/about/rules) · [Ledger](../images/ledger.png)

**¿Cómo mostrarían un historial en pesos, dólares y BTC?**

En Liberture, mi proyecto de código abierto, armé un gráfico que convierte los saldos de cada día al cambio de hoy. Sirve para ver movimientos, pero no refleja cuánto valían ese día. ¿Cómo distinguirían las dos vistas?

### [r/nostr](https://www.reddit.com/r/nostr/about/rules) · Text only

**How would you introduce Nostr keys in a habit tracker?**

I built Liberture with Nostr sign-in. Someone who just wants to log a walk can create a key in the app, but now they need a backup. What would you want explained before that first check-in?

### [r/webdev](https://www.reddit.com/r/webdev/about/rules) · Saturday feedback only, if eligible · Text only

**How would you make a dense habit grid usable on a phone?**

I built Liberture in Next.js. Day and Week both let you log habits, but Week also lets you fix past dates. On a narrow screen, would you keep seven columns or show fewer days with larger tap targets?

### [r/opensource](https://www.reddit.com/r/opensource/about/rules) · Weekly showcase only

Write the comment yourself. Mention your role, GPL-3.0-only, where to run it locally, and one specific contribution you need. Link the repository if permitted. Skip the image.

### [r/selfhosted](https://www.reddit.com/r/selfhosted/about/rules) · Hold until a clean deployment is documented

The current Compose file assumes an existing deployment. First verify a fresh install, backup and restore. Then share the actual steps and resource use alongside this question: “I maintain Liberture, a Next.js and PostgreSQL habit tracker. Which part of the setup would you need automated before running it at home?”
