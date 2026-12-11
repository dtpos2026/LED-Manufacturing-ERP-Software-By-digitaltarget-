# Inspection report — LED Manufacturing ERP v1.6.0

Method: (1) read every service that posts to stock or books, (2) reproduced the problems reported (paid-purchase edit, journal "Post" button, missing Edit), (3) a random stress test — up to 12,000 operations (purchase, pay, edit, sale, edit, expense, edit, production, edit, journals, reverse, delete) on the demo data — running the whole-software audit (13 checks) after EVERY step, (4) 121 automated tests.

## Problems found and fixed
| # | Problem | Fix |
|---|---------|-----|
| 1 | Editing a purchase (paid or part-paid) failed with a stock error whenever the material was already used in production, because the old purchase was taken out of stock completely and re-entered. | Edit now posts only the difference. Price / freight / supplier / date corrections re-value the stock still on hand (out and in at the corrected cost); quantity changes move only the difference. Any rounding or fully-used remainder is booked as a visible "Cost variance on edit" entry. Lowering quantity below what was used is refused with a clear message and nothing changes. |
| 2 | No Edit for Sales invoices, Expenses, Production runs, manual Journal entries. | Added (number kept, old entry kept as history, stock and accounts follow). Production edit creates a corrected run in the same step (new run number, old run shown as reversed) and is only possible while the bulbs are unsold. |
| 3 | Journal "Post journal" button was disabled without explanation (e.g. empty description). | Button always visible; a line says exactly what is missing. Example opening balance is shown on the screen. |
| 4 | Ledger / Cash book / Bank book / Day book / Trial balance rows could not be opened to correct anything. | Every row opens its entry: manual entries have Edit + Reverse; entries made by a document have a button that opens that document for editing. Trial balance rows open the account's ledger. |
| 5 | The audit check "every sold piece left stock once" did not understand edited sales. | Fixed. |
| 6 | Sale cost per piece was stored rounded, so repeated edit/reverse of a sale drifted by a few paisa. | Stored at full precision. |
| 7 | Deleting an edited sale could break the books. | Refused (use Edit or Reverse). |
| 8 | Backup only copied the file once a day, without checking it. | Smart backup: inspect → write → re-open and verify (integrity + row counts) → keep; watched every 10 minutes, refreshed when data changed; health panel + history. |
| 9 | Guide only as PDF. | Full guide as text (English + Urdu, searchable) inside Settings; new illustrated PDF also opens from there. |

## Results
- 121 / 121 tests pass; 12,000-operation random test: 0 failures; typecheck and build clean.
- Security: new actions are permission-gated (sales.manage, expenses.manage, production.manage, accounts.post).

## Not covered / by design (please read)
- Reports are read-only by design: correct the data behind them and the report follows.
- Entries created by a document (sale, purchase, voucher, expense, production) are corrected by editing that document, not by editing the raw journal line — otherwise stock, customer and supplier balances would disagree with the books.
- Sales Returns and Warranty claims are approval workflows (create → inspect → approve / reject), so they are reversed / rejected, not edited.
- Tested on demo data with the development bridge and automated tests; the real Windows (Electron) build was not clicked through, and the old end-to-end script was not re-run. Please try the scenarios on your own data after restoring a backup, then run Settings → Data accuracy.
