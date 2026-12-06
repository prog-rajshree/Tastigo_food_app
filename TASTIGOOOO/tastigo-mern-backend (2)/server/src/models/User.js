const mongoose = require('mongoose');

const cartItemSchema = new mongoose.Schema(
  {
    foodId: { type: Number, required: true },
    qty: { type: Number, required: true, min: 1, max: 20 }
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    address: { type: String, trim: true, maxlength: 200, default: 'Jaipur, Rajasthan' },
    // Hostel / PG / building name used to find neighbours for Social Fridge pools.
    buildingName: { type: String, trim: true, maxlength: 80, default: '' },
    buildingKey: { type: String, default: '', index: true },
    // Cart and favourites are bounded, always read with the user and written
    // together, so they live on the user document (one read, atomic update).
    // They reference foods by the stable numeric catalog id the frontend uses.
    cart: { type: [cartItemSchema], default: [] },
    favorites: { type: [Number], default: [] }
  },
  { timestamps: true }
);

userSchema.methods.toPublic = function toPublic() {
  return { id: this._id.toString(), name: this.name, email: this.email, address: this.address, building: this.buildingName };
};

module.exports = mongoose.model('User', userSchema);
