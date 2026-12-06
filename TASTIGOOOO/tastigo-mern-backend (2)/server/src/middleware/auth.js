const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const { AppError, asyncHandler } = require('./errors');

const COOKIE = 'tg_token';

function signToken(userId) {
  return jwt.sign({ sub: userId }, env.jwtSecret, { expiresIn: `${env.jwtExpiresDays}d` });
}

function setAuthCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true, // not readable by JS -> XSS cannot steal the session token
    sameSite: 'lax', // not sent on cross-site POSTs -> CSRF mitigation
    secure: env.isProd,
    maxAge: env.jwtExpiresDays * 24 * 60 * 60 * 1000
  });
}

const clearAuthCookie = (res) => res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'lax', secure: env.isProd });

function readToken(req) {
  if (req.cookies && req.cookies[COOKIE]) return req.cookies[COOKIE];
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null; // handy for Postman / mobile clients
}

async function loadUser(req) {
  const token = readToken(req);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    return await User.findById(payload.sub);
  } catch {
    return null;
  }
}

const requireAuth = asyncHandler(async (req, _res, next) => {
  const user = await loadUser(req);
  if (!user) throw new AppError(401, 'Please sign in to continue', 'UNAUTHORIZED');
  req.user = user;
  next();
});

const optionalAuth = asyncHandler(async (req, _res, next) => {
  req.user = await loadUser(req);
  next();
});

module.exports = { signToken, setAuthCookie, clearAuthCookie, requireAuth, optionalAuth };
