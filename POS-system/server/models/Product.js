const mongoose = require('mongoose');

const stockBatchSchema = new mongoose.Schema({
  quantity: { type: Number, required: true, min: 0 },
  costPrice: { type: Number, required: true, min: 0 },
  receivedAt: { type: Date, required: true },
  expiryDate: { type: Date, default: null },
  source: { type: String, default: 'purchase' }
});

const productSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Product name is required'],
    trim: true
  },
  sinhalaName: { type: String, trim: true, default: '' },
  barcode: {
    type: String,
    unique: true,
    sparse: true,
    trim: true,
    index: true
  },
  category: {
    type: String,
    trim: true,
    default: 'General'
  },
  costPrice: {
    type: Number,
    required: [true, 'Cost price is required'],
    min: 0
  },
  sellingPrice: {
    type: Number,
    required: [true, 'Selling price is required'],
    min: 0
  },
  stock: {
    type: Number,
    default: 0,
    min: 0
  },
  batches: { type: [stockBatchSchema], default: [] },
  inventoryVersion: { type: Number, default: 0 },
  lowStockThreshold: {
    type: Number,
    default: 10,
    min: 0
  },
  unit: {
    type: String,
    default: 'pcs',
    enum: ['pcs', 'kg', 'g', 'litre', 'ml', 'pack', 'bottle', 'box', 'dozen', 'lb']
  },
  // If true, this product is sold in decimal/fractional quantities (e.g. rice by weight)
  allowDecimal: {
    type: Boolean,
    default: false
  },
  archivedAt: { type: Date, default: null }
}, {
  timestamps: true
});

// Text index for search
productSchema.index({ name: 'text', category: 'text' });

module.exports = mongoose.model('Product', productSchema);
