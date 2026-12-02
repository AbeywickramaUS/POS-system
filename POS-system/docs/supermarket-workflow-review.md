# Supermarket workflow review — 2 December 2026

This review follows a small shop's normal day. It uses source inspection, a frontend build, and an isolated stock-batch scenario test (`npm run test:scenarios`). No production/shop database, scanner, Google Drive account, or physical printer was used.

| Scenario | Current result | Evidence / next check |
| --- | --- | --- |
| Scan a packet when receiving 10 identical packets | One scan finds the product; enter quantity 10 and the purchase cost once | Inventory scanner and Receive stock form; check with the actual scanner on the shop PC |
| Buy 5 packets at Rs. 180, later 5 at Rs. 200 | Separate batches under one barcode; oldest stock is deducted first | Isolated scenario test covers receipt, checkout allocation, oversell, and void restoration |
| Sell 7 packets at Rs. 250 | Recorded cost is Rs. 1,300; revenue Rs. 1,750; gross profit before other costs is Rs. 450 | Cost allocation is saved on sale lines; report uses saved cost |
| Change cost or shelf price later | New invoices use the new shelf price; existing invoice price and cost snapshots stay fixed | Sale model and checkout code; older invoices do not have a cost snapshot |
| Sell more than the available stock | Checkout rejects the sale | Isolated stock test; full checkout needs a separate MongoDB test database |
| Void a completed invoice | Stock returns to its original batches; credit void still checks later borrower entries | Code inspection; full void with real MongoDB has not been exercised here |
| Delete a customer with payment or credit history | Deletion is rejected; staff can mark the customer inactive | Borrower route changed to preserve the ledger and invoice links |
| Archive a product that still has stock | Archive is rejected until stock is zero | Prevents remaining stock from disappearing from inventory |
| Print a Sinhala 80 mm receipt | Renderer and print path exist | Check actual Sinhala glyphs, paper feed, and cutter on the shop printer |
| Nightly cloud recovery | Scheduled encrypted backup code exists | Configure Google Drive on the shop PC, make a backup, and restore it into a separate database to prove recovery |

## Implemented in code; shop-PC checks remain

1. **Expired stock:** Checkout excludes expired batches and uses the earliest unexpired date first. Inventory shows expired and seven-day expiry alerts. Confirm date boundaries and scanner flow on the shop PC.
2. **Item returns:** Invoice detail can record a partial item refund and restock decision, including the original discount and credit reversal. Reprints list returned items. Exchange is two actions: return, then new sale. Verify actual cash paid to customer separately.
3. **Stock corrections:** A recorded correction replaces the one-unit button and stores quantity, reason, note, and cost estimate. Verify the shop staff's physical count process.
6. **Crash safety:** Checkout, void, item returns, corrections, and borrower ledger changes use local replica-set transactions. Before this version runs, convert the shop PC's existing standalone MongoDB with the documented backup-first script. Test checkout and rollback on a separate database.
4. **Supplier purchases and returns:** Each new delivery records the supplier, invoice, cost, upfront payment, and credit balance. Supplier returns remove units from that delivery's batch, reduce credit owed, or create a refund due. Later supplier payments, refund receipts, and credit offsets have a ledger. Old batches have no supplier identity.
5. **Daily cash count:** Opening cash plus recorded cash transactions is compared with the owner's physical count. Cash withdrawals and expenses can be recorded as signed movements. Check payment methods and real cash handovers at the shop.

## Remaining shop workflow gaps

4. **Supplier tax and invoice detail:** The current supplier delivery stores an invoice number and gross unit cost, but not tax breakdown or an uploaded supplier invoice. Add these if the owner needs formal purchase reconciliation.
5. **Cash discrepancies:** The screen calculates and retains the difference, but a person must investigate differences and confirm money actually changed hands. The POS has no drawer sensor.
7. **Historical profit:** Cost of invoices created before batch tracking cannot be reconstructed from today's product cost. Profit is marked unavailable for periods containing such invoices.
8. **Live setup:** Google authorization, scheduled backup, actual scanner, and thermal printing must be checked on the shop PC. A passing frontend build does not prove those external devices or services work.

## Suggested shop-PC acceptance run

Use a separate test database and test products. Receive two deliveries at different costs, sell across the boundary, confirm stock and report profit, void the sale, and confirm both batches return. Then test cash change, discount limits, credit repayment, blocked/inactive borrower checkout, scanner repetition, and receipt reprinting. Finally make an encrypted backup and restore it into another empty database before trusting the nightly task.
