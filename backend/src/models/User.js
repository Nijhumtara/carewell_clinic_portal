const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // select:false -> the hash is never returned unless explicitly requested
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['patient', 'staff'], default: 'patient' },

    // Optional at signup (not in the current Register design).
    // phone -> SMS reminders, dateOfBirth -> the ML "age" feature.
    phone: { type: String, trim: true },
    dateOfBirth: { type: Date },

    termsAcceptedAt: { type: Date, required: true },

    // Staff must prove they own a clinic-issued email before they can log in
    emailVerified: { type: Boolean, default: false },
    emailVerifyTokenHash: { type: String, select: false },
    emailVerifyExpires: { type: Date, select: false },
  },
  { timestamps: true, toJSON: { virtuals: true } }
);

userSchema.virtual('fullName').get(function () {
  return `${this.firstName} ${this.lastName}`;
});
userSchema.virtual('initials').get(function () {
  return `${this.firstName[0] || ''}${this.lastName[0] || ''}`.toUpperCase();
});

// Never leak secrets or internal fields in API responses
userSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    delete ret.passwordHash;
    delete ret.emailVerifyTokenHash;
    delete ret.emailVerifyExpires;
    delete ret.__v;
    delete ret.id;
    return ret;
  },
});

module.exports = mongoose.model('User', userSchema);
