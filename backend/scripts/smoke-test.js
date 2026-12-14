// End-to-end check of the whole API. Run it while the server is running:
//   terminal 1: npm run dev
//   terminal 2: npm run check
// It creates one test patient (smoke+<time>@test.com) and a booking, then cancels it.
// Needs `npm run seed` first (doctors + staff account).
require('dotenv').config();

const BASE = process.env.API_PUBLIC_URL || 'http://localhost:5000';
const STAFF_EMAIL = `staff@${process.env.STAFF_EMAIL_DOMAIN || 'carewell.clinic'}`;
let failures = 0;

let lastStep = '';
async function call(method, path, body, token) {
  lastStep = `${method} ${path}`;
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`);
  if (!ok) failures++;
}

(async () => {
  check('health', (await call('GET', '/health')).data.ok === true);

  const email = `smoke+${Date.now()}@test.com`;
  const reg = await call('POST', '/auth/register', {
    firstName: 'Smoke', lastName: 'Test', email, password: 'secret123', role: 'patient', acceptTerms: true, dateOfBirth: '1990-05-01',
  });
  check('register patient', reg.status === 201, reg.data.message);
  const token = reg.data.token;

  const { data: { doctors = [] } } = await call('GET', '/doctors');
  check('doctors seeded', doctors.length > 0, `${doctors.length} doctors`);
  if (!doctors.length) return console.log('Run `npm run seed` first.');
  const doctor = doctors[0];

  // Find the first free slot this month or next
  let slots = [];
  const now = new Date();
  for (const offset of [0, 1]) {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const av = await call('GET', `/doctors/${doctor._id}/availability?month=${month}`);
    slots = av.data.days.flatMap((day) => day.slots).filter((s) => s.available);
    if (slots.length >= 2) break;
  }
  check('availability has free slots', slots.length >= 2, `${slots.length} free`);

  const book = await call('POST', '/appointments', {
    doctorId: doctor._id, visitType: doctor.visitTypes[0], startsAt: slots[0].startsAt, notes: 'smoke test',
  }, token);
  check('book appointment', book.status === 201, book.data.message || book.data.appointment?.code);
  const appt = book.data.appointment;
  console.log('      risk from ML service:', appt?.risk ? `${appt.risk.label} (${appt.risk.score})` : 'null = Not scored (is ml_service running?)');

  const again = await call('POST', '/appointments', {
    doctorId: doctor._id, visitType: doctor.visitTypes[0], startsAt: slots[0].startsAt,
  }, token);
  check('same slot twice is refused', again.status === 409, again.data.message);

  const wrong = await call('POST', '/appointments', {
    doctorId: doctor._id, visitType: doctor.visitTypes[0], startsAt: new Date(Date.now() + 86400000).toISOString(),
  }, token);
  check('time outside schedule is refused', wrong.status === 400, wrong.data.message);

  const mine = await call('GET', '/appointments/mine', null, token);
  check('my appointments', mine.data.appointments?.some((a) => a._id === appt._id));

  const staffLogin = await call('POST', '/auth/login', { email: STAFF_EMAIL, password: 'Staff12345' });
  check('staff login', staffLogin.status === 200, staffLogin.data.message);
  const staffToken = staffLogin.data.token;

  const day = appt.appointmentAt.slice(0, 10);
  const sched = await call('GET', `/staff/schedule?date=${day}`, null, staffToken);
  check('staff schedule shows the booking', sched.data.appointments?.some((a) => a.code === appt.code));
  check('patient cannot open staff pages', (await call('GET', '/staff/schedule', null, token)).status === 403);
  check('reports', Array.isArray((await call('GET', '/staff/reports', null, staffToken)).data.weeks));

  const outcomeEarly = await call('PATCH', `/appointments/${appt._id}/outcome`, { status: 'attended' }, staffToken);
  check('outcome before the visit is refused', outcomeEarly.status === 409, outcomeEarly.data.message);

  const reminder = await call('POST', `/appointments/${appt._id}/reminder`, null, staffToken);
  check('send reminder', reminder.status === 200, reminder.data.message);

  if (new Date(slots[1].startsAt) - Date.now() > 24 * 3600 * 1000 && new Date(appt.appointmentAt) - Date.now() > 24 * 3600 * 1000) {
    const moved = await call('PATCH', `/appointments/${appt._id}/reschedule`, { startsAt: slots[1].startsAt }, token);
    check('reschedule', moved.status === 200, moved.data.message);
  } else {
    console.log('SKIP  reschedule (first free slots are less than 24 h away)');
  }

  const cancel = await call('PATCH', `/appointments/${appt._id}/cancel`, null, staffToken);
  check('cancel (staff)', cancel.data.appointment?.status === 'cancelled', cancel.data.message);

  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})().catch((err) => {
  console.error(`Could not run the checks. Failed at: ${lastStep}`);
  console.error('Error:', err.message, err.cause ? `-> ${err.cause.code || ''} ${err.cause.message || err.cause}` : '');
  console.error(`Base URL used: ${BASE}`);
  console.error('Now look at the "npm run dev" terminal for an error printed at the same moment.');
  process.exit(1);
});