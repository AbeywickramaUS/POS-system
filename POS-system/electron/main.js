const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { pathToFileURL } = require('node:url');
const { startServer, getApiToken } = require('../server/index');
const { validSession } = require('../server/adminAuth');
const { printReceipt } = require('./printer');

let mainWindow;
let serverStartPromise;
const isDev = !app.isPackaged;

async function createWindow() {
  // Start Express server first
  if (!serverStartPromise) serverStartPromise = startServer();
  await serverStartPromise;

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 768,
    title: 'Abeywickrama Super Mart — POS System',
    icon: path.join(__dirname, '../public/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      devTools: isDev
    },
    autoHideMenuBar: true,
    show: false
  });

  const allowedPage = isDev
    ? 'http://localhost:5173/'
    : pathToFileURL(path.join(__dirname, '../dist/index.html')).href;
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(allowedPage)) event.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // Load React app
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.maximize();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers
ipcMain.handle('get-api-token', (event) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) {
    throw new Error('Unauthorized renderer');
  }
  return getApiToken();
});
ipcMain.handle('print-receipt', async (event, saleData, token) => {
  if (event.sender !== mainWindow?.webContents || !validSession(token)) return { success: false, error: 'Admin sign-in required.' };
  try {
    await printReceipt(saleData);
    return { success: true };
  } catch (error) {
    console.error('Print error:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-printers', async (event, token) => {
  if (event.sender !== mainWindow?.webContents || !validSession(token)) return [];
  try {
    const printers = await mainWindow.webContents.getPrintersAsync();
    return printers.map(p => ({
      name: p.name,
      isDefault: p.isDefault,
      status: p.status
    }));
  } catch (error) {
    return [];
  }
});

// App lifecycle
app.whenReady().then(createWindow).catch(error => {
  dialog.showErrorBox('POS database setup required', error.message);
  app.quit();
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
