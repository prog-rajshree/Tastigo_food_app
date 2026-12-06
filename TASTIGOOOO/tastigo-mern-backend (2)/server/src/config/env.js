require('dotenv').config();

const isProd = process.env.NODE_ENV === 'production';

const env = {
  isProd,
  isTest: process.env.NODE_ENV === 'test',
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tastigo',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresDays: Number(process.env.JWT_EXPIRES_DAYS) || 7,
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  llmModel: process.env.LLM_MODEL || 'claude-haiku-5-5',
  llmTimeoutMs: Number(process.env.LLM_TIMEOUT_MS) || 12000,
  orderStepSeconds: Number(process.env.ORDER_STEP_SECONDS) || 45,
  poolWindowSeconds: Number(process.env.POOL_WINDOW_SECONDS) || 420 // 7 minutes
};

// Fail fast: a missing/weak secret in production is a security bug, not a warning.
if (!env.jwtSecret) {
  if (isProd) throw new Error('JWT_SECRET must be set in production');
  env.jwtSecret = 'dev-only-insecure-secret';
  if (!env.isTest) console.warn('[env] JWT_SECRET not set - using an insecure dev secret');
}
if (isProd && env.jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production');
}

module.exports = env;
