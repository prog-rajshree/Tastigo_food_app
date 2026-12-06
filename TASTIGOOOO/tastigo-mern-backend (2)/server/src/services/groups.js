const crypto = require('crypto');
const Group = require('../models/Group');
const Food = require('../models/Food');
const Restaurant = require('../models/Restaurant');
const Order = require('../models/Order');
const User = require('../models/User');
const { AppError } = require('../middleware/errors');
const { POOL, TABLE, normalizeBuilding, poolFee, splitTableDelivery } = require('./groupRules');
const { newOrderNo } = require('./ids');

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I: readable when shared over WhatsApp
const genCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join('');

const same = (a, b) => String(a) === String(b);
const firstName = (name) => String(name).split(' ')[0];
const limits = (kind) => (kind === 'pool' ? POOL : TABLE);

/* ------------------------------------------------------------------ *
 * Optimistic concurrency. Several people join/edit the same group at the
 * same moment. We load the group, build the change in memory, and write it
 * only if `rev` is unchanged (otherwise someone else got in first: retry).
 * This works on every MongoDB deployment (no transactions needed).
 * ------------------------------------------------------------------ */
async function mutate(code, fn) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const g = await Group.findOne({ code }).lean();
    if (!g) throw new AppError(404, 'Group not found. Check the code.', 'NOT_FOUND');
    await finalizeIfDue(g); // an overdue pool must not accept changes
    const fresh = await Group.findById(g._id).lean();
    if (fresh.status !== 'open') throw new AppError(409, closedMessage(fresh), 'GROUP_CLOSED');

    const patch = await fn(fresh);
    const r = await Group.updateOne({ _id: fresh._id, rev: fresh.rev, status: 'open' }, { $set: patch, $inc: { rev: 1 } });
    if (r.modifiedCount === 1) return Group.findById(fresh._id).lean();
  }
  throw new AppError(409, 'Lots of people are editing this group. Try again.', 'CONFLICT');
}

function closedMessage(g) {
  if (g.status === 'ordered') return 'This group has already been ordered.';
  if (g.status === 'expired') return 'This group has closed.';
  if (g.status === 'cancelled') return 'This group was cancelled.';
  return 'This group is being processed.';
}

/* ----------------------------- pricing ----------------------------- */

async function loadFoods(groups) {
  const ids = new Set();
  for (const g of groups) for (const m of g.members) for (const i of m.items) ids.add(i.foodId);
  const foods = await Food.find({ id: { $in: [...ids] } }).lean();
  return new Map(foods.map((f) => [f.id, f]));
}

// Current prices for the whole group. Items that vanished from the menu are flagged and excluded.
function priceGroup(g, foodMap) {
  const lines = g.members.map((m) => {
    const items = [];
    const unavailable = [];
    for (const it of m.items) {
      const f = foodMap.get(it.foodId);
      if (!f || !f.isAvailable || f.restaurantId !== g.restaurantId) unavailable.push(it.foodId);
      else items.push({ id: f.id, name: f.name, restaurant: f.restaurant, price: f.price, qty: it.qty, img: f.img });
    }
    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    return { m, items, unavailable, subtotal };
  });

  const active = lines.filter((l) => l.items.length > 0);
  const { MIN_MEMBERS } = limits(g.kind);
  const unlocked = active.length >= MIN_MEMBERS;

  let fees = [];
  if (g.kind === 'pool') fees = active.map((l) => poolFee(l.subtotal, unlocked));
  else fees = splitTableDelivery(active.map((l) => l.subtotal));
  const feeByUser = new Map(active.map((l, i) => [String(l.m.user), fees[i]]));

  const members = lines.map((l) => {
    const fee = feeByUser.get(String(l.m.user)) || { deliveryFee: 0, deliverySaving: 0 };
    return {
      userId: String(l.m.user),
      name: l.m.name,
      room: l.m.room,
      paymentMethod: l.m.paymentMethod,
      items: l.items,
      unavailable: l.unavailable,
      subtotal: l.subtotal,
      deliveryFee: fee.deliveryFee,
      deliverySaving: fee.deliverySaving,
      total: l.subtotal + fee.deliveryFee
    };
  });

  return { members, activeCount: active.length, unlocked, needMore: Math.max(0, MIN_MEMBERS - active.length) };
}

/* ------------------------------ views ------------------------------ */

async function present(g, user) {
  const [restaurant, hostUser, foodMap] = await Promise.all([
    Restaurant.findOne({ id: g.restaurantId }).lean(),
    User.findById(g.host).select('name').lean(),
    loadFoods([g])
  ]);
  const isMember = !!user && g.members.some((m) => same(m.user, user._id));
  const priced = priceGroup(g, foodMap);
  const lim = limits(g.kind);

  const base = {
    code: g.code,
    kind: g.kind,
    status: g.status,
    restaurant: restaurant ? { id: restaurant.id, name: restaurant.name, img: restaurant.img } : null,
    host: firstName(hostUser ? hostUser.name : 'Someone'),
    building: g.buildingName,
    expiresAt: g.expiresAt,
    secondsLeft: g.status === 'open' ? Math.max(0, Math.ceil((new Date(g.expiresAt) - Date.now()) / 1000)) : 0,
    memberCount: g.members.length,
    activeCount: priced.activeCount,
    minMembers: lim.MIN_MEMBERS,
    maxMembers: lim.MAX_MEMBERS,
    discountPercent: g.kind === 'pool' ? Math.round(POOL.DELIVERY_DISCOUNT * 100) : 0,
    unlocked: priced.unlocked,
    needMore: priced.needMore,
    joined: isMember
  };
  if (!isMember) return base; // non-members only get a join-card summary (no names, items or addresses)

  const me = priced.members.find((m) => m.userId === String(user._id));
  // Only the viewer's OWN order number is exposed, never the other members'.
  const mine = g.status === 'ordered' ? await Order.findOne({ group: g._id, user: user._id }).select('orderNo').lean() : null;
  return {
    ...base,
    isHost: same(g.host, user._id),
    address: g.kind === 'table' ? g.address : g.buildingName,
    members: priced.members.map((m) => ({ ...m, isMe: m.userId === String(user._id), userId: undefined })),
    me,
    skipped: g.skipped,
    orderNos: mine ? [mine.orderNo] : []
  };
}

/* ----------------------------- lifecycle ---------------------------- */

async function create({ user, kind, restaurantId, building, address, room }) {
  const restaurant = await Restaurant.findOne({ id: restaurantId }).lean();
  if (!restaurant) throw new AppError(404, 'Restaurant not found', 'NOT_FOUND');

  const lim = limits(kind);
  let buildingName = '';
  let buildingKey = '';
  let tableAddress = '';
  let expiresAt;

  if (kind === 'pool') {
    buildingName = (building || user.buildingName || '').trim();
    buildingKey = normalizeBuilding(buildingName);
    if (!buildingKey) throw new AppError(400, 'Tell us your hostel / PG / building name first', 'BUILDING_REQUIRED');
    expiresAt = new Date(Date.now() + POOL.WINDOW_SECONDS * 1000);
  } else {
    tableAddress = (address || user.address || '').trim();
    if (tableAddress.length < 3) throw new AppError(400, 'Add a delivery address for the table', 'ADDRESS_REQUIRED');
    expiresAt = new Date(Date.now() + TABLE.TTL_MINUTES * 60 * 1000);
  }

  for (let i = 0; i < 5; i++) {
    try {
      const g = await Group.create({
        code: genCode(), kind, host: user._id, restaurantId,
        buildingName, buildingKey, address: tableAddress, expiresAt,
        members: [{ user: user._id, name: firstName(user.name), room: (room || '').trim() }]
      });
      return g.toObject();
    } catch (err) {
      if (err.code !== 11000) throw err; // duplicate code: try another
    }
  }
  throw new AppError(500, 'Could not create the group, try again', 'CODE_COLLISION');
}

const join = (code, user, room) =>
  mutate(code, (g) => {
    if (g.members.some((m) => same(m.user, user._id))) return { members: g.members }; // joining twice is a no-op
    if (g.members.length >= limits(g.kind).MAX_MEMBERS) throw new AppError(409, 'This group is full', 'GROUP_FULL');
    return { members: [...g.members, { user: user._id, name: firstName(user.name), room: (room || '').trim(), items: [], paymentMethod: 'cod', joinedAt: new Date() }] };
  });

const setMyItems = (code, user, { items, paymentMethod, room }) =>
  mutate(code, async (g) => {
    const idx = g.members.findIndex((m) => same(m.user, user._id));
    if (idx < 0) throw new AppError(403, 'Join this group first', 'NOT_A_MEMBER');

    const merged = new Map();
    for (const { id, qty } of items) merged.set(id, Math.min(20, (merged.get(id) || 0) + qty));
    const foods = await Food.find({ id: { $in: [...merged.keys()] } }).lean();
    const byId = new Map(foods.map((f) => [f.id, f]));
    for (const id of merged.keys()) {
      const f = byId.get(id);
      if (!f || !f.isAvailable) throw new AppError(400, `Item ${id} is not available`, 'ITEM_UNAVAILABLE');
      if (f.restaurantId !== g.restaurantId) throw new AppError(400, `"${f.name}" is from a different restaurant than this group`, 'WRONG_RESTAURANT');
    }
    const members = g.members.map((m) => ({ ...m }));
    members[idx].items = [...merged].map(([foodId, qty]) => ({ foodId, qty }));
    if (paymentMethod) members[idx].paymentMethod = paymentMethod;
    if (room !== undefined) members[idx].room = room.trim();
    return { members };
  });

const leave = (code, user) =>
  mutate(code, (g) => {
    if (same(g.host, user._id)) throw new AppError(400, 'The host can cancel the group instead of leaving', 'HOST_CANNOT_LEAVE');
    if (!g.members.some((m) => same(m.user, user._id))) throw new AppError(403, 'You are not in this group', 'NOT_A_MEMBER');
    return { members: g.members.filter((m) => !same(m.user, user._id)) };
  });

async function cancel(code, user) {
  const g = await Group.findOne({ code }).lean();
  if (!g) throw new AppError(404, 'Group not found', 'NOT_FOUND');
  if (!same(g.host, user._id)) throw new AppError(403, 'Only the host can cancel', 'NOT_HOST');
  const r = await Group.updateOne({ _id: g._id, status: 'open' }, { $set: { status: 'cancelled' } });
  if (r.modifiedCount !== 1) throw new AppError(409, closedMessage((await Group.findById(g._id).lean()) || g), 'GROUP_CLOSED');
  return Group.findById(g._id).lean();
}

/* --------------------------- closing & ordering ---------------------- */

/**
 * Atomically claim the group (open -> processing) so that ONLY ONE request/sweeper
 * ever places its orders, however many people poll at the same instant. Then price
 * everything at CURRENT menu prices, drop members whose items vanished, and place
 * one Order per remaining member (same delivery run, so they share one timeline).
 */
async function closeAndPlace(groupId) {
  const claimed = await Group.findOneAndUpdate({ _id: groupId, status: 'open' }, { $set: { status: 'processing' } }, { new: true }).lean();
  if (!claimed) return Group.findById(groupId).lean(); // someone else already closed it

  const foodMap = await loadFoods([claimed]);
  const priced = priceGroup(claimed, foodMap);
  const lim = limits(claimed.kind);

  // Members whose items are all gone are dropped; the rest are re-priced without them.
  const skipped = priced.members.filter((m) => m.unavailable.length && !m.items.length).map((m) => m.name);

  if (priced.activeCount < lim.MIN_MEMBERS) {
    await Group.updateOne({ _id: claimed._id }, { $set: { status: 'expired', skipped } });
    return Group.findById(claimed._id).lean();
  }

  const orderNos = [];
  try {
    for (const m of priced.members.filter((x) => x.items.length)) {
      if (await Order.exists({ group: claimed._id, user: m.userId })) continue; // idempotent
      const orderNo = newOrderNo();
      await Order.create({
        orderNo,
        user: m.userId,
        items: m.items.map((i) => ({ foodId: i.id, name: i.name, restaurant: i.restaurant, price: i.price, qty: i.qty })),
        address: deliveryAddress(claimed, m),
        paymentMethod: m.paymentMethod,
        paymentStatus: m.paymentMethod === 'demo_online' ? 'paid' : 'pending',
        pricing: { subtotal: m.subtotal, deliveryFee: m.deliveryFee, discount: 0, total: m.total, deliverySaving: m.deliverySaving },
        group: claimed._id,
        groupKind: claimed.kind
      });
      orderNos.push(orderNo);
    }
  } catch (err) {
    // Roll the claim back only if nothing was placed, so a retry is safe; otherwise keep what exists.
    if (!orderNos.length) await Group.updateOne({ _id: claimed._id }, { $set: { status: 'open' } });
    throw err;
  }

  await Group.updateOne({ _id: claimed._id }, { $set: { status: 'ordered', orderNos, skipped, placedAt: new Date() } });
  return Group.findById(claimed._id).lean();
}

function deliveryAddress(g, m) {
  const room = m.room ? `${m.room}, ` : '';
  return `${room}${g.kind === 'pool' ? g.buildingName : g.address}`.slice(0, 200);
}

async function finalizeIfDue(g) {
  if (g.status === 'open' && new Date(g.expiresAt) <= new Date()) {
    if (g.kind === 'pool') return closeAndPlace(g._id);
    await Group.updateOne({ _id: g._id, status: 'open' }, { $set: { status: 'expired' } }); // table timed out
    return Group.findById(g._id).lean();
  }
  return g;
}

// Host places a table now, or closes a pool early. Pool early-close is subject to the same minimum.
async function placeNow(code, user) {
  const g = await Group.findOne({ code }).lean();
  if (!g) throw new AppError(404, 'Group not found', 'NOT_FOUND');
  if (!same(g.host, user._id)) throw new AppError(403, 'Only the host can place the order', 'NOT_HOST');
  if (g.status !== 'open') throw new AppError(409, closedMessage(g), 'GROUP_CLOSED');

  if (g.kind === 'table') {
    const withItems = g.members.filter((m) => m.items.length).length;
    if (withItems < TABLE.MIN_MEMBERS) {
      throw new AppError(400, 'A table needs at least 2 people with items. For one person, use normal checkout.', 'NOT_ENOUGH_MEMBERS');
    }
  }
  const result = await closeAndPlace(g._id);
  if (result.status === 'expired') {
    throw new AppError(409, `A pool needs ${POOL.MIN_MEMBERS} people with items to unlock the discount. Not enough joined, so no orders were placed.`, 'NOT_ENOUGH_MEMBERS');
  }
  return result;
}

// Called by a timer so pools close on time even if nobody is looking at them.
async function sweepDueGroups() {
  const due = await Group.find({ status: 'open', expiresAt: { $lte: new Date() } }).select('_id kind status expiresAt').lean();
  for (const g of due) {
    try { await finalizeIfDue(g); } catch (err) { console.warn('[groups] sweep failed for', g._id, err.message); }
  }
  return due.length;
}

/* ------------------------------ queries ------------------------------ */

async function getByCode(code, user) {
  let g = await Group.findOne({ code }).lean();
  if (!g) throw new AppError(404, 'Group not found. Check the code.', 'NOT_FOUND');
  g = await finalizeIfDue(g);
  return present(g, user);
}

async function listOpenPools(user, buildingInput) {
  const key = normalizeBuilding(buildingInput || user.buildingName);
  if (!key) return [];
  const pools = await Group.find({ kind: 'pool', status: 'open', buildingKey: key, expiresAt: { $gt: new Date() } }).sort({ expiresAt: 1 }).limit(10).lean();
  return Promise.all(pools.map((g) => present(g, user)));
}

async function listMine(user) {
  const mine = await Group.find({ 'members.user': user._id, status: { $in: ['open', 'ordered'] } }).sort({ createdAt: -1 }).limit(10).lean();
  const out = [];
  for (const g of mine) out.push(await present(await finalizeIfDue(g), user));
  return out.filter((g) => g.status === 'open' || g.status === 'ordered');
}

module.exports = { create, join, setMyItems, leave, cancel, placeNow, getByCode, listOpenPools, listMine, sweepDueGroups, priceGroup };
