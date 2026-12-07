/** Bulk import from Excel (.xlsx) or CSV: suppliers, customers, raw materials, products and BOM recipes.
 *  Every row goes through the SAME save functions as the screens (same checks, same opening-stock / opening-balance accounting).
 *  A preview run is rolled back; only "Import" keeps the rows. Bad rows are reported by row number and never stop the good ones. */
import type { Db } from '../db/database';
import { tx } from '../db/database';
import { AppError, Ctx, all, one, audit, friendly } from './core';
import * as I from './items';
import * as P from './parties';
import { Grid, Sheet } from './spreadsheet';

export type Kind = 'suppliers' | 'customers' | 'rawMaterials' | 'products' | 'bom';
interface Col { key: string; title: string; req?: boolean; alias?: string[]; hint: string }
interface Spec { label: string; perm: string; cols: Col[]; sample: string[][]; note: string }

export const SPECS: Record<Kind, Spec> = {
  suppliers: { label: 'Suppliers', perm: 'parties.manage', note: 'Opening balance = money you still owe this supplier (in rupees).',
    cols: [{ key: 'name', title: 'Name', req: true, hint: 'Supplier name' }, { key: 'phone', title: 'Phone', hint: '0300 1234567' }, { key: 'address', title: 'Address', hint: 'Optional' }, { key: 'opening', title: 'Opening balance (Rs)', alias: ['opening', 'balance', 'openingbalance'], hint: 'What you owe, e.g. 50000' }, { key: 'active', title: 'Active', hint: 'Yes or No (default Yes)' }],
    sample: [['Chip House Electronics', '0300 1111111', 'Lahore', '340500', 'Yes'], ['Metal Works', '0300 2222222', '', '0', 'Yes']] },
  customers: { label: 'Customers', perm: 'parties.manage', note: 'Opening balance = money this customer still owes you (in rupees).',
    cols: [{ key: 'name', title: 'Name', req: true, hint: 'Customer name' }, { key: 'phone', title: 'Phone', hint: '0321 0000000' }, { key: 'address', title: 'Address', hint: 'Optional' }, { key: 'city', title: 'City', hint: 'Optional' }, { key: 'opening', title: 'Opening balance (Rs)', alias: ['opening', 'balance', 'openingbalance'], hint: 'What they owe you' }, { key: 'active', title: 'Active', hint: 'Yes or No (default Yes)' }],
    sample: [['Bright Traders', '0321 0000000', 'Mall Road', 'Lahore', '12000', 'Yes'], ['City Lights', '', '', 'Karachi', '0', 'Yes']] },
  rawMaterials: { label: 'Raw materials', perm: 'rawMaterials.manage', note: 'Type: Raw (chips, drivers, bodies...) or Misc (boxes, tape...). Opening quantity and cost post the opening stock automatically.',
    cols: [{ key: 'name', title: 'Name', req: true, hint: 'Material name' }, { key: 'type', title: 'Type', hint: 'Raw or Misc (default Raw)' }, { key: 'unit', title: 'Unit', hint: 'pcs, kg, m ... (default pcs)' }, { key: 'min', title: 'Minimum stock', alias: ['min', 'minimum', 'minstock'], hint: 'Low-stock warning level' }, { key: 'qty', title: 'Opening quantity', alias: ['qty', 'quantity', 'openingqty', 'openingquantity'], hint: 'Stock you have today' }, { key: 'cost', title: 'Opening cost per unit (Rs)', alias: ['cost', 'rate', 'openingcost', 'openingcostperunit'], hint: 'Cost of ONE unit' }, { key: 'active', title: 'Active', hint: 'Yes or No (default Yes)' }],
    sample: [['LED Chip SMD 2835', 'Raw', 'pcs', '200', '3600', '8.5', 'Yes'], ['Packing Box', 'Misc', 'pcs', '100', '500', '8', 'Yes']] },
  products: { label: 'Products', perm: 'products.manage', note: 'Finished products (bulbs). After this, import the BOM recipes so production can deduct materials.',
    cols: [{ key: 'name', title: 'Name', req: true, hint: 'Product name' }, { key: 'unit', title: 'Unit', hint: 'default pcs' }, { key: 'watt', title: 'Wattage', alias: ['watt', 'watts', 'wattage', 'w'], hint: 'e.g. 9' }, { key: 'warranty', title: 'Warranty months', alias: ['warranty', 'warrantymonths'], hint: 'e.g. 12' }, { key: 'price', title: 'Sale price (Rs)', alias: ['price', 'saleprice', 'rate'], hint: 'e.g. 450' }, { key: 'min', title: 'Minimum stock', alias: ['min', 'minimum', 'minstock'], hint: 'Low-stock level' }, { key: 'qty', title: 'Opening quantity', alias: ['qty', 'quantity', 'openingqty', 'openingquantity'], hint: 'Ready bulbs today' }, { key: 'cost', title: 'Opening cost per unit (Rs)', alias: ['cost', 'openingcost', 'openingcostperunit'], hint: 'Cost of ONE bulb' }, { key: 'active', title: 'Active', hint: 'Yes or No (default Yes)' }],
    sample: [['LED Bulb 9W B22', 'pcs', '9', '12', '450', '50', '944', '219', 'Yes'], ['LED Bulb 12W B22', 'pcs', '12', '12', '600', '50', '0', '0', 'Yes']] },
  bom: { label: 'BOM recipes', perm: 'products.manage', note: 'One row per material. Repeat the product name on each of its rows. Labour / overhead are read from the first row of each product. Product and material names must already exist.',
    cols: [{ key: 'product', title: 'Product', req: true, hint: 'Exact product name' }, { key: 'material', title: 'Material', req: true, alias: ['material', 'item', 'component', 'rawmaterial'], hint: 'Exact material name' }, { key: 'qty', title: 'Quantity per bulb', req: true, alias: ['qty', 'quantity', 'quantityperbulb', 'qtyperbulb'], hint: 'e.g. 9' }, { key: 'labour', title: 'Labour cost per bulb (Rs)', alias: ['labour', 'labourcost', 'labor'], hint: 'First row only' }, { key: 'overhead', title: 'Overhead cost per bulb (Rs)', alias: ['overhead', 'overheadcost'], hint: 'First row only' }],
    sample: [['LED Bulb 9W B22', 'LED Chip SMD 2835', '9', '12', '5'], ['LED Bulb 9W B22', 'Driver IC / PCB', '1', '', ''], ['LED Bulb 9W B22', 'Packing Box', '1', '', '']] },
};
export const isKind = (k: unknown): k is Kind => typeof k === 'string' && k in SPECS;

export function templateSheets(kind: Kind): Sheet[] {
  const s = SPECS[kind];
  return [
    { name: s.label.slice(0, 28), rows: [s.cols.map((c) => c.title + (c.req ? ' *' : '')), ...s.sample], widths: s.cols.map((c) => Math.max(16, c.title.length + 4)) },
    { name: 'How to fill', widths: [30, 70], rows: [['Column', 'What to type'], ...s.cols.map((c) => [c.title + (c.req ? ' (required)' : ''), c.hint]), ['', ''], ['Note', s.note], ['Rows 2-3', 'The example rows on the first sheet are only samples: replace or delete them.'], ['Amounts', 'Type rupees (e.g. 450 or 450.50). No currency symbol needed.']] },
  ];
}

const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
const num = (v: string): number | null => { const t = v.replace(/,/g, '').replace(/rs\.?|pkr/gi, '').trim(); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? n : NaN; };
const paisa = (v: string) => { const n = num(v); return n === null ? 0 : Math.round(n * 100); };
const yes = (v: string) => !/^(no|n|false|0|inactive)$/i.test(v.trim());

export interface Problem { row: number; message: string }
export interface Result { total: number; created: number; skipped: number; failed: number; problems: Problem[]; missingColumns: string[]; ignoredColumns: string[] }

function mapHeaders(kind: Kind, grid: Grid) {
  const s = SPECS[kind]; const hi = grid.findIndex((r) => r.some((c) => c.trim() !== '')); if (hi < 0) throw new AppError('EMPTY', 'The file is empty.');
  const heads = grid[hi].map((h) => norm(h.replace(/\*/g, ''))); const idx: Record<string, number> = {}; const used = new Set<number>();
  for (const c of s.cols) { const names = [norm(c.title), ...(c.alias ?? []).map(norm), ...(c.key === 'name' ? ['name', 'itemname', 'productname', 'suppliername', 'customername', 'materialname'] : [])]; const i = heads.findIndex((h, k) => !used.has(k) && names.includes(h)); if (i >= 0) { idx[c.key] = i; used.add(i); } }
  const missing = s.cols.filter((c) => c.req && idx[c.key] === undefined).map((c) => c.title);
  return { hi, idx, missing, ignored: grid[hi].filter((h, k) => !used.has(k) && h.trim() !== '').map((h) => h.trim()) };
}

class DryRun extends Error {}
/** commit=false: everything is applied, counted and rolled back (preview). commit=true: good rows are kept. */
export function runImport(db: Db, ctx: Ctx, kind: Kind, grid: Grid, commit: boolean): Result {
  const { hi, idx, missing, ignored } = mapHeaders(kind, grid);
  const res: Result = { total: 0, created: 0, skipped: 0, failed: 0, problems: [], missingColumns: missing, ignoredColumns: ignored };
  if (missing.length) { res.failed = 1; res.problems.push({ row: hi + 1, message: `Missing column: ${missing.join(', ')}. Use the template.` }); return res; }
  const get = (r: string[], k: string) => (idx[k] === undefined ? '' : (r[idx[k]] ?? '').trim());
  const rows = grid.slice(hi + 1).map((r, i) => ({ r, n: hi + 2 + i })).filter((x) => x.r.some((c) => (c ?? '').trim() !== ''));
  if (rows.length > 5000) throw new AppError('TOO_MANY', 'Please import at most 5,000 rows at a time.');
  if (!rows.length) throw new AppError('EMPTY', 'No data rows found under the header row.');
  const bad = (n: number, m: string) => { res.failed++; if (res.problems.length < 200) res.problems.push({ row: n, message: m }); };
  const skip = (n: number, m: string) => { res.skipped++; if (res.problems.length < 200) res.problems.push({ row: n, message: m }); };
  const find = (table: string, name: string, extra = '') => one<{ id: number }>(db, `SELECT id FROM ${table} WHERE lower(name)=lower(?) ${extra}`, name);
  try {
    tx(db, () => {
      if (kind === 'bom') {
        const groups = new Map<string, { n: number; labour: number; overhead: number; lines: { itemId: number; qty: number }[]; errors: string[] }>();
        for (const { r, n } of rows) {
          res.total++; const pn = get(r, 'product'), mn = get(r, 'material'), q = num(get(r, 'qty'));
          if (!pn || !mn) { bad(n, 'Product and material are both required.'); continue; }
          if (q === null || Number.isNaN(q) || q <= 0) { bad(n, 'Quantity must be a number above 0.'); continue; }
          const g = groups.get(pn.toLowerCase()) ?? { n, labour: paisa(get(r, 'labour')), overhead: paisa(get(r, 'overhead')), lines: [], errors: [] }; groups.set(pn.toLowerCase(), g);
          const mat = one<{ id: number }>(db, "SELECT id FROM items WHERE lower(name)=lower(?) AND item_type IN ('RAW','MISC')", mn);
          if (!mat) { bad(n, `Material "${mn}" was not found. Import it under Raw materials first.`); g.errors.push(mn); continue; }
          if (g.lines.some((l) => l.itemId === mat.id)) { bad(n, `Material "${mn}" is repeated for this product.`); continue; }
          g.lines.push({ itemId: mat.id, qty: q });
        }
        for (const [name, g] of groups) {
          if (g.errors.length || !g.lines.length) { if (!g.errors.length) bad(g.n, 'No valid materials for this product.'); res.skipped++; continue; }
          const prod = find('items', name, "AND item_type='FINISHED'"); if (!prod) { bad(g.n, `Product "${name}" was not found. Import it under Products first.`); res.skipped++; continue; }
          try { tx(db, () => I.saveBom(db, ctx, { productId: prod.id, labourCost: g.labour, overheadCost: g.overhead, lines: g.lines })); res.created++; } catch (e) { bad(g.n, friendly(e).message); }
        }
      } else {
        for (const { r, n } of rows) {
          res.total++; const name = get(r, 'name'); if (!name) { bad(n, 'Name is empty.'); continue; }
          const badKey = ['opening', 'cost', 'qty', 'min', 'watt', 'warranty', 'price'].find((k) => idx[k] !== undefined && get(r, k) !== '' && Number.isNaN(num(get(r, k))));
          if (badKey) { bad(n, `"${SPECS[kind].cols.find((c) => c.key === badKey)!.title}" must be a number.`); continue; }
          try {
            if (kind === 'suppliers' || kind === 'customers') {
              const t = kind === 'suppliers' ? 'suppliers' : 'customers'; if (find(t, name)) { skip(n, `"${name}" already exists: skipped.`); continue; }
              tx(db, () => P.saveParty(db, ctx, kind === 'suppliers' ? 'SUPPLIER' : 'CUSTOMER', { name, phone: get(r, 'phone') || null, address: get(r, 'address') || null, city: get(r, 'city') || null, openingBalance: paisa(get(r, 'opening')), isActive: yes(get(r, 'active') || 'yes') }));
            } else {
              const raw = kind === 'rawMaterials'; const type = raw ? (/^(misc|other|packing|packaging)/i.test(get(r, 'type')) ? 'MISC' : 'RAW') : 'FINISHED';
              if (find('items', name, raw ? "AND item_type IN ('RAW','MISC')" : "AND item_type='FINISHED'")) { skip(n, `"${name}" already exists: skipped.`); continue; }
              const w = num(get(r, 'watt')), wm = num(get(r, 'warranty'));
              tx(db, () => I.saveItem(db, ctx, { name, itemType: type, unit: get(r, 'unit') || 'pcs', minStock: num(get(r, 'min')) ?? 0, isActive: yes(get(r, 'active') || 'yes'), openingQty: num(get(r, 'qty')) ?? 0, openingCost: paisa(get(r, 'cost')), ...(raw ? {} : { product: { wattage: w === null ? null : Math.round(w), warrantyMonths: Math.round(wm ?? 0), defaultSalePrice: paisa(get(r, 'price')) } }) }));
            }
            res.created++;
          } catch (e) { bad(n, friendly(e).message); }
        }
      }
      if (!commit) throw new DryRun();
      if (res.created) audit(db, ctx, `import.${kind}`, kind, undefined, { created: res.created, skipped: res.skipped, failed: res.failed });
    });
  } catch (e) { if (!(e instanceof DryRun)) throw e; }
  return res;
}
export const _all = all;
