const path = require('path');
const express = require('express');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const env = require('./config/env');
const { apiLimiter } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/errors');

function createApp() {
  const app = express();
  if (env.isProd) app.set('trust proxy', 1); // correct client IPs for rate limiting behind a proxy
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'script-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com'],
          'img-src': ["'self'", 'data:', 'https:']
        }
      }
    })
  );
  if (!env.isTest) app.use(morgan(env.isProd ? 'combined' : 'dev'));
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) =>
    res.json({ ok: true, db: mongoose.connection.readyState === 1 ? 'up' : 'down' })
  );

  app.use('/api', apiLimiter);
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api', require('./routes/catalog'));
  app.use('/api', require('./routes/me'));
  app.use('/api/orders', require('./routes/orders'));
  app.use('/api/just-feed-me', require('./routes/justFeedMe'));
  app.use('/api/groups', require('./routes/groups'));
  app.use('/api', notFound);

  app.use(express.static(path.join(__dirname, '..', '..', 'public'), { maxAge: env.isProd ? '1h' : 0 }));
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
