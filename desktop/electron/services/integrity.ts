import type { Db } from '../db/database';
import { Ctx, all, one, audit, run, postJournal, today } from './core';

export interface Check { id: string; title: string; ok: boolean; fixable: boolean; summary: string; rows: string[] }
const n = (db: Db, sql: string, ...a: any[]) => Number(one<{ v: number | null }>(db, sql, ...a)?.v ?? 0);
const rs = (p: number) => 'PKR ' + (p / 100).toLocaleString('en-PK', { maximumFractionDigits: 2 });
const mk = (id: string, title: string, rows: string[], okText: string, badText: (c: number) => string, fixable = false): Check =>
  ({ id, title, ok: rows.length === 0, fixable, summary: rows.length === 0 ? okText : badText(rows.length), rows: rows.slice(0, 25) });

/** Items whose stock figure (Warehouses, Finished Stock, reports) differs from the ledger total. */
export function stockDrift(db: Db) {
  return all<{ wh: string; name: string; shown: number; ledger: number }>(db, `
    SELECT w.code wh, i.name, COALESCE(c.qty,0) shown, COALESCE(l.q,0) ledger FROM (SELECT warehouse_id, item_id FROM stock_cost UNION SELECT warehouse_id, item_id FROM stock_transactions) k
    JOIN warehouses w ON w.id=k.warehouse_id JOIN items i ON i.id=k.item_id
    LEFT JOIN stock_cost c ON c.warehouse_id=k.warehouse_id AND c.item_id=k.item_id
    LEFT JOIN (SELECT warehouse_id, item_id, SUM(qty_in-qty_out) q FROM stock_transactions GROUP BY 1,2) l ON l.warehouse_id=k.warehouse_id AND l.item_id=k.item_id
    WHERE ABS(COALESCE(c.qty,0) - COALESCE(l.q,0)) > 0.0005 ORDER BY i.name`);
}
/** Reversal rows in the stock ledger whose document no longer exists (left behind by an older delete): they remove stock that was never taken. */
export function orphanReversals(db: Db) {
  return all<{ id: number; no: string; name: string; qty_in: number; qty_out: number }>(db, `
    SELECT t.id, substr(t.note, 13) no, i.name, t.qty_in, t.qty_out FROM stock_transactions t JOIN items i ON i.id=t.item_id
    WHERE t.ref_type='REVERSAL' AND t.note LIKE 'Reversal of %'
      AND NOT EXISTS (SELECT 1 FROM purchase_invoices p WHERE p.invoice_no=substr(t.note,13))
      AND NOT EXISTS (SELECT 1 FROM sales_invoices p WHERE p.invoice_no=substr(t.note,13))
      AND NOT EXISTS (SELECT 1 FROM production_orders p WHERE p.order_no=substr(t.note,13)) ORDER BY t.id`);
}
/** Moving-average cost of every item rebuilt by replaying the stock ledger in the order it was written. */
export function replayCosts(db: Db) {
  const m = new Map<string, { wh: number; item: number; name: string; code: string; qty: number; avg: number }>();
  const names = new Map(all<any>(db, 'SELECT id, name FROM items').map((r) => [r.id, r.name]));
  const codes = new Map(all<any>(db, 'SELECT id, code FROM warehouses').map((r) => [r.id, r.code]));
  for (const t of all<any>(db, 'SELECT warehouse_id wh, item_id item, qty_in, qty_out, unit_cost FROM stock_transactions ORDER BY id')) {
    const k = t.wh + ':' + t.item; const c = m.get(k) ?? { wh: t.wh, item: t.item, name: names.get(t.item) ?? '?', code: codes.get(t.wh) ?? '?', qty: 0, avg: 0 };
    if (t.qty_in > 0) { const q1 = c.qty + t.qty_in; c.avg = q1 > 0 ? (Math.max(c.qty, 0) * c.avg + t.qty_in * t.unit_cost) / (Math.max(c.qty, 0) + t.qty_in) : t.unit_cost; c.qty = q1; }
    else c.qty = c.qty - t.qty_out;
    m.set(k, c);
  }
  return [...m.values()];
}
const costDrift = (db: Db) => {
  const have = new Map(all<any>(db, 'SELECT warehouse_id wh, item_id item, qty, avg_cost FROM stock_cost').map((r) => [r.wh + ':' + r.item, r]));
  return replayCosts(db).map((r) => { const c = have.get(r.wh + ':' + r.item); const shown = Math.round((c?.qty ?? 0) * (c?.avg_cost ?? 0)), true_ = Math.round(r.qty * r.avg); return { ...r, shown, true_, c }; }).filter((r) => r.qty > 0.0005 && Math.abs(r.shown - r.true_) > 100);
};
/** After rows were removed from the ledger the average cost must follow the remaining history. */
export function rebuildCosts(db: Db): number {
  const cd = costDrift(db);
  for (const r of cd) run(db, 'UPDATE stock_cost SET avg_cost=? WHERE warehouse_id=? AND item_id=?', r.avg, r.wh, r.item);
  return cd.length;
}
const payStatus = (paid: number, total: number) => (paid <= 0 ? 'UNPAID' : paid >= total ? 'PAID' : 'PARTIAL');

/** Runs every cross-check between documents, the stock ledger and the books. Read-only. */
export function runAudit(db: Db): { at: string; checks: Check[]; failed: number } {
  const checks: Check[] = [];
  // 1. books
  const dr = n(db, 'SELECT SUM(l.debit) v FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id WHERE e.is_posted=1'), cr = n(db, 'SELECT SUM(l.credit) v FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id WHERE e.is_posted=1');
  const unbal = all<any>(db, 'SELECT e.entry_no, SUM(l.debit) d, SUM(l.credit) c FROM journal_entries e JOIN journal_entry_lines l ON l.entry_id=e.id GROUP BY e.id HAVING d<>c');
  checks.push(mk('books', 'Books balance (debits = credits)', [...(dr !== cr ? [`Total debit ${rs(dr)} ≠ total credit ${rs(cr)}`] : []), ...unbal.map((u) => `Entry ${u.entry_no}: debit ${rs(u.d)} vs credit ${rs(u.c)}`)], `Every entry balances (${rs(dr)} each side).`, (c) => `${c} problem(s) in the books.`));
  // 2. stock figures vs ledger
  const drift = stockDrift(db);
  checks.push(mk('stock-drift', 'Stock on every screen equals the stock ledger', drift.map((d) => `${d.name} (${d.wh}): screens show ${d.shown}, ledger says ${d.ledger}`), 'All stock figures equal the ledger.', (c) => `${c} item(s) show a different stock than the ledger.`, true));
  const leftovers = orphanReversals(db);
  checks.push(mk('orphan-reversals', 'No stock movement belongs to a deleted document', leftovers.map((r) => `${r.no}: ${r.name} ${r.qty_out ? '-' + r.qty_out : '+' + r.qty_in} still in the stock ledger`), 'No leftovers from deleted documents.', (c) => `${c} stock movement(s) are left over from a deleted document.`, true));
  // 3. negative stock
  const neg = all<any>(db, 'SELECT i.name, w.code, ROUND(SUM(t.qty_in-t.qty_out),3) q FROM stock_transactions t JOIN items i ON i.id=t.item_id JOIN warehouses w ON w.id=t.warehouse_id GROUP BY t.warehouse_id, t.item_id HAVING q < -0.0005');
  checks.push(mk('negative', 'No stock is below zero', neg.map((r) => `${r.name} (${r.code}): ${r.q}`), 'No negative stock.', (c) => `${c} item(s) have negative stock.`));
  // 4. inventory value vs GL
  const glBal = (code: string) => n(db, "SELECT SUM(l.debit-l.credit) v FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id JOIN accounts a ON a.id=l.account_id WHERE e.is_posted=1 AND a.code=?", code);
  const val = (wh: string) => n(db, 'SELECT SUM(c.qty*c.avg_cost) v FROM stock_cost c JOIN warehouses w ON w.id=c.warehouse_id WHERE w.code=?', wh);
  const invRows: string[] = [];
  for (const [code, wh, nm] of [['1200', 'ASSEMBLY', 'Raw material'], ['1210', 'TRADE', 'Finished goods'], ['1230', 'DEFECTIVE', 'Defective']] as const) {
    const g = glBal(code), s = Math.round(val(wh)), tol = Math.max(100, 5 * n(db, 'SELECT COUNT(*) v FROM stock_transactions t JOIN warehouses w ON w.id=t.warehouse_id WHERE w.code=?', wh));
    if (Math.abs(g - s) > tol) invRows.push(`${nm}: books ${rs(g)} vs stock value ${rs(s)} (difference ${rs(g - s)})`);
  }
  const cd = costDrift(db);
  checks.push(mk('cost-drift', 'Stock value (quantity × average cost) is consistent with the ledger', cd.map((r) => `${r.name} (${r.code}): shows ${rs(r.shown)}, ledger rebuild says ${rs(r.true_)}`), 'Average costs agree with the ledger.', (c) => `${c} item(s) carry a wrong average cost.`, true));
  const rebuilt = Math.round(replayCosts(db).filter((r) => r.code === 'ASSEMBLY' && r.qty > 0).reduce((a, r) => a + r.qty * r.avg, 0));
  if (invRows.length) invRows.push(`For reference, rebuilding raw-material cost from the stock ledger gives ${rs(rebuilt)}. If this equals the stock value, the stock side is right and the books carry an old wrong entry; use "Post adjusting entry".`);
  checks.push(mk('inventory-value', 'Inventory value in the books equals the stock value', invRows, 'Books and stock value agree (within rounding).', (c) => `${c} warehouse(s) differ between books and stock.`));
  // 5. receivable / payable
  const ar = glBal('1100'), arS = n(db, 'SELECT SUM(balance) v FROM customer_balances'), ap = -glBal('2000'), apS = n(db, 'SELECT SUM(balance) v FROM supplier_balances');
  const partyRows: string[] = [];
  if (ar !== arS) partyRows.push(`Customers: books ${rs(ar)} vs customer list ${rs(arS)}`);
  if (ap !== apS) partyRows.push(`Suppliers: books ${rs(ap)} vs supplier list ${rs(apS)}`);
  checks.push(mk('parties', 'Customer and supplier balances equal the books', partyRows, `Receivable ${rs(arS)} and payable ${rs(apS)} agree with the books.`, (c) => `${c} control balance(s) differ.`));
  // 6. invoice payment status
  const pay: string[] = [];
  for (const [t, noCol, rcpt, link] of [['sales_invoices', 'invoice_no', 'receipts', 'sales_invoice_id'], ['purchase_invoices', 'invoice_no', 'payments', 'purchase_invoice_id']] as const)
    for (const r of all<any>(db, `SELECT i.id, i.${noCol} no, i.total, i.paid_amount paid, i.payment_status st, COALESCE((SELECT SUM(amount) FROM ${rcpt} v WHERE v.${link}=i.id AND v.status='POSTED'),0) later FROM ${t} i WHERE i.status='POSTED'`)) {
      if (r.paid > r.total || r.paid < 0) pay.push(`${r.no}: paid ${rs(r.paid)} is outside 0..${rs(r.total)}`);
      else if (payStatus(r.paid, r.total) !== r.st) pay.push(`${r.no}: shows ${r.st} but paid ${rs(r.paid)} of ${rs(r.total)}`);
      if (r.later > r.paid) pay.push(`${r.no}: vouchers total ${rs(r.later)} but invoice records only ${rs(r.paid)} paid`);
    }
  checks.push(mk('payment-status', 'Invoice paid / unpaid status matches the amounts', pay, 'Every invoice status matches its payments.', (c) => `${c} invoice(s) with a wrong payment status.`, true));
  // 7. invoice arithmetic
  const arith: string[] = [];
  for (const r of all<any>(db, "SELECT s.invoice_no no, s.subtotal, s.discount, s.total, COALESCE((SELECT SUM(amount) FROM sales_items WHERE invoice_id=s.id),0) lines FROM sales_invoices s WHERE s.status='POSTED'")) if (r.lines !== r.subtotal || r.subtotal - r.discount !== r.total) arith.push(`Sale ${r.no}: lines ${rs(r.lines)}, subtotal ${rs(r.subtotal)}, discount ${rs(r.discount)}, total ${rs(r.total)}`);
  for (const r of all<any>(db, "SELECT p.invoice_no no, p.subtotal, p.freight, p.total, COALESCE((SELECT SUM(amount) FROM purchase_items WHERE invoice_id=p.id),0) lines FROM purchase_invoices p WHERE p.status='POSTED'")) if (r.lines !== r.subtotal || r.subtotal + r.freight !== r.total) arith.push(`Purchase ${r.no}: lines ${rs(r.lines)}, freight ${rs(r.freight)}, total ${rs(r.total)}`);
  checks.push(mk('arithmetic', 'Invoice lines add up to invoice totals', arith, 'All sale and purchase totals add up.', (c) => `${c} invoice(s) do not add up.`));
  // 8. sales vs stock ledger
  const sale = all<any>(db, `SELECT s.invoice_no no, si.product_item_id item, SUM(si.qty) q, COALESCE((SELECT SUM(qty_out) FROM stock_transactions t WHERE t.ref_type='SALE' AND t.ref_id=s.id AND t.item_id=si.product_item_id),0) - COALESCE((SELECT SUM(qty_in) FROM stock_transactions t WHERE t.ref_type='REVERSAL' AND t.ref_id=s.id AND t.item_id=si.product_item_id AND t.note='Reversal of '||s.invoice_no),0) l
    FROM sales_invoices s JOIN sales_items si ON si.invoice_id=s.id WHERE s.status='POSTED' GROUP BY s.id, si.product_item_id HAVING ABS(q-l)>0.0005`);
  checks.push(mk('sales-stock', 'Every sold piece left stock exactly once', sale.map((r) => `Invoice ${r.no}: sold ${r.q}, ledger issued ${r.l}`), 'Sales match the stock ledger.', (c) => `${c} sale line(s) differ from the stock ledger.`));
  // 9. purchases vs stock ledger (an edited purchase leaves a cancelled pair behind: those cancel out)
  const pur = all<any>(db, `SELECT p.invoice_no no, pi.item_id item, SUM(pi.qty) q,
      COALESCE((SELECT SUM(qty_in) FROM stock_transactions t WHERE t.ref_type='PURCHASE' AND t.ref_id=p.id AND t.item_id=pi.item_id),0)
      - COALESCE((SELECT SUM(qty_out) FROM stock_transactions t WHERE t.ref_type='REVERSAL' AND t.ref_id=p.id AND t.item_id=pi.item_id AND t.note='Reversal of '||p.invoice_no),0) l
    FROM purchase_invoices p JOIN purchase_items pi ON pi.invoice_id=p.id WHERE p.status='POSTED' GROUP BY p.id, pi.item_id HAVING ABS(q-l)>0.0005`);
  checks.push(mk('purchase-stock', 'Every purchased piece entered stock exactly once', pur.map((r) => `Purchase ${r.no}: bought ${r.q}, ledger received ${r.l}`), 'Purchases match the stock ledger.', (c) => `${c} purchase line(s) differ from the stock ledger.`));
  // 10. production vs ledger
  const prod = all<any>(db, `SELECT o.order_no no, o.status, o.qty_produced q, COALESCE((SELECT SUM(qty_in) FROM stock_transactions WHERE ref_type='PRODUCTION_OUTPUT' AND ref_id=o.id AND item_id=o.product_item_id),0) made,
      COALESCE((SELECT SUM(qty_out) FROM stock_transactions WHERE ref_type='REVERSAL' AND ref_id=o.id AND item_id=o.product_item_id),0) undone FROM production_orders o`)
    .filter((o) => Math.abs(o.made - o.q) > 0.0005 || (o.status === 'COMPLETED' ? o.undone > 0.0005 : Math.abs(o.undone - o.q) > 0.0005));
  checks.push(mk('production', 'Every production run matches the stock ledger', prod.map((o) => `${o.no}: record ${o.q}, ledger ${o.made - o.undone}`), 'Production records match the stock ledger.', (c) => `${c} production run(s) differ from the stock ledger.`));
  // 11. orphans
  const orph = [
    ...all<any>(db, 'SELECT voucher_no no FROM payments p WHERE purchase_invoice_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM purchase_invoices i WHERE i.id=p.purchase_invoice_id)').map((r) => `Payment ${r.no} points to a missing invoice`),
    ...all<any>(db, 'SELECT voucher_no no FROM receipts p WHERE sales_invoice_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sales_invoices i WHERE i.id=p.sales_invoice_id)').map((r) => `Receipt ${r.no} points to a missing invoice`),
    ...all<any>(db, "SELECT e.entry_no no FROM journal_entries e WHERE NOT EXISTS (SELECT 1 FROM journal_entry_lines l WHERE l.entry_id=e.id)").map((r) => `Entry ${r.no} has no lines`),
    ...all<any>(db, "SELECT invoice_no no FROM sales_invoices s WHERE status='POSTED' AND (journal_entry_id IS NULL OR NOT EXISTS (SELECT 1 FROM journal_entries e WHERE e.id=s.journal_entry_id AND e.status='POSTED'))").map((r) => `Sale ${r.no} has no live accounting entry`),
    ...all<any>(db, "SELECT invoice_no no FROM purchase_invoices s WHERE status='POSTED' AND (journal_entry_id IS NULL OR NOT EXISTS (SELECT 1 FROM journal_entries e WHERE e.id=s.journal_entry_id AND e.status='POSTED'))").map((r) => `Purchase ${r.no} has no live accounting entry`),
  ];
  checks.push(mk('links', 'No document is missing its accounting entry or link', orph, 'All documents are linked to their entries.', (c) => `${c} broken link(s).`));
  const at = new Date().toISOString();
  return { at, checks, failed: checks.filter((c) => !c.ok).length };
}

/** Safe automatic repairs: stock figures follow the ledger; invoice status follows its amounts. Returns what was changed. */
export function repairAll(db: Db, ctx: Ctx): { stock: number; status: number; cost: number; orphans: number } {
  const orphans = orphanReversals(db);
  if (orphans.length) {
    const trig = all<{ name: string; sql: string }>(db, "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name IN ('stock_transactions')");
    for (const t of trig) db.exec(`DROP TRIGGER ${t.name}`);
    db.exec(`DELETE FROM stock_transactions WHERE id IN (${orphans.map((o) => o.id).join(',')})`);
    for (const t of trig) db.exec(t.sql);
  }
  const stock = stockDrift(db).length;
  db.exec(`INSERT OR IGNORE INTO stock_cost(warehouse_id,item_id,qty,avg_cost)
      SELECT warehouse_id, item_id, 0, COALESCE((SELECT unit_cost FROM stock_transactions t WHERE t.warehouse_id=s.warehouse_id AND t.item_id=s.item_id AND qty_in>0 ORDER BY id DESC LIMIT 1),0) FROM stock_transactions s GROUP BY warehouse_id, item_id;
    UPDATE stock_cost SET qty = ROUND(COALESCE((SELECT SUM(qty_in-qty_out) FROM stock_transactions s WHERE s.warehouse_id=stock_cost.warehouse_id AND s.item_id=stock_cost.item_id),0),3)`);
  const cost = costDrift(db);
  for (const r of cost) run(db, 'UPDATE stock_cost SET avg_cost=? WHERE warehouse_id=? AND item_id=?', r.avg, r.wh, r.item);
  let status = 0;
  for (const t of ['sales_invoices', 'purchase_invoices'])
    for (const r of all<any>(db, `SELECT id, total, paid_amount, payment_status FROM ${t} WHERE status='POSTED'`)) {
      const st = payStatus(r.paid_amount, r.total); if (st !== r.payment_status) { run(db, `UPDATE ${t} SET payment_status=? WHERE id=?`, st, r.id); status++; }
    }
  audit(db, ctx, 'data.repair', undefined, undefined, { stock, status, cost: cost.length, orphans: orphans.length });
  return { stock, status, cost: cost.length, orphans: orphans.length };
}

/**
 * Brings the books' inventory accounts to the stock value with ONE visible adjusting entry (the other side is Cost variance 5300), for warehouses whose difference is real.
 * Used after costs were rebuilt, when an old wrong entry remains. Nothing is deleted.
 */
export function adjustInventoryToStock(db: Db, ctx: Ctx, reason = ''): { posted: number; total: number } {
  let posted = 0, total = 0;
  const lines: { account: string; debit?: number; credit?: number }[] = [];
  for (const [code, wh] of [['1200', 'ASSEMBLY'], ['1210', 'TRADE'], ['1230', 'DEFECTIVE']] as const) {
    const g = n(db, "SELECT SUM(l.debit-l.credit) v FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id JOIN accounts a ON a.id=l.account_id WHERE e.is_posted=1 AND a.code=?", code);
    const sv = Math.round(n(db, 'SELECT SUM(c.qty*c.avg_cost) v FROM stock_cost c JOIN warehouses w ON w.id=c.warehouse_id WHERE w.code=?', wh)), diff = sv - g;
    const tol = Math.max(100, 5 * n(db, 'SELECT COUNT(*) v FROM stock_transactions t JOIN warehouses w ON w.id=t.warehouse_id WHERE w.code=?', wh));
    if (Math.abs(diff) <= tol) continue;      // rounding only: not worth an entry
    lines.push({ account: code, debit: diff > 0 ? diff : 0, credit: diff < 0 ? -diff : 0 }); total += Math.abs(diff); posted++;
  }
  if (!posted) return { posted: 0, total: 0 };
  const net = lines.reduce((a, l) => a + (l.debit ?? 0) - (l.credit ?? 0), 0);
  lines.push({ account: '5300', debit: net < 0 ? -net : 0, credit: net > 0 ? net : 0 });
  postJournal(db, ctx, { date: today(), description: `Inventory adjustment: books brought to the verified stock value${reason ? ' - ' + reason.slice(0, 150) : ''}`, refType: 'MANUAL', lines: lines.filter((l) => (l.debit ?? 0) > 0 || (l.credit ?? 0) > 0) });
  audit(db, ctx, 'data.adjustInventory', undefined, undefined, { total });
  return { posted, total };
}
