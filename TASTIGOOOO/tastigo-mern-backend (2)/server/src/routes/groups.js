const express = require('express');
const { z } = require('zod');
const { asyncHandler } = require('../middleware/errors');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const groups = require('../services/groups');

const router = express.Router();
router.use(requireAuth); // every Social Fridge route needs an account (members are identified by it)

const code = z.string().trim().toUpperCase().regex(/^[A-HJKMNP-Z2-9]{6}$/, 'Invalid group code');
const codeParam = z.object({ code });

const createSchema = z.object({
  kind: z.enum(['pool', 'table']),
  restaurantId: z.number().int(),
  building: z.string().trim().max(80).optional(),
  address: z.string().trim().max(200).optional(),
  room: z.string().trim().max(60).optional()
});
const joinSchema = z.object({ room: z.string().trim().max(60).optional() });
const itemsSchema = z.object({
  items: z.array(z.object({ id: z.number().int(), qty: z.number().int().min(1).max(20) })).max(30),
  paymentMethod: z.enum(['cod', 'demo_online']).optional(),
  room: z.string().trim().max(60).optional()
});
const openQuery = z.object({ building: z.string().trim().max(80).optional() });

// Fixed paths first, so "/open" is never read as a group code.
router.get('/open', validate(openQuery, 'query'), asyncHandler(async (req, res) => {
  res.json({ pools: await groups.listOpenPools(req.user, req.query.building) });
}));

router.get('/mine', asyncHandler(async (req, res) => {
  res.json({ groups: await groups.listMine(req.user) });
}));

router.post('/', validate(createSchema), asyncHandler(async (req, res) => {
  const g = await groups.create({ user: req.user, ...req.body });
  res.status(201).json({ group: await groups.getByCode(g.code, req.user) });
}));

router.get('/:code', validate(codeParam, 'params'), asyncHandler(async (req, res) => {
  res.json({ group: await groups.getByCode(req.params.code, req.user) });
}));

router.post('/:code/join', validate(codeParam, 'params'), validate(joinSchema), asyncHandler(async (req, res) => {
  await groups.join(req.params.code, req.user, req.body.room);
  res.json({ group: await groups.getByCode(req.params.code, req.user) });
}));

router.put('/:code/items', validate(codeParam, 'params'), validate(itemsSchema), asyncHandler(async (req, res) => {
  await groups.setMyItems(req.params.code, req.user, req.body);
  res.json({ group: await groups.getByCode(req.params.code, req.user) });
}));

router.post('/:code/leave', validate(codeParam, 'params'), asyncHandler(async (req, res) => {
  await groups.leave(req.params.code, req.user);
  res.json({ ok: true });
}));

router.post('/:code/place', validate(codeParam, 'params'), asyncHandler(async (req, res) => {
  await groups.placeNow(req.params.code, req.user);
  res.json({ group: await groups.getByCode(req.params.code, req.user) });
}));

router.post('/:code/cancel', validate(codeParam, 'params'), asyncHandler(async (req, res) => {
  await groups.cancel(req.params.code, req.user);
  res.json({ group: await groups.getByCode(req.params.code, req.user) });
}));

module.exports = router;
