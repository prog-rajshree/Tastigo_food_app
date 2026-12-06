# Tastigo — Architecture Decisions (interview notes)

Each entry: **decision → why → trade-off → how you'd say it in an interview.**

## 1. One Express server serves both API and frontend
- **Why:** Same origin means no CORS configuration and the auth cookie works without cross-site cookie settings.
- **Trade-off:** Frontend and API deploy together. Fine at this scale; a CDN + separate API would be the next step.
- **Say:** "I kept it same-origin to shrink the attack surface — no CORS allow-list to get wrong, and SameSite cookies do the CSRF work."

## 2. JWT in an httpOnly, SameSite=Lax cookie (not localStorage)
- **Why:** JS can't read an httpOnly cookie, so an XSS bug can't exfiltrate the session. SameSite=Lax stops cross-site POSTs carrying it. Mutations only accept `application/json`, which a plain HTML form can't send.
- **Trade-off:** Stateless JWT can't be revoked before expiry (7 days). Logout clears the cookie but a stolen token stays valid until expiry. Next step: short-lived access token + refresh token with a server-side revocation list.
- **Say:** "I picked cookie storage for XSS resistance and I can tell you exactly what I'd add for revocation."

## 3. The server is the only thing that computes prices
- **Why:** The client sends `{id, qty}` and a coupon code. Totals, delivery fee and discounts are recomputed in `services/pricing.js` at quote *and* at checkout. A test sends a fake `price: 1` and proves it is ignored.
- **Say:** "Never trust the client for money. The same function backs the cart preview and the order, so they can't drift."

## 4. Coupon redemption is race-safe
- **Problem:** "First order only" checked with a count query can be beaten by two simultaneous checkouts.
- **Solution:** A `CouponRedemption` collection with a unique `(user, code)` index. The order route *claims* the coupon first; the duplicate-key error is the guard. If order creation fails afterwards, the claim is released. A test fires two concurrent checkouts and asserts exactly one succeeds.
- **Story:** I first tried a partial unique index on orders; my test database didn't support it. A plain unique index on a small collection was both more portable and easier to reason about.
- **Trade-off:** Two writes instead of one, without a multi-document transaction (needs a replica set). The compensating delete covers the failure path.

## 5. Cart & favourites live on the User document
- **Why:** Bounded (max 30 lines), always read with the user, written as a unit → one read, atomic update, no joins. They reference dishes by the stable numeric catalogue id the frontend already used.
- **Trade-off:** Not shareable/analysable as separate collections. If carts needed analytics or abandonment emails, I'd split a `Cart` collection.
- **Sync model:** The client PUTs its whole cart (debounced). The server drops unknown dishes and caps quantities, and the client adopts the server's answer. Guest carts merge on sign-in using max-per-item, so repeating the merge can't inflate quantities.

## 6. Orders snapshot items and prices
- **Why:** Menu edits must not rewrite order history. Items store name/price/restaurant at purchase time. Orders are always queried by `{orderNo, user}`, so one user can never read another's order (no IDOR) — covered by a test.

## 7. Order tracking is derived from time, not stored
- **Why:** There's no restaurant or rider app yet. `computeStatus(createdAt, now)` is a pure function, so there are no cron jobs, no websockets and no stale state; the UI polls every 8 s while the modal is open.
- **Trade-off:** It's a simulation. The seam is one function; replace it with a stored status when real actors exist.

## 8. Just Feed Me: LLM *chooses*, the database *constrains*
- **Flow:** MongoDB applies the hard rules (budget, diet, availability, not-already-shown, prefer kitchens rated ≥ 4.5) and yields ≤ 12 candidates. The LLM only picks among them and writes a one-line reason. The returned id is validated against the candidate list.
- **Why:** An LLM can't recommend something over budget or the wrong diet, because it never sees such dishes. The user's free-text note is treated as untrusted data (system prompt says ignore instructions inside it) and a test proves an injection attempt can't break the constraints.
- **Fallback:** If the key is missing, the call times out (12 s) or the output is invalid, a deterministic rule-based scorer answers. The UI labels the result "AI pick" vs "Smart pick" honestly.
- **One swap, enforced server-side:** Sessions are stored (random 128-bit token, 1-day TTL). The swap uses an atomic `findOneAndUpdate({swapUsed:false})`, so three concurrent swap requests consume exactly one swap (tested).
- **Cost control:** its own rate limit (20 / 15 min) because each call costs money.
- **Say:** "I treat the model as a ranker inside guard rails, not as the source of truth, and I can degrade gracefully when it's down."

## 9. Validation, errors, and rate limiting
- zod schemas on every input; unknown/invalid → 400 with field messages. Search input is regex-escaped. JSON body limit 20 KB.
- Login returns one generic error for wrong email or password, and does equal bcrypt work for unknown emails (timing).
- Auth endpoints 20 req / 15 min; whole API 600 / 15 min. Helmet sets security headers incl. a CSP.
- Registration does reveal "email already exists" (UX over enumeration-resistance); I'd note that trade-off.

## 10. What I tested, and how
25 integration tests with supertest against **real MongoDB 8**: auth flows, filters (incl. regex injection), cart sync, pricing tamper-proofing, coupon rules and the concurrency race, order ownership, cancel rules, Just Feed Me constraints/one-swap/concurrency/prompt-injection, and the whole Social Fridge. Plus DOM-level end-to-end runs of the real frontend against the live server.
- **Honest limits:** the LLM path was exercised only through its fallback (no API key in my environment).

## 11. The Social Fridge (group ordering)
**Model.** One `Group` collection with `kind: 'pool' | 'table'`. Members are embedded (max 10), so a group is a single read. Each member ends up with their **own `Order`** (linked by `group`), which means payment, history, tracking and receipts all reuse the existing order code. Group orders can't be cancelled individually: one person leaving after the discount is locked in would change everyone else's price.

**Pricing lives in pure functions** (`groupRules.js`): the pool charges each member 40% of the delivery fee they'd have paid alone; the table charges ONE fee on the combined subtotal and splits it equally with the rupee remainder given to the first members, so shares always sum exactly to the fee (tested). Prices are re-read from the menu at close time, and members whose items vanished are dropped instead of failing the whole group.

**Concurrency is the hard part.** Six people joining and editing at once must not lose updates, and a closing pool must place its orders exactly once even if five clients poll at the same instant.
- *Optimistic concurrency:* every change loads the group, builds the new state in memory, and writes it only if `rev` is unchanged, otherwise retries (6 times). It needs no transactions, so it works on Atlas free tier and standalone servers.
- *Exactly-once close:* `findOneAndUpdate({status:'open'} -> 'processing')` is the claim. Only the request that wins places orders; a per-(group,user) existence check makes placement idempotent.
- *Closing without a scheduler:* overdue pools close on any read, plus a 15-second sweeper. Correctness never depends on the timer (close-on-read) and the timer only makes it prompt.

**Story worth telling (a test-environment lesson).** My first run of the concurrency tests failed on my local stand-in database, so I wrote a 30-round probe: with 6 simultaneous conditional updates on one document, FerretDB's SQLite mode let several "win" in 29 of 30 rounds, while real MongoDB let exactly one win in all 30. The lesson was that a green test only means something if the test database provides the guarantee your code relies on. I installed a real `mongod`, re-ran everything, and it passed three runs in a row. It also taught me my earlier JFM/coupon concurrency tests had been passing by luck on the stand-in.

**Privacy.** Non-members get a summary only (restaurant, host first name, counts). Members see first names and the items of people in their own group. Rooms/addresses of others are never exposed outside the group, and each member sees only their own order number.

**Trade-offs / next steps.** Pools match on a free-text building name (needs a verified list or geohash); pools are per restaurant (no coordinates for "same area"); no payment holds (COD/demo only); polling every 4 s instead of websockets or SSE (simple and fine at this scale).

## Stories worth telling

## Stories worth telling
1. **The bug my own tests caught:** a router-level `requireAuth` in the cart router silently intercepted every `/api` route mounted after it — Just Feed Me and unknown routes returned 401. Fixed by attaching auth per route. Lesson: middleware mounted on a shared prefix leaks.
2. **Partial index → redemption collection** (decision 4).
3. **Making the LLM safe to ship** (decision 8).
4. **"Green tests on the wrong database"** (decision 11): proving a concurrency guarantee with a probe, then testing on real MongoDB.
