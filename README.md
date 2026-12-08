# Cityburger® Koper

A Slovenian-first restaurant website and shared operations application. The repository includes Cityburger Control, Kitchen, Floor and a menu import from the restaurant's Slovenian and English websites.

## Run the demo

Use Node.js 24.

```sh
npm ci
npm test
npm run build
CITYBURGER_DEMO=1 npm start
```

Open <http://localhost:3000>. The staff screens are [/admin](http://localhost:3000/admin), [/kuhinja](http://localhost:3000/kuhinja) and [/strezba](http://localhost:3000/strezba). Sign in as `owner`, `kitchen` or `floor` with `cityburger-demo`. The demo shares a local SQLite database. Use fictional names and contact details. Its floor plan and service settings are for demonstration. The menu prices come from Cityburger's published menu.

To try the connected workflow, publish a daily item in Control, create a reservation for its service date with a preorder, approve it and open the kitchen board for that date. A separate order can also be added by phone from Control or placed from the customer menu in demo mode.

Use `CITYBURGER_DEMO=1 npm run dev` for development with hot reload. `npm run import:menu` rebuilds the menu and review report from the two official menu pages. It also accepts two local HTML files for a reproducible offline import.

## Run a restaurant installation

Build once and run the Node service behind HTTPS. Set `CITYBURGER_ORIGIN` to the canonical HTTPS origin and `CITYBURGER_OWNER_PASSWORD` to an initial strong password of at least 12 characters. For a single host, set `CITYBURGER_DATA_DIR` to a persistent volume. For multiple instances, use a dedicated `CITYBURGER_DATABASE_URL` with TLS configured by the database provider. SQLite and PostgreSQL use separate Cityburger tables. The demo mode always uses a separate SQLite database.

The production service begins with public requests disabled. The owner can work through the dashboard using the restaurant's phone channel and configure its real floor plan, hours and capacity. The switches `CITYBURGER_ALLOW_BOOKINGS`, `CITYBURGER_ALLOW_ORDERING` and `CITYBURGER_ALLOW_CATERING` permit their matching Control setting to take effect. For reservation email, provide `RESEND_API_KEY` and a verified `CITYBURGER_EMAIL_FROM`. For deployments behind a known reverse proxy, set `CITYBURGER_TRUST_PROXY` to its addresses or trusted subnet. Set `PORT` to override port 3000.

No live card gateway is included. Cash and card are recorded as payment methods, and staff record settlement independently. The cancellation link is available to the guest on submission and in the emailed receipt when email is configured.

## Vercel

Import the repository with the Vite preset. The static build serves the website, and the Node function handles `/api`. A deployment without database credentials serves the public menu and telephone contact information in preview mode. Staff login and forms that create bookings or orders are unavailable in that mode.

For an operational deployment, provide a dedicated PostgreSQL connection as `CITYBURGER_DATABASE_URL` (or `POSTGRES_URL`), a strong `CITYBURGER_OWNER_PASSWORD` and the canonical `CITYBURGER_ORIGIN`. Enable each public intake setting only after the restaurant's workflow has been configured.

## Project notes

- [Discovery](docs/DISCOVERY.md)
- [Feature parity](docs/FEATURE-PARITY.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Design direction](docs/DESIGN-DIRECTION.md)
- [Data provenance](docs/DATA-PROVENANCE.md)
- [Implementation plan](docs/IMPLEMENTATION-PLAN.md)
- [Menu import report](docs/MENU-IMPORT.md)
