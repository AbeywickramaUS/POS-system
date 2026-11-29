export async function printSaleReceipt({sale, settings}) {
  if (window.electronAPI) {
    const result = await window.electronAPI.printReceipt({ sale, settings });
    return { ...result, message: 'Receipt sent to printer' };
  }

  const response = await fetch('/local-receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sale._id ? { saleId: sale._id } : { testSale: sale })
  });
  return response.json();
}
