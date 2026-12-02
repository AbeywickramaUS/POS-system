# Developer Logs — POS System

## Project: Abeywickrama Super Mart — Offline POS System
**Started:** 2026-08-11

---

## Log Entry #1 — Project Initialization
**Date:** 2026-08-11 00:32
**Phase:** 1 — Project Scaffolding

### Changes Made
- Created `package.json` with all dependencies:
  - **Runtime**: electron, express, mongoose, react, react-dom, react-router-dom, chart.js, react-chartjs-2, node-thermal-printer, react-icons, react-toastify, axios, cors, concurrently
  - **Dev**: vite, @vitejs/plugin-react, electron
- Created `vite.config.js` — React dev server on port 5173, proxy `/api` → `localhost:3001`
- Created `index.html` — Vite entry point with Inter font from Google Fonts
- Created this `developer_logs.md` file

### Architecture Decisions
- Electron Main process hosts both the Express API server and the BrowserWindow
- React frontend communicates with Express via HTTP on localhost:3001
- MongoDB Community Server runs as a separate Windows service on localhost:27017
- Thermal printing via `node-thermal-printer` runs in Electron Main, exposed via IPC

### Status
✅ Phase 1 complete — scaffolding files created

---

## Log Entry #2 — Server Layer (Express + Mongoose)
**Date:** 2026-08-11 00:35
**Phase:** 2 — Server Implementation

### Changes Made
- `server/db.js` — Mongoose connection to `mongodb://localhost:27017/pos_system`
- `server/models/Product.js` — Product schema with barcode index, text search, stock tracking
- `server/models/Sale.js` — Sale schema with embedded items, invoice number, timestamps
- `server/models/Settings.js` — Settings schema with exact default shop info values
- `server/routes/products.js` — Full CRUD + barcode lookup + stock adjustment + search + pagination
- `server/routes/sales.js` — Checkout (validates stock, deducts, generates invoice), sale listing
- `server/routes/settings.js` — Get/update shop settings with upsert
- `server/routes/reports.js` — Daily summary, 30-day chart data, top products, low stock report
- `server/seed.js` — Seeds default shop settings (Abeywickrama Super Mart details)
- `server/index.js` — Express entry, mounts all routes on port 3001

### API Endpoints
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/products` | List products (search, filter, paginate) |
| GET | `/api/products/barcode/:barcode` | Barcode lookup |
| POST | `/api/products` | Create product |
| PUT | `/api/products/:id` | Update product |
| DELETE | `/api/products/:id` | Delete product |
| PATCH | `/api/products/:id/stock` | Adjust stock (+/-) |
| POST | `/api/sales/checkout` | Process sale, deduct stock |
| GET | `/api/sales` | List sales (date filter) |
| GET | `/api/settings` | Get shop settings |
| PUT | `/api/settings` | Update shop settings |
| GET | `/api/reports/daily-summary` | Today's revenue, transactions, etc. |
| GET | `/api/reports/daily-chart` | Sales totals for last N days |
| GET | `/api/reports/top-products` | Top selling products |
| GET | `/api/reports/low-stock` | Products below threshold |

### Status
✅ Phase 2 complete — all server files created

---

## Log Entry #3 — Electron Shell
**Date:** 2026-08-11 00:38
**Phase:** 3 — Electron Integration

### Changes Made
- `electron/main.js` — Starts Express server, creates BrowserWindow (1280×800, maximized), registers IPC handlers
- `electron/preload.js` — Context bridge exposing `printReceipt()` and `getPrinters()` to renderer
- `electron/printer.js` — Full ESC/POS receipt builder using `node-thermal-printer`:
  - Centered shop header (name, address, telephone)
  - Invoice info (number + date)
  - Columnar items table with item-level discounts
  - Subtotal, order discount, grand total
  - Cash received, change given
  - Footer message + paper cut command

### Security
- `contextIsolation: true`, `nodeIntegration: false`
- Menu bar auto-hidden
- DevTools only in dev mode

### Status
✅ Phase 3 complete — Electron shell ready

---

## Log Entry #4 — React Frontend
**Date:** 2026-08-11 00:40
**Phase:** 4 — Frontend Implementation

### Changes Made

#### Design System (`src/index.css`)
- Full CSS custom properties: dark theme palette, accent gradients, spacing, shadows, transitions
- Component styles: sidebar, topbar, cards, stat cards, buttons, forms, tables, modals, badges
- Sales-specific styles: cart layout, barcode input with glow, quantity controls, checkout panel
- Animations: fadeIn, slideUp, slideInRight, loading spinner
- Scrollbar styling, Toast overrides

#### Core Files
- `src/main.jsx` — React entry with BrowserRouter
- `src/App.jsx` — Routes: Dashboard(/), Sales(/sales), Inventory(/inventory), Settings(/settings)
- `src/utils/api.js` — Axios wrapper with all API method shortcuts

#### Layout Components
- `src/components/Layout/Sidebar.jsx` — Navigation with active highlights, low-stock badge, branding
- `src/components/Layout/Topbar.jsx` — Page title + live clock (updates every second)

#### Inventory Page
- `src/components/Inventory/InventoryPage.jsx`:
  - Searchable, filterable product table with pagination
  - Category dropdown filter + low-stock toggle
  - Stock adjustment (+/-) buttons on each row
  - Edit/Delete actions with confirmation modal
  - Stock status badges (In Stock / Low Stock / Out of Stock)
- `src/components/Inventory/ProductFormModal.jsx`:
  - Full form with validation (name, cost, selling price required)
  - Barcode field (scanner compatible)
  - Category with datalist autocomplete
  - Unit selector (pcs, kg, g, litre, ml, pack, box, dozen)
  - Supports both Add and Edit modes

#### Sales Terminal
- `src/components/Sales/SalesPage.jsx`:
  - Prominent barcode input field (auto-focused, glowing border)
  - Product search with dropdown results
  - Cart with quantity controls, item-level discount inputs, line totals
  - Order Summary panel: subtotal, order discount input, grand total
  - Cash received input with quick-fill buttons (Rs.100, 500, 1000, 2000, 5000, Exact)
  - Change calculation with green display
  - Insufficient cash warning
  - Complete Sale button → creates sale, deducts stock, prints receipt
  - Success overlay animation showing invoice number and change
  - Reprint Last Receipt button

#### Reports Dashboard
- `src/components/Reports/ReportsPage.jsx`:
  - 6 summary stat cards: Revenue, Transactions, Items Sold, Avg Sale, Total Products, Low Stock
  - Line chart (Chart.js) with 7/14/30 day toggle showing daily revenue
  - Top Selling Products table (top 10 by quantity)
  - Low Stock Alert table with status badges

#### Settings Page
- `src/components/Settings/SettingsPage.jsx`:
  - Shop info form: name, telephone, address, receipt footer
  - Printer selector (dropdown from system printers or manual input)
  - Print Test Receipt button
  - Live receipt preview (monospace format showing current settings)
  - Save Settings button

### Status
✅ Phase 4 complete — all frontend components created

---

## Log Entry #5 — Build & Verification
**Date:** 2026-08-11 08:10
**Phase:** 5 — Integration & Testing

### NPM Install
- ✅ 282 packages installed successfully
- 5 non-critical vulnerabilities (3 moderate, 2 high — typical for Electron projects)

### Vite Build
- ✅ Build successful — 107 modules transformed in 4.96s
- Output: `dist/index.html` (0.79kB), `dist/assets/index.css` (30.36kB), `dist/assets/index.js` (445.69kB)

### Server Tests (Automated)
- ✅ MongoDB connection: Connected to localhost:27017
- ✅ Database seeding: Shop settings seeded with Abeywickrama Super Mart defaults
- ✅ Health check: `/api/health` returns `{ status: "ok" }`
- ✅ Settings API: Returns correct shop name and telephone
- ✅ Product CRUD: Create, barcode lookup, delete all working
- ✅ Reports API: Daily summary returns correct structure

### Frontend Verification (Browser)
- ✅ **Dashboard**: Stat cards render, chart loads (empty data — no sales yet)
- ✅ **Sales Terminal**: Barcode input prominent, cart works, search dropdown works, quick cash buttons appear, checkout panel calculates correctly
- ✅ **Inventory**: Product table renders, Add Product modal works, categories and filters work
- ✅ **Settings**: Shop info pre-filled with correct defaults, receipt preview renders, printer config works

### Screenshots Captured
- Sales Terminal (empty cart)
- Sales Terminal (with item in cart + quick cash buttons)
- Inventory Management (empty state)
- Settings (shop info + receipt preview)

### Status
✅ Phase 5 complete — system fully built, tested, and verified

---

## Summary

| Component | Files | Status |
|-----------|-------|--------|
| Project Config | `package.json`, `vite.config.js`, `index.html`, `.gitignore` | ✅ |
| Server Models | `Product.js`, `Sale.js`, `Settings.js` | ✅ |
| Server Routes | `products.js`, `sales.js`, `settings.js`, `reports.js` | ✅ |
| Server Core | `db.js`, `seed.js`, `index.js` | ✅ |
| Electron | `main.js`, `preload.js`, `printer.js` | ✅ |
| React Core | `main.jsx`, `App.jsx`, `index.css`, `api.js` | ✅ |
| Layout | `Sidebar.jsx`, `Topbar.jsx` | ✅ |
| Inventory | `InventoryPage.jsx`, `ProductFormModal.jsx` | ✅ |
| Sales | `SalesPage.jsx` | ✅ |
| Reports | `ReportsPage.jsx` | ✅ |
| Settings | `SettingsPage.jsx` | ✅ |

### How to Run
```bash
# 1. Ensure MongoDB is running on localhost:27017
# 2. Install dependencies
npm install

# 3. Run in development mode (React + Express)
npm run dev

# 4. Run with Electron desktop wrapper
npm run electron:dev

# 5. Build for production
npm run build
```

### Known Limitations
- ~~Google Fonts CDN link in `index.html`~~ — **FIXED**: Replaced with locally bundled `@fontsource/inter`
- `node-thermal-printer` requires the printer to be installed as a Windows system printer
- Electron packaging (electron-builder) not yet configured — needed for distributable `.exe`

---

## Log Entry #6 — End-to-End Verification
**Date:** 2026-08-11 08:28
**Phase:** Final Validation

### E2E Test Results
Full browser-automated test performed:
1. ✅ **Added "Basmati Rice 5kg"** (barcode: 4901234567890, stock: 100, price: Rs.1250)
2. ✅ **Added "Sugar 1kg"** (barcode: 4901234567891, stock: 50, price: Rs.350)
3. ✅ **Completed a sale**: 2× Rice + 1× Sugar, Rs.50 order discount → Grand Total Rs.2800
4. ✅ **Dashboard updated**: Revenue Rs.2800, 1 transaction, 3 items sold
5. ✅ **Stock deducted**: Rice 100→98, Sugar 50→49

### Offline Font Fix
- Removed Google Fonts CDN links from `index.html`
- Installed `@fontsource/inter` npm package (bundled locally)
- Added font weight imports (300-800) in `src/main.jsx`
- Rebuild verified: 113 modules, 0 errors

### Status
✅ **System complete and fully verified**

---

## Log Entry #7 — Loan & Credit Transaction System with Borrower Profiles
**Date:** 2026-10-17
**Phase:** Feature Enhancement — Customer Credit & Loan Ledger

### Key Changes
1. **Borrower Model & Profiles (`server/models/Borrower.js`)**:
   - Separate profile for each credit customer / borrower (name, phone, NIC, address, creditLimit, currentBalance, totalCreditGiven, totalPaid, status, notes).
   - Dedicated indexes on name, phone, nic, and currentBalance.
2. **Loan Transaction Ledger (`server/models/LoanTransaction.js`)**:
   - Full audit trail recording transactions (`credit_sale`, `payment`, `manual_loan`, `adjustment`).
   - Tracks `balanceBefore`, `balanceAfter`, `amount`, `paymentMethod`, `reference`, `invoiceNo`, and timestamps.
3. **Sales Checkout Integration (`server/routes/sales.js` & `src/components/Sales/SalesPage.jsx`)**:
   - Customer type toggle: **Cash Customer** (Default) vs **Credit Customer**.
   - If **Cash**: Standard cash received and change given calculation.
   - If **Credit**:
     - Choose from registered borrower profiles with quick "+ New Profile" modal right from checkout.
     - Displays borrower's current debt balance and credit limit.
     - Supports optional upfront down payment, automatically adding the remaining balance to the borrower's debt ledger.
     - Enforces credit limits when configured.
     - Linked sale records `paymentType: 'credit'`, `borrower`, `borrowerName`, `creditAmount`.
4. **Thermal Printer Integration (`electron/printer.js`)**:
   - Prints `CREDIT CUSTOMER`, borrower name, upfront paid amount, and added credit balance on receipts.
5. **Loan Management Section (`src/components/Loans/`)**:
   - `LoansPage.jsx`: Top overview metric cards (Total Outstanding Debt, Total Borrowers, Total Repayments), search, filters (All / With Debt / Settled), sort options.
   - `BorrowerFormModal.jsx`: Add / edit borrower profiles with opening balance support.
   - `BorrowerProfileModal.jsx`: Comprehensive profile drawer/modal displaying full transaction history timeline, debt summary, available credit, print statement, and quick action buttons.
   - `RecordPaymentModal.jsx`: Record customer repayments (Cash, Card, Bank, Cheque) with full settle and partial payment shortcuts.
   - `ManualLoanModal.jsx`: Add manual loan or credit adjustment entries.
6. **Invoices View (`src/components/Invoices/InvoicesPage.jsx`)**:
   - Invoices table displays Payment Type badge (Cash / Credit) and Borrower Name.
   - Filter invoices by Payment Mode (All / Cash / Credit).
   - Invoice detail modal shows Customer Type, Upfront Paid, and Debt Added.
7. **Reversal on Invoice Deletion**:
   - Deleting a credit invoice automatically reverses the debtor's balance and creates an adjustment entry in their ledger.

---

## Log Entry #8 — MongoDB Setup & First Dev Environment Run
**Date:** 2026-11-26
**Phase:** Environment Setup & First Run

### Context
Running the project for the first time on a new machine. MongoDB was not installed — `mongod` was not found in PATH, and no MongoDB Windows service was present.

### Steps Performed

#### 1. MongoDB Installation (Portable / Zip Method)
- User provided: `mongodb-windows-x86_64-9.0.8.zip` (MongoDB Community Server 9.0.8, Windows x86_64)
- Verified zip contents — confirmed `mongod.exe` present at `bin/mongod.exe`
- Extracted to: `C:\mongodb\mongodb-win32-x86_64-windows-9.0.8\`
- Created data directory: `C:\mongodb\data\db`
- Created log directory: `C:\mongodb\logs\`

#### 2. Starting MongoDB
- Started `mongod.exe` as a background (hidden) Windows process:
  ```
  C:\mongodb\mongodb-win32-x86_64-windows-9.0.8\bin\mongod.exe
    --dbpath C:\mongodb\data\db
    --logpath C:\mongodb\logs\mongod.log
    --logappend
  ```
- Confirmed listening on `127.0.0.1:27017`
- MongoDB log file: `C:\mongodb\logs\mongod.log`

#### 3. POS Dev Server Started
- Ran `npm run dev` from `d:\sheha\POS system\POS-system\`
- This runs concurrently:
  - `[0] node server/index.js` → Express API on **http://localhost:3001**
  - `[1] vite` → React frontend on **http://localhost:5173**
- MongoDB connection established (8 active connections confirmed via `netstat`)
- Database seeded with default shop settings (Abeywickrama Super Mart)

### Runtime Status (Verified)
| Service | Address | Status |
|---------|---------|--------|
| MongoDB | `127.0.0.1:27017` | ✅ Running |
| Express API | `0.0.0.0:3001` | ✅ Running |
| Vite (React) | `localhost:5173` | ✅ Ready |

### How to Restart MongoDB (Next Session)
> MongoDB is installed as a **portable zip** (not a Windows service), so it must be started manually each session.

```powershell
# Run in PowerShell (Admin) each time before starting the POS app:
C:\mongodb\mongodb-win32-x86_64-windows-9.0.8\bin\mongod.exe --dbpath C:\mongodb\data\db --logpath C:\mongodb\logs\mongod.log --logappend
```

Then in a second terminal:
```bash
cd "d:\sheha\POS system\POS-system"
npm run dev
```

App accessible at: **http://localhost:5173**

### Known Limitations / Next Steps
- MongoDB runs as a portable process — consider installing it as a Windows Service for auto-start on boot
- Electron desktop wrapper (`npm run electron:dev`) not yet tested on this machine
- `electron-builder` packaging not yet configured (no `.exe` installer)

### Status
✅ Log Entry #8 complete — dev environment fully operational on 2026-11-26

---

## Log Entry #9 — Checkout, thermal receipts, and Sales Terminal updates

**Work period** 2026-11-29 to 2026-11-30 (Asia/Colombo)

### Checkout and invoice history

Pulled `a191e46` on November 29. Checkout validates stock, quantities, discounts, and payments and assigns invoice numbers using a daily counter. Voiding an invoice preserves its history, restores stock, and excludes the voided sale from reports. Credit voids check subsequent borrower ledger activity. Standalone MongoDB uses conditional updates and rollback during a request. A process crash can still interrupt a multi-document update.

### Printer setup and automatic printing

Windows detected the USB thermal device as Printer POS-80 on USB001. The POS now uses the installed **XP-80C** queue and an **80 mm** roll. Commit `99616d5` connects successful cash and credit checkout to automatic printing. Browser development mode sends saved invoices through the local print service. The Windows thermal renderer draws Sinhala text and the logo into monochrome ESC/POS raster bands and submits them to the spooler. Settings provides a test receipt, and Sales Terminal can reprint the last sale. A print error is reported separately after the sale has been saved.

### Final receipt layout

- The centered ASM logo sits above the English shop name in bold Arial. The address and telephone numbers appear below. The item rows use compact Nirmala UI text, with aligned quantity, unit price, discount, and line total. The grand total is bold.
- Quantities include their unit of measure, such as `0.5 kg` or `2 pcs`. New sales store the product's base unit with each invoice line. Browser reprints of older invoices use the product's current unit when the historical line has none and the product can still be loaded.
- Cash and credit receipts show the relevant payment amounts. The layout omits the barcode, separate bill title, Sinhala shop-name line, payment-type headings, and borrower name.
- Receipt length follows the measured content, including wrapped names. The renderer supports 58 mm and 80 mm rolls and feeds five lines after the footer before cutting. The final footer line reads **System by LogicGrid IT - 0769961604**. Settings preview and thermal printing use the same receipt content definition in `src/utils/receiptLines.mjs`.

### Sales Terminal and Inventory

Product-name search starts after two characters. The first match is highlighted. Up and Down move the selection, Enter adds it to the cart, and Escape closes the list. Late search responses are discarded when the query changes. Inventory and the server product model both accept `bottle` as a unit of measure.

### Verification

- An isolated checkout of two Rs 100 items with Rs 10 in item discounts and a Rs 5 bill discount produced a Rs 185 total and Rs 15 change from Rs 200. Test stock went from five to three. The test used a separate database.
- Windows accepted thermal test jobs 5, 6, and 9. The user confirmed the revised bottom spacing after job 9. Subsequent typography changes passed rendering checks on both supported widths. Physical output of the final font revision has not been confirmed.
- The production frontend build passed. The running API recognized the bottle unit, and the Sales Terminal returned HTTP 200.

### Git status at log update

On November 30, local `main` contained feature commit `99616d5`. GitHub `main` still pointed to `a191e46`. The conflict check found no divergence before the feature commit. The push remains pending because Windows denied Git Credential Manager access and the GitHub connector had no installation for this repository. The unused `server/receiptLines.cjs` remained untracked.

## December 1, 2026 — POS interface updates

Added the Open POS welcome button, checkout label and total animations, and reduced-motion support for page navigation and button presses. Updated the POS to a white and blue theme with red stock alerts. The production frontend build passed.

## December 2, 2026 — Admin access, sales carts and reporting

Added administrator sign-in, password visibility, a post-login welcome screen and sign-out in Settings. Added persistent customer carts, unified product search, print retries, historical receipt reprinting and borrower ledger PDF export. Dashboard updates include daily sales and estimated profit, selectable periods and inventory shortcuts. Settings now supports light and dark mode.

Added an in-app low-stock notification with product names and a shortcut to filtered inventory. The sidebar checks every 30 seconds and alerts again when a restocked product falls low.
