const mongoose = require('mongoose');

const stockAdjustmentSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  productName: { type: String, required: true },
  quantity: { type: Number, required: true },
  reason: { type: String, required: true, enum: ['expired', 'damaged', 'missing', 'stock_count', 'other'] },
  note: { type: String, required: true, trim: true, maxlength: 500 },
  costTotal: { type: Number, required: true, min: 0 },
  allocations: [{ batchId: mongoose.Schema.Types.ObjectId, quantity: Number, unitCost: Number }]
}, { timestamps: true });

stockAdjustmentSchema.index({ createdAt: -1 });
module.exports = mongoose.model('StockAdjustment', stockAdjustmentSchema);
