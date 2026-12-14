// Fills the database with starting data.
//   npm run seed        -> doctors + one verified staff account (safe to run again)
//   npm run seed:demo   -> also demo patients and 6 weeks of past visits, so the dashboard has numbers.
//                          WARNING: deletes all appointments and every @demo.carewell patient first.
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const connectDB = require('./config/db');
const Doctor = require('./models/Doctor');
const User = require('./models/User');
const Appointment = require('./models/Appointment');
const { Counter, nextSeq } = require('./models/Counter');
const { clinicNow, slotsForDay } = require('./utils/time');
const { buildFeatures, scoreRisk } = require('./services/risk');

const WEEKDAYS = [1, 2, 3, 4, 5]; // Monday-Friday (0 = Sunday)
const hours = (start, end) => WEEKDAYS.map((weekday) => ({ weekday, startTime: start, endTime: end, slotMinutes: 30 }));
// 9:00-12:00 and 1:00-2:30 -> 9:00, 9:30 ... 11:30, 1:00, 1:30, 2:00 (the times in the original design)
const STANDARD = [...hours('09:00', '12:00'), ...hours('13:00', '14:30')];

const DOCTORS = [
  { name: 'Dr. Sarah Chen', specialty: 'General Medicine', visitTypes: ['General checkup', 'Follow-up', 'Heart disease'] },
  { name: 'Dr. James Patel', specialty: 'Dermatology', visitTypes: ['Skin consultation', 'Follow-up'] },
  { name: 'Dr. Omar Faroq', specialty: 'Surgery', visitTypes: ['Surgical consultation', 'Post-op follow-up'] },
  { name: 'Dr. Arohi Ruhi', specialty: 'Psychiatry', visitTypes: ['Initial assessment', 'Follow-up'] },
];

async function seedBasics() {
  for (const d of DOCTORS) {
    await Doctor.updateOne({ name: d.name }, { $set: { ...d, schedule: STANDARD, active: true } }, { upsert: true });
  }
  console.log(`Doctors: ${DOCTORS.length} upserted`);

  const domain = process.env.STAFF_EMAIL_DOMAIN || 'carewell.clinic';
  const email = `staff@${domain}`;
  if (!(await User.exists({ email }))) {
    await User.create({
      firstName: 'Jordan',
      lastName: 'Lee',
      email,
      passwordHash: await bcrypt.hash('Staff12345', 12),
      role: 'staff',
      emailVerified: true,
      termsAcceptedAt: new Date(),
    });
  }
  console.log(`Staff login: ${email} / Staff12345  (development only, change it)`);
}

// Small pseudo-random generator so every demo run gives the same data
let seedState = 42;
const rand = () => ((seedState = (seedState * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

async function seedDemo() {
  const demoUsers = await User.find({ email: /@demo\.carewell$/ }, { _id: 1 });
  await Appointment.deleteMany({});
  await User.deleteMany({ _id: { $in: demoUsers.map((u) => u._id) } });
  await Counter.deleteMany({ _id: 'appointment' });

  const names = ['Mia Johnson', 'Noah Williams', 'Alex Morgan', 'Ethan Davis', 'Olivia Wilson', 'Liam Brown',
    'Ava Garcia', 'Lucas Martinez', 'Sophia Clark', 'Mason Lewis', 'Isabella Young', 'Logan Hall'];
  const hash = await bcrypt.hash('Patient123', 12);
  const patients = [];
  for (const [i, full] of names.entries()) {
    const [firstName, lastName] = full.split(' ');
    patients.push(await User.create({
      firstName, lastName, email: `${firstName.toLowerCase()}@demo.carewell`, passwordHash: hash,
      role: 'patient', phone: '2125550100', dateOfBirth: new Date(1950 + ((i * 7) % 55), i % 12, 10),
      termsAcceptedAt: new Date(),
    }));
  }

  const doctors = await Doctor.find({ active: true });
  const now = clinicNow();
  let created = 0;

  // Past 6 weeks: about 40% of slots filled, ~10% of visits missed
  for (let day = now.minus({ weeks: 6 }).startOf('week'); day <= now.endOf('day'); day = day.plus({ days: 1 })) {
    const isToday = day.hasSame(now, 'day');
    for (const doctor of doctors) {
      for (const { start, minutes } of slotsForDay(doctor, day)) {
        if (rand() > (isToday ? 0.5 : 0.4)) continue;
        const patient = patients[Math.floor(rand() * patients.length)];
        const bookedAt = start.minus({ days: Math.floor(rand() * 20) + 1 }).toJSDate();
        const past = start < now;
        const late = start.hour >= 13;
        const missed = rand() < (late ? 0.14 : 0.08);
        const appt = new Appointment({
          code: `CW-${await nextSeq('appointment')}`,
          patient: patient._id,
          doctor: doctor._id,
          visitType: doctor.visitTypes[Math.floor(rand() * doctor.visitTypes.length)],
          appointmentAt: start.toJSDate(),
          durationMinutes: minutes,
          bookedAt,
          status: past ? (missed ? 'no_show' : 'attended') : 'scheduled',
        });
        appt.features = await buildFeatures({ patient, appointmentAt: appt.appointmentAt, bookedAt });
        appt.risk = isToday ? await scoreRisk(appt.features) : null;
        await appt.save();
        created++;
      }
    }
  }
  console.log(`Demo: ${patients.length} patients (password Patient123), ${created} appointments`);
  console.log("Today's visits were scored only if the ML service was running.");
}

(async () => {
  await connectDB();
  await seedBasics();
  if (process.argv.includes('--demo')) await seedDemo();
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
