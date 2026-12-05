import { z } from 'zod';
import type { Db } from '../db/database';
import { AppError, Ctx, all, one, run, lastId, nextNo, audit, postJournal, stockIn, stockOut, stockQty, warehouseId, today, ISO_DATE } from './core';

const ItemIn = z.object({
  id: z.number().int().optional(), name: z.string().trim().min(1, 'Name is required').max(120),
  itemType: z.enum(['RAW', 'MISC', 'FINISHED']), unit: z.string().trim().min(1).max(12).default('pcs'),
  minStock: z.number().min(0).default(0), isActive: z.boolean().default(true),
  openingQty: z.number().min(0).default(0), openingCost: z.number().int().min(0).default(0), openingDate: z.string().regex(ISO_DATE).optional(),
  product: z.object({ wattage: z.number().int().min(0).nullable().optional(), warrantyMonths: z.number().int().min(0).default(0), defaultSalePrice: z.number().int().min(0).default(0) }).optional(),
});
export type ItemInput = z.input<typeof ItemIn>;
const homeWarehouse = (t: string) => (t === 'FINISHED' ? 'TRADE' : 'ASSEMBLY') as 'TRADE' | 'ASSEMBLY';

export function saveItem(db: Db, ctx: Ctx, input: unknown): number {
  const i = ItemIn.parse(input);
  if (i.id) {
    const cur = one<any>(db, 'SELECT item_type FROM items WHERE id=?', i.id);
    if (!cur) throw new AppError('NOT_FOUND', 'Item not found');
    if (cur.item_type !== i.itemType) throw new AppError('TYPE_LOCKED', 'Item type cannot be changed after creation');
    run(db, 'UPDATE items SET name=?, unit=?, min_stock=?, is_active=? WHERE id=?', i.name, i.unit, i.minStock, i.isActive ? 1 : 0, i.id);
    if (i.itemType === 'FINISHED') run(db, 'INSERT INTO products(item_id,wattage,warranty_months,default_sale_price) VALUES (?,?,?,?) ON CONFLICT(item_id) DO UPDATE SET wattage=excluded.wattage, warranty_months=excluded.warranty_months, default_sale_price=excluded.default_sale_price', i.id, i.product?.wattage ?? null, i.product?.warrantyMonths ?? 0, i.product?.defaultSalePrice ?? 0);
    audit(db, ctx, 'item.update', 'items', i.id);
    return i.id;
  }
  const sku = nextNo(db, i.itemType === 'FINISHED' ? 'product' : 'item');
  const id = lastId(run(db, 'INSERT INTO items(sku,name,item_type,unit,min_stock,is_active) VALUES (?,?,?,?,?,?)', sku, i.name, i.itemType, i.unit, i.minStock, i.isActive ? 1 : 0));
  if (i.itemType === 'FINISHED') run(db, 'INSERT INTO products(item_id,wattage,warranty_months,default_sale_price) VALUES (?,?,?,?)', id, i.product?.wattage ?? null, i.product?.warrantyMonths ?? 0, i.product?.defaultSalePrice ?? 0);
  if (i.openingQty > 0) {
    const d = i.openingDate ?? today(), wh = warehouseId(db, homeWarehouse(i.itemType));
    stockIn(db, { date: d, wh, item: id, qty: i.openingQty, unitCost: i.openingCost, refType: 'OPENING', refId: id });
    const value = Math.round(i.openingQty * i.openingCost);
    postJournal(db, ctx, { date: d, description: `Opening stock - ${i.name}`, refType: 'OPENING', refId: id, lines: [{ account: i.itemType === 'FINISHED' ? '1210' : '1200', debit: value }, { account: '3200', credit: value }] });
  }
  audit(db, ctx, 'item.create', 'items', id, { sku });
  return id;
}

export function listItems(db: Db, type?: 'RAW' | 'MISC' | 'FINISHED' | 'MATERIAL', q = '', includeInactive = false) {
  const like = `%${q.trim()}%`;
  const typeSql = type === 'MATERIAL' ? "AND i.item_type IN ('RAW','MISC')" : type ? `AND i.item_type='${type}'` : '';
  return all(db, `SELECT i.*, p.wattage, p.warranty_months, p.default_sale_price,
      COALESCE((SELECT SUM(qty) FROM stock_cost c JOIN warehouses w ON w.id=c.warehouse_id WHERE c.item_id=i.id AND w.code<>'DEFECTIVE'),0) AS qty,
      ROUND(COALESCE((SELECT SUM(qty*avg_cost) FROM stock_cost c JOIN warehouses w ON w.id=c.warehouse_id WHERE c.item_id=i.id AND w.code<>'DEFECTIVE'),0)) AS value,
      COALESCE((SELECT qty FROM stock_cost c JOIN warehouses w ON w.id=c.warehouse_id WHERE c.item_id=i.id AND w.code='DEFECTIVE'),0) AS defective_qty
    FROM items i LEFT JOIN products p ON p.item_id=i.id WHERE (i.name LIKE ? OR i.sku LIKE ?) ${typeSql} ${includeInactive ? '' : 'AND i.is_active=1'} ORDER BY i.name`, like, like);
}

export const listWarehouses = (db: Db) => all(db, `SELECT w.*, COALESCE(SUM(c.qty),0) qty, ROUND(COALESCE(SUM(c.qty*c.avg_cost),0)) value FROM warehouses w LEFT JOIN stock_cost c ON c.warehouse_id=w.id GROUP BY w.id ORDER BY w.id`);
export const stockByWarehouse = (db: Db, code: string) => all(db, `SELECT i.id item_id, i.sku, i.name, i.unit, i.item_type, i.min_stock, c.qty, c.avg_cost, ROUND(c.qty*c.avg_cost) value FROM stock_cost c JOIN items i ON i.id=c.item_id JOIN warehouses w ON w.id=c.warehouse_id WHERE w.code=? AND c.qty>0 ORDER BY i.name`, code);
export const stockLedger = (db: Db, itemId: number, from?: string, to?: string) => all(db, `SELECT t.*, w.code warehouse FROM stock_transactions t JOIN warehouses w ON w.id=t.warehouse_id WHERE t.item_id=? AND (? IS NULL OR t.txn_date>=?) AND (? IS NULL OR t.txn_date<=?) ORDER BY t.txn_date, t.id`, itemId, from ?? null, from ?? null, to ?? null, to ?? null);

// ---- BOM (versioned; editing creates a new active version so history stays intact) ----
const BomIn = z.object({ productId: z.number().int(), labourCost: z.number().int().min(0).default(0), overheadCost: z.number().int().min(0).default(0), notes: z.string().max(300).optional(),
  lines: z.array(z.object({ itemId: z.number().int(), qty: z.number().positive() })).min(1, 'Add at least one component') });
export function saveBom(db: Db, ctx: Ctx, input: unknown): number {
  const b = BomIn.parse(input);
  const prod = one<any>(db, "SELECT item_id FROM products WHERE item_id=?", b.productId);
  if (!prod) throw new AppError('NOT_PRODUCT', 'Select a finished product');
  const ids = new Set(b.lines.map((l) => l.itemId)); if (ids.size !== b.lines.length) throw new AppError('DUP_COMPONENT', 'A component appears twice in the BOM');
  for (const l of b.lines) { const it = one<any>(db, 'SELECT item_type FROM items WHERE id=?', l.itemId); if (!it || it.item_type === 'FINISHED') throw new AppError('BAD_COMPONENT', 'Components must be raw or miscellaneous items'); }
  const ver = (one<{ v: number }>(db, 'SELECT COALESCE(MAX(version),0)+1 v FROM bom_headers WHERE product_item_id=?', b.productId)!).v;
  run(db, 'UPDATE bom_headers SET is_active=0 WHERE product_item_id=?', b.productId);
  const id = lastId(run(db, 'INSERT INTO bom_headers(product_item_id,version,is_active,labour_cost_per_unit,overhead_cost_per_unit,notes) VALUES (?,?,1,?,?,?)', b.productId, ver, b.labourCost, b.overheadCost, b.notes ?? null));
  for (const l of b.lines) run(db, 'INSERT INTO bom_lines(bom_id,component_item_id,qty_per_unit) VALUES (?,?,?)', id, l.itemId, l.qty);
  audit(db, ctx, 'bom.save', 'bom_headers', id, { productId: b.productId, version: ver });
  return id;
}
export function getBom(db: Db, productId: number) {
  const h = one<any>(db, 'SELECT * FROM bom_headers WHERE product_item_id=? AND is_active=1', productId);
  if (!h) return null;
  const lines = all(db, `SELECT l.component_item_id item_id, i.sku, i.name, i.unit, l.qty_per_unit qty, COALESCE(c.avg_cost,0) avg_cost, COALESCE(c.qty,0) on_hand
    FROM bom_lines l JOIN items i ON i.id=l.component_item_id LEFT JOIN stock_cost c ON c.item_id=i.id AND c.warehouse_id=(SELECT id FROM warehouses WHERE code='ASSEMBLY') WHERE l.bom_id=? ORDER BY i.name`, h.id);
  return { ...h, lines };
}
export const listBoms = (db: Db) => all(db, `SELECT h.*, i.name product_name, i.sku, (SELECT COUNT(*) FROM bom_lines WHERE bom_id=h.id) components FROM bom_headers h JOIN items i ON i.id=h.product_item_id WHERE h.is_active=1 ORDER BY i.name`);

// ---- transfers: only finished bulbs between Trade and Defective ----
export function transferStock(db: Db, ctx: Ctx, x: { itemId: number; from: 'TRADE' | 'DEFECTIVE'; to: 'TRADE' | 'DEFECTIVE'; qty: number; date?: string; note?: string }): void {
  if (x.from === x.to) throw new AppError('SAME_WH', 'Source and destination must differ');
  const it = one<any>(db, 'SELECT item_type, name FROM items WHERE id=?', x.itemId);
  if (!it || it.item_type !== 'FINISHED') throw new AppError('ONLY_FINISHED', 'Only finished bulbs can be transferred between Trade and Defective');
  const d = x.date ?? today(), a = warehouseId(db, x.from), b = warehouseId(db, x.to);
  const cost = stockOut(db, { date: d, wh: a, item: x.itemId, qty: x.qty, refType: 'TRANSFER_OUT', note: x.note });
  stockIn(db, { date: d, wh: b, item: x.itemId, qty: x.qty, unitCost: cost, refType: 'TRANSFER_IN', note: x.note });
  // Keep the books in step: defective stock is carried in 1230, saleable stock in 1210.
  const v = Math.round(x.qty * cost);
  if (v > 0) postJournal(db, ctx, { date: d, description: `Transfer ${x.from} -> ${x.to}: ${it.name}`, refType: 'TRANSFER', lines: [{ account: x.to === 'DEFECTIVE' ? '1230' : '1210', debit: v }, { account: x.from === 'DEFECTIVE' ? '1230' : '1210', credit: v }] });
  audit(db, ctx, 'stock.transfer', 'items', x.itemId, x);
}
export { stockQty };
