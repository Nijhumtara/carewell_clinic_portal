const mongoose = require('mongoose');

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/; // "09:30"

// Weekly schedule is embedded in the doctor: it is small and always read together with the doctor.
const scheduleSchema = new mongoose.Schema(
  {
    weekday: { type: Number, min: 0, max: 6, required: true }, // 0 = Sunday ... 6 = Saturday
    startTime: { type: String, match: TIME_RE, required: true }, // clinic local time
    endTime: { type: String, match: TIME_RE, required: true },
    slotMinutes: { type: Number, min: 5, default: 30 },
  },
  { _id: false }
);

const doctorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // "Dr. Sarah Chen"
    specialty: { type: String, required: true, trim: true }, // "General Medicine"
    // Options for the "Visit type" dropdown on the booking page
    visitTypes: { type: [String], default: ['General checkup'] }, // e.g. ["General checkup", "Follow-up"]
    schedule: { type: [scheduleSchema], default: [] },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

doctorSchema.virtual('initials').get(function () {
  return this.name
    .replace(/^Dr\.?\s+/i, '')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
});
doctorSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    delete ret.__v;
    delete ret.id;
    return ret;
  },
});

module.exports = mongoose.model('Doctor', doctorSchema);
