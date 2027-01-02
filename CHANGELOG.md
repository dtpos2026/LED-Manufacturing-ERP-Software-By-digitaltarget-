# Changelog

## 1.7.6
- Invoice dues: money received or paid without choosing an invoice (and sales-return credit) is now applied to the oldest unpaid invoice automatically, so Sales & Invoices, Customers and the dashboard show the same outstanding. Existing payments are covered too; nothing has to be re-entered. "Receive payment" can now also be recorded against one chosen invoice.
- Profit & Loss: labour / overhead / freight that the BOM put into the cost of the bulbs, but that was never entered as an expense, is no longer counted as profit. It is shown as a note and as a liability in the balance sheet. Entering it later does not deduct it twice.
- Correcting a document of an earlier month no longer shows it twice in that month. Entries written by older versions are re-dated on update (a full copy of the data is kept first as `before-update-006.db`).
- Dashboard: cash balance includes every bank account; invented percentages and bars removed; a fall is shown as a fall.
- Reports: reversed documents are listed but not added up; the sales report is after invoice discount; the purchase report shows the total with freight; advances have their own column.
- Closing: "Received" and "Paid" include cash taken or paid with the invoice itself. Closings saved earlier keep their old figures until the period is closed again.
- Tests: after every random operation the same figure on different screens is compared.

## 1.7.5
- Dates: new entries, reversals and corrections now use the date on the computer's own clock. Before, between midnight and 5 am in Pakistan they were dated one day early (UTC). The dashboard already did this; now the whole software does.
- Safety: an amount larger than PKR 100 billion (almost always an extra zero in quantity or price) is refused with a clear message instead of being stored; very large numbers stop being exact.
- Tests: every channel of the software is called with garbage input (wrong types, negatives, NaN, huge numbers, hostile text) and must never crash or leave a half-posted entry; the date rule is tested in both Pakistan and UTC time zones.

## 1.7.4
- Upgrading an existing business (a computer that already has entries) now keeps **Featured mode**, so Journal entry, General ledger, Day book, Trial balance and the other screens stay where they were. Only a new, empty installation starts in Complimentary mode. The person can still switch any time in Settings > Software mode, and that choice is never overridden.

## 1.7.3
- Item lines (purchase and sale): type the **Total** and the price per piece is worked out automatically, with decimals (3 pieces for 1,000 = 333.3333 each, total stays exactly 1,000.00). Typing the price still works out the total; changing the quantity keeps the price per piece. Printed documents show the extra decimals only when a price has them.
- Party statements / ledgers: fixed a real error. When an invoice that already had receipts (or payments) was edited to a different customer (or supplier), those receipts/payments stayed on the old party's statement. They now move to the new party and both statements stay correct.
- Tests: receipts (on invoice, on account, edit up/down, link/unlink, reverse, delete) and supplier payments on account are now part of the random stress test, and after every step each customer and supplier statement is checked against the invoices still due.

## 1.7.2
- Text size / zoom: A- / percentage / A+ control in the bottom-right corner of every screen (80% to 160%). Click the percentage to reset. Also Ctrl +, Ctrl -, Ctrl 0 and Ctrl + mouse wheel. The chosen size is remembered on that computer and applied automatically on the next start.

## 1.7.1
- Profit & Loss: the automatic "Production Costs Applied" offset no longer appears as a confusing minus line inside expenses. It is shown separately as "Less: labour / freight / overhead carried into product cost (stock)". Net profit is unchanged.
- Journal entry: choosing an account on an empty line pre-fills the balancing amount on the opposite side; a warning explains that 5400 is automatic and that labour paid should be Dr 6000 Labour Expense / Cr Cash.
- Bill of materials: the labour field now explains that it is costing only and real labour is paid from Expenses.

## 1.7.0 - Complimentary Mode and Featured Mode
- New Settings → **Software mode**: **Complimentary Mode** (default, simple) shows only the everyday screens and short forms; **Featured Mode** keeps everything (Warehouses, Returns, Warranty, WhatsApp, full accounting, all reports, batch/expiry, wastage and cost fields, Closing, Data accuracy, Audit log, Data & Reset). Switch at any time; only what the screens show changes — no data, calculation, printed invoice or feature is touched.
- Only users who can manage settings can change the mode. Guide updated (PDF and in-app).

## 1.6.0 - Everything editable, smart backup, guide inside the software
- **Purchases:** editing a paid / part-paid invoice no longer fails with a stock error. Only the *difference* is posted: a price, freight, supplier or date correction re-values the stock still on hand (even when part of the material is already used in production); lowering the quantity below what was used gives a clear message and changes nothing.
- **Edit added** to: Sales invoices (customer, date, products, qty, rate, discount, received), Expenses, Production runs (while the bulbs are unsold) and manual Journal entries. The document number is kept; the old entry stays as history.
- **Accounts:** Journal entry "Post journal" button is always visible and says exactly what is missing (description, accounts, debit = credit). Every entry in General ledger, Cash/Bank book, Day book and Trial balance can be opened; manual entries have Edit / Reverse, entries made by a document have a button that opens that document to edit it.
- **Smart backup:** before each automatic backup the data is inspected (same checks as Data accuracy), the copy is written, re-opened and verified (integrity and row counts), and only then kept; a damaged copy never replaces a good one. The data is watched every 10 minutes and today's backup is refreshed when something changed. Settings > Backup shows a "Backup health" panel with history.
- **User guide inside the software:** Settings > User Guide & Support now shows the complete guide as text in English and Urdu with search, and opens the new 39-page illustrated PDF (screenshots with numbered arrows).
- Audit: "every sold piece left stock once" understands edited sales; sale unit cost stored at full precision. Delete is refused for edited sales.
- Tests: 121 tests, plus a random stress test of 12,000 operations (including every new edit) with the whole-software audit after each step: no failure.

## 1.5.3 - Opening balance for a bank account already in use
- Accounts > Chart of accounts > Bank accounts: new "Edit / opening balance" button. A bank account can now be renamed, get its account number, and have its opening balance added or corrected at any time, even after payments were made from it.
- Only the difference is posted, as a visible Opening entry on the date you choose (use a date on or before the first payment), so the bank book shows the opening amount first and nothing is rewritten.

## 1.5.2 - Calculation hardening (random-operation test)
- New stress test: 750 random actions (purchases, payments, edits, sales, production, reversals, deletes) with the whole-software audit run after every action. It found and fixed:
  - Reversing a production run left a small cost difference between the books and the stock value; the difference is now booked as a visible cost-variance entry.
  - Raw material restored after reversing a production run now returns at its exact cost (it used a rounded one).
  - Stock costs are stored at full precision instead of rounded to the paisa.
- Delete is now safe for the books: a purchase, production run or sale cannot be deleted once later stock movements were priced on top of it, or after it was reversed or edited. Use Reverse (history stays, stock and accounts are corrected) or Edit instead.

## 1.5.1 - Leftover stock from deleted documents
- Found with a real customer backup: a purchase that was reversed and then deleted (older versions) left its stock-out rows behind, so a later purchase showed no stock and the books were PKR 2.8 lakh away from the stock value.
- Data accuracy has a new check, "No stock movement belongs to a deleted document". "Fix automatically" removes those leftover rows, re-syncs stock and rebuilds average costs. On that backup it took every check to green.
- Deleting a reversed sale, purchase or production run now removes its reversal stock rows too, and average cost is rebuilt after any delete, so this cannot happen again.
- Sale and production reversals now carry their document number in the stock ledger, like purchases.

## 1.5.0 - Data accuracy: cost repair and adjusting entry
- New check "Stock value is consistent with the ledger": rebuilds every item's moving-average cost by replaying the stock ledger. A wrong average cost (left behind by old stock-figure drift) is shown per item and corrected by "Fix automatically". Before, only quantities were corrected.
- "Inventory value in the books equals the stock value" now also shows the ledger rebuild for reference. If the stock side is right and the books carry an old wrong entry, "Post adjusting entry" brings the books to the stock value with ONE visible, reversible entry (other side: Cost variance). Differences that are only rounding are never posted.

## 1.4.9 - Whole-software accuracy audit
- New Settings > Data accuracy: 11 cross-checks run over the whole software. Books balance; stock on every screen equals the stock ledger; no negative stock; inventory value in the books equals stock value; customer/supplier balances equal the books; invoice Paid/Unpaid status matches payments; invoice lines add up; every sale, purchase and production run matches the stock ledger; no document without its accounting entry.
- Any problem is listed with the document number. Stock figures and invoice status can be corrected with "Fix automatically".
- The dashboard Production strip shows the result ("Data check: 11/11 passed") on every screen design.
- Fixed: reversing or editing a purchase booked the cost variance with the wrong sign, which could leave the books a few rupees away from the stock value.

## 1.4.8 - Dashboard stock now matches every other screen
- The dashboard read stock from the stock ledger while Warehouses, Finished Stock and the reports read the stock table, so one item could show 200 on the dashboard and 750 elsewhere. The dashboard now uses the same figures as the rest of the software.
- The Production strip checks both against each other. If any item differs it names the item (screens say X, ledger says Y) and offers "Fix stock figures", which makes every screen equal the ledger total.
- Deleting a document now re-syncs stock figures with the ledger, so they cannot drift after a delete.

## 1.4.7 - Edit Pay Out / Pay In vouchers
- Accounts > Vouchers: every payment (to suppliers) and receipt (from customers) now has an Edit button: amount, date, cash/bank, the invoice it settles, notes. The voucher number stays; invoice balances and accounts are corrected automatically.
- Moving a payment to another invoice (or to "on account") re-works both invoices' Paid / Partial / Unpaid status.
- Deleting an edited voucher leaves no trace.

## 1.4.6 - Edit purchases; pay a supplier against an invoice
- Purchases can now be edited (wrong quantity, rate, supplier, date, freight...). Open the purchase and press Edit. The invoice number stays, stock and accounts are corrected automatically, and payments made later are kept.
- Pay supplier now asks "Against invoice": pick the invoice and it turns Paid/Partial. The invoice screen also has a "Pay balance" button. Leave it on account only for advances.
- Deleting a purchase that was edited now leaves no trace.

## 1.4.5 - Dashboard production accuracy
- "Today" now follows this computer's clock. Before, it used UTC, so in Pakistan work entered between midnight and 5 am was missing from today's numbers.
- New Production strip on every dashboard: Produced, Sold, Returned, In stock now, Defective for the chosen period, plus made / sold / left per product.
- Built-in accuracy check: every production run is compared with what the stock ledger actually received (and reversals). The strip shows "Ledger matches" or exactly how many runs differ, with the run numbers on hover.

## 1.4.4 - Exact, fixed device location
- The exact position now comes from Windows Location (Wi-Fi / GPS) instead of the internet address, which showed the provider's city (e.g. Lahore for a computer in Multan).
- The exact place is saved once and stays fixed: city guesses never replace it and small drifts are ignored. It changes only if the computer is moved more than 1 km.
- Settings > About > Location: shows the saved place and an "Update exact location now" button, with a clear message if Windows Location is off.

## 1.4.3 - Choose your name at sign-in
- The sign-in screen now shows every active user (name and role) as cards. Pick yours and type only the password (or the 4-digit PIN if you set one). "Change user" / "Not you?" goes back to the list; the last user who signed in is shown first. A computer with a single user skips the list.
- The list shows names only, never passwords or any secret.

## 1.4.2 - Same computer is recognised after clearing app data; new computers need approval
- A computer now gets its licence id from the computer itself (Windows MachineGuid, hashed), so clearing the app data and entering the same licence key again gives the SAME computer back: no new licence, no extra computer used.
- A further computer on a licence is sent to the owner as "Pending". It cannot run the software until Approve is pressed on the panel Devices page; it then opens by itself within seconds. The first computer of a licence is accepted automatically. (Needs the `app` server function from this version to be deployed.)
- Waiting screen on the computer shows its code and keeps checking by itself.

## 1.4.1 - Restoring a backup never asks for a password
- Fix: after restoring a backup (.db or JSON), especially one made on another computer, the software asked for the OLD computer's username / PIN and said "incorrect". Now the person who restored is signed in directly (one time, only right after the restore); if that username is not in the backup, the Owner account of the backup is used.
- Fix: a backup made on another computer carried that computer's device id and licence into this one. A restore now keeps THIS computer's licence and device id.
- Panel: Licence page lists each computer with a Reset password button.

## 1.4.0 - Licence always enforced, reset from Companies, logo on the map
- Fix: after extracting a new ZIP the software could open WITHOUT asking for a licence (the licence public key in cloud.config.json was blank, so no licence check, no device registration, no live link). The public key is now stored in the repo and every build also fetches it from the server automatically; a build with no key is refused.
- Panel: Companies page has a key button to approve a password / PIN reset for any of the company's computers; Devices page has Reset password per computer.
- Panel map: each pin now shows the company's logo (initials if no logo) and the company name.
- The software sends a small copy of its company logo with the location report.

## 1.3.9 - Super Admin panel sign-in
- The panel now has the project address and public key built in, so a build made without admin/.env.local still connects to the right server (a missing file made every sign-in fail).
- The sign-in screen now says the real reason (wrong email/password, server not reachable, or other error) instead of always "Invalid email or password".

## 1.3.8 - Same features in every theme, live updates, bulk import, JSON and automatic backups
- Fix: the Simple / light layout showed a shorter menu. Every theme and layout now shows exactly the same modules; only colours and branding differ.
- Live link to the Super Admin panel: when the internet is on, a theme publish, module on/off, licence change, device block/unblock or password-reset approval reaches the software within seconds (no waiting for the 5-minute check). Offline use is unchanged.
- Bulk import from Excel (.xlsx) or CSV for Suppliers, Customers, Raw materials, Products and BOM recipes: download a template, fill it, preview (nothing is saved), then Import. Duplicates are skipped and bad rows are listed by row number. Opening balances and opening stock are posted through the normal accounting.
- JSON backup: Export JSON and Restore from JSON (Settings > Backup). The file is rebuilt into a new database, fully checked, a safety copy is saved, then the software restarts. Licence and device rows never travel in a backup.
- Automatic daily backup into a folder you choose (one dated file per day, newest N kept, default 30). A backup is still taken automatically before Reset.
- Forgot password / PIN: always visible on the sign-in screen. It shows this computer's code, sends the request to Digital Target in one click, and switches to the new-password screen by itself the moment the panel approves it.

## 1.3.7 - Security hardening
- Sign-in lock now survives closing the software (stored in the database) and grows: 5 wrong tries = 30 s, then 1 min, 2 min ... up to 15 min. After 10 wrong PINs in a row the PIN is switched off until the user signs in with the password.
- Failed sign-ins are now really saved in the Audit Log (they were being rolled back before).
- Print, PDF, PNG, printer list, show-in-folder and WhatsApp need a signed-in user. Show-in-folder only opens saved PDF/PNG files. Old unused print channels removed.
- Printed papers are rendered in a locked-down window (no scripts, no network, no navigation).
- Window hardening: stricter content policy, camera/microphone/location refused, developer tools off in the installed version, only one copy of the software can run, WhatsApp window limited to what it needs.
- Server: licence check is now limited per network address as well as per computer, new support conversations are limited, oversized/non-POST requests refused. Panel website sends CSP, HSTS and Permissions-Policy headers. Database helper function no longer callable by anonymous visitors.

## 1.3.6
- Every theme (purple, blue, green, dark, red, orange) now carries the VIBRANT branding exactly as in v1.2 - logo, name, tagline, layout - recoloured to the theme. The V logo is automatically lightened on dark headers so it never disappears. Already-saved themes pick this up too. My company logo option still replaces it everywhere.

## 1.3.5
- Theme branding is exactly as in v1.2 again (VIBRANT V-mark logo, name, tagline, sign-in screen, layout). Switching to My company logo (Settings > Appearance, or per company from the Super Admin Themes page) shows the customer's logo and name in the corner, sign-in and on papers instead.

## 1.3.4
- Header search now works (Ctrl+K): finds sections, customers, suppliers, products, materials, sales invoices and purchases (only what your role may see); Enter or click opens it.
- Vibrant themes keep their original VIBRANT logo and layout everywhere (corner, sign-in, receipts, invoices, ledgers). Switch to My company logo only if you want your own.
- Fix: company logo upload failed with "Could not read this image" (the security policy blocked the preview). Now reads PNG/JPG/WEBP properly.
- Settings > Appearance: choose whose logo is used in the corner, sign-in screen and on every printed paper: the THEME logo (Digital Target / Vibrant, the default and automatic when you pick a theme) or MY COMPANY logo (uploaded in Settings > Company).

## 1.3.3 (tested release)
- Window/tab title now reads "<Company> ERP powered by Digital Target".
- Fix: duplicate-key warning in tables that have two action columns.
- Full test pass: 80 unit tests, 39-step browser flow, real Electron app run (first login admin/123, own login, PIN, theme kept after restart, print engine PDF/PNG, WhatsApp webview).

## 1.3.2
- Software: Delete for customers, suppliers, products/materials, users, bank accounts, expense accounts, sales returns, replacements and warranty claims (refused with a clear message when already used in transactions). Invoices, purchases, production, expenses and vouchers already had Delete.
- Panel: old licences whose key was never stored can now get a NEW key (button "Create new key", or via Show key), so the key is always visible afterwards.

## 1.3.1
- Panel: permanent Delete for licences, computers (devices) and companies (list and profile pages, with confirmation). Deleting a company erases its licences, computers, invoices and payments, so you can start fresh.

## 1.3.0
- Printing: preview, direct print, PDF and PNG for invoices, POS slips and every ledger/report, all with company branding. Black & white option. 80 mm and 58 mm roll paper (5 POS templates each) and A4. New Settings > Printing tab (choose printer, silent print, copies).
- WhatsApp QR now opens inside the software.
- Company logo and name in the header and login; footer keeps "Powered by Digital Target".
- Login: first sign-in admin / 123, then you set your own username and password. 4-digit PIN login. Super Admin can approve a password reset for a computer ("Forgot password?" appears on that computer).
- Fix: saved theme is kept exactly after restart. Fix: dashboard "New Transaction" menu opens in front.

## 1.2.1
- Licence profile page: full key always visible and copyable, company, computers, history. Old licences: type the known key once to save it.
- Computer profile page: online/offline, last seen, licence, company, location, support chats.
- Online/Offline column in Devices; company profile auto-shows keys.

## 1.2.0
- Fix: licence activation failed (server error) - Edge Functions were missing the Buffer import. Software now shows the real server message instead of "check internet".
- Panel: Company Profile page (everything about a company, copyable), "Show key" for licences, OpenStreetMap map of all computers.
- Suspend / payment-pending reason is sent to the software and shown there.

## 1.1.0
- Cloud backend moved from Firebase to Supabase (free plan): licences, devices, billing, support chat, locations, modules, themes, activity log.
- Panel hosted on Firebase Hosting (free); data stays in Supabase. One-command licence key setup (`npm run setup:licence`).
- Panel: "Download backup (JSON)", staff roles from the database.

## 1.0.0
- Offline LED ERP, DT Super Admin panel, demo data, resets, daily/weekly/monthly closing, user guides (EN/UR), invoice preview, direct delete, optional warranty.
