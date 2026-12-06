const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
  {
    foodId: { type: Number, required: true },
    // Snapshot at purchase time: later menu/price edits must not rewrite history.
    name: { type: String, required: true },
    restaurant: { type: String, required: true },
    price: { type: Number, required: true },
    qty: { type: Number, required: true, min: 1 }
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNo: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    items: { type: [orderItemSchema], validate: (v) => v.length > 0 },
    address: { type: String, required: true, maxlength: 200 },
    paymentMethod: { type: String, enum: ['cod', 'demo_online'], default: 'cod' },
    paymentStatus: { type: String, enum: ['pending', 'paid'], default: 'pending' },
    couponCode: { type: String, default: null },
    pricing: {
      subtotal: { type: Number, required: true },
      deliveryFee: { type: Number, required: true },
      discount: { type: Number, required: true },
      total: { type: Number, required: true },
      deliverySaving: { type: Number, default: 0 } // Social Fridge: delivery money saved vs ordering solo
    },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null },
    groupKind: { type: String, enum: ['pool', 'table', null], default: null },
    cancelledAt: { type: Date, default: null }
  },
  { timestamps: true }
);

orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ group: 1 });

module.exports = mongoose.model('Order', orderSchema);
