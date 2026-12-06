const express = require('express');
const { z } = require('zod');
const { asyncHandler } = require('../middleware/errors');
const { validate } = require('../middleware/validate');
const { optionalAuth } = require('../middleware/auth');
const { jfmLimiter } = require('../middleware/rateLimit');
const jfm = require('../services/justFeedMe');

const router = express.Router();
router.use(jfmLimiter, optionalAuth);

const startSchema = z.object({
  mood: z.string().trim().max(40).default(''),
  budget: z.number().int().min(50).max(5000),
  diet: z.enum(['any', 'veg', 'nonveg']).default('any'),
  note: z.string().trim().max(200).default('')
});
const tokenParam = z.object({ token: z.string().regex(/^[a-f0-9]{32}$/) });

router.post(
  '/',
  validate(startSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await jfm.start({ input: req.body, userId: req.user && req.user._id }));
  })
);

router.post(
  '/:token/swap',
  validate(tokenParam, 'params'),
  asyncHandler(async (req, res) => {
    res.json(await jfm.swap({ token: req.params.token }));
  })
);

module.exports = router;
