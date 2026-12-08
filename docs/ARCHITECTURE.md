# Architecture

The React application and Node HTTP API share an origin. SQLite provides a local persistent demo and supports durable single-host operation. PostgreSQL can coordinate multiple Node instances on an isolated database. Both adapters serialize state changes, including reservation capacity checks, assigning tables and reducing daily-stock availability. Guest date and time are treated as service wall time in Europe/Ljubljana. UTC timestamps record events.

A pending booking consumes capacity for its reserved duration plus buffer until staff cancels, or the stay ends. Assigned tables are checked separately from aggregate seats. Submitted food lines preserve names, portions, prices and selected modifiers. Payment method and settlement are separate fields.

Opaque session tokens are hashed in storage. Roles limit Control, Floor and Kitchen views. The kitchen receives dish quantities and preparation instructions without guest contact data. The server validates mutations, enforces same-origin requests, rate-limits guest intake, and escapes interface content through React. Application media is served from a dedicated table. Backup and restore the whole database.

Production uses a persistent state store and starts with online ordering, public reservations, and incoming catering submissions closed. The demo is a separate lifecycle with fictional capacity and default accounts.
