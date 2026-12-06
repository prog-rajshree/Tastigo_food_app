const mongoose = require('mongoose');

const restaurantSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true },
    name: { type: String, required: true },
    cuisine: { type: String, required: true },
    rating: { type: Number, required: true, min: 0, max: 5 },
    time: { type: String, required: true },
    img: { type: String, required: true }
  },
  { versionKey: false }
);

restaurantSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret._id;
    return ret;
  }
});

module.exports = mongoose.model('Restaurant', restaurantSchema);
