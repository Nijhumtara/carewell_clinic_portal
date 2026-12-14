// Sends email through SMTP when SMTP_HOST is set (e.g. Mailtrap's free sandbox,
// which catches every email in a test inbox so nothing reaches real people).
// Without SMTP_HOST, emails are printed to the console instead.
const nodemailer = require('nodemailer');

let transporter = null;
function getTransporter() {
  if (!process.env.SMTP_HOST) return null;
  transporter ||= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 2525),
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

async function sendEmail({ to, subject, text }) {
  const t = getTransporter();
  if (!t) {
    console.log('\n--- EMAIL (dev mode, not actually sent) ---');
    console.log(`To: ${to}\nSubject: ${subject}\n\n${text}`);
    console.log('-------------------------------------------\n');
    return;
  }
  await t.sendMail({ from: process.env.MAIL_FROM || 'Carewell Clinic <no-reply@carewell.clinic>', to, subject, text });
}

module.exports = { sendEmail };
