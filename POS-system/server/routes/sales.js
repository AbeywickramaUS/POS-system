const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Sale = require('../models/Sale');
const Product = require('../models/Product');
const Borrower = require('../models/Borrower');
const LoanTransaction = require('../models/LoanTransaction');
const InvoiceCounter = require('../models/InvoiceCounter');
const stockBatches = require('../inventoryBatches');
const runTransaction = require('../transaction');
const { returnPrice, returnAllocations } = require('../returnMath');

// Helper: generate invoice number
const generateInvoiceNo = async () => {
  const today = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(today);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const dateStr = `${values.year}${values.month}${values.day}`;
  const prefix = `INV-${dateStr}-`;
  const lastSale = await Sale.findOne({ invoiceNo: { $regex: `^${prefix}` } })
    .sort({ invoiceNo: -1 });
  const lastSequence = lastSale ? Number(lastSale.invoiceNo.split('-').pop()) || 0 : 0;
  await InvoiceCounter.updateOne({ _id: dateStr }, {
    $max: { sequence: lastSequence }
  }, { upsert: true });
  const counter = await InvoiceCounter.findByIdAndUpdate(
    dateStr, { $inc: { sequence: 1 } }, { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return `${prefix}${String(counter.sequence).padStart(4, '0')}`;
};

// POST /api/sales/checkout — process a sale (cash or credit)
const pendingCheckouts = new Set();
router.post('/checkout', async (req, res) => {
  const checkoutId = req.body.checkoutId;
  if (checkoutId && (typeof checkoutId !== 'string' || !/^[a-f0-9]{24}$/.test(checkoutId))) return res.status(400).json({ error: 'Invalid checkout ID' });
  if (checkoutId && pendingCheckouts.has(checkoutId)) return res.status(425).json({ error: 'Checkout is still processing' });
  if (checkoutId) pendingCheckouts.add(checkoutId);
  try {
    if (checkoutId) {
      const existing = await Sale.findById(checkoutId);
      if (existing) return res.json(existing);
    }
    const {
      items,
      orderDiscount = 0,
      cashReceived = 0,
      paymentType = 'cash', // 'cash' | 'credit'
      borrowerId = null
    } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({ error: 'Cart is empty' });
    }
    if (!Array.isArray(items)) return res.status(400).json({ error: 'Invalid cart' });
    const discountAmount = Number(orderDiscount);
    const paidAmount = Number(cashReceived);
    if (!Number.isFinite(discountAmount) || discountAmount < 0 ||
        !Number.isFinite(paidAmount) || paidAmount < 0) {
      return res.status(400).json({ error: 'Invalid discount or payment amount' });
    }
    if (!['cash', 'credit'].includes(paymentType)) {
      return res.status(400).json({ error: 'Invalid payment type' });
    }

    // Build sale items and validate stock
    const saleItems = [];
    let subtotal = 0;
    const seenProducts = new Set();

    for (const item of items) {
      if (!item || !item.productId || seenProducts.has(String(item.productId))) {
        return res.status(400).json({ error: 'Invalid or duplicate product in cart' });
      }
      seenProducts.add(String(item.productId));
      const product = await Product.findOne({ _id: item.productId, archivedAt: null });
      if (!product) {
        return res.status(404).json({ error: `Product not found: ${item.name || item.productId}` });
      }

      const qty = Number(item.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        return res.status(400).json({ error: `Invalid quantity for "${product.name}"` });
      }

      // Round stock and qty to 3 decimal places to avoid floating point issues
      const availableStock = stockBatches.availableToSell(product);
      const requestedQty = Math.round(qty * 1000) / 1000;
      if (requestedQty <= 0 || (!product.allowDecimal && !Number.isInteger(requestedQty))) {
        return res.status(400).json({ error: `Invalid quantity for "${product.name}"` });
      }

      if (availableStock < requestedQty) {
        return res.status(400).json({
          error: `Insufficient stock for "${product.name}". Available: ${availableStock} ${product.unit}, Requested: ${requestedQty} ${product.unit}`
        });
      }

      const itemDiscount = Number(item.discount ?? 0);
      const grossTotal = product.sellingPrice * requestedQty;
      if (!Number.isFinite(itemDiscount) || itemDiscount < 0 || itemDiscount > grossTotal) {
        return res.status(400).json({ error: `Invalid discount for "${product.name}"` });
      }
      const lineTotal = grossTotal - itemDiscount;
      saleItems.push({
        product: product._id,
        name: product.name,
        sinhalaName: product.sinhalaName || '',
        barcode: product.barcode || '',
        quantity: requestedQty,
        unit: product.unit,
        unitPrice: product.sellingPrice,
        discount: itemDiscount,
        lineTotal: Math.max(0, lineTotal)
      });
      subtotal += Math.max(0, lineTotal);
    }

    if (discountAmount > subtotal) {
      return res.status(400).json({ error: 'Bill discount exceeds subtotal' });
    }
    const grandTotal = subtotal - discountAmount;

    let borrower = null;
    let creditAmount = 0;
    let finalCashReceived = paidAmount;
    let changeGiven = 0;

    if (paymentType === 'credit') {
      if (!borrowerId) {
        return res.status(400).json({ error: 'Please select a borrower for credit customer checkout' });
      }

      borrower = await Borrower.findById(borrowerId);
      if (!borrower) {
        return res.status(404).json({ error: 'Selected borrower profile not found' });
      }

      if (borrower.status !== 'active') {
        return res.status(400).json({ error: `Borrower "${borrower.name}" is not active for new credit sales.` });
      }

      // If customer made an upfront partial payment
      if (finalCashReceived >= grandTotal) {
        // Fully paid with cash even though selected credit
        changeGiven = finalCashReceived - grandTotal;
        creditAmount = 0;
      } else {
        changeGiven = 0;
        creditAmount = Math.max(0, grandTotal - finalCashReceived);
      }

      // Check credit limit if specified
      if (borrower.creditLimit > 0 && (borrower.currentBalance + creditAmount) > borrower.creditLimit) {
        const availableCredit = Math.max(0, borrower.creditLimit - borrower.currentBalance);
        return res.status(400).json({
          error: `Credit limit exceeded for "${borrower.name}". Limit: Rs. ${borrower.creditLimit.toFixed(2)}, Current Debt: Rs. ${borrower.currentBalance.toFixed(2)}. Available credit: Rs. ${availableCredit.toFixed(2)}.`
        });
      }
    } else {
      // Cash payment
      if (finalCashReceived < grandTotal) {
        return res.status(400).json({ error: 'Insufficient cash received' });
      }
      changeGiven = finalCashReceived - grandTotal;
      creditAmount = 0;
    }

    const sale = await runTransaction(async () => {
      const invoiceNo = await generateInvoiceNo();
      for (const item of saleItems) {
        const allocations = await stockBatches.reserve(item.product, item.quantity);
        if (!allocations) {
          const error = new Error(`Stock changed for "${item.name}". Please refresh the cart and try again.`);
          error.status = 409;
          throw error;
        }
        item.costAllocations = allocations;
        item.costTotal = Math.round(allocations.reduce((sum, row) => sum + row.quantity * row.unitCost, 0) * 100) / 100;
      }
      const saved = await Sale.create({
        ...(checkoutId ? { _id: checkoutId } : {}), invoiceNo, items: saleItems,
        subtotal, orderDiscount: discountAmount, grandTotal, paymentType,
        borrower: borrower ? borrower._id : null,
        borrowerName: borrower ? borrower.name : '',
        borrowerPhone: borrower ? (borrower.phone || '') : '',
        creditAmount, cashReceived: finalCashReceived, changeGiven
      });

      if (paymentType === 'credit' && borrower) {
        const balanceBefore = borrower.currentBalance;
        const balanceAfter = balanceBefore + creditAmount;
        const updated = await Borrower.findOneAndUpdate(
          { _id: borrower._id, currentBalance: balanceBefore, status: 'active' },
          { $inc: {
            currentBalance: creditAmount,
            totalCreditGiven: grandTotal,
            totalPaid: Math.min(grandTotal, finalCashReceived)
          } }, { new: true }
        );
        if (!updated) {
          const error = new Error('Borrower balance or status changed. Refresh and try again.');
          error.status = 409;
          throw error;
        }
        if (creditAmount > 0) await LoanTransaction.create({
          borrower: borrower._id, type: 'credit_sale', amount: creditAmount,
          balanceBefore, balanceAfter, sale: saved._id, invoiceNo,
          notes: finalCashReceived > 0
            ? `Credit sale (Invoice #${invoiceNo}) - Total Rs. ${grandTotal.toFixed(2)}, Paid Rs. ${finalCashReceived.toFixed(2)} upfront`
            : `Credit sale (Invoice #${invoiceNo}) - Full bill charged to account`
        });
      }
      return saved;
    });
    res.status(201).json(sale);
  } catch (error) {
    res.status(error.status || (error.code === 11000 ? 409 : 500)).json({ error: error.message });
  } finally {
    if (checkoutId) pendingCheckouts.delete(checkoutId);
  }
});

// GET /api/sales — list sales (with date & paymentType filter)
router.get('/', async (req, res) => {
  try {
    const { startDate, endDate, paymentType, borrowerId, page = 1, limit = 50 } = req.query;
    const filter = {};

    if (startDate || endDate) {
      filter.createdAt = {};
      if (startDate) filter.createdAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = end;
      }
    }

    if (paymentType && paymentType !== 'all') {
      filter.paymentType = paymentType;
    }

    if (borrowerId) {
      filter.borrower = borrowerId;
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [sales, total] = await Promise.all([
      Sale.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)),
      Sale.countDocuments(filter)
    ]);

    res.json({
      sales,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit))
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/sales/:id — single sale detail
router.get('/:id', async (req, res) => {
  try {
    const sale = await Sale.findById(req.params.id).populate('borrower', 'name phone nic address');
    if (!sale) {
      return res.status(404).json({ error: 'Sale not found' });
    }
    res.json(sale);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/sales/:id/returns — return part of one invoice item
router.post('/:id/returns', async (req, res) => {
  const { returnId, itemIndex, quantity, restocked, reason } = req.body || {};
  const qty = Number(quantity);
  const index = Number(itemIndex);
  const note = String(reason || '').trim();
  if (!/^[a-f0-9]{24}$/i.test(returnId || '') || !Number.isInteger(index) || index < 0 ||
      !Number.isFinite(qty) || qty <= 0 || stockBatches.roundQty(qty) !== qty ||
      typeof restocked !== 'boolean' || !note || note.length > 500) {
    return res.status(400).json({ error: 'Select an item, valid quantity, stock decision, and reason.' });
  }
  try {
    const updated = await runTransaction(async () => {
      const sale = await Sale.findById(req.params.id);
      if (!sale) { const error = new Error('Invoice not found.'); error.status = 404; throw error; }
      if (sale.returns?.some(row => String(row._id) === returnId)) return sale;
      if (sale.voidedAt || sale.voiding) { const error = new Error('A voided invoice cannot be returned.'); error.status = 409; throw error; }
      const item = sale.items[index];
      if (!item) { const error = new Error('Invoice item not found.'); error.status = 400; throw error; }
      const product = await Product.findById(item.product);
      if (!product && restocked) { const error = new Error('Product no longer exists; choose no restock.'); error.status = 409; throw error; }
      if (product && !product.allowDecimal && !Number.isInteger(qty)) {
        const error = new Error('This product needs a whole-unit return.'); error.status = 400; throw error;
      }
      const refundAmount = returnPrice(sale, index, qty);
      const allocations = returnAllocations(sale, index, qty);
      let costRestored = 0;
      if (restocked) {
        await stockBatches.restore(item.product, allocations, qty, item.costTotal == null ? undefined : item.costTotal / item.quantity);
        if (allocations.length) costRestored = Math.round(allocations.reduce((sum, row) => sum + row.quantity * row.unitCost, 0) * 100) / 100;
      }
      let creditReversed = 0;
      let cashRefund = refundAmount;
      if (sale.paymentType === 'credit' && sale.borrower) {
        const borrower = await Borrower.findById(sale.borrower);
        if (!borrower) { const error = new Error('Borrower profile is missing.'); error.status = 409; throw error; }
        const laterEntry = await LoanTransaction.exists({
          borrower: borrower._id, sale: { $ne: sale._id }, createdAt: { $gt: sale.createdAt }
        });
        if (laterEntry) { const error = new Error('This credit account has later activity. Review the ledger before returning this invoice item.'); error.status = 409; throw error; }
        const alreadyReversed = (sale.returns || []).reduce((sum, row) => sum + row.creditReversed, 0);
        creditReversed = Math.min(refundAmount, Math.max(0, sale.creditAmount - alreadyReversed));
        cashRefund = Math.round((refundAmount - creditReversed) * 100) / 100;
        if (borrower.currentBalance < creditReversed) { const error = new Error('Borrower balance is too low for this credit reversal. Review the ledger.'); error.status = 409; throw error; }
        const changed = await Borrower.findOneAndUpdate(
          { _id: borrower._id, currentBalance: borrower.currentBalance },
          { $inc: { currentBalance: -creditReversed, totalCreditGiven: -refundAmount, totalPaid: -cashRefund } },
          { new: true }
        );
        if (!changed) { const error = new Error('Borrower balance changed. Retry.'); error.status = 409; throw error; }
        if (creditReversed > 0) await LoanTransaction.create({
          borrower: borrower._id, type: 'adjustment', amount: creditReversed,
          balanceBefore: borrower.currentBalance, balanceAfter: borrower.currentBalance - creditReversed,
          sale: sale._id, invoiceNo: sale.invoiceNo,
          notes: `Item return on invoice #${sale.invoiceNo}; Rs. ${creditReversed.toFixed(2)} removed from debt`
        });
      }
      const record = { _id: new mongoose.Types.ObjectId(returnId), itemIndex: index,
        quantity: qty, refundAmount, restocked, costRestored, cashRefund, creditReversed,
        reason: note, allocations, returnedAt: new Date() };
      const result = await Sale.findOneAndUpdate(
        { _id: sale._id, voidedAt: null, 'returns._id': { $ne: record._id } },
        { $push: { returns: record }, $inc: { returnedTotal: refundAmount, returnedRestockedCost: costRestored } },
        { new: true }
      );
      if (!result) { const error = new Error('Invoice changed. Retry.'); error.status = 409; throw error; }
      return result;
    });
    res.json(updated);
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});

// POST /api/sales/:id/void — keep the invoice and record its reversal
router.post('/:id/void', async (req, res) => {
  try {
    const updated = await runTransaction(async () => {
      const sale = await Sale.findById(req.params.id);
      if (!sale) { const error = new Error('Invoice not found'); error.status = 404; throw error; }
      if (sale.voidedAt || sale.voiding || sale.returns?.length) {
        const error = new Error(sale.returns?.length ? 'This invoice has item returns. It cannot also be voided.' : 'Invoice is already voided.');
        error.status = 409; throw error;
      }
      for (const item of sale.items) {
        if (!await Product.exists({ _id: item.product })) {
          const error = new Error(`Cannot restore stock: product "${item.name}" no longer exists`);
          error.status = 409; throw error;
        }
      }
      let borrower = null;
      if (sale.paymentType === 'credit' && sale.borrower) {
        borrower = await Borrower.findById(sale.borrower);
        if (!borrower) { const error = new Error('Borrower profile no longer exists'); error.status = 409; throw error; }
        const laterEntry = await LoanTransaction.exists({
          borrower: borrower._id, sale: { $ne: sale._id }, createdAt: { $gt: sale.createdAt }
        });
        if (laterEntry || borrower.currentBalance < sale.creditAmount) {
          const error = new Error('Cannot safely void this credit invoice after later borrower transactions. Review the ledger first.');
          error.status = 409; throw error;
        }
      }
      for (const item of sale.items) await stockBatches.restore(item.product, item.costAllocations, item.quantity);
      if (borrower) {
        const reversed = await Borrower.findOneAndUpdate(
          { _id: borrower._id, currentBalance: borrower.currentBalance },
          { $inc: {
            currentBalance: -sale.creditAmount,
            totalCreditGiven: -sale.grandTotal,
            totalPaid: -Math.min(sale.grandTotal, sale.cashReceived)
          } }, { new: true }
        );
        if (!reversed) { const error = new Error('Borrower balance changed. Retry after reviewing the ledger.'); error.status = 409; throw error; }
        if (sale.creditAmount > 0) await LoanTransaction.create({
          borrower: borrower._id, type: 'adjustment', amount: sale.creditAmount,
          balanceBefore: borrower.currentBalance,
          balanceAfter: borrower.currentBalance - sale.creditAmount,
          sale: sale._id, invoiceNo: sale.invoiceNo,
          notes: `Invoice #${sale.invoiceNo} voided — credit reversed`
        });
      }
      const result = await Sale.findOneAndUpdate(
        { _id: sale._id, voidedAt: null, voiding: { $ne: true }, 'returns.0': { $exists: false } },
        { $set: { voidedAt: new Date(), voidReason: String(req.body?.reason || 'Voided by cashier').trim().slice(0, 500) } },
        { new: true }
      );
      if (!result) { const error = new Error('Invoice changed. Retry.'); error.status = 409; throw error; }
      return result;
    });
    res.json(updated);
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message });
  }
});

router.delete('/:id', (req, res) => {
  res.status(405).json({ error: 'Invoices must be voided, not deleted' });
});

module.exports = router;

