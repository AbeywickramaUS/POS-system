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

## Receiving stock with different purchase costs

In Inventory, scan one packet's barcode to open **Receive stock**, then enter the number of units in that delivery, its cost per unit, and an optional expiry date. Identical packets share one product barcode and one selling price; they are not scanned individually to receive a delivery. New deliveries keep separate cost batches. Checkout deducts the oldest received stock first and records the actual allocated cost on each new invoice. Voiding a new invoice returns stock to its original batches. The **Last Cost** column shows only the most recent delivery cost; it is not the cost of every remaining unit.

Existing inventory with no batch history is treated as opening stock at its currently saved cost when it is first sold, received, or edited. Earlier invoices have no saved purchase cost, so historical profit for dates containing those invoices is unavailable rather than recalculated using today's cost. Changing the shelf price does not change the cost of existing batches. Rotate physical stock to match the oldest-first deduction used by the software. An expiry date is recorded but does not yet block a sale or create an expiry alert.

Checkout, void, and borrower ledger changes use conditional updates and request-level rollback on standalone MongoDB. A process crash during a multi-document operation can still leave partial changes. Full crash-safe atomicity requires MongoDB replica-set transactions; do not assume a standalone MongoDB server provides them.

## Nightly Google Drive backup (Windows)

The POS continues to read and write its **local** MongoDB database. A separate Windows task makes a compressed MongoDB archive at **9:00 PM**, uploads it through an encrypted rclone remote, downloads the uploaded data for an integrity check, and keeps 30 days of dated copies. Settings shows the last verified upload and has a live **Check Google Drive connection** button. Google Drive is needed only during backup or that manual check.

Settings also has an expandable **How to set up backup on this PC** guide and a **Refresh backup status** button.

On the shop PC, install the matching [MongoDB Database Tools](https://www.mongodb.com/docs/database-tools/installation/installation-windows/) (`mongodump` and `mongorestore`) and [rclone](https://rclone.org/downloads/). Configure an rclone [Google Drive remote](https://rclone.org/drive/) and then an [rclone crypt remote](https://rclone.org/crypt/) pointing to a folder in that Drive. During rclone's one-time authorization, sign in to Google on that PC. **Never put a Google password, OAuth token, crypt password, or crypt salt in this repository.** Keep a secure copy of the rclone configuration and crypt password/salt away from the shop PC; they are required to recover data after disk loss.

Run this once in PowerShell from the project directory, after both tools are installed and both rclone remotes exist:

```powershell
.\scripts\setup-backup.ps1 -Remote 'posdrive-crypt:pos-system-backups'
```

If the tools are outside PATH, pass their executable paths using `-MongoDump` and `-Rclone`. The script checks that the named remote is encrypted and reachable, creates `%APPDATA%\POS-system\backup.json`, and installs the **POS Nightly Google Drive Backup** task for the currently signed-in Windows user. That user must remain signed in for the task to run. Windows can start a missed task when the PC becomes available again; failed tasks retry three times at one-hour intervals. Keep the PC on at 9 PM if an exact nightly time matters. Allow the POS to be idle during the dump: a standalone MongoDB dump made while sales are changing is not a guaranteed point-in-time snapshot.

With the POS closed and MongoDB running, make the first backup manually:

```powershell
node .\server\backup.js
```

Open Settings to confirm **Last verified upload**, then use **Check Google Drive connection**. A connection check only proves that the remote is reachable now; the verified upload timestamp is the proof of a completed backup. If the upload fails, the local archive remains under `%APPDATA%\POS-system\backups` and Settings shows the error. The task does not delete existing cloud backups on a failed run.

To restore after a computer failure, install MongoDB Database Tools and rclone on the replacement PC, restore the saved rclone configuration and crypt password/salt, and list the dated encrypted backup folders. Download a chosen archive through the crypt remote, then restore it into a stopped/empty replacement POS database:

```powershell
rclone lsf posdrive-crypt:pos-system-backups --dirs-only
rclone copy posdrive-crypt:pos-system-backups/CHOSEN-DATE C:\POS-Restore
mongorestore --uri="mongodb://127.0.0.1:27017/pos_system" --gzip --archive="C:\POS-Restore\pos-system.archive.gz" --drop
```

`--drop` replaces collections in the target database. Confirm the selected archive and target before restoring. A backup only protects changes up to its timestamp; sales after the last backup need separate recovery.
