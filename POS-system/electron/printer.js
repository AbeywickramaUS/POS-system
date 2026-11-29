async function printReceipt(data) {
  const { BrowserWindow } = require('electron');
  if (!data?.settings?.printerName) {
    throw new Error('No printer configured. Please set a printer in Settings.');
  }
  if (!data.sale) throw new Error('Sale data is missing.');

  if (process.platform === 'win32' && /^(XP-80C|Xprinter)(?:$|[ (])/i.test(data.settings.printerName)) {
    const { printThermalReceipt } = require('../server/printThermal.cjs');
    return printThermalReceipt(data);
  }

  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    const { buildReceiptHtml } = await import('../src/utils/receiptHtml.mjs');
    const logo = await require('node:fs/promises').readFile(require('node:path').join(__dirname,'../public/logo.png'));
    const html = buildReceiptHtml(data, 'data:image/png;base64,' + logo.toString('base64'));
    await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    // Chromium reports CSS pixels at 96 dpi; the print API takes micrometres.
    const height = await window.webContents.executeJavaScript(
      'document.fonts.ready.then(() => document.body.getBoundingClientRect().height)'
    );
    const width = Number(data.settings.paperWidth) === 58 ? 58000 : 80000;
    await new Promise((resolve, reject) => {
      window.webContents.print({
        silent: true,
        deviceName: data.settings.printerName,
        printBackground: true,
        pageSize: { width, height: Math.ceil(height * 25400 / 96) + 1000 },
        margins: { marginType: 'none' }
      }, (success, reason) => success ? resolve() : reject(new Error(reason || 'Print job failed')));
    });
  } finally {
    if (!window.isDestroyed()) window.close();
  }
}

module.exports = { printReceipt };
