// Pure business rules for the Social Fridge. No DB access, so they are trivial to unit test.
const env = require('../config/env');
const { DELIVERY_FEE, FREE_DELIVERY_AT } = require('./pricing');

const POOL = {
  WINDOW_SECONDS: env.poolWindowSeconds, // 7 minutes by default
  MIN_MEMBERS: 3, // people with items needed to unlock the discount
  MAX_MEMBERS: 10,
  DELIVERY_DISCOUNT: 0.6 // each member pays 40% of the delivery fee they would have paid alone
};
const TABLE = { MIN_MEMBERS: 2, MAX_MEMBERS: 8, TTL_MINUTES: 180 };

// "Raj PG, Pratap Nagar" and "raj pg  pratap nagar" must land in the same building.
const normalizeBuilding = (name = '') =>
  String(name).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

const soloFee = (subtotal) => (subtotal >= FREE_DELIVERY_AT ? 0 : DELIVERY_FEE);

// Pool: delivery is per member at a discount, because everyone's food travels in one rider run.
function poolFee(subtotal, unlocked) {
  const solo = soloFee(subtotal);
  const fee = unlocked ? Math.round(solo * (1 - POOL.DELIVERY_DISCOUNT)) : solo;
  return { deliveryFee: fee, deliverySaving: solo - fee };
}

// Table: ONE delivery fee for the whole table (free above the threshold on the COMBINED subtotal),
// split equally. Rupee remainders go to the first members so the shares add up exactly to the fee.
function splitTableDelivery(subtotals) {
  const n = subtotals.length;
  const combined = subtotals.reduce((a, b) => a + b, 0);
  const fee = soloFee(combined);
  const base = Math.floor(fee / n);
  const extra = fee % n;
  return subtotals.map((sub, i) => {
    const share = base + (i < extra ? 1 : 0);
    return { deliveryFee: share, deliverySaving: Math.max(0, soloFee(sub) - share) };
  });
}

module.exports = { POOL, TABLE, normalizeBuilding, soloFee, poolFee, splitTableDelivery };
