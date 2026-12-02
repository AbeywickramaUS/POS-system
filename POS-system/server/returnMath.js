const roundQty = value => Math.round(value * 1000) / 1000;
const cents = value => Math.round(Number(value) * 100);

function netLineCents(sale) {
  const subtotalCents = cents(sale.subtotal);
  let discountLeft = cents(sale.orderDiscount);
  return sale.items.map((item, index) => {
    const lineCents = cents(item.lineTotal);
    const share = index === sale.items.length - 1 ? discountLeft
      : subtotalCents ? Math.min(discountLeft, lineCents, Math.round(cents(sale.orderDiscount) * lineCents / subtotalCents)) : 0;
    discountLeft -= share;
    return lineCents - share;
  });
}

function returnPrice(sale, itemIndex, quantity) {
  const item = sale.items[itemIndex];
  if (!item) throw new Error('Invoice item not found.');
  const prior = (sale.returns || []).filter(row => row.itemIndex === itemIndex);
  const alreadyReturned = roundQty(prior.reduce((sum, row) => sum + row.quantity, 0));
  if (!Number.isFinite(quantity) || quantity <= 0 || roundQty(quantity) !== quantity ||
      roundQty(alreadyReturned + quantity) > item.quantity) throw new Error('Return quantity exceeds the remaining quantity on this invoice item.');
  const lineCents = netLineCents(sale)[itemIndex];
  const remainingCents = lineCents - prior.reduce((sum, row) => sum + cents(row.refundAmount), 0);
  const refundCents = roundQty(alreadyReturned + quantity) === item.quantity
    ? remainingCents : Math.round(lineCents * quantity / item.quantity);
  return Math.max(0, refundCents) / 100;
}

function returnAllocations(sale, itemIndex, quantity) {
  const original = sale.items[itemIndex].costAllocations || [];
  const used = new Map(original.map(row => [String(row.batchId), row.quantity]));
  for (const previous of sale.returns || []) {
    if (previous.itemIndex !== itemIndex) continue;
    for (const row of previous.allocations || []) used.set(String(row.batchId),
      roundQty((used.get(String(row.batchId)) || 0) - row.quantity));
  }
  let left = quantity;
  const allocations = [];
  for (const row of [...original].reverse()) {
    const available = used.get(String(row.batchId)) || 0;
    const taken = roundQty(Math.min(left, available));
    if (taken <= 0) continue;
    allocations.push({ batchId: row.batchId, quantity: taken, unitCost: row.unitCost });
    left = roundQty(left - taken);
    if (left === 0) break;
  }
  if (original.length && left > 0) throw new Error('Original stock costs do not cover this return. Review the invoice.');
  return allocations;
}

module.exports = { returnPrice, returnAllocations, netLineCents };
