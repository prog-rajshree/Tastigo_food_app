# Tastigo — Resume-ready bullets

**Tastigo — Mood & Budget Food Ordering Platform** | Node.js, Express, MongoDB, Mongoose, JWT, Claude API, Vanilla JS
*(B.Tech minor project, team of four — Backend Developer)*

Pick 3–5 that fit the role:

- Designed and built the REST backend (Node.js/Express/MongoDB) for a food-ordering app: JWT httpOnly-cookie auth, catalogue search with mood/budget/cuisine/diet filters, server-synced cart & favourites, coupons, and order history with live status tracking.
- Built **"Just Feed Me"**, an LLM-powered feature that recommends one dish from user mood, budget and diet; the database enforces hard constraints so the model only ranks valid candidates, with a deterministic fallback and a server-enforced one-swap rule (atomic update, race-tested).
- Made checkout tamper-proof: all pricing computed server-side and a first-order coupon redeemable exactly once per user via a unique-index claim, verified by a concurrent-checkout test.
- Hardened the API with zod validation, bcrypt, per-route rate limits (stricter on the LLM endpoint), Helmet/CSP, regex-escaped search, and ownership-scoped queries that prevent cross-user order access.
- Wrote 25 integration tests (supertest) covering auth, pricing, coupon races, authorization, and LLM guard rails, and wired the existing vanilla-JS UI to the API (guest-cart merge on sign-in, live order polling).
- Built **"The Social Fridge"**, a group-ordering feature: friends split one order with an auto-calculated bill (exact-sum delivery split), and neighbours in a hostel/PG pool orders inside a 7-minute window to unlock 60% off delivery, with one order per member delivered together.
- Engineered the group lifecycle for concurrency: optimistic-concurrency writes (version counter, retries) so simultaneous joins/edits never lose data, an atomic claim so a closing pool places its orders exactly once under concurrent polling, and close-on-read plus a sweeper so pools finish on time without a scheduler dependency.
- Validated concurrency guarantees on real MongoDB after a probe showed a local emulator violated them; 25 integration tests plus DOM-level end-to-end runs of the UI.
- Modelled MongoDB schemas for users, catalogue, orders (price snapshots), coupons and TTL-expiring recommendation sessions with indexes for the hot budget/availability filter.

## Social Fridge, 20-second pitch
"Delivery fees hurt students most, so I built a way to share them. In a hostel pool, neighbours order from one kitchen within seven minutes; three or more unlock 60% off delivery and it arrives as one run. The interesting engineering was concurrency: six people editing at once, and a pool that has to close exactly once. I tested that on real MongoDB after catching my local emulator giving false passes."

## 30-second pitch
"Tastigo helps people stop scrolling. I owned the backend: auth, catalogue, cart, orders and an AI feature called Just Feed Me. The part I'm proudest of is making the AI safe: the database decides what's allowed, the model only chooses among valid dishes, and if it's slow or down we fall back to rules. I also wrote tests for the nasty cases — double-clicked swaps and two checkouts racing for one coupon."
