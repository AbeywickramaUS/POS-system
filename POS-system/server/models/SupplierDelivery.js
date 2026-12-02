const mongoose = require('mongoose');

const deliverySchema = new mongoose.Schema({
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
  supplierName: { type: String, required: true },
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  batchId: { type: mongoose.Schema.Types.ObjectId, required: true },
  invoiceNo: { type: String, default: '', trim: true },
  quantity: { type: Number, required: true, min: 0.001 },
  unitCost: { type: Number, required: true, min: 0 },
  total: { type: Number, required: true, min: 0 },
  paidAtReceipt: { type: Number, required: true, min: 0 },
  paymentMethod: { type: String, enum: ['cash', 'bank_transfer', 'card', 'other'], default: 'cash' },
  expiryDate: { type: Date, default: null },
  returnedQuantity: { type: Number, default: 0, min: 0 },
  returns: [{ quantity: Number, value: Number, payableReduced: Number, refundDue: Number,
    reason: String, returnedAt: { type: Date, default: Date.now } }]
}, { timestamps: true });

module.exports = mongoose.model('SupplierDelivery', deliverySchema);
