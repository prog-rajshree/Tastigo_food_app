const express = require('express');
const { z } = require('zod');
const Food = require('../models/Food');
const Restaurant = require('../models/Restaurant');
const { MOODS } = require('../models/Food');
const { asyncHandler, AppError } = require('../middleware/errors');
const { validate } = require('../middleware/validate');

const router = express.Router();
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const foodQuery = z.object({
  search: z.string().trim().max(60).optional(),
  mood: z.enum(['all', ...MOODS]).optional(),
  cuisine: z.string().trim().max(40).optional(),
  diet: z.enum(['veg', 'nonveg']).optional(),
  maxPrice: z.coerce.number().int().min(0).max(10000).optional(),
  restaurantId: z.coerce.number().int().optional()
});
const idParam = z.object({ id: z.coerce.number().int() });

router.get(
  '/restaurants',
  asyncHandler(async (_req, res) => {
    res.json(await Restaurant.find().sort({ id: 1 }));
  })
);

router.get(
  '/restaurants/:id',
  validate(idParam, 'params'),
  asyncHandler(async (req, res) => {
    const restaurant = await Restaurant.findOne({ id: req.params.id });
    if (!restaurant) throw new AppError(404, 'Restaurant not found', 'NOT_FOUND');
    const menu = await Food.find({ restaurantId: restaurant.id, isAvailable: true }).sort({ id: 1 });
    res.json({ ...restaurant.toJSON(), menu });
  })
);

// Supports the same filters the UI offers: search, mood, cuisine, diet, budget, restaurant.
router.get(
  '/foods',
  validate(foodQuery, 'query'),
  asyncHandler(async (req, res) => {
    const { search, mood, cuisine, diet, maxPrice, restaurantId } = req.query;
    const q = { isAvailable: true };
    if (mood && mood !== 'all') q.moods = mood;
    if (cuisine && cuisine !== 'all') q.cuisine = cuisine;
    if (diet) q.diet = diet;
    if (maxPrice !== undefined) q.price = { $lte: maxPrice };
    if (restaurantId !== undefined) q.restaurantId = restaurantId;
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i'); // escaped: user input is never a raw regex
      q.$or = [{ name: rx }, { restaurant: rx }, { cuisine: rx }, { tags: rx }];
    }
    const foods = await Food.find(q).sort({ rating: -1, id: 1 });
    res.json(foods);
  })
);

router.get(
  '/foods/:id',
  validate(idParam, 'params'),
  asyncHandler(async (req, res) => {
    const food = await Food.findOne({ id: req.params.id });
    if (!food) throw new AppError(404, 'Dish not found', 'NOT_FOUND');
    res.json(food);
  })
);

module.exports = router;
