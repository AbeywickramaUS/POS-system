import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

import localReceiptPrinting from './server/localReceiptPrinting.cjs';

export default defineConfig({
  plugins: [react(), localReceiptPrinting()],
  server: {
    port: 5173,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/server/**', '**/electron/**'] },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
