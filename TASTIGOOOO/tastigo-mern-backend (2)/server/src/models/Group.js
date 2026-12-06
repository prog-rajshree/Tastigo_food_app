const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema(
  { foodId: { type: Number, required: true }, qty: { type: Number, required: true, min: 1, max: 20 } },
  { _id: false }
);

const memberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true }, // first name snapshot, the only identity shown to others
    room: { type: String, default: '', maxlength: 60 }, // flat / room / bed, used in the delivery address
    items: { type: [itemSchema], default: [] },
    paymentMethod: { type: String, enum: ['cod', 'demo_online'], default: 'cod' },
    joinedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

/**
 * A Social Fridge group.
 *  kind 'table' = friends split one order ("order for 2"): shared delivery fee, split equally.
 *  kind 'pool'  = neighbours in one hostel/PG order together inside a time window for cheaper delivery.
 * Members are embedded (bounded: <= 10) so a whole group is one read.
 * `rev` is a manual version counter used for optimistic concurrency (see services/groups.js).
 */
const groupSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    kind: { type: String, enum: ['pool', 'table'], required: true },
    status: { type: String, enum: ['open', 'processing', 'ordered', 'expired', 'cancelled'], default: 'open' },
    host: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    restaurantId: { type: Number, required: true },
    buildingName: { type: String, default: '' },
    buildingKey: { type: String, default: '' },
    address: { type: String, default: '' }, // table: shared delivery address
    expiresAt: { type: Date, required: true },
    members: { type: [memberSchema], default: [] },
    orderNos: { type: [String], default: [] },
    skipped: { type: [String], default: [] }, // first names of members dropped at close (item no longer available)
    placedAt: { type: Date, default: null },
    rev: { type: Number, default: 0 }
  },
  { timestamps: true }
);

// "Open pools in my building" is the hot discovery query.
groupSchema.index({ kind: 1, status: 1, buildingKey: 1, expiresAt: 1 });
groupSchema.index({ 'members.user': 1, createdAt: -1 });

module.exports = mongoose.model('Group', groupSchema);
