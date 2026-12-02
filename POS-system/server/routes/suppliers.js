const express = require('express');
const mongoose = require('mongoose');
const Supplier = require('../models/Supplier');
const SupplierDelivery = require('../models/SupplierDelivery');
const SupplierLedger = require('../models/SupplierLedger');
const Product = require('../models/Product');
const { removeFromBatch, roundQty } = require('../inventoryBatches');
const { money, returnSettlement } = require('../supplierMath');
const runTransaction = require('../transaction');
const router = express.Router();

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const methods = ['cash', 'bank_transfer', 'card', 'other'];
const validMoney = amount => Number.isFinite(amount) && amount > 0 && money(amount) === amount;

router.get('/', async (req, res) => {
  try { res.json(await Supplier.find().sort({ name: 1 }).limit(500)); }
  catch (error) { res.status(500).json({ error: error.message }); }
});

router.post('/', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const notes = String(req.body?.notes || '').trim();
    if (!name || name.length > 120 || phone.length > 60 || notes.length > 500) fail('Enter a supplier name (up to 120 characters).');
    const supplier = await Supplier.create({ name, normalizedName: name.toLocaleLowerCase('en-US'), phone, notes });
    res.status(201).json(supplier);
  } catch (error) { res.status(error.code === 11000 ? 409 : error.status || 500).json({ error: error.code === 11000 ? 'Supplier already exists.' : error.message }); }
});

router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) fail('Invalid supplier ID.');
    const supplier = await Supplier.findById(req.params.id);
    if (!supplier) fail('Supplier not found.', 404);
    const [deliveries, ledger] = await Promise.all([
      SupplierDelivery.find({ supplier: supplier._id }).sort({ createdAt: -1 }).limit(100),
      SupplierLedger.find({ supplier: supplier._id }).sort({ occurredAt: -1, _id: -1 }).limit(200)
    ]);
    res.json({ supplier, deliveries, ledger });
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});

router.post('/:id/payments', async (req, res) => {
  try {
    const amount = Number(req.body?.amount);
    const paymentMethod = req.body?.paymentMethod || 'cash';
    const reference = String(req.body?.reference || '').trim();
    if (!validMoney(amount) || !methods.includes(paymentMethod) || reference.length > 100) fail('Enter a valid amount and payment method.');
    const result = await runTransaction(async () => {
      const supplier = await Supplier.findById(req.params.id);
      if (!supplier) fail('Supplier not found.', 404);
      if (amount > supplier.payable) fail('Payment exceeds the amount owed to this supplier.');
      const payableAfter = money(supplier.payable - amount);
      const changed = await Supplier.findOneAndUpdate({ _id: supplier._id, version: supplier.version },
        { $set: { payable: payableAfter }, $inc: { version: 1 } }, { new: true });
      if (!changed) fail('Supplier account changed. Retry.', 409);
      await SupplierLedger.create({ supplier: supplier._id, type: 'payment', amount, cashAmount: amount,
        paymentMethod, payableBefore: supplier.payable, payableAfter,
        refundDueBefore: supplier.refundDue, refundDueAfter: supplier.refundDue, reference });
      return changed;
    });
    res.status(201).json(result);
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});

router.post('/:id/deliveries/:deliveryId/returns', async (req, res) => {
  try {
    const quantity = Number(req.body?.quantity);
    const reason = String(req.body?.reason || '').trim();
    if (!Number.isFinite(quantity) || quantity <= 0 || roundQty(quantity) !== quantity || !reason || reason.length > 500) {
      fail('Enter a valid return quantity and reason.');
    }
    const result = await runTransaction(async () => {
      const supplier = await Supplier.findById(req.params.id);
      const delivery = await SupplierDelivery.findOne({ _id: req.params.deliveryId, supplier: req.params.id });
      if (!supplier || !delivery) fail('Supplier delivery not found.', 404);
      const product = await Product.findById(delivery.product);
      if (!product) fail('Product no longer exists.', 409);
      if (!product.allowDecimal && !Number.isInteger(quantity)) fail('This product needs a whole-unit return.');
      if (roundQty(delivery.returnedQuantity + quantity) > delivery.quantity) fail('Return exceeds this delivery.', 409);
      await removeFromBatch(delivery.product, delivery.batchId, quantity);
      const value = roundQty(delivery.returnedQuantity + quantity) === delivery.quantity
        ? money(delivery.total - (delivery.returns || []).reduce((sum, row) => sum + row.value, 0))
        : money(quantity * delivery.unitCost);
      const { payableReduced, refundDue } = returnSettlement(value, supplier.payable);
      const payableAfter = money(supplier.payable - payableReduced);
      const refundDueAfter = money(supplier.refundDue + refundDue);
      const changed = await Supplier.findOneAndUpdate({ _id: supplier._id, version: supplier.version },
        { $set: { payable: payableAfter, refundDue: refundDueAfter }, $inc: { version: 1 } }, { new: true });
      if (!changed) fail('Supplier account changed. Retry.', 409);
      const updated = await SupplierDelivery.findOneAndUpdate(
        { _id: delivery._id, returnedQuantity: delivery.returnedQuantity },
        { $inc: { returnedQuantity: quantity }, $push: { returns: { quantity, value, payableReduced, refundDue, reason } } },
        { new: true }
      );
      if (!updated) fail('Delivery changed. Retry.', 409);
      await SupplierLedger.create({ supplier: supplier._id, delivery: delivery._id, type: 'return',
        amount: value, payableBefore: supplier.payable, payableAfter,
        refundDueBefore: supplier.refundDue, refundDueAfter, note: reason, reference: delivery.invoiceNo });
      return { delivery: updated, supplier: changed, payableReduced, refundDue };
    });
    res.status(201).json(result);
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});

router.post('/:id/refunds', async (req, res) => {
  try {
    const amount = Number(req.body?.amount);
    const paymentMethod = req.body?.paymentMethod || 'cash';
    const reference = String(req.body?.reference || '').trim();
    if (!validMoney(amount) || !methods.includes(paymentMethod) || reference.length > 100) fail('Enter a valid received amount and method.');
    const result = await runTransaction(async () => {
      const supplier = await Supplier.findById(req.params.id);
      if (!supplier) fail('Supplier not found.', 404);
      if (amount > supplier.refundDue) fail('Refund exceeds the amount owed back by this supplier.');
      const refundDueAfter = money(supplier.refundDue - amount);
      const changed = await Supplier.findOneAndUpdate({ _id: supplier._id, version: supplier.version },
        { $set: { refundDue: refundDueAfter }, $inc: { version: 1 } }, { new: true });
      if (!changed) fail('Supplier account changed. Retry.', 409);
      await SupplierLedger.create({ supplier: supplier._id, type: 'refund_received', amount,
        cashAmount: amount, paymentMethod, payableBefore: supplier.payable, payableAfter: supplier.payable,
        refundDueBefore: supplier.refundDue, refundDueAfter, reference });
      return changed;
    });
    res.status(201).json(result);
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});

router.post('/:id/offset', async (req, res) => {
  try {
    const amount = Number(req.body?.amount);
    if (!validMoney(amount)) fail('Enter a valid credit amount.');
    const result = await runTransaction(async () => {
      const supplier = await Supplier.findById(req.params.id);
      if (!supplier) fail('Supplier not found.', 404);
      if (amount > supplier.payable || amount > supplier.refundDue) fail('Credit exceeds the smaller account balance.');
      const payableAfter = money(supplier.payable - amount);
      const refundDueAfter = money(supplier.refundDue - amount);
      const changed = await Supplier.findOneAndUpdate({ _id: supplier._id, version: supplier.version },
        { $set: { payable: payableAfter, refundDue: refundDueAfter }, $inc: { version: 1 } }, { new: true });
      if (!changed) fail('Supplier account changed. Retry.', 409);
      await SupplierLedger.create({ supplier: supplier._id, type: 'offset', amount,
        payableBefore: supplier.payable, payableAfter, refundDueBefore: supplier.refundDue,
        refundDueAfter, note: 'Supplier refund credit applied to purchases' });
      return changed;
    });
    res.status(201).json(result);
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});

module.exports = router;
