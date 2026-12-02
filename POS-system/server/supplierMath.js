const money = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

function returnSettlement(value, payable) {
  const payableReduced = money(Math.min(value, payable));
  return { payableReduced, refundDue: money(value - payableReduced) };
}

module.exports = { money, returnSettlement };
