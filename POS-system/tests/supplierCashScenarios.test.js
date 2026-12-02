const test = require('node:test');
const assert = require('node:assert/strict');
const { returnSettlement } = require('../server/supplierMath');
const { summarizeCash } = require('../server/cashSummary');

test('supplier return reduces credit first and records a refund due for the remainder', () => {
  assert.deepEqual(returnSettlement(500, 300), { payableReduced: 300, refundDue: 200 });
  assert.deepEqual(returnSettlement(120, 300), { payableReduced: 120, refundDue: 0 });
});

test('daily cash includes physical cash events on their actual day', () => {
  const start = new Date('2026-12-03T00:00:00+05:30');
  const end = new Date(start.getTime() + 86400000);
  const result = summarizeCash({
    sales: [{ createdAt: new Date('2026-12-02T18:00:00+05:30'), paymentType: 'cash', cashReceived: 500, changeGiven: 50,
      returns: [{ returnedAt: new Date('2026-12-03T10:00:00+05:30'), cashRefund: 100 }] },
    { createdAt: new Date('2026-12-03T11:00:00+05:30'), paymentType: 'credit', cashReceived: 250, changeGiven: 50,
      voidedAt: new Date('2026-12-03T12:00:00+05:30') }],
    borrowerPayments: [{ createdAt: new Date('2026-12-03T13:00:00+05:30'), paymentMethod: 'cash', amount: 300 },
      { createdAt: new Date('2026-12-03T13:00:00+05:30'), paymentMethod: 'bank_transfer', amount: 400 }],
    supplierEntries: [{ occurredAt: new Date('2026-12-03T14:00:00+05:30'), type: 'delivery', paymentMethod: 'cash', cashAmount: 150 },
      { occurredAt: new Date('2026-12-03T15:00:00+05:30'), type: 'refund_received', paymentMethod: 'cash', cashAmount: 80 }],
    movements: [{ occurredAt: new Date('2026-12-03T16:00:00+05:30'), amount: -20 }]
  }, start, end);
  assert.equal(result.sales, 200);
  assert.equal(result.customerRefunds, 300);
  assert.equal(result.borrowerRepayments, 300);
  assert.equal(result.supplierPayments, 150);
  assert.equal(result.supplierRefunds, 80);
  assert.equal(result.netMovement, 110);
});
