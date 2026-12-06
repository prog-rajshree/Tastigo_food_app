const express = require('express');
const { z } = require('zod');
const Food = require('../models/Food');
const { asyncHandler } = require('../middleware/errors');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const cartSchema = z.object({
  items: z
    .array(z.object({ id: z.number().int(), qty: z.number().int().min(1).max(20) }))
    .max(30)
});
const favSchema = z.object({ ids: z.array(z.number().int()).max(200) });

const publicCart = (user) => user.cart.map((i) => ({ id: i.foodId, qty: i.qty }));

router.get('/cart', requireAuth, (req, res) => res.json({ items: publicCart(req.user) }));

// Full replace: the client already mutates its own cart array, so syncing is "here is my cart".
router.put(
  '/cart',
  requireAuth,
  validate(cartSchema),
  asyncHandler(async (req, res) => {
    const merged = new Map();
    for (const { id, qty } of req.body.items) merged.set(id, Math.min(20, (merged.get(id) || 0) + qty));

    const known = await Food.find({ id: { $in: [...merged.keys()] }, isAvailable: true }).select('id').lean();
    const knownIds = new Set(known.map((f) => f.id));
    const dropped = [...merged.keys()].filter((id) => !knownIds.has(id));

    req.user.cart = [...merged].filter(([id]) => knownIds.has(id)).map(([foodId, qty]) => ({ foodId, qty }));
    await req.user.save();
    res.json({ items: publicCart(req.user), dropped });
  })
);

router.get('/favorites', requireAuth, (req, res) => res.json({ ids: req.user.favorites }));

router.put(
  '/favorites',
  requireAuth,
  validate(favSchema),
  asyncHandler(async (req, res) => {
    const wanted = [...new Set(req.body.ids)];
    const known = await Food.find({ id: { $in: wanted } }).select('id').lean();
    const knownIds = new Set(known.map((f) => f.id));
    req.user.favorites = wanted.filter((id) => knownIds.has(id));
    await req.user.save();
    res.json({ ids: req.user.favorites });
  })
);

module.exports = router;
