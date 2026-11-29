# Abeywickrama Super Mart POS

Offline React, Express, MongoDB, and Electron point-of-sale application.

## Run on a Windows PC

1. Install Node.js and start MongoDB on `127.0.0.1:27017`.
2. In this `POS-system` directory, run `npm ci`.
3. Run `npm run dev` for the browser version at `http://localhost:5173`, or run `npm run electron:dev` for the desktop version. The desktop command starts its own API server; do not run both commands at once.
4. In Settings, select the installed Windows receipt printer and set its paper width to 80 mm (or 58 mm if that matches the printer). Set the same paper size in the Windows printer driver, then use **Print Test Receipt**.

The API listens only on `127.0.0.1:3001`. The browser development UI is permitted from `localhost:5173`; the desktop UI receives its local API token through Electron. A production installer is not configured yet.

## Sinhala receipts

Enter **Sinhala Receipt Name** when creating or editing each product. Existing products without this field print their existing name until updated. Sinhala shop name, address, and footer are editable in Settings. The receipt uses the Windows printer driver and Sinhala font support; verify paper feed, text clarity, and cutting on the actual printer.

## Sales and voids

Invoice removal is now a void operation. Voided invoices remain visible and are excluded from reports. Stock is returned. A credit invoice with later borrower ledger activity cannot be automatically voided; review and correct that account manually.

Checkout, void, and borrower ledger changes use conditional updates and request-level rollback on standalone MongoDB. A process crash during a multi-document operation can still leave partial changes. Full crash-safe atomicity requires MongoDB replica-set transactions; do not assume a standalone MongoDB server provides them.
