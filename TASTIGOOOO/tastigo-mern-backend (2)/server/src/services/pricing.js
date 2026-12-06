const Food = require('../models/Food');
const Coupon = require('../models/Coupon');
const Order = require('../models/Order');
const { AppError } = require('../middleware/errors');

const DELIVERY_FEE = 35;
const FREE_DELIVERY_AT = 399; // same rule the frontend always showed

/**
 * The ONLY place prices are computed. The client sends {id, qty} and a coupon
 * code - never prices or totals - so a tampered request cannot change what is charged.
 */
async function buildQuote({ items, couponCode, userId }) {
  const qtyById = new Map();
  for (const { id, qty } of items) qtyById.set(id, (qtyById.get(id) || 0) + qty);

  const ids = [...qtyById.keys()];
  const foods = await Food.find({ id: { $in: ids } });
  const byId = new Map(foods.map((f) => [f.id, f]));

  const lines = [];
  for (const [id, qty] of qtyById) {
    const food = byId.get(id);
    if (!food || !food.isAvailable) throw new AppError(400, `Item ${id} is no longer available`, 'ITEM_UNAVAILABLE');
    if (qty > 20) throw new AppError(400, `Max 20 of "${food.name}" per order`, 'QTY_LIMIT');
    lines.push({ foodId: food.id, name: food.name, restaurant: food.restaurant, price: food.price, qty });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  const deliveryFee = subtotal >= FREE_DELIVERY_AT ? 0 : DELIVERY_FEE;

  let discount = 0;
  let appliedCode = null;
  if (couponCode) {
    const code = couponCode.trim().toUpperCase();
    const coupon = await Coupon.findOne({ code, active: true });
    if (!coupon) throw new AppError(400, 'That coupon code is not valid', 'COUPON_INVALID');
    if (subtotal < coupon.minSubtotal) {
      throw new AppError(400, `${code} needs a minimum order of ₹${coupon.minSubtotal}`, 'COUPON_MIN');
    }
    if (coupon.firstOrderOnly) {
      // Counts cancelled orders too, so "order, use coupon, cancel, repeat" does not work.
      const previous = await Order.countDocuments({ user: userId });
      if (previous > 0) throw new AppError(400, `${code} is only valid on your first order`, 'COUPON_FIRST_ORDER');
    }
    discount = Math.min(coupon.value, subtotal);
    appliedCode = coupon.code;
  }

  const total = subtotal + deliveryFee - discount;
  return { lines, subtotal, deliveryFee, discount, total, couponCode: appliedCode };
}

module.exports = { buildQuote, DELIVERY_FEE, FREE_DELIVERY_AT };
