const mongoose = require('mongoose');

// One "Just Feed Me" attempt. Stored server-side so the one-swap rule
// is enforced by the backend, not by trusting the browser.
const jfmSchema = new mongoose.Schema(
  {
    token: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    input: {
      mood: { type: String, default: '' },
      budget: { type: Number, required: true },
      diet: { type: String, enum: ['any', 'veg', 'nonveg'], default: 'any' },
      note: { type: String, default: '' }
    },
    shown: { type: [Number], default: [] }, // dish ids already suggested
    swapUsed: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 } // TTL: 1 day
  },
  { versionKey: false }
);

module.exports = mongoose.model('JfmSession', jfmSchema);
