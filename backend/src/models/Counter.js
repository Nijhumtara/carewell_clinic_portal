const mongoose = require('mongoose');

// Generates readable sequential numbers, e.g. appointment codes CW-1042
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true }, // counter name, e.g. "appointment"
  seq: { type: Number, default: 1000 },
});

const Counter = mongoose.model('Counter', counterSchema);

async function nextSeq(name) {
  const doc = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
  );
  return doc.seq;
}

module.exports = { Counter, nextSeq };