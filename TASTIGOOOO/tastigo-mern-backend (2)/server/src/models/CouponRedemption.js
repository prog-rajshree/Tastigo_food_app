const mongoose = require('mongoose');

// One row per (user, coupon) redemption. The unique index is the concurrency guard.
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    code: { type: String, required: true, uppercase: true }
  },
  { timestamps: true, versionKey: false }
);
schema.index({ user: 1, code: 1 }, { unique: true });

module.exports = mongoose.model('CouponRedemption', schema);
