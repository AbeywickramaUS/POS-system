const mongoose = require('mongoose');

const ledgerSchema = new mongoose.Schema({
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
  delivery: { type: mongoose.Schema.Types.ObjectId, ref: 'SupplierDelivery', default: null },
  type: { type: String, enum: ['delivery', 'payment', 'return', 'refund_received', 'offset'], required: true },
  amount: { type: Number, required: true, min: 0 },
  cashAmount: { type: Number, default: 0, min: 0 },
  paymentMethod: { type: String, enum: ['cash', 'bank_transfer', 'card', 'other'], default: 'cash' },
  payableBefore: { type: Number, required: true },
  payableAfter: { type: Number, required: true },
  refundDueBefore: { type: Number, required: true },
  refundDueAfter: { type: Number, required: true },
  note: { type: String, default: '', trim: true },
  reference: { type: String, default: '', trim: true },
  occurredAt: { type: Date, default: Date.now, index: true }
}, { timestamps: true });

module.exports = mongoose.model('SupplierLedger', ledgerSchema);
