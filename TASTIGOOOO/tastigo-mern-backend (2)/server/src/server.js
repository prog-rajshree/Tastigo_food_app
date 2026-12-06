const env = require('./config/env');
const { connectDB } = require('./config/db');
const { createApp } = require('./app');
const { sweepDueGroups } = require('./services/groups');

(async () => {
  await connectDB();
  const app = createApp();
  const server = app.listen(env.port, () => console.log(`Tastigo running at http://localhost:${env.port}`));

  // Close due pools on time even if nobody is polling them. Reads also close them lazily.
  const sweeper = setInterval(() => sweepDueGroups().catch((e) => console.warn('[sweep]', e.message)), 15000);
  sweeper.unref();

  const shutdown = () => server.close(() => require('mongoose').connection.close().then(() => process.exit(0)));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
})().catch((err) => {
  console.error('Failed to start:', err.message);
  process.exit(1);
});
