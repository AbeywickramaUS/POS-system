const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  printReceipt: (saleData, token) => ipcRenderer.invoke('print-receipt', saleData, token),
  getPrinters: token => ipcRenderer.invoke('get-printers', token),
  getApiToken: () => ipcRenderer.invoke('get-api-token')
});
