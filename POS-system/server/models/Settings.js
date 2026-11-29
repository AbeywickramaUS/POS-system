const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema({
  key: {
    type: String,
    unique: true,
    required: true,
    default: 'shop_info'
  },
  shopName: {
    type: String,
    default: 'Abeywickrama Super Mart'
  },
  shopNameSinhala: { type: String, default: 'අබේවික්‍රම සුපර් මාර්ට්' },
  telephone: {
    type: String,
    default: '0412286918 / 0714888019 / 0701007418'
  },
  address: {
    type: String,
    default: 'Abeywickrama Super Mart, Kamburupitiya road, Kirinda, Puhulwella, Matara'
  },
  addressSinhala: { type: String, default: 'කඹුරුපිටිය පාර, කිරින්ද, පුහුල්වැල්ල, මාතර' },
  receiptFooter: {
    type: String,
    default: 'Thank you for shopping with us!'
  },
  receiptFooterSinhala: { type: String, default: 'අප සමඟ ගනුදෙනු කළ ඔබට ස්තුතියි!' },
  printerName: {
    type: String,
    default: ''
  },
  paperWidth: {
    type: Number,
    enum: [58, 80],
    default: 80
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Settings', settingsSchema);
