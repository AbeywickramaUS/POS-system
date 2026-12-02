const mongoose = require('mongoose');

const cashMovementSchema = new mongoose.Schema({
  amount: { type: Number, required: true },
  reason: { type: String, required: true, trim: true, maxlength: 500 },
  occurredAt: { type: Date, default: Date.now, index: true }
}, { timestamps: true });

module.exports = mongoose.model('CashMovement', cashMovementSchema);
