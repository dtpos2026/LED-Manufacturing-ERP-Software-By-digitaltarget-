# LED Bulb Manufacturing ERP - Architecture & Implementation Plan
Developed by **Digital Target - Software & Technologies**. Brand colour `#3C096C`.

## Monorepo layout
```
desktop/             Windows ERP (Electron + React + node:sqlite)      <- Phases 1-8 below
admin/               DT Super Admin web panel (React + Firebase)       <- Super Admin phases A-E
functions/           Firebase Cloud Functions (license verify, signing, theme/module push)
packages/contracts/  @dt/contracts: shared Zod schemas (theme, modules, license, collections)
firebase/            firestore.rules, indexes, hosting config, deploy docs
```
**Theming is dynamic per company.** The ERP is branded Digital Target Purple (#3C096C) by default, but every
colour comes from CSS variables fed by a `ThemeConfig`. The approved VIBRANT red / orange-black designs are
presets (`vibrant-red`, `vibrant-orange`), and the "simple" dashboard layout is a `dashboardLayout` option.
Super Admin changes a company's theme -> Firestore `themes/{companyId}` (version+1) -> the Windows app's
listener (via a verified licence session) downloads it, caches it in local SQLite, applies it live.
Offline: last cached theme is used; it re-syncs on reconnect.

**Licensing without leaking secrets.** Cloud Functions verify the key and return an Ed25519-signed,
time-limited payload (14-day offline grace). The app embeds only the public key. No service-account
credentials or Firebase admin keys are ever bundled. Module permissions are enforced in the ERP main process
(IPC handlers reject disabled modules), not only hidden in the UI.

**Safe integration.** The ERP must work with no Firebase config (a local dev licence mode). Firebase project
values are supplied by the owner later via env/config files that are git-ignored.

## Stack
Electron 45 (Windows) + React 19 + TypeScript + Vite + Tailwind 4 + Recharts + Zod.
Database: **SQLite via Node's built-in `node:sqlite`** (no native modules, so nothing to rebuild per
Electron ABI, and the same code is unit-tested under plain Node/Vitest). Prisma was rejected: its engine
binaries complicate offline Electron packaging, and we need hand-written, auditable SQL transactions.

## Process model (secure)
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, CSP set, navigation blocked.
- Renderer talks only to `window.erp.invoke(channel, payload)` exposed by `preload.ts`.
- Main process validates every payload with Zod, runs services, returns `{ ok, data | error }`.
- Channel allow-list is defined once in `shared/channels.ts` and shared by preload and main.

## Layers
```
src/ (React UI)  ->  preload (allow-list)  ->  electron/ipc (Zod validation)
                                             ->  electron/services (business rules, transactions)
                                             ->  electron/db (node:sqlite, migrations)
```
Services take a `Db` handle, so they run in unit tests against `:memory:`.

## Money & quantities
- Money is stored as **integer paisa** (PKR x 100) to avoid floating-point drift. Formatting in `shared/money.ts`.
- Quantities are REAL, rounded to 3 decimals.

## Inventory rules
- `stock_transactions` is an **append-only ledger** per (warehouse, item). Balance = SUM(qty_in - qty_out).
- Warehouse 1 `ASSEMBLY` (raw materials), Warehouse 2 `TRADE` (finished bulbs). A DB trigger blocks
  moving stock between warehouses except via explicit `TRANSFER` / `PRODUCTION` documents.
- Weighted-average costing per item per warehouse; COGS posted at sale time from average cost.
- Defective stock lives in a third, non-saleable warehouse `DEFECTIVE`.

## Accounting
- Double-entry: `journal_entries` + `journal_entry_lines`; triggers reject unbalanced posted entries.
- Posted documents are never deleted. Corrections are made by **reversal entries** (status `REVERSED`).
- Profit = Revenue - COGS - Expenses (inventory costing), never sales minus purchases.

## Phases
1. Scaffold, secure Electron shell, DB + migrations, branding, layout, dashboard shell  (this commit)
2. Parties, items, warehouses CRUD with validation
3. Purchases, stock ledger, BOM
4. Production + costing (single transaction)
5. Sales, invoices, returns, replacements
6. Warranty, accounting, vouchers, statements
7. Reports, print/PDF, backup/restore
8. Test hardening, NSIS installer (Windows build runs on Windows or CI; see README)

## Super Admin phases
A. Firebase config, Auth + custom-claim roles, Firestore rules, admin shell (purple, light/dark)
B. Companies, software products, modules, licences (Cloud Functions: generate/renew/suspend/revoke)
C. Devices + verification endpoint + signed offline licence; Themes & Branding with live preview
D. Desktop integration: licence gate, device registration, theme/module sync, offline cache, last-seen
E. Billing/payments/invoices, support tickets, activity logs, admins & roles, emulator-based rules tests
