const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const User = require('../models/User');
const { asyncHandler, AppError } = require('../middleware/errors');
const { validate } = require('../middleware/validate');
const { signToken, setAuthCookie, clearAuthCookie, requireAuth } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimit');
const { normalizeBuilding } = require('../services/groupRules');

const router = express.Router();

const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(60),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72)
});
const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(72)
});
const profileSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    address: z.string().trim().min(3).max(200).optional(),
    building: z.string().trim().max(80).optional()
  })
  .refine((v) => v.name || v.address || v.building !== undefined, { message: 'Nothing to update' });

// bcrypt hash of a random string: lets us do equal work when the email does not exist.
const DUMMY_HASH = bcrypt.hashSync('tastigo-dummy-password', 10);

router.post(
  '/register',
  authLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password } = req.body;
    if (await User.exists({ email })) throw new AppError(409, 'An account with this email already exists', 'EMAIL_TAKEN');
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, passwordHash });
    setAuthCookie(res, signToken(user.id));
    res.status(201).json({ user: user.toPublic() });
  })
);

router.post(
  '/login',
  authLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email }).select('+passwordHash');
    const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
    // One generic message for "no such user" and "wrong password" (no account enumeration on login).
    if (!user || !ok) throw new AppError(401, 'Incorrect email or password', 'BAD_CREDENTIALS');
    setAuthCookie(res, signToken(user.id));
    res.json({ user: user.toPublic() });
  })
);

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => res.json({ user: req.user.toPublic() }));

router.patch(
  '/me',
  requireAuth,
  validate(profileSchema),
  asyncHandler(async (req, res) => {
    if (req.body.name) req.user.name = req.body.name;
    if (req.body.address) req.user.address = req.body.address;
    if (req.body.building !== undefined) {
      req.user.buildingName = req.body.building;
      req.user.buildingKey = normalizeBuilding(req.body.building);
    }
    await req.user.save();
    res.json({ user: req.user.toPublic() });
  })
);

module.exports = router;
