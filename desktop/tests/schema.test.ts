import { describe, it, expect, beforeEach } from 'vitest';
import path from 'node:path';
import { openDb, migrate, tx, type Db } from '../electron/db/database';

const MIG = path.join(__dirname, '../electron/db/migrations');
let db: Db;
const run = (sql: string, ...a: any[]) => db.prepare(sql).run(...a);
const get = (sql: string, ...a: any[]) => db.prepare(sql).get(...a) as any;
const throwsMsg = (fn: () => void, msg: string) => expect(fn).toThrow(msg);

beforeEach(() => {
  db = openDb(':memory:'); migrate(db, MIG);
  run(`INSERT INTO items(id,sku,name,item_type) VALUES (1,'BODY','Body','RAW'),(2,'LED-13','13W Bulb','FINISHED')`);
});

describe('schema & migrations', () => {
  it('is idempotent and seeds both main warehouses + chart of accounts', () => {
    expect(migrate(db, MIG)).toEqual([]);
    expect(get(`SELECT COUNT(*) c FROM warehouses`).c).toBe(3);
    expect(get(`SELECT COUNT(*) c FROM accounts`).c).toBeGreaterThan(20);
  });
  it('enforces foreign keys', () => {
    throwsMsg(() => run(`INSERT INTO purchase_invoices(invoice_no,supplier_id,invoice_date,subtotal,total,payment_method,payment_status) VALUES ('X',99,'2026-12-05',1,1,'CASH','PAID')`), 'FOREIGN KEY');
  });
});

describe('stock ledger rules', () => {
  const mv = (wh: number, item: number, i: number, o: number) =>
    run(`INSERT INTO stock_transactions(txn_date,warehouse_id,item_id,qty_in,qty_out,ref_type) VALUES ('2026-12-05',?,?,?,?, 'ADJUSTMENT')`, wh, item, i, o);
  it('blocks negative stock', () => {
    mv(1, 1, 10, 0);
    throwsMsg(() => mv(1, 1, 0, 11), 'INSUFFICIENT_STOCK');
    mv(1, 1, 0, 10);
    expect(get(`SELECT qty FROM stock_balances WHERE item_id=1`).qty).toBe(0);
  });
  it('keeps raw materials in Assembly and finished bulbs out of Assembly', () => {
    throwsMsg(() => mv(2, 1, 5, 0), 'INVALID_WAREHOUSE_FOR_ITEM');
    throwsMsg(() => mv(1, 2, 5, 0), 'INVALID_WAREHOUSE_FOR_ITEM');
    mv(2, 2, 5, 0);
  });
  it('ledger is immutable', () => {
    mv(1, 1, 10, 0);
    throwsMsg(() => run(`UPDATE stock_transactions SET qty_in = 99`), 'LEDGER_IMMUTABLE');
    throwsMsg(() => run(`DELETE FROM stock_transactions`), 'LEDGER_IMMUTABLE');
  });
  it('transaction rollback leaves no partial writes', () => {
    expect(() => tx(db, () => { mv(1, 1, 10, 0); mv(1, 1, 0, 50); })).toThrow('INSUFFICIENT_STOCK');
    expect(get(`SELECT COUNT(*) c FROM stock_transactions`).c).toBe(0);
  });
});

describe('double-entry rules', () => {
  const entry = (lines: [number, number, number][]) => {
    const e = run(`INSERT INTO journal_entries(entry_no,entry_date,description) VALUES ('JV-1','2026-12-05','t')`);
    for (const [acc, d, c] of lines) run(`INSERT INTO journal_entry_lines(entry_id,account_id,debit,credit) VALUES (?,?,?,?)`, e.lastInsertRowid, acc, d, c);
    return Number(e.lastInsertRowid);
  };
  it('rejects unbalanced entries on posting', () => {
    const id = entry([[1, 100, 0], [2, 0, 90]]);
    throwsMsg(() => run(`UPDATE journal_entries SET is_posted=1 WHERE id=?`, id), 'UNBALANCED_ENTRY');
  });
  it('posts balanced entries and then freezes them', () => {
    const id = entry([[1, 100, 0], [2, 0, 100]]);
    run(`UPDATE journal_entries SET is_posted=1 WHERE id=?`, id);
    throwsMsg(() => run(`DELETE FROM journal_entry_lines WHERE entry_id=?`, id), 'POSTED_ENTRY_IMMUTABLE');
    throwsMsg(() => run(`UPDATE journal_entry_lines SET debit=5 WHERE entry_id=?`, id), 'POSTED_ENTRY_IMMUTABLE');
    throwsMsg(() => run(`DELETE FROM journal_entries WHERE id=?`, id), 'POSTED_ENTRY_IMMUTABLE');
  });
  it('audit log is append-only', () => {
    run(`INSERT INTO audit_logs(action) VALUES ('x')`);
    throwsMsg(() => run(`DELETE FROM audit_logs`), 'AUDIT_IMMUTABLE');
  });
});

describe('warranty rules', () => {
  it('a rejection requires a reason', () => {
    run(`INSERT INTO customers(id,code,name) VALUES (1,'C1','Cust')`);
    run(`INSERT INTO products(item_id) VALUES (2)`);
    throwsMsg(() => run(`INSERT INTO warranty_claims(claim_no,customer_id,product_item_id,printed_expiry_date,claim_date,qty,status) VALUES ('W1',1,2,'2027-01-01','2026-12-05',1,'REJECTED')`), 'CHECK');
  });
});
