const express = require('express');
const Sale = require('../models/Sale');
const LoanTransaction = require('../models/LoanTransaction');
const SupplierLedger = require('../models/SupplierLedger');
const CashMovement = require('../models/CashMovement');
const CashClosing = require('../models/CashClosing');
const { summarizeCash } = require('../cashSummary');
const { money } = require('../supplierMath');
const router = express.Router();

const localDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
function bounds(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Object.assign(new Error('Use a valid YYYY-MM-DD date.'), { status: 400 });
  const start = new Date(`${day}T00:00:00+05:30`);
  if (Number.isNaN(start.getTime()) || new Date(start.getTime() + 19800000).toISOString().slice(0, 10) !== day) {
    throw Object.assign(new Error('Invalid date.'), { status: 400 });
  }
  return [start, new Date(start.getTime() + 86400000)];
}

async function daySummary(day) {
  const [start, end] = bounds(day);
  const [sales, borrowerPayments, supplierEntries, movements, closing] = await Promise.all([
    Sale.find({ $or: [
      { createdAt: { $gte: start, $lt: end } },
      { voidedAt: { $gte: start, $lt: end } },
      { 'returns.returnedAt': { $gte: start, $lt: end } }
    ] }).lean(),
    LoanTransaction.find({ type: 'payment', createdAt: { $gte: start, $lt: end } }).lean(),
    SupplierLedger.find({ occurredAt: { $gte: start, $lt: end } }).lean(),
    CashMovement.find({ occurredAt: { $gte: start, $lt: end } }).sort({ occurredAt: -1 }).lean(),
    CashClosing.findOne({ date: day }).lean()
  ]);
  return { date: day, breakdown: summarizeCash({ sales, borrowerPayments, supplierEntries, movements }, start, end),
    movements, closing };
}

router.get('/day', async (req, res) => {
  try { res.json(await daySummary(String(req.query.date || localDay()))); }
  catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});

router.post('/movements', async (req, res) => {
  try {
    const amount = Number(req.body?.amount);
    const reason = String(req.body?.reason || '').trim();
    if (!Number.isFinite(amount) || amount === 0 || money(amount) !== amount || !reason || reason.length > 500) {
      return res.status(400).json({ error: 'Enter a signed cash amount and a reason.' });
    }
    res.status(201).json(await CashMovement.create({ amount, reason }));
  } catch (error) { res.status(500).json({ error: error.message }); }
});

router.put('/closing', async (req, res) => {
  try {
    const date = String(req.body?.date || localDay());
    bounds(date);
    const openingCash = Number(req.body?.openingCash);
    const countedCash = Number(req.body?.countedCash);
    const note = String(req.body?.note || '').trim();
    if (![openingCash, countedCash].every(value => Number.isFinite(value) && value >= 0 && money(value) === value) || note.length > 500) {
      return res.status(400).json({ error: 'Enter valid opening and counted cash amounts.' });
    }
    const summary = await daySummary(date);
    const expectedAtCount = money(openingCash + summary.breakdown.netMovement);
    const differenceAtCount = money(countedCash - expectedAtCount);
    const previous = await CashClosing.findOne({ date });
    const fields = { openingCash, countedCash, expectedAtCount, differenceAtCount, note };
    let closing;
    if (previous) {
      closing = await CashClosing.findOneAndUpdate({ _id: previous._id, updatedAt: previous.updatedAt },
        { $set: fields, $push: { revisions: {
          openingCash: previous.openingCash, countedCash: previous.countedCash,
          expectedAtCount: previous.expectedAtCount, differenceAtCount: previous.differenceAtCount,
          note: previous.note
        } } }, { new: true });
      if (!closing) return res.status(409).json({ error: 'Cash count changed. Refresh and retry.' });
    } else closing = await CashClosing.create({ date, ...fields });
    res.json(closing);
  } catch (error) { res.status(error.code === 11000 ? 409 : error.status || 500).json({ error: error.message }); }
});

module.exports = router;
