const mongoose = require('mongoose');

const invoiceCounterSchema = new mongoose.Schema({
  _id: String,
  sequence: { type: Number, default: 0 }
});

module.exports = mongoose.model('InvoiceCounter', invoiceCounterSchema);
