# Bistro Kóšta feature parity

| Workflow | Bistro Kóšta | Cityburger |
| --- | --- | --- |
| Public site | Slovenian site, menu, daily offers and gallery | Slovenian-first site and English toggle, official bilingual menu, daily service, catering and visit information |
| Booking | Date, party, service slots, capacity and optional preorder | Capacity at overlap checkpoints, table allocation, pending approval, accessibility notes and token cancellation |
| Phone desk | Staff creates or edits reservations | Floor and control can create phone bookings, assign tables and move through service |
| Menu data | Standing dishes and date-based daily dishes with price snapshots | Full source import, variants and allergens, checkout snapshots, daily drafts, copy and scheduled publish |
| Kitchen | Polling, preordered portions and service tickets with restricted guest data | Separate order and preorder tickets with time, quantity, instructions and operational stages |
| Storage | SQLite and Postgres, one transactional JSON row | Isolated SQLite and Postgres, serialized updates and separate data, sessions and rate limits |
| Authentication | Owner and kitchen shared role passwords | Individual staff accounts with owner, kitchen and floor roles |
| Reporting | Overview, period summaries and service charts | Date-filtered restaurant metrics, activity log and item totals derived from completed orders |
| Media | Owner uploads and reorders gallery, uploads stored in database | Approved local campaign imagery and image upload for catalogue and daily menu |
| Notifications | Resend confirmation, failure and retry | Request and confirmation events, operator-visible delivery state, secure cancellation link |
| Deployment | Vercel functions, static public assets, SQLite locally | Node service and static app in one build, optional isolated Postgres |
