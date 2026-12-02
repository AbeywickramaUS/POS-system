const mongoose = require('mongoose');

const closingSchema = new mongoose.Schema({
  date: { type: String, required: true, unique: true },
  openingCash: { type: Number, required: true, min: 0 },
  countedCash: { type: Number, required: true, min: 0 },
  expectedAtCount: { type: Number, required: true },
  differenceAtCount: { type: Number, required: true },
  note: { type: String, default: '', trim: true, maxlength: 500 },
  revisions: [{ openingCash: Number, countedCash: Number, expectedAtCount: Number,
    differenceAtCount: Number, note: String, changedAt: { type: Date, default: Date.now } }]
}, { timestamps: true });

module.exports = mongoose.model('CashClosing', closingSchema);
