const mongoose = require('mongoose');

const saleItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  name: { type: String, required: true },
  sinhalaName: { type: String, default: '' },
  barcode: { type: String, default: '' },
  quantity: { type: Number, required: true, min: 0.001 },
  unit: { type: String, trim: true },
  unitPrice: { type: Number, required: true, min: 0 },
  discount: { type: Number, default: 0, min: 0 },
  lineTotal: { type: Number, required: true },
  costTotal: { type: Number, default: null },
  costAllocations: [{ batchId: mongoose.Schema.Types.ObjectId, quantity: Number, unitCost: Number }]
}, { _id: false });

const returnSchema = new mongoose.Schema({
  itemIndex: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 0.001 },
  refundAmount: { type: Number, required: true, min: 0 },
  restocked: { type: Boolean, required: true },
  costRestored: { type: Number, required: true, min: 0 },
  cashRefund: { type: Number, required: true, min: 0 },
  creditReversed: { type: Number, required: true, min: 0 },
  reason: { type: String, required: true, trim: true, maxlength: 500 },
  allocations: [{ batchId: mongoose.Schema.Types.ObjectId, quantity: Number, unitCost: Number }],
  returnedAt: { type: Date, default: Date.now }
});

const saleSchema = new mongoose.Schema({
  invoiceNo: {
    type: String,
    unique: true,
    required: true,
    index: true
  },
  items: [saleItemSchema],
  subtotal: {
    type: Number,
    required: true,
    min: 0
  },
  orderDiscount: {
    type: Number,
    default: 0,
    min: 0
  },
  grandTotal: {
    type: Number,
    required: true,
    min: 0
  },
  paymentType: {
    type: String,
    enum: ['cash', 'credit'],
    default: 'cash',
    index: true
  },
  borrower: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Borrower',
    default: null
  },
  borrowerName: {
    type: String,
    default: ''
  },
  borrowerPhone: {
    type: String,
    default: ''
  },
  creditAmount: {
    type: Number,
    default: 0,
    min: 0
  },
  cashReceived: {
    type: Number,
    default: 0,
    min: 0
  },
  changeGiven: {
    type: Number,
    default: 0,
    min: 0
  },
  returns: { type: [returnSchema], default: [] },
  returnedTotal: { type: Number, default: 0, min: 0 },
  returnedRestockedCost: { type: Number, default: 0, min: 0 },
  voiding: { type: Boolean, default: false },
  voidedAt: { type: Date, default: null },
  voidReason: { type: String, default: '' }
}, {
  timestamps: true
});

// Index for date-based queries (reporting)
saleSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Sale', saleSchema);
