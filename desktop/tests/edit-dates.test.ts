import { describe, it, expect } from 'vitest';
import path from 'node:path'; import os from 'node:os'; import fs from 'node:fs';
import { openDb, migrate, copyBeforeUpdate } from '../electron/db/database';
import { dispatch, type Env } from '../electron/ipc/registry';

const DIR = path.join(__dirname, '../electron/db/migrations');
const mk = (db = openDb(':memory:'), dir = DIR) => { migrate(db, dir); const env: Env = { db, session: null, setSession(s) { env.session = s; } }; return { db, c: (ch: string, p?: any) => { const r = dispatch(env, ch, p) as any; if (!r.ok) throw new Error(ch + ': ' + r.error); return r.data; } }; };
const pl = (c: any, m: string) => c('reports:profitLoss', { from: m + '-01', to: m + '-30' });

describe('correcting a document of an earlier month', () => {
  it('leaves that month showing only the corrected figures: sale, purchase, expense, receipt, production, journal', () => {
    const { c } = mk(); c('auth:setup', { username: 'owner', fullName: 'O', password: 'StrongPass1' }); c('demo:load');
    const cu = c('customers:list')[0].id, su = c('suppliers:list')[0].id, mat = c('items:list', { type: 'MATERIAL' })[0].id, made = c('production:list')[0].product_item_id;
    const pur = { supplierId: su, date: '2025-06-01', freight: 0, paid: 0, method: 'CREDIT', lines: [{ itemId: mat, qty: 10, rate: 100 }] }, pid = c('purchases:create', pur); c('purchases:update', { id: pid, data: pur });
    const run = { productId: made, qty: 20, date: '2025-06-02' }, rid = c('production:create', run); c('production:update', { id: rid, data: run });
    const sale = { customerId: cu, date: '2025-06-10', discount: 1000, paid: 5000, method: 'CASH', lines: [{ productId: made, qty: 1, rate: 50000 }] }, id = c('sales:create', sale); c('sales:update', { id, data: sale });
    const ex = { accountCode: '6100', amount: 700, method: 'CASH', date: '2025-06-11' }, eid = c('expenses:create', ex); c('expenses:update', { id: eid, data: ex });
    const rc = { partyId: cu, amount: 900, method: 'CASH', date: '2025-06-12' }, vid = c('receipts:create', rc); c('vouchers:update', { kind: 'RECEIPT', id: vid, data: rc });
    const jv = { date: '2025-06-13', description: 'j', lines: [{ accountCode: '6200', debit: 300 }, { accountCode: '1000', credit: 300 }] }, jid = c('accounts:manualJournal', jv); c('accounts:updateJournal', { id: jid, data: jv });
    const june = pl(c, '2025-06'); expect(june.netSales).toBe(49000); expect(june.grossExpenses).toBe(1000);
    const bs = c('reports:balanceSheet', { asOf: '2025-06-30' }); expect(bs.balanced).toBe(true); expect(bs.assets.find((a: any) => a.code === '1000').amount).toBe(5000 + 900 - 700 - 300);
    expect(c('closing:preview', { kind: 'MONTHLY', date: '2025-06-10' })).toMatchObject({ sales: 49000, received: 5900, expenses: 700 });
    expect(c('reports:sales', { from: '2025-06-01', to: '2025-06-30' }).map((r: any) => [r.discount, r.amount])).toEqual([[1000, 49000]]);
  });
  it('an existing database is corrected on update, after a full copy; a reversal made by a person keeps its date', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-')), old = path.join(tmp, 'mig'); fs.mkdirSync(old); for (const f of fs.readdirSync(DIR)) if (f < '006') fs.copyFileSync(path.join(DIR, f), path.join(old, f));
    const db = openDb(path.join(tmp, 'erp.db')), { c } = mk(db, old); c('auth:setup', { username: 'owner', fullName: 'O', password: 'StrongPass1' });
    const ex = (d: string) => ({ accountCode: '6100', amount: 700, method: 'CASH', date: d }), e1 = c('expenses:create', ex('2025-06-11')), e2 = c('expenses:create', ex('2025-06-12'));
    c('expenses:update', { id: e1, data: ex('2025-06-11') }); c('expenses:reverse', { id: e2, reason: 'Edited by mistake' });
    db.exec("DROP TRIGGER trg_je_no_edit; UPDATE journal_entries SET entry_date='2025-08-01' WHERE reversal_of IS NOT NULL"); db.exec(fs.readFileSync(path.join(DIR, '001_schema.sql'), 'utf8').match(/CREATE TRIGGER trg_je_no_edit[\s\S]*?END;/)![0]);   // as an older version wrote it
    expect(pl(c, '2025-06').grossExpenses).toBe(2100);
    const copy = copyBeforeUpdate(db, DIR, tmp)!; expect(fs.existsSync(copy)).toBe(true); expect(migrate(db, DIR)).toEqual(['006_edit_dates.sql']); expect(copyBeforeUpdate(db, DIR, tmp)).toBeNull();
    expect(pl(c, '2025-06').grossExpenses).toBe(1400); expect(pl(c, '2025-08').grossExpenses).toBe(-700); expect(c('health:run').failed).toBe(0);
    expect(() => db.exec("UPDATE journal_entries SET entry_date='2020-01-01'")).toThrow(/IMMUTABLE/); db.close(); fs.rmSync(tmp, { recursive: true });
  });
  it('money in a named bank account counts in the dashboard cash balance', () => {
    const { c } = mk(); c('auth:setup', { username: 'owner', fullName: 'O', password: 'StrongPass1' }); c('banks:save', { name: 'HBL', openingBalance: 100000 }); expect(c('dashboard:summary').cashBalance).toBe(100000);
  });
});
