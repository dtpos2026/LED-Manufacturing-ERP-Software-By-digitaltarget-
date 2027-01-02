import { z } from 'zod';
import type { Db } from '../db/database';
import { AppError, Ctx, all, one, run, lastId, nextNo, audit, postJournal, reverseJournal, stockIn, stockOut, stockQty, avgCost, warehouseId, addMonths, today, r3, ISO_DATE } from './core';
import { getBom } from './items';

/** What a run would need: required quantities from the active BOM, availability and an estimated cost. */
export function previewProduction(db: Db, productId: number, qty: number) {
  const bom = getBom(db, productId);
  if (!bom) throw new AppError('NO_BOM', 'No active BOM for this product. Create a BOM first.');
  const lines = bom.lines.map((l: any) => { const required = r3(l.qty * qty); return { itemId: l.item_id, sku: l.sku, name: l.name, unit: l.unit, required, onHand: l.on_hand, shortage: Math.max(0, r3(required - l.on_hand)), avgCost: l.avg_cost, estimated: Math.round(required * l.avg_cost) }; });
  const material = lines.reduce((s: number, l: any) => s + l.estimated, 0);
  const labour = bom.labour_cost_per_unit * qty, overhead = bom.overhead_cost_per_unit * qty;
  return { bomId: bom.id, version: bom.version, lines, material, labour, overhead, total: material + labour + overhead, unitCost: qty > 0 ? Math.round((material + labour + overhead) / qty) : 0, canProduce: lines.every((l: any) => l.shortage === 0) };
}

const ProdIn = z.object({
  productId: z.number().int(), qty: z.number().positive(), date: z.string().regex(ISO_DATE).optional(), notes: z.string().max(300).optional(),
  actual: z.array(z.object({ itemId: z.number().int(), qty: z.number().min(0) })).optional(),   // actual consumption overrides (wastage = actual - required)
  labour: z.number().int().min(0).optional(), overhead: z.number().int().min(0).optional(), freight: z.number().int().min(0).default(0), other: z.number().int().min(0).default(0),
});

export function createProduction(db: Db, ctx: Ctx, input: unknown): number {
  const p = ProdIn.parse(input), date = p.date ?? today();
  const prev = previewProduction(db, p.productId, p.qty);
  const actualMap = new Map((p.actual ?? []).map((a) => [a.itemId, a.qty]));
  const asm = warehouseId(db, 'ASSEMBLY'), trade = warehouseId(db, 'TRADE');
  const prod = one<any>(db, 'SELECT i.name, pr.warranty_months FROM products pr JOIN items i ON i.id=pr.item_id WHERE pr.item_id=?', p.productId)!;
  const labour = p.labour ?? prev.labour, overhead = p.overhead ?? prev.overhead, extra = labour + overhead + p.freight + p.other;
  const orderNo = nextNo(db, 'production'), batch = nextNo(db, 'batch');
  const oid = lastId(run(db, "INSERT INTO production_orders(order_no,batch_no,production_date,product_item_id,bom_id,qty_produced,notes,created_by) VALUES (?,?,?,?,?,?,?,?)", orderNo, batch, date, p.productId, prev.bomId, p.qty, p.notes ?? null, ctx.userId));
  let rawCost = 0, miscCost = 0, wasteCost = 0, consumed = 0;
  for (const l of prev.lines) {
    const actual = actualMap.get(l.itemId) ?? l.required;
    const avg = avgCost(db, asm, l.itemId);
    if (actual > 0) stockOut(db, { date, wh: asm, item: l.itemId, qty: actual, refType: 'PRODUCTION_CONSUME', refId: oid, batch });
    const value = Math.round(actual * avg), reqValue = actual <= l.required ? value : Math.round(l.required * avg), waste = value - reqValue;
    const type = one<any>(db, 'SELECT item_type t FROM items WHERE id=?', l.itemId)!.t;
    if (type === 'RAW') rawCost += reqValue; else miscCost += reqValue;
    wasteCost += waste; consumed += value;
    run(db, 'INSERT INTO production_consumption(order_id,item_id,required_qty,actual_qty,wastage_qty,unit_cost,amount) VALUES (?,?,?,?,?,?,?)', oid, l.itemId, l.required, actual, Math.max(0, r3(actual - l.required)), Math.round(avg), value);
  }
  for (const [t, a] of [['LABOUR', labour], ['OVERHEAD', overhead], ['FREIGHT', p.freight], ['OTHER', p.other]] as const) if (a > 0) run(db, 'INSERT INTO production_costs(order_id,cost_type,amount) VALUES (?,?,?)', oid, t, a);
  const total = rawCost + miscCost + extra, unit = total / p.qty;
  const expiry = prod.warranty_months > 0 ? addMonths(date, prod.warranty_months) : null;
  stockIn(db, { date, wh: trade, item: p.productId, qty: p.qty, unitCost: unit, refType: 'PRODUCTION_OUTPUT', refId: oid, batch });
  // Good output carries required material + conversion cost; abnormal wastage is expensed, never hidden inside unit cost.
  const j = postJournal(db, ctx, { date, description: `Production ${orderNo} - ${prod.name} x ${p.qty}`, refType: 'PRODUCTION', refId: oid, lines: [
    { account: '1210', debit: total }, { account: '5200', debit: wasteCost }, { account: '1200', credit: consumed }, { account: '5400', credit: extra }] });
  run(db, 'UPDATE production_orders SET raw_material_cost=?, misc_material_cost=?, labour_cost=?, freight_cost=?, other_cost=?, wastage_cost=?, total_cost=?, unit_cost=?, warranty_expiry_date=?, journal_entry_id=? WHERE id=?',
    rawCost, miscCost, labour, p.freight, overhead + p.other, wasteCost, total, Math.round(unit), expiry, j, oid);
  audit(db, ctx, 'production.create', 'production_orders', oid, { orderNo, batch, qty: p.qty, total });
  return oid;
}

export function getProduction(db: Db, id: number) {
  const o = one<any>(db, 'SELECT o.*, i.name product_name, i.sku FROM production_orders o JOIN items i ON i.id=o.product_item_id WHERE o.id=?', id);
  if (!o) return null;
  return { ...o, consumption: all(db, 'SELECT c.*, i.name, i.sku, i.unit FROM production_consumption c JOIN items i ON i.id=c.item_id WHERE c.order_id=?', id), costs: all(db, 'SELECT * FROM production_costs WHERE order_id=?', id) };
}
export const listProductions = (db: Db, from?: string, to?: string) => all(db, `SELECT o.*, i.name product_name FROM production_orders o JOIN items i ON i.id=o.product_item_id WHERE (? IS NULL OR o.production_date>=?) AND (? IS NULL OR o.production_date<=?) ORDER BY o.production_date DESC, o.id DESC`, from ?? null, from ?? null, to ?? null, to ?? null);

export function reverseProduction(db: Db, ctx: Ctx, id: number, reason: string, date = today()): void {
  if (!reason.trim()) throw new AppError('REASON', 'A reason is required');
  const o = one<any>(db, 'SELECT * FROM production_orders WHERE id=?', id);
  if (!o || o.status === 'REVERSED') throw new AppError('ALREADY_REVERSED', 'Order is missing or already reversed');
  const asm = warehouseId(db, 'ASSEMBLY'), trade = warehouseId(db, 'TRADE');
  if (stockQty(db, trade, o.product_item_id) + 0.0005 < o.qty_produced) throw new AppError('ALREADY_SOLD', 'Some of this batch has already left the Trade warehouse, so the run cannot be reversed.');
  const avgOut = stockOut(db, { date, wh: trade, item: o.product_item_id, qty: o.qty_produced, refType: 'REVERSAL', refId: id, batch: o.batch_no, note: `Reversal of ${o.order_no}` });
  for (const c of all<any>(db, 'SELECT * FROM production_consumption WHERE order_id=? AND actual_qty>0', id)) stockIn(db, { date, wh: asm, item: c.item_id, qty: c.actual_qty, unitCost: c.amount / c.actual_qty, refType: 'REVERSAL', refId: id, batch: o.batch_no, note: `Reversal of ${o.order_no}` });
  reverseJournal(db, ctx, o.journal_entry_id, date, reason);
  // Finished bulbs leave at the CURRENT average cost, which can differ from what this run cost; the difference is booked, not hidden.
  const diff = o.total_cost - Math.round(o.qty_produced * avgOut);
  if (diff !== 0) postJournal(db, ctx, { date, description: `Cost variance on reversal of ${o.order_no}`, refType: 'PRODUCTION', refId: id, lines: [{ account: '5300', debit: diff < 0 ? -diff : 0, credit: diff > 0 ? diff : 0 }, { account: '1210', debit: diff > 0 ? diff : 0, credit: diff < 0 ? -diff : 0 }] });
  run(db, "UPDATE production_orders SET status='REVERSED' WHERE id=?", id);
  audit(db, ctx, 'production.reverse', 'production_orders', id, { reason });
}

/**
 * Edit a production run (product, quantity, date, costs, actual material used). The run is only editable while all its bulbs are still in the Trade warehouse.
 * The old run is cancelled and kept as history, and the corrected run is created in the same step ("Correction of PO-...").
 */
export function updateProduction(db: Db, ctx: Ctx, id: number, input: unknown): number {
  const o = one<any>(db, 'SELECT * FROM production_orders WHERE id=?', id);
  if (!o || o.status !== 'COMPLETED') throw new AppError('NOT_EDITABLE', 'Only a completed run can be edited');
  reverseProduction(db, ctx, id, `Edited ${o.order_no}`, o.production_date);
  const nid = createProduction(db, ctx, { ...(input as object), notes: `Correction of ${o.order_no}${(input as any)?.notes ? ' - ' + (input as any).notes : ''}`.slice(0, 300) });
  audit(db, ctx, 'production.edit', 'production_orders', id, { replacedBy: nid }); return nid;
}
