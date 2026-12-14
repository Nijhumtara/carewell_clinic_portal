const mongoose = require('mongoose');
const { Schema } = mongoose;

// Database status -> label shown in the designs
const STATUS_LABELS = {
  scheduled: 'Confirmed',
  attended: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
};

const appointmentSchema = new Schema(
  {
    code: { type: String, required: true, unique: true }, // "CW-1042", shown in the tables
    patient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    visitType: { type: String, required: true }, // "General checkup", "Follow-up", ...
    notes: { type: String, trim: true, maxlength: 1000 }, // "Anything you'd like us to know?"

    appointmentAt: { type: Date, required: true }, // start time, stored in UTC
    durationMinutes: { type: Number, default: 30 }, // for "10:30–11:00 AM"
    bookedAt: { type: Date, default: Date.now },

    // Staff change scheduled -> attended / no_show after the visit
    status: {
      type: String,
      enum: Object.keys(STATUS_LABELS),
      default: 'scheduled',
    },
    cancelledAt: { type: Date },
    rescheduledFrom: { type: Date }, // previous time, if the patient rescheduled

    // Filled by the ML service right after booking. Kept separate from status, as the dashboard says.
    // risk stays null when the ML service was down -> the dashboard shows "Not scored".
    risk: {
      type: new Schema(
        {
          score: { type: Number, min: 0, max: 1 }, // e.g. 0.62
          label: { type: String, enum: ['low', 'medium', 'high'] },
          modelVersion: { type: String },
          scoredAt: { type: Date },
        },
        { _id: false }
      ),
      default: null,
    },

    // Snapshot of the exact features sent to the model (same names and meaning as ml_service/train.py).
    // Paired with the real outcome (status), this becomes your own retraining dataset.
    features: {
      leadDays: Number, // clinic-local calendar days from booking to visit (same day = 0)
      weekday: Number, // 0 = Monday ... 6 = Sunday (pandas convention, NOT the Doctor.schedule convention)
      age: Number, // years at the visit date, null if no date of birth
      prevAppointments: Number, // earlier visits with a known outcome (attended or no-show)
      prevNoShows: Number, // how many of those were no-shows
    },

    reminderSent: { type: Boolean, default: false },
    reminderSentAt: { type: Date },
    outcomeMarkedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    outcomeMarkedAt: { type: Date },
  },
  { timestamps: true }
);

appointmentSchema.virtual('statusLabel').get(function () {
  return STATUS_LABELS[this.status];
});
appointmentSchema.virtual('endsAt').get(function () {
  return new Date(this.appointmentAt.getTime() + this.durationMinutes * 60000);
});

// Prevents double booking at the database level, even when two requests arrive at once.
// Only active bookings count, so a cancelled slot can be booked again.
appointmentSchema.index(
  { doctor: 1, appointmentAt: 1 },
  { unique: true, partialFilterExpression: { status: 'scheduled' } }
);
appointmentSchema.index({ patient: 1, appointmentAt: -1 }); // "My appointments"
appointmentSchema.index({ appointmentAt: 1, doctor: 1 }); // staff daily schedule + reports

appointmentSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    delete ret.__v;
    delete ret.id;
    return ret;
  },
});

module.exports = mongoose.model('Appointment', appointmentSchema);
module.exports.STATUS_LABELS = STATUS_LABELS;
