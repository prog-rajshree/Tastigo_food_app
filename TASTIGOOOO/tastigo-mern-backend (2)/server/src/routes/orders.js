const express = require('express');
const { z } = require('zod');
const Order = require('../models/Order');
const CouponRedemption = require('../models/CouponRedemption');
const { asyncHandler, AppError } = require('../middleware/errors');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { buildQuote } = require('../services/pricing');
const { serializeOrder, canCancel } = require('../services/orderStatus');
const { newOrderNo } = require('../services/ids');

const router = express.Router();
router.use(requireAuth);

const itemsSchema = z
  .array(z.object({ id: z.number().int(), qty: z.number().int().min(1).max(20) }))
  .min(1, 'Your cart is empty')
  .max(30);
const coupon = z.string().trim().min(1).max(30).optional();

const quoteSchema = z.object({ items: itemsSchema, coupon });
const placeSchema = z.object({
  items: itemsSchema,
  coupon,
  address: z.string().trim().min(3, 'Add a delivery address').max(200),
  paymentMethod: z.enum(['cod', 'demo_online']).default('cod')
});


const publicQuote = (q) => ({
  items: q.lines.map((l) => ({ id: l.foodId, name: l.name, restaurant: l.restaurant, price: l.price, qty: l.qty })),
  subtotal: q.subtotal,
  deliveryFee: q.deliveryFee,
  discount: q.discount,
  total: q.total,
  couponCode: q.couponCode
});

router.post(
  '/quote',
  validate(quoteSchema),
  asyncHandler(async (req, res) => {
    const q = await buildQuote({ items: req.body.items, couponCode: req.body.coupon, userId: req.user._id });
    res.json(publicQuote(q));
  })
);

router.post(
  '/',
  validate(placeSchema),
  asyncHandler(async (req, res) => {
    const { items, coupon: couponCode, address, paymentMethod } = req.body;
    const q = await buildQuote({ items, couponCode, userId: req.user._id });

    // Claim the coupon atomically BEFORE creating the order. The unique (user, code)
    // index means two concurrent checkouts cannot both redeem it.
    let redemption = null;
    if (q.couponCode) {
      try {
        redemption = await CouponRedemption.create({ user: req.user._id, code: q.couponCode });
      } catch (err) {
        if (err.code === 11000) throw new AppError(400, `${q.couponCode} has already been used`, 'COUPON_FIRST_ORDER');
        throw err;
      }
    }

    let order;
    try {
      order = await Order.create({
        orderNo: newOrderNo(),
        user: req.user._id,
        items: q.lines,
        address,
        paymentMethod,
        // Demo "online" payment is marked paid immediately; COD is collected on delivery.
        paymentStatus: paymentMethod === 'demo_online' ? 'paid' : 'pending',
        couponCode: q.couponCode,
        pricing: { subtotal: q.subtotal, deliveryFee: q.deliveryFee, discount: q.discount, total: q.total }
      });
    } catch (err) {
      if (redemption) await CouponRedemption.deleteOne({ _id: redemption._id }); // release the claim
      throw err;
    }

    req.user.cart = [];
    req.user.address = address;
    await req.user.save();

    res.status(201).json({ order: serializeOrder(order) });
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(20);
    res.json({ orders: orders.map((o) => serializeOrder(o)) });
  })
);

router.get(
  '/:orderNo',
  asyncHandler(async (req, res) => {
    const order = await Order.findOne({ orderNo: req.params.orderNo, user: req.user._id });
    if (!order) throw new AppError(404, 'Order not found', 'NOT_FOUND'); // scoped to the owner: no IDOR
    res.json({ order: serializeOrder(order) });
  })
);

router.post(
  '/:orderNo/cancel',
  asyncHandler(async (req, res) => {
    const order = await Order.findOne({ orderNo: req.params.orderNo, user: req.user._id });
    if (!order) throw new AppError(404, 'Order not found', 'NOT_FOUND');
    if (!canCancel(order)) throw new AppError(409, 'This order can no longer be cancelled', 'NOT_CANCELLABLE');
    order.cancelledAt = new Date();
    await order.save();
    res.json({ order: serializeOrder(order) });
  })
);

module.exports = router;
