import { z } from 'zod';
import { ThemeConfigSchema } from '@dt/contracts';
import { tx, type Db } from '../db/database';
import { AppError, Ctx, friendly, one, all, run, audit, today } from '../services/core';
import type { Session } from '../services/auth';
import * as auth from '../services/auth';
import * as P from '../services/parties';
import * as I from '../services/items';
import * as B from '../services/purchases';
import * as M from '../services/production';
import * as S from '../services/sales';
import * as A from '../services/accounting';
import * as K from '../services/backup';
import { dashboardSummary } from '../services/dashboard';
import * as IG from '../services/integrity';
import * as LIC from '../services/license';
import * as MT from '../services/maintenance';
import { loadDemo } from '../services/demo';

/**
 * The first time the software starts after the Complimentary/Featured modes were introduced, a computer that already has business data keeps the full
 * (Featured) screens it was using; only a new, empty installation starts in Complimentary mode. The choice is saved once and never changed again here.
 */
export function ensureUiMode(db: Db): void {
  if (one(db, "SELECT 1 FROM app_meta WHERE key='ui_mode'")) return;
  const hasData = !!one(db, 'SELECT 1 FROM journal_entries LIMIT 1');
  run(db, "INSERT OR IGNORE INTO app_meta(key,value) VALUES ('ui_mode', ?)", hasData ? 'featured' : 'simple');
}

export interface Env { db: Db; session: Session | null; setSession(s: Session | null): void; license?: { info(): LIC.LicenseInfo; resetPending(): number; consumeReset(): void; activate(key: string, ctx: Ctx): Promise<LIC.LicenseInfo>; refresh(): Promise<unknown> } }
type Fn = (e: Env, p: any, ctx: Ctx) => unknown;
interface Entry { perm: string | null; write: boolean; fn: Fn }
const R = (perm: string | null, fn: Fn): Entry => ({ perm, write: false, fn });
const W = (perm: string | null, fn: Fn): Entry => ({ perm, write: true, fn });
const rng = (p: any) => [p?.from as string | undefined, p?.to as string | undefined] as const;
const d = (p: any) => ({ from: p?.from ?? '2000-01-01', to: p?.to ?? '2999-12-31' });
const str = (v: unknown, m = 'Value required') => { if (typeof v !== 'string' || !v.trim()) throw new AppError('INPUT', m); return v; };
const num = (v: unknown, m = 'Invalid id') => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new AppError('INPUT', m); return v; };

const PrintPrefs = z.object({
  docPrinter: z.string().max(200).default(''), receiptPrinter: z.string().max(200).default(''), receiptWidth: z.enum(['80', '58']).default('80'), receiptTemplate: z.number().int().min(1).max(5).default(1),
  receiptBw: z.boolean().default(false), docBw: z.boolean().default(false), silent: z.boolean().default(false), copies: z.number().int().min(1).max(10).default(1), receiptNote: z.string().max(120).default('Thank you for your business!'), showLogo: z.boolean().default(true),
});
const printPrefs = (db: Db) => { try { return PrintPrefs.parse(JSON.parse(one<any>(db, "SELECT value FROM app_meta WHERE key='print_settings'")?.value ?? '{}')); } catch { return PrintPrefs.parse({}); } };

/** Every channel the renderer can call. `perm` is enforced here, in the main process, never in the UI. */
export const registry: Record<string, Entry> = {
  // --- session ---
  'app:info': R(null, () => ({ name: 'LED Bulb Manufacturing ERP', version: '1.7.4', developer: 'Digital Target - Software & Technologies' })),
  /** Who can sign in on this computer (names only, never secrets): the sign-in screen shows them so the person picks theirs and types only the password. */
  'auth:users': R(null, (e) => auth.signInChoices(e.db)),
  'auth:status': R(null, (e) => ({ needsSetup: auth.needsSetup(e.db), defaultAccount: auth.defaultInUse(e.db), resetAvailable: (e.license?.resetPending() ?? 0) > 0, owners: (e.license?.resetPending() ?? 0) > 0 ? auth.ownerNames(e.db) : [], session: e.session })),
  'auth:setup': W(null, (e, p) => { const s = auth.setupOwner(e.db, p); e.setSession(s); return s; }),
  'auth:login': R(null, (e, p) => { const s = auth.login(e.db, str(p?.username, 'Enter username'), str(p?.password, 'Enter password')); e.setSession(s); return s; }),
  'auth:loginPin': R(null, (e, p) => { const s = auth.loginPin(e.db, str(p?.username, 'Enter username'), String(p?.pin ?? '')); e.setSession(s); return s; }),
  'auth:completeSetup': W(null, (e, p, c) => { if (!e.session) throw new AppError('AUTH', 'Please sign in first'); const s = auth.completeSetup(e.db, c, { fullName: String(p?.fullName ?? ''), username: String(p?.username ?? ''), password: String(p?.password ?? ''), pin: p?.pin ? String(p.pin) : undefined }); e.setSession(s); return s; }),
  'auth:setPin': W('', (e, p, c) => { const on = auth.setPin(e.db, c, str(p?.password, 'Enter your password'), p?.pin ? String(p.pin) : null); e.setSession(auth.sessionFor(e.db, c.userId!)); return on; }),
  'auth:resetWithApproval': W(null, (e, p) => { if (!(e.license?.resetPending() ?? 0)) throw new AppError('NOT_APPROVED', 'No password reset has been approved for this computer. Please contact Digital Target support.'); auth.resetOwnerPassword(e.db, str(p?.username, 'Choose the account'), String(p?.password ?? '')); e.license!.consumeReset(); return true; }),
  'auth:logout': R(null, (e) => { e.setSession(null); return true; }),
  'auth:changePassword': W('', (e, p, c) => auth.changeOwnPassword(e.db, c, str(p?.oldPassword), str(p?.newPassword))),

  'health:run': R('dashboard.view', ({ db }) => IG.runAudit(db)),
  'health:adjustInventory': W('accounts.post', ({ db }, p, c) => IG.adjustInventoryToStock(db, c, String(p?.reason ?? ''))),
  'health:repair': W('accounts.post', ({ db }, _p, c) => IG.repairAll(db, c)),
  'dashboard:summary': R('dashboard.view', ({ db }, p) => dashboardSummary(db, undefined, z.object({ range: z.enum(['month', 'week']).default('month') }).parse(p ?? {}).range)),

  // --- settings ---
  'settings:get': R(null, ({ db }) => {
    const row = one<any>(db, 'SELECT name, tagline, address, phone, email, ntn, logo_path logo, currency, terms_en termsEn, terms_ur termsUr, invoice_footer_lang footerLang, backup_reminder_days reminderDays, theme_json themeJson FROM company_settings WHERE id=1')!;
    ensureUiMode(db);
    const m = Object.fromEntries(all<any>(db, "SELECT key, value FROM app_meta WHERE key IN ('plan_name','plan_price','show_warranty','ui_mode')").map((r) => [r.key, r.value]));
    return { ...row, showWarranty: m.show_warranty !== '0', uiMode: m.ui_mode === 'featured' ? 'featured' : 'simple', plan: m.plan_name ? { name: m.plan_name, price: Number(m.plan_price ?? 0) } : null };
  }),
  /** Complimentary (simple, default) or Featured (advanced). Only changes what the screens show; no data or feature is touched. */
  'settings:saveMode': W('settings.manage', ({ db }, p, c) => { const m = p?.mode === 'featured' ? 'featured' : 'simple'; run(db, "INSERT OR REPLACE INTO app_meta(key,value) VALUES ('ui_mode', ?)", m); audit(db, c, 'settings.mode', 'settings', undefined, { mode: m }); return m; }),
  'settings:saveTheme': W('settings.manage', ({ db }, p) => { const t = ThemeConfigSchema.parse(p); run(db, "UPDATE company_settings SET theme_json=?, updated_at=datetime('now') WHERE id=1", JSON.stringify(t));
    // A theme saved on this computer stays: only a Super Admin theme published AFTER now (a higher version) may replace it.
    const seen = one<any>(db, "SELECT value FROM app_meta WHERE key='theme_server_seen'")?.value, cur = one<any>(db, "SELECT value FROM app_meta WHERE key='theme_version'")?.value;
    run(db, "INSERT INTO app_meta(key,value) VALUES ('theme_version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", String(Math.max(Number(seen ?? 0), Number(cur ?? 0)))); return t; }),
  'settings:saveCompany': W('settings.manage', ({ db }, p, c) => {
    const x = z.object({ name: z.string().trim().min(1), tagline: z.string().max(120).nullish(), address: z.string().max(250).nullish(), phone: z.string().max(40).nullish(), email: z.string().max(80).nullish(), ntn: z.string().max(40).nullish(), logo: z.preprocess((v) => (v === '' ? null : v), z.string().max(450_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Logo must be a PNG, JPG or WEBP image').nullish()), showWarranty: z.boolean().optional(), reminderDays: z.number().int().min(1).max(90), footerLang: z.enum(['en', 'ur', 'both']) }).parse(p);
    run(db, "UPDATE company_settings SET name=?, tagline=?, address=?, phone=?, email=?, ntn=?, logo_path=?, backup_reminder_days=?, invoice_footer_lang=?, updated_at=datetime('now') WHERE id=1", x.name, x.tagline ?? null, x.address ?? null, x.phone ?? null, x.email ?? null, x.ntn ?? null, x.logo ?? null, x.reminderDays, x.footerLang);
    if (x.showWarranty !== undefined) run(db, "INSERT OR REPLACE INTO app_meta(key,value) VALUES ('show_warranty', ?)", x.showWarranty ? '1' : '0');
    audit(db, c, 'settings.company'); return true;
  }),
  /** Terms are stored exactly as typed; Urdu is never auto-translated. Past invoices keep their own snapshot. */
  'settings:saveTerms': W('settings.manage', ({ db }, p, c) => { run(db, "UPDATE company_settings SET terms_en=?, terms_ur=?, updated_at=datetime('now') WHERE id=1", String(p?.termsEn ?? ''), String(p?.termsUr ?? '')); audit(db, c, 'settings.terms'); return true; }),

  // --- users ---
  'users:list': R('users.manage', ({ db }) => ({ users: auth.listUsers(db), roles: auth.listRoles(db), permissions: auth.listPermissions(db) })),
  'users:save': W('users.manage', ({ db }, p, c) => auth.saveUser(db, c, p)),
  'users:rolePermissions': R('users.manage', ({ db }, p) => auth.rolePermissions(db, num(p?.roleId))),
  'users:saveRole': W('users.manage', ({ db }, p, c) => auth.saveRole(db, c, p)),

  // --- parties ---
  'suppliers:list': R('parties.manage', ({ db }, p) => P.listParties(db, 'SUPPLIER', p?.q, !!p?.all)),
  'suppliers:save': W('parties.manage', ({ db }, p, c) => P.saveParty(db, c, 'SUPPLIER', p)),
  'suppliers:ledger': R('parties.manage', ({ db }, p) => P.partyLedger(db, 'SUPPLIER', num(p?.id), ...rng(p))),
  'customers:list': R('parties.manage', ({ db }, p) => P.listParties(db, 'CUSTOMER', p?.q, !!p?.all)),
  'customers:save': W('parties.manage', ({ db }, p, c) => P.saveParty(db, c, 'CUSTOMER', p)),
  'customers:ledger': R('parties.manage', ({ db }, p) => P.partyLedger(db, 'CUSTOMER', num(p?.id), ...rng(p))),

  // --- items / warehouses / BOM ---
  'items:list': R('', ({ db }, p) => I.listItems(db, p?.type, p?.q, !!p?.all)),
  'items:save': W('rawMaterials.manage', ({ db }, p, c) => I.saveItem(db, c, p)),
  'items:ledger': R('warehouses.view', ({ db }, p) => I.stockLedger(db, num(p?.id), ...rng(p))),
  'warehouses:list': R('warehouses.view', ({ db }) => I.listWarehouses(db)),
  'warehouses:stock': R('warehouses.view', ({ db }, p) => I.stockByWarehouse(db, str(p?.code))),
  'warehouses:transfer': W('warehouses.transfer', ({ db }, p, c) => I.transferStock(db, c, p)),
  'bom:list': R('products.manage', ({ db }) => I.listBoms(db)),
  'bom:get': R('', ({ db }, p) => I.getBom(db, num(p?.productId))),
  'bom:save': W('products.manage', ({ db }, p, c) => I.saveBom(db, c, p)),

  // --- purchases & vouchers ---
  'purchases:list': R('purchases.manage', ({ db }, p) => B.listPurchases(db, ...rng(p), p?.supplierId)),
  'purchases:get': R('purchases.manage', ({ db }, p) => B.getPurchase(db, num(p?.id))),
  'purchases:create': W('purchases.manage', ({ db }, p, c) => B.createPurchase(db, c, p)),
  'purchases:update': W('purchases.manage', ({ db }, p, c) => B.updatePurchase(db, c, num(p?.id), p?.data)),
  'purchases:reverse': W('transactions.reverse', ({ db }, p, c) => B.reversePurchase(db, c, num(p?.id), str(p?.reason, 'A reason is required'))),
  'payments:create': W('accounts.post', ({ db }, p, c) => B.paySupplier(db, c, p)),
  'receipts:create': W('accounts.post', ({ db }, p, c) => B.receiveFromCustomer(db, c, p)),
  'vouchers:update': W('accounts.post', ({ db }, p, c) => B.updateVoucher(db, c, p?.kind === 'RECEIPT' ? 'RECEIPT' : 'PAYMENT', num(p?.id), p?.data)),
  'vouchers:invoices': R('accounts.view', ({ db }, p) => B.openInvoices(db, p?.kind === 'RECEIPT' ? 'RECEIPT' : 'PAYMENT', num(p?.partyId), p?.keepId ? num(p.keepId) : undefined)),
  'vouchers:reverse': W('transactions.reverse', ({ db }, p, c) => B.reverseVoucher(db, c, p?.kind === 'RECEIPT' ? 'RECEIPT' : 'PAYMENT', num(p?.id), str(p?.reason, 'A reason is required'))),
  'vouchers:list': R('accounts.view', ({ db }, p) => ({
    payments: all(db, "SELECT v.*, s.name party FROM payments v JOIN suppliers s ON s.id=v.supplier_id WHERE (? IS NULL OR v.voucher_date>=?) AND (? IS NULL OR v.voucher_date<=?) ORDER BY v.id DESC", ...[p?.from ?? null, p?.from ?? null, p?.to ?? null, p?.to ?? null]),
    receipts: all(db, "SELECT v.*, c.name party FROM receipts v JOIN customers c ON c.id=v.customer_id WHERE (? IS NULL OR v.voucher_date>=?) AND (? IS NULL OR v.voucher_date<=?) ORDER BY v.id DESC", ...[p?.from ?? null, p?.from ?? null, p?.to ?? null, p?.to ?? null]) })),
  'expenses:list': R('expenses.manage', ({ db }, p) => ({ rows: B.listExpenses(db, ...rng(p)), accounts: all(db, "SELECT code, name FROM accounts WHERE type='EXPENSE' AND is_active=1 ORDER BY code") })),
  'expenses:create': W('expenses.manage', ({ db }, p, c) => B.createExpense(db, c, p)),
  'expenses:update': W('expenses.manage', ({ db }, p, c) => B.updateExpense(db, c, num(p?.id), p?.data)),
  'expenses:reverse': W('transactions.reverse', ({ db }, p, c) => B.reverseExpense(db, c, num(p?.id), str(p?.reason, 'A reason is required'))),
  'expenses:addAccount': W('expenses.manage', ({ db }, p, c) => A.addExpenseAccount(db, c, str(p?.name, 'Name is required'))),
  'banks:list': R('', ({ db }) => B.listBankAccounts(db)),
  'banks:update': W('accounts.post', ({ db }, p, c) => B.updateBankAccount(db, c, num(p?.id), p?.data)),
  'banks:save': W('accounts.post', ({ db }, p, c) => B.saveBankAccount(db, c, p)),

  // --- production ---
  'production:preview': R('production.manage', ({ db }, p) => M.previewProduction(db, num(p?.productId), num(p?.qty))),
  'production:create': W('production.manage', ({ db }, p, c) => M.createProduction(db, c, p)),
  'production:list': R('production.manage', ({ db }, p) => M.listProductions(db, ...rng(p))),
  'production:get': R('production.manage', ({ db }, p) => M.getProduction(db, num(p?.id))),
  'production:update': W('production.manage', ({ db }, p, c) => M.updateProduction(db, c, num(p?.id), p?.data)),
  'production:reverse': W('transactions.reverse', ({ db }, p, c) => M.reverseProduction(db, c, num(p?.id), str(p?.reason, 'A reason is required'))),

  // --- sales ---
  'sales:list': R('sales.manage', ({ db }, p) => S.listSales(db, ...rng(p), p?.customerId)),
  'sales:get': R('sales.manage', ({ db }, p) => S.getSale(db, num(p?.id))),
  'sales:create': W('sales.manage', ({ db }, p, c) => S.createSale(db, c, p)),
  'sales:update': W('sales.manage', ({ db }, p, c) => S.updateSale(db, c, num(p?.id), p?.data)),
  'sales:reverse': W('transactions.reverse', ({ db }, p, c) => S.reverseSale(db, c, num(p?.id), str(p?.reason, 'A reason is required'))),
  'pos:walkin': W('sales.manage', ({ db }, _p, c) => S.posWalkIn(db, c)),
  'sales:batch': R('sales.manage', ({ db }, p) => S.defaultBatch(db, num(p?.productId))),
  'returns:list': R('salesReturn.manage', ({ db }) => S.listReturns(db)),
  'returns:create': W('salesReturn.manage', ({ db }, p, c) => S.createReturn(db, c, p)),
  'returns:inspect': W('salesReturn.approve', ({ db }, p, c) => S.inspectReturn(db, c, num(p?.id), p?.result === 'DAMAGED' ? 'DAMAGED' : 'SALEABLE')),
  'returns:approve': W('salesReturn.approve', ({ db }, p, c) => S.approveReturn(db, c, num(p?.id), p?.resolution, p?.refund)),
  'returns:reject': W('salesReturn.approve', ({ db }, p, c) => S.rejectReturn(db, c, num(p?.id), str(p?.reason, 'A reason is required'))),
  'replacements:list': R('replacement.manage', ({ db }) => S.listReplacements(db)),
  'replacements:create': W('replacement.manage', ({ db }, p, c) => S.createReplacement(db, c, p)),
  'replacements:approve': W('replacement.approve', ({ db }, p, c) => S.approveReplacement(db, c, num(p?.id))),
  'replacements:reject': W('replacement.approve', ({ db }, p, c) => S.rejectReplacement(db, c, num(p?.id), str(p?.reason, 'A reason is required'))),
  'warranty:list': R('warranty.manage', ({ db }) => S.listClaims(db)),
  'warranty:create': W('warranty.manage', ({ db }, p, c) => S.createClaim(db, c, p)),
  'warranty:decide': W('warranty.decide', ({ db }, p, c) => S.decideClaim(db, c, num(p?.id), !!p?.approve, p?.reason)),

  // --- accounting & reports ---
  'accounts:list': R('accounts.view', ({ db }) => A.listAccounts(db)),
  'accounts:ledger': R('accounts.view', ({ db }, p) => A.accountLedger(db, str(p?.code), ...rng(p))),
  'accounts:cashbook': R('accounts.view', ({ db }, p) => A.cashBook(db, ...rng(p))),
  'accounts:bankbook': R('accounts.view', ({ db }, p) => A.bankBook(db, num(p?.bankId), ...rng(p))),
  'accounts:daybook': R('accounts.view', ({ db }, p) => A.dayBook(db, d(p).from, d(p).to)),
  'accounts:journal': R('accounts.view', ({ db }, p) => A.journalDetail(db, num(p?.id))),
  'accounts:manualJournal': W('accounts.post', ({ db }, p, c) => A.manualJournal(db, c, p)),
  'accounts:updateJournal': W('accounts.post', ({ db }, p, c) => A.updateManualJournal(db, c, num(p?.id), p?.data)),
  'accounts:reverseEntry': W('transactions.reverse', ({ db }, p, c) => A.reverseEntry(db, c, num(p?.id), str(p?.reason, 'A reason is required'))),
  'reports:trialBalance': R('reports.view', ({ db }, p) => A.trialBalance(db, p?.asOf ?? today())),
  'reports:profitLoss': R('reports.view', ({ db }, p) => A.profitAndLoss(db, d(p).from, d(p).to)),
  'reports:balanceSheet': R('reports.view', ({ db }, p) => A.balanceSheet(db, p?.asOf ?? today())),
  'reports:sales': R('reports.view', ({ db }, p) => A.salesReport(db, d(p).from, d(p).to, p?.productId, p?.customerId)),
  'reports:purchases': R('reports.view', ({ db }, p) => A.purchaseReport(db, d(p).from, d(p).to, p?.itemId, p?.supplierId)),
  'reports:production': R('reports.view', ({ db }, p) => A.productionReport(db, d(p).from, d(p).to, p?.productId)),
  'reports:inventory': R('reports.view', ({ db }) => A.inventoryValuation(db)),
  'reports:lowStock': R('reports.view', ({ db }) => A.lowStockReport(db)),
  'reports:receivables': R('reports.view', ({ db }) => A.receivablesReport(db)),
  'reports:payables': R('reports.view', ({ db }) => A.payablesReport(db)),
  'reports:wastage': R('reports.view', ({ db }, p) => A.wastageReport(db, d(p).from, d(p).to)),
  'reports:defective': R('reports.view', ({ db }) => A.defectiveReport(db)),
  // --- data: demo, reset, closings ---
  'demo:load': W('users.manage', ({ db }, _p, c) => loadDemo(db, c)),
  'demo:status': R('', ({ db }) => ({ loaded: !!one(db, "SELECT 1 FROM app_meta WHERE key='demo_loaded'") })),
  'maint:wipe': W('users.manage', ({ db }, p, c) => { if (p?.confirm !== 'RESET') throw new AppError('CONFIRM', 'Type RESET to confirm'); MT.wipe(db, c, p?.scope); return true; }),
  'closing:list': R('reports.view', ({ db }, p) => MT.listClosings(db, p?.kind)),
  'closing:preview': R('reports.view', ({ db }, p) => { const [from, to] = MT.rangeFor(String(p?.kind), String(p?.date)); return { from, to, ...MT.periodFigures(db, from, to) }; }),
  'closing:close': W('reports.view', ({ db }, p, c) => MT.closePeriod(db, c, String(p?.kind), String(p?.date), p?.note)),
  'customers:delete': W('parties.manage', ({ db }, p, c) => { MT.deleteMaster(db, c, 'customer', num(p?.id)); return true; }),
  'suppliers:delete': W('parties.manage', ({ db }, p, c) => { MT.deleteMaster(db, c, 'supplier', num(p?.id)); return true; }),
  'items:delete': W('rawMaterials.manage', ({ db }, p, c) => { MT.deleteMaster(db, c, 'item', num(p?.id)); return true; }),
  'bom:delete': W('products.manage', ({ db }, p, c) => { MT.deleteMaster(db, c, 'bom', num(p?.id)); return true; }),
  'banks:delete': W('accounts.post', ({ db }, p, c) => { MT.deleteMaster(db, c, 'bank', num(p?.id)); return true; }),
  'expenses:deleteAccount': W('expenses.manage', ({ db }, p, c) => { MT.deleteMaster(db, c, 'expenseAccount', num(p?.id)); return true; }),
  'users:delete': W('users.manage', ({ db }, p, c) => { MT.deleteMaster(db, c, 'user', num(p?.id)); return true; }),
  'returns:delete': W('salesReturn.manage', ({ db }, p, c) => { MT.deleteMaster(db, c, 'return', num(p?.id)); return true; }),
  'replacements:delete': W('replacement.manage', ({ db }, p, c) => { MT.deleteMaster(db, c, 'replacement', num(p?.id)); return true; }),
  'warranty:delete': W('warranty.manage', ({ db }, p, c) => { MT.deleteMaster(db, c, 'warranty', num(p?.id)); return true; }),
  'search:all': R('', ({ db, session }, p) => {   // header search: records the signed-in user is allowed to see
    const q = String(p?.q ?? '').trim().slice(0, 60); if (q.length < 2) return [];
    const like = `%${q.replace(/[%_\\]/g, (m) => '\\' + m)}%`, has = (k: string) => !!session?.permissions.includes(k), out: { group: string; label: string; sub: string; to: string }[] = [];
    const add = (group: string, to: string, rows: any[], f: (r: any) => [string, string]) => { for (const r of rows) { const [label, sub] = f(r); out.push({ group, label, sub, to }); } };
    if (has('parties.manage')) {
      add('Customers', '/customers', all(db, "SELECT code,name,phone,city FROM customers WHERE name LIKE ? ESCAPE '\\' OR code LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' ORDER BY name LIMIT 5", like, like, like), (r) => [r.name, [r.code, r.phone, r.city].filter(Boolean).join(' · ')]);
      add('Suppliers', '/suppliers', all(db, "SELECT code,name,phone FROM suppliers WHERE name LIKE ? ESCAPE '\\' OR code LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' ORDER BY name LIMIT 5", like, like, like), (r) => [r.name, [r.code, r.phone].filter(Boolean).join(' · ')]);
    }
    const items = all<any>(db, "SELECT sku,name,item_type FROM items WHERE name LIKE ? ESCAPE '\\' OR sku LIKE ? ESCAPE '\\' ORDER BY name LIMIT 8", like, like);
    for (const r of items) out.push({ group: r.item_type === 'FINISHED' ? 'Products' : 'Materials', label: r.name, sub: r.sku, to: r.item_type === 'FINISHED' ? '/products' : '/raw-materials' });
    if (has('sales.manage')) add('Sales invoices', '/sales', all(db, "SELECT s.invoice_no,s.invoice_date,c.name FROM sales_invoices s JOIN customers c ON c.id=s.customer_id WHERE s.invoice_no LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' ORDER BY s.id DESC LIMIT 5", like, like), (r) => [r.invoice_no, `${r.name} · ${r.invoice_date}`]);
    if (has('purchases.manage')) add('Purchases', '/purchases', all(db, "SELECT p.invoice_no,p.invoice_date,s.name FROM purchase_invoices p JOIN suppliers s ON s.id=p.supplier_id WHERE p.invoice_no LIKE ? ESCAPE '\\' OR s.name LIKE ? ESCAPE '\\' OR COALESCE(p.supplier_invoice_ref,'') LIKE ? ESCAPE '\\' ORDER BY p.id DESC LIMIT 5", like, like, like), (r) => [r.invoice_no, `${r.name} · ${r.invoice_date}`]);
    return out;
  }),
  'docs:delete': W('transactions.reverse', ({ db }, p, c) => { MT.deleteDoc(db, c, String(p?.kind), num(p?.id)); return true; }),
  'audit:clear': W('users.manage', ({ db }, p, c) => { const why = str(p?.reason, 'Give a reason'); const n = one<{ n: number }>(db, 'SELECT COUNT(*) n FROM audit_logs')!.n; run(db, 'DROP TRIGGER trg_audit_no_delete'); run(db, 'DELETE FROM audit_logs'); run(db, "CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT, 'AUDIT_IMMUTABLE'); END"); audit(db, c, 'audit.cleared', undefined, undefined, { removed: n, reason: why }); return n; }),
  'audit:list': R('audit.view', ({ db }, p) => A.auditLog(db, ...rng(p), p?.q ?? '')),
  'backup:status': R('', ({ db }) => K.backupStatus(db)),


  // --- printing preferences (which printer, paper, receipt design) ---
  'print:getSettings': R(null, ({ db }) => printPrefs(db)),
  'print:saveSettings': W('', ({ db }, p) => { const x = PrintPrefs.parse({ ...printPrefs(db), ...(p ?? {}) }); run(db, "INSERT INTO app_meta(key,value) VALUES ('print_settings',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify(x)); return x; }),
  // --- licence (Digital Target Super Admin) ---
  'license:status': R(null, (e) => e.license?.info() ?? { enforced: false, state: 'disabled', message: '', modules: null, deviceId: '', themeVersion: 0, offline: false }),
  'license:activate': ({ perm: null, write: false, fn: (e, p, c) => { if (!e.license) throw new AppError('NO_CLOUD', 'Licensing is not configured in this build.'); return e.license.activate(str(p?.key, 'Enter your licence key'), c); } }) as Entry,
  'license:refresh': R(null, async (e) => { await e.license?.refresh(); return e.license?.info(); }),
};

export type DispatchResult = { ok: true; data: unknown } | { ok: false; error: string };

/** Single entry point for every IPC call: authentication, permission, validation errors and atomicity are decided here. */
export function dispatch(env: Env, channel: string, payload: unknown): DispatchResult | Promise<DispatchResult> {
  const entry = Object.prototype.hasOwnProperty.call(registry, channel) ? registry[channel] : undefined;
  if (!entry) return { ok: false, error: 'Unknown request' };
  try {
    const s = env.session;
    const blocked = env.license ? LIC.gate(env.license.info(), channel) : null;
    if (blocked) throw new AppError('LICENSE', blocked);
    if (s?.mustChange && !/^(auth:|app:|license:)|^settings:get$/.test(channel)) throw new AppError('SETUP_FIRST', 'Please set your own username and password first.');
    if (entry.perm !== null) {
      if (!s) throw new AppError('AUTH', 'Please sign in first');
      if (entry.perm && !s.permissions.includes(entry.perm)) throw new AppError('FORBIDDEN', 'You do not have permission to do this.');
    }
    const ctx: Ctx = s ? { userId: s.userId, username: s.username } : { userId: null, username: 'anonymous' };
    const data = entry.write ? tx(env.db, () => entry.fn(env, payload, ctx)) : entry.fn(env, payload, ctx);
    return data instanceof Promise ? data.then((d): DispatchResult => ({ ok: true, data: d }), fail) : { ok: true, data };
  } catch (err) { return fail(err); }
}
const fail = (err: unknown): DispatchResult => err instanceof z.ZodError ? { ok: false, error: err.issues.map((i) => i.message).join('; ') } : { ok: false, error: friendly(err).message };
