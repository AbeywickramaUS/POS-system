const { money } = require('./supplierMath');
const inDay = (value, start, end) => value && new Date(value) >= start && new Date(value) < end;

function summarizeCash({ sales = [], borrowerPayments = [], supplierEntries = [], movements = [] }, start, end) {
  const totals = { sales: 0, customerRefunds: 0, borrowerRepayments: 0,
    supplierPayments: 0, supplierRefunds: 0, otherMovements: 0 };
  for (const sale of sales) {
    const cashKept = money((sale.cashReceived || 0) - (sale.changeGiven || 0));
    if (inDay(sale.createdAt, start, end)) totals.sales += cashKept;
    if (inDay(sale.voidedAt, start, end)) totals.customerRefunds += cashKept;
    for (const returned of sale.returns || []) {
      if (inDay(returned.returnedAt, start, end)) totals.customerRefunds += returned.cashRefund || 0;
    }
  }
  for (const entry of borrowerPayments) if (inDay(entry.createdAt, start, end) && entry.paymentMethod === 'cash') totals.borrowerRepayments += entry.amount;
  for (const entry of supplierEntries) if (inDay(entry.occurredAt, start, end) && entry.paymentMethod === 'cash') {
    if (entry.type === 'delivery' || entry.type === 'payment') totals.supplierPayments += entry.cashAmount;
    if (entry.type === 'refund_received') totals.supplierRefunds += entry.cashAmount;
  }
  for (const movement of movements) if (inDay(movement.occurredAt, start, end)) totals.otherMovements += movement.amount;
  for (const key of Object.keys(totals)) totals[key] = money(totals[key]);
  const netMovement = money(totals.sales - totals.customerRefunds + totals.borrowerRepayments -
    totals.supplierPayments + totals.supplierRefunds + totals.otherMovements);
  return { ...totals, netMovement };
}

module.exports = { summarizeCash };
