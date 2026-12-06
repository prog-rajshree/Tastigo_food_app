# Tastigo — Food that fits your mood & budget

Full-stack food ordering app. **Node + Express + MongoDB (Mongoose)** backend serving a vanilla HTML/CSS/JS frontend.
Smart Filter (mood, budget, cuisine, diet), real accounts, server-synced cart & favourites, coupons, orders with live
tracking, **Just Feed Me** (an LLM-powered "pick one dish for me" feature with a server-enforced single swap), and
**The Social Fridge** (split-bill tables and hostel/PG delivery pools).

## Quick start

Requirements: Node 18.18+ and a MongoDB (local install or a free MongoDB Atlas cluster).

```bash
npm install
cp .env.example .env        # then edit .env (see below)
npm run seed                # loads 18 restaurants, 54 dishes, coupon TASTY100 (safe to re-run)
npm run dev                 # http://localhost:5000
```

Open http://localhost:5000 — the same server serves the frontend and the API (same origin: no CORS setup, cookies just work).

### `.env`

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | Local `mongodb://127.0.0.1:27017/tastigo` or your Atlas connection string |
| `JWT_SECRET` | Long random string (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`). Required, 32+ chars in production |
| `ANTHROPIC_API_KEY` | For Just Feed Me. **Leave empty to use the built-in rule-based fallback** — the app still works |
| `LLM_MODEL` | Defaults to `claude-haiku-5-5` (fast/cheap). Change if your account uses another model |
| `ORDER_STEP_SECONDS` | Demo tracking speed: seconds between confirmed → preparing → out for delivery → delivered (default 45) |
| `POOL_WINDOW_SECONDS` | How long a hostel/PG pool stays open. Default 420 (7 minutes). Set 60 to demo it quickly |

## Tests

```bash
npm test     # 25 integration tests (auth, filters, cart, pricing, coupon race, orders/IDOR, Just Feed Me, Social Fridge)
```
Tests use a separate database (`tastigo_test`, override with `TEST_MONGODB_URI`) and never call the paid LLM API.

## Project structure

```
tastigo/
├── public/                  frontend (index.html, styles.css, script.js, social.js, api.js, images/)
├── server/
│   ├── src/
│   │   ├── config/          env validation, DB connection
│   │   ├── models/          User, Restaurant, Food, Order, Coupon, CouponRedemption, JfmSession, Group
│   │   ├── middleware/      auth (JWT cookie), validation (zod), rate limits, error handling
│   │   ├── routes/          auth, catalog, me (cart/favourites), orders, justFeedMe, groups
│   │   ├── services/        pricing, orderStatus, justFeedMe, llm, groups, groupRules
│   │   └── seed/            seed.js + data/*.json (your original catalogue)
│   └── tests/           api.test.js, groups.test.js
└── docs/                    ARCHITECTURE_DECISIONS.md, RESUME_BULLETS.md, tastigo.postman_collection.json
```

## API overview

| Method & path | Auth | What it does |
|---|---|---|
| `POST /api/auth/register` · `login` · `logout` | – | Account + httpOnly JWT cookie |
| `GET /api/auth/me` · `PATCH /api/auth/me` | ✔ | Profile, saved delivery address |
| `GET /api/restaurants` · `/api/restaurants/:id` | – | Restaurants (with menu on detail) |
| `GET /api/foods?search&mood&cuisine&diet&maxPrice&restaurantId` | – | Filtered dishes |
| `GET/PUT /api/cart` · `GET/PUT /api/favorites` | ✔ | Server-stored cart & favourites |
| `POST /api/orders/quote` | ✔ | Server-computed totals + coupon preview |
| `POST /api/orders` | ✔ | Place order (COD or demo online) |
| `GET /api/orders` · `/:orderNo` · `POST /:orderNo/cancel` | ✔ | History, live status, cancel while "confirmed" |
| `POST /api/just-feed-me` · `POST /api/just-feed-me/:token/swap` | optional | One dish, one swap |
| `POST /api/groups` | ✔ | Start a `pool` (hostel/PG) or `table` (split bill) |
| `GET /api/groups/open` · `/mine` · `/:code` | ✔ | Pools open in your building · your groups · one group (non-members get a summary only) |
| `POST /api/groups/:code/join` · `/leave` | ✔ | Join with a code / leave |
| `PUT /api/groups/:code/items` | ✔ | Set MY items, payment method and room |
| `POST /api/groups/:code/place` · `/cancel` | ✔ (host) | Place the table / close a pool early · cancel |

Import `docs/tastigo.postman_collection.json` into Postman to try them (Postman keeps the auth cookie for you).

## The Social Fridge

Two ways to order together (both need an account, both are single-restaurant):

**🍕 Table: split with friends ("order for 2")**
- The host creates a table; friends join with a 6-character code or a link (WhatsApp share button included).
- Everyone adds **their own** items. There is **one** delivery fee for the table (free if the *combined* subtotal is ₹399+), split equally. Rupee remainders go to the first members, so the shares add up exactly.
- Host places it; each person gets their own order and pays their own share (COD or demo online).

**🏠 Hostel / PG pool**
- Save your hostel/PG name once. Anyone in the same building (matched ignoring case/punctuation) sees open pools under **Happening now**.
- A pool is open for **7 minutes**. If **3 or more people** have items when it closes, everyone's delivery fee is **60% off** (₹35 → ₹14) and the orders go out as one delivery run with the same live status.
- If fewer than 3 people have items when the window ends, nothing is ordered and nobody is charged.
- The server closes overdue pools by itself (a 15 s sweeper plus close-on-read), so it works even if no one has the page open.

Rules: max 10 people per pool / 8 per table; the host can cancel or (pool) close early; group orders can't be cancelled individually, so nobody can pull out after the discount is locked in; coupons are not applied to group orders.

## Business rules

- Delivery fee ₹35, free from ₹399 (same as the original UI).
- Coupon `TASTY100`: ₹100 off, **first order only**, redeemable once per account.
- Prices are always computed on the server; the client only sends item ids, quantities and a coupon code.
- Cancel is allowed only while an order is still "confirmed".

## Notes & limitations

- **Pools match by building *name* (free text).** Typos create separate buildings. A real launch needs a verified building list (and ideally map coordinates). Neighbours only see first names, never rooms or addresses of other members.
- **Pools are per restaurant**: the data has no locations, so "same area" is modelled as "same kitchen, one rider". With coordinates you could pool across nearby kitchens.
- **Delivery tracking is simulated** from elapsed time (no real riders/restaurants). Swap `computeStatus` for a DB field when you add a restaurant app.
- **"Nearby kitchens"**: the data has no coordinates, so Just Feed Me uses *top-rated kitchens* (rating ≥ 4.5) instead. Add geo fields + a `2dsphere` index to make it truly local.
- Payments are demo-only (COD, or "online" marked paid). Razorpay would plug into `routes/orders.js`.
- Catalogue filtering in the browser is client-side over the full 54-item list for instant results; the API supports the same filters for bigger catalogues.
- Images: your local photos are served from `/images`; the rest still load from external URLs. For production, download them into `public/images`.
