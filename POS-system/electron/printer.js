const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);

const money = (value) => `රු. ${Number(value || 0).toFixed(2)}`;

function buildReceiptHtml({ sale, settings }) {
  const paperWidth = Number(settings.paperWidth) === 58 ? 58 : 80;
  const date = new Date(sale.createdAt || Date.now());
  const formatDate = new Intl.DateTimeFormat('si-LK', {
    timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit'
  }).format(date);
  const rows = (sale.items || []).map((item) => {
    const name = item.sinhalaName || item.name || '';
    const total = item.lineTotal ?? (item.unitPrice * item.quantity - (item.discount || 0));
    return `<div class="item">
      <div class="item-name">${escapeHtml(name)}</div>
      <div class="item-details"><span>${escapeHtml(item.quantity)} × ${money(item.unitPrice)}</span><strong>${money(total)}</strong></div>
      ${item.discount > 0 ? `<div class="discount">වට්ටම: −${money(item.discount)}</div>` : ''}
    </div>`;
  }).join('');

  const payment = sale.paymentType === 'credit'
    ? `<div class="line"><span>ගෙවීමේ ක්‍රමය</span><strong>ණය</strong></div>
       ${sale.borrowerName ? `<div class="line"><span>ණය ගනුදෙනුකරු</span><strong>${escapeHtml(sale.borrowerName)}</strong></div>` : ''}
       <div class="line"><span>මුලින් ගෙවූ මුදල</span><strong>${money(sale.cashReceived)}</strong></div>
       <div class="line"><span>ණයට එකතු වූ මුදල</span><strong>${money(sale.creditAmount)}</strong></div>
       ${sale.changeGiven > 0 ? `<div class="line"><span>ඉතිරි මුදල</span><strong>${money(sale.changeGiven)}</strong></div>` : ''}`
    : `<div class="line"><span>ගෙවීමේ ක්‍රමය</span><strong>මුදල්</strong></div>
       <div class="line"><span>ගෙවූ මුදල</span><strong>${money(sale.cashReceived)}</strong></div>
       <div class="line"><span>ඉතිරි මුදල</span><strong>${money(sale.changeGiven)}</strong></div>`;

  return `<!doctype html><html lang="si"><head><meta charset="utf-8"><title>බිල්පත</title>
    <style>
      @page { margin: 0; }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; }
      body { width: ${paperWidth}mm; padding: 3mm 4mm 6mm; color: #000; background: #fff;
        font: ${paperWidth === 58 ? 10 : 11}px/1.4 'Nirmala UI', 'Iskoola Pota', sans-serif; }
      .center { text-align: center; }
      .shop { font-size: ${paperWidth === 58 ? 13 : 15}px; font-weight: 700; }
      .rule { border-top: 1px dashed #000; margin: 7px 0; }
      .item { margin: 6px 0; break-inside: avoid; }
      .item-name { font-weight: 600; overflow-wrap: anywhere; }
      .item-details, .line { display: flex; justify-content: space-between; gap: 6px; }
      .item-details > *, .line > * { min-width: 0; overflow-wrap: anywhere; }
      .item-details strong, .line strong { text-align: right; }
      .discount { text-align: right; }
      .total { font-size: 13px; font-weight: 700; }
      .footer { margin-top: 8px; }
    </style></head><body>
    <header class="center">
      <div class="shop">${escapeHtml(settings.shopNameSinhala || settings.shopName || 'වෙළඳසැල')}</div>
      <div>${escapeHtml(settings.addressSinhala || settings.address || '')}</div>
      <div>දුරකථන: ${escapeHtml(settings.telephone || '')}</div>
    </header>
    <div class="rule"></div>
    <div class="line"><span>බිල් අංකය</span><strong>${escapeHtml(sale.invoiceNo)}</strong></div>
    <div class="line"><span>දිනය</span><strong>${escapeHtml(formatDate)}</strong></div>
    <div class="rule"></div>
    <div class="line"><strong>භාණ්ඩය / ප්‍රමාණය</strong><strong>මුදල</strong></div>
    ${rows}
    <div class="rule"></div>
    <div class="line"><span>උප එකතුව</span><strong>${money(sale.subtotal)}</strong></div>
    ${sale.orderDiscount > 0 ? `<div class="line"><span>බිල් වට්ටම</span><strong>−${money(sale.orderDiscount)}</strong></div>` : ''}
    <div class="line total"><span>මුළු මුදල</span><strong>${money(sale.grandTotal)}</strong></div>
    <div class="rule"></div>
    ${payment}
    <div class="rule"></div>
    <footer class="center footer">${escapeHtml(settings.receiptFooterSinhala || settings.receiptFooter || 'ස්තුතියි!')}</footer>
    </body></html>`;
}

async function printReceipt(data) {
  const { BrowserWindow } = require('electron');
  if (!data?.settings?.printerName) {
    throw new Error('No printer configured. Please set a printer in Settings.');
  }
  if (!data.sale) throw new Error('Sale data is missing.');

  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    const html = buildReceiptHtml(data);
    await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    await new Promise((resolve, reject) => {
      window.webContents.print({
        silent: true,
        deviceName: data.settings.printerName,
        printBackground: true,
        margins: { marginType: 'none' }
      }, (success, reason) => success ? resolve() : reject(new Error(reason || 'Print job failed')));
    });
  } finally {
    if (!window.isDestroyed()) window.close();
  }
}

module.exports = { printReceipt, buildReceiptHtml };
