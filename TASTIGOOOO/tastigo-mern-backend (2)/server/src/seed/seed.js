const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const Restaurant = require('../models/Restaurant');
const Food = require('../models/Food');
const Coupon = require('../models/Coupon');
const restaurants = require('./data/restaurants.json');
const foods = require('./data/foods.json');

// Idempotent: safe to run repeatedly (upserts by the stable numeric ids).
async function seed() {
  await Restaurant.bulkWrite(
    restaurants.map((r) => ({
      updateOne: { filter: { id: r.id }, update: { $set: { ...r, rating: Number(r.rating) } }, upsert: true }
    }))
  );
  await Food.bulkWrite(
    foods.map((f) => ({ updateOne: { filter: { id: f.id }, update: { $set: f }, upsert: true } }))
  );
  await Coupon.updateOne(
    { code: 'TASTY100' },
    { $set: { code: 'TASTY100', type: 'flat', value: 100, minSubtotal: 0, firstOrderOnly: true, active: true } },
    { upsert: true }
  );
  return { restaurants: restaurants.length, foods: foods.length };
}

module.exports = { seed };

if (require.main === module) {
  connectDB()
    .then(seed)
    .then((n) => console.log(`Seeded ${n.restaurants} restaurants, ${n.foods} dishes, coupon TASTY100`))
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}
