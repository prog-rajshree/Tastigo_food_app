const mongoose = require('mongoose');

const MOODS = ['comfort', 'spicy', 'healthy', 'sweet', 'quick', 'party'];

const foodSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    restaurant: { type: String, required: true },
    restaurantId: { type: Number, required: true, index: true },
    cuisine: { type: String, required: true, index: true },
    price: { type: Number, required: true, min: 0 },
    rating: { type: Number, required: true, min: 0, max: 5 },
    time: { type: String, required: true },
    moods: { type: [String], enum: MOODS, default: [] },
    diet: { type: String, enum: ['veg', 'nonveg'], required: true },
    tags: { type: [String], default: [] },
    img: { type: String, required: true },
    desc: { type: String, default: '' },
    isAvailable: { type: Boolean, default: true }
  },
  { versionKey: false }
);

// Budget + availability is the hottest filter ("Smart Filter" and Just Feed Me).
foodSchema.index({ price: 1, isAvailable: 1 });

foodSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret._id;
    return ret;
  }
});

module.exports = mongoose.model('Food', foodSchema);
module.exports.MOODS = MOODS;
