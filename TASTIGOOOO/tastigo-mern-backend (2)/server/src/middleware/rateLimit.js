const rateLimit = require('express-rate-limit');
const env = require('../config/env');

const make = (max, windowMin, message) =>
  rateLimit({
    windowMs: windowMin * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.isTest,
    message: { error: message, code: 'RATE_LIMITED' }
  });

module.exports = {
  apiLimiter: make(600, 15, 'Too many requests, please slow down'),
  authLimiter: make(20, 15, 'Too many sign-in attempts, try again later'),
  // The LLM endpoint costs money per call, so it gets its own tight budget.
  jfmLimiter: make(20, 15, 'Too many Just Feed Me requests, try again in a few minutes')
};
