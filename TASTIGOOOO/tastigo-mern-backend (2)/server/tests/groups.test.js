process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/tastigo_test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123';
process.env.ANTHROPIC_API_KEY = '';
process.env.ORDER_STEP_SECONDS = '1000';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { connectDB } = require('../src/config/db');
const { createApp } = require('../src/app');
const { seed } = require('../src/seed/seed');
const Group = require('../src/models/Group');
const Order = require('../src/models/Order');
const Food = require('../src/models/Food');
const rules = require('../src/services/groupRules');
const groupsSvc = require('../src/services/groups');

let app;
let rid; // a restaurant id
let dishes; // cheap dishes from that restaurant

before(async () => {
  await connectDB();
  await mongoose.connection.dropDatabase();
  await Promise.all([Order.init(), Group.init(), require('../src/models/User').init(), require('../src/models/CouponRedemption').init()]);
  await seed();
  app = createApp();
  const foods = await Food.find().sort({ id: 1 }).lean();
  rid = foods[0].restaurantId;
  dishes = foods.filter((f) => f.restaurantId === rid).sort((a, b) => a.price - b.price);
});
after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

let n = 0;
async function user(name = 'Asha Verma') {
  const a = request.agent(app);
  const res = await a.post('/api/auth/register').send({ name, email: `g${Date.now()}${n++}@t.com`, password: 'password123' });
  assert.equal(res.status, 201);
  return a;
}
const make = (a, body) => a.post('/api/groups').send(body);
const items = (a, code, list, extra = {}) => a.put(`/api/groups/${code}/items`).send({ items: list, ...extra });

/* ---------- pure rules ---------- */

test('rules: building normalisation, pool fee, table split sums exactly', () => {
  assert.equal(rules.normalizeBuilding('  Raj PG,  Pratap-Nagar '), 'raj pg pratap nagar');
  assert.equal(rules.normalizeBuilding('raj pg pratap nagar'), 'raj pg pratap nagar');

  assert.deepEqual(rules.poolFee(200, true), { deliveryFee: 14, deliverySaving: 21 }); // 35 -> 14 (60% off)
  assert.deepEqual(rules.poolFee(200, false), { deliveryFee: 35, deliverySaving: 0 });
  assert.deepEqual(rules.poolFee(500, true), { deliveryFee: 0, deliverySaving: 0 }); // already free

  const two = rules.splitTableDelivery([150, 150]); // 300 < 399 -> fee 35 -> 18 + 17
  assert.equal(two.reduce((s, x) => s + x.deliveryFee, 0), 35);
  assert.deepEqual(two.map((x) => x.deliveryFee), [18, 17]);
  const free = rules.splitTableDelivery([250, 250]); // 500 >= 399 -> free for everyone
  assert.deepEqual(free.map((x) => x.deliveryFee), [0, 0]);
  const three = rules.splitTableDelivery([100, 100, 100]);
  assert.equal(three.reduce((s, x) => s + x.deliveryFee, 0), 35);
});

/* ---------- pool ---------- */

test('pool: needs a building; neighbours find it; other buildings and non-members see only a summary', async () => {
  const host = await user('Rahul Sharma');
  assert.equal((await make(host, { kind: 'pool', restaurantId: rid })).status, 400);

  const created = await make(host, { kind: 'pool', restaurantId: rid, building: 'Raj PG, Pratap Nagar', room: 'B-12' });
  assert.equal(created.status, 201);
  const g = created.body.group;
  assert.match(g.code, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(g.kind, 'pool');
  assert.ok(g.secondsLeft > 400 && g.secondsLeft <= 420);
  assert.equal(g.discountPercent, 60);
  assert.equal(g.members.length, 1);

  const neighbour = await user('Priya Singh');
  const open = await neighbour.get('/api/groups/open?building=' + encodeURIComponent('raj pg pratap nagar'));
  assert.equal(open.body.pools.length, 1);
  assert.equal(open.body.pools[0].code, g.code);
  assert.equal(open.body.pools[0].joined, false);
  assert.equal(open.body.pools[0].members, undefined); // summary only: no member list for non-members
  assert.equal(open.body.pools[0].host, 'Rahul');

  const elsewhere = await neighbour.get('/api/groups/open?building=' + encodeURIComponent('Some Other Hostel'));
  assert.equal(elsewhere.body.pools.length, 0);
  assert.equal((await neighbour.put(`/api/groups/${g.code}/items`).send({ items: [{ id: dishes[0].id, qty: 1 }] })).status, 403);
  assert.equal((await neighbour.post(`/api/groups/${g.code}/join`).send({ room: 'A-3' })).status, 200);
  assert.equal((await neighbour.post(`/api/groups/${g.code}/join`).send({})).status, 200); // idempotent
});

test('pool: 3 people unlock 60% off delivery; one order each, same timeline, cannot cancel', async () => {
  const [a, b, c] = [await user('Aman Jain'), await user('Bhavya Rao'), await user('Chirag Mehta')];
  const g = (await make(a, { kind: 'pool', restaurantId: rid, building: 'Sunrise Hostel' })).body.group;
  for (const [u, room] of [[b, 'R2'], [c, 'R3']]) await u.post(`/api/groups/${g.code}/join`).send({ room });

  // Before enough people have items: not unlocked, projected fee is the normal ₹35
  await items(a, g.code, [{ id: dishes[0].id, qty: 1 }]);
  let view = (await items(b, g.code, [{ id: dishes[0].id, qty: 1 }])).body.group;
  assert.equal(view.unlocked, false);
  assert.equal(view.needMore, 1);
  assert.equal(view.me.deliveryFee, dishes[0].price >= 399 ? 0 : 35);

  view = (await items(c, g.code, [{ id: dishes[0].id, qty: 1 }], { paymentMethod: 'demo_online', room: 'R3-bed2' })).body.group;
  assert.equal(view.unlocked, true);
  assert.equal(view.me.deliveryFee, 14);
  assert.equal(view.me.deliverySaving, 21);

  assert.equal((await b.post(`/api/groups/${g.code}/place`)).status, 403); // only the host closes early
  const placed = await a.post(`/api/groups/${g.code}/place`);
  assert.equal(placed.status, 200);
  assert.equal(placed.body.group.status, 'ordered');
  assert.equal(placed.body.group.orderNos.length, 1); // each member sees THEIR order number

  const orders = await Order.find({ group: (await Group.findOne({ code: g.code }))._id }).lean();
  assert.equal(orders.length, 3);
  assert.ok(orders.every((o) => o.pricing.deliveryFee === 14 && o.pricing.deliverySaving === 21 && o.groupKind === 'pool'));
  assert.ok(orders.some((o) => o.address === 'R3-bed2, Sunrise Hostel'));
  assert.ok(orders.some((o) => o.paymentStatus === 'paid'));

  const mine = (await c.get('/api/orders')).body.orders[0];
  assert.equal(mine.groupKind, 'pool');
  assert.equal(mine.canCancel, false);
  assert.equal((await c.post(`/api/orders/${mine.orderNo}/cancel`)).status, 409);

  // closed groups reject edits
  assert.equal((await items(a, g.code, [{ id: dishes[0].id, qty: 2 }])).status, 409);
});

test('pool: window expiry with only 2 people places nothing; closing is lazy on read', async () => {
  const [a, b] = [await user('Dev Patel'), await user('Esha Gupta')];
  const g = (await make(a, { kind: 'pool', restaurantId: rid, building: 'Lonely Hostel' })).body.group;
  await b.post(`/api/groups/${g.code}/join`).send({});
  await items(a, g.code, [{ id: dishes[0].id, qty: 1 }]);
  await items(b, g.code, [{ id: dishes[0].id, qty: 1 }]);

  await Group.updateOne({ code: g.code }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  const view = (await a.get(`/api/groups/${g.code}`)).body.group;
  assert.equal(view.status, 'expired');
  assert.equal(await Order.countDocuments({ group: (await Group.findOne({ code: g.code }))._id }), 0);
  assert.equal((await items(a, g.code, [{ id: dishes[0].id, qty: 2 }])).status, 409);
});

test('pool: overdue pool with 3 people closes exactly once even under concurrent reads', async () => {
  const us = [await user('Farhan Ali'), await user('Gita Nair'), await user('Hari Om')];
  const g = (await make(us[0], { kind: 'pool', restaurantId: rid, building: 'Race Hostel' })).body.group;
  for (const u of us.slice(1)) await u.post(`/api/groups/${g.code}/join`).send({});
  for (const u of us) await items(u, g.code, [{ id: dishes[0].id, qty: 1 }]);

  await Group.updateOne({ code: g.code }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  const reads = await Promise.all([...us, ...us].map((u) => u.get(`/api/groups/${g.code}`)));
  assert.ok(reads.every((r) => r.status === 200));
  const gid = (await Group.findOne({ code: g.code }))._id;
  assert.equal(await Order.countDocuments({ group: gid }), 3); // not 6, not 9
  assert.equal((await Group.findById(gid)).status, 'ordered');

  await groupsSvc.sweepDueGroups(); // the sweeper must not double-place either
  assert.equal(await Order.countDocuments({ group: gid }), 3);
});

test('pool: concurrent joins and item edits do not lose updates', async () => {
  const host = await user('Isha Kapoor');
  const g = (await make(host, { kind: 'pool', restaurantId: rid, building: 'Busy Hostel' })).body.group;
  const crowd = await Promise.all(Array.from({ length: 6 }, (_, i) => user(`Person${i} Test`)));
  const joined = await Promise.all(crowd.map((u) => u.post(`/api/groups/${g.code}/join`).send({})));
  assert.ok(joined.every((r) => r.status === 200), joined.map((r) => r.status).join());
  const edits = await Promise.all(crowd.map((u) => items(u, g.code, [{ id: dishes[0].id, qty: 2 }])));
  assert.ok(edits.every((r) => r.status === 200), edits.map((r) => r.status + ':' + (r.body.error || '')).join());
  const doc = await Group.findOne({ code: g.code }).lean();
  assert.equal(doc.members.length, 7);
  assert.equal(doc.members.filter((m) => m.items.length === 1 && m.items[0].qty === 2).length, 6);
});

test('pool: group size cap, wrong-restaurant items, bad codes', async () => {
  const host = await user('Jai Singh');
  const other = (await Food.findOne({ restaurantId: { $ne: rid } }).lean());
  const g = (await make(host, { kind: 'pool', restaurantId: rid, building: 'Cap Hostel' })).body.group;
  const bad = await items(host, g.code, [{ id: other.id, qty: 1 }]);
  assert.equal(bad.status, 400);
  assert.equal(bad.body.code, 'WRONG_RESTAURANT');
  assert.equal((await items(host, g.code, [{ id: 99999, qty: 1 }])).status, 400);
  assert.equal((await host.get('/api/groups/NOPE')).status, 400);
  assert.equal((await host.get('/api/groups/ABCDEF')).status, 404);
  assert.equal((await request(app).get('/api/groups/open')).status, 401);

  const crowd = await Promise.all(Array.from({ length: 9 }, (_, i) => user(`Cap${i} Person`)));
  for (const u of crowd) await u.post(`/api/groups/${g.code}/join`).send({});
  const late = await user('Late Joiner');
  assert.equal((await late.post(`/api/groups/${g.code}/join`).send({})).status, 409); // 10 max
});

test('pool: leave and host cancel', async () => {
  const [host, guest] = [await user('Kiran Das'), await user('Lata Roy')];
  const g = (await make(host, { kind: 'pool', restaurantId: rid, building: 'Leave Hostel' })).body.group;
  await guest.post(`/api/groups/${g.code}/join`).send({});
  assert.equal((await host.post(`/api/groups/${g.code}/leave`)).status, 400); // host cannot just leave
  assert.equal((await guest.post(`/api/groups/${g.code}/leave`)).status, 200);
  assert.equal((await host.get(`/api/groups/${g.code}`)).body.group.members.length, 1);
  assert.equal((await guest.post(`/api/groups/${g.code}/cancel`)).status, 403);
  assert.equal((await host.post(`/api/groups/${g.code}/cancel`)).body.group.status, 'cancelled');
  assert.equal((await host.get('/api/groups/open?building=Leave Hostel')).body.pools.length, 0);
});

/* ---------- table (split bill) ---------- */

test('table: split delivery equally, host places, one order per person', async () => {
  const [host, friend] = [await user('Meera Joshi'), await user('Nikhil Bose')];
  const g = (await make(host, { kind: 'table', restaurantId: rid, address: 'Flat 4B, Malviya Nagar' })).body.group;
  assert.equal(g.kind, 'table');
  assert.equal(g.discountPercent, 0);
  await friend.post(`/api/groups/${g.code}/join`).send({ room: 'Guest' });

  // too few people with items -> cannot place
  await items(host, g.code, [{ id: dishes[0].id, qty: 1 }]);
  const early = await host.post(`/api/groups/${g.code}/place`);
  assert.equal(early.status, 400);
  assert.equal(early.body.code, 'NOT_ENOUGH_MEMBERS');

  const view = (await items(friend, g.code, [{ id: dishes[1].id, qty: 1 }])).body.group;
  const subs = view.members.map((m) => m.subtotal);
  const combined = subs.reduce((a, b) => a + b, 0);
  const fee = combined >= 399 ? 0 : 35;
  assert.equal(view.members.reduce((s, m) => s + m.deliveryFee, 0), fee); // shares add up exactly
  assert.ok(view.members.every((m) => m.total === m.subtotal + m.deliveryFee));

  assert.equal((await friend.post(`/api/groups/${g.code}/place`)).status, 403);
  const placed = await host.post(`/api/groups/${g.code}/place`);
  assert.equal(placed.status, 200);
  assert.equal(placed.body.group.status, 'ordered');

  const o1 = (await host.get('/api/orders')).body.orders[0];
  const o2 = (await friend.get('/api/orders')).body.orders[0];
  assert.equal(o1.groupKind, 'table');
  assert.equal(o1.pricing.deliveryFee + o2.pricing.deliveryFee, fee);
  assert.equal(o2.address, 'Guest, Flat 4B, Malviya Nagar');
});

test('table: a big combined order gets free delivery for everyone', async () => {
  const [host, friend] = [await user('Om Prakash'), await user('Pooja Iyer')];
  const g = (await make(host, { kind: 'table', restaurantId: rid, address: 'Vaishali Nagar, Jaipur' })).body.group;
  await friend.post(`/api/groups/${g.code}/join`).send({});
  const dish = dishes[0];
  const qty = Math.min(20, Math.ceil(250 / dish.price));
  await items(host, g.code, [{ id: dish.id, qty }]);
  const view = (await items(friend, g.code, [{ id: dish.id, qty }])).body.group;
  assert.ok(view.members.every((m) => m.deliveryFee === 0), JSON.stringify(view.members.map((m) => [m.subtotal, m.deliveryFee])));
});

test('mine: lists my open and ordered groups', async () => {
  const u = await user('Quincy Dsouza');
  await make(u, { kind: 'pool', restaurantId: rid, building: 'Mine Hostel' });
  const res = await u.get('/api/groups/mine');
  assert.equal(res.body.groups.length, 1);
  assert.equal(res.body.groups[0].joined, true);
});
