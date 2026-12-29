import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate } from '../electron/db/database';
import { dispatch, type Env } from '../electron/ipc/registry';
import { runAudit } from '../electron/services/integrity';
import { onTotal, onQty, onRate, lineAmount, lineRate, amountText, fromRateDb, rateText } from '../src/lib/price';

const mk = () => { const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations')); const env: Env = { db, session: null, setSession(s) { env.session = s; } }; return env; };
const call = (env: Env, ch: string, p?: unknown) => dispatch(env, ch, p) as any;

describe('typing the total works out the price per piece (with decimals) and the total stays exact', () => {
  it('line maths', () => {
    let l = { qty: '3', rate: '' } as any;
    l = { ...l, ...onTotal(l, '1000') }; expect(l.rate).toBe('333.3333'); expect(lineAmount(l)).toBe(100000);          // 3 x 333.3333.. = exactly 1,000.00
    l = { ...l, ...onQty(l, '6') }; expect(lineAmount(l)).toBe(200000); expect(amountText(l)).toBe('2000.00');         // quantity changes: price per piece stays
    l = { ...l, ...onRate(l, '250.5') }; expect(lineAmount(l)).toBe(150300); expect(lineRate(l)).toBe(25050);          // typing the price again takes over
    let m = { qty: '', rate: '' } as any; m = { ...m, ...onTotal(m, '900') }; m = { ...m, ...onQty(m, '7') }; expect(lineAmount(m)).toBe(90000); expect(m.rate).toBe('128.5714');   // total first, quantity after
    const big = { qty: '100000', rate: '' } as any; Object.assign(big, onTotal(big, '333333.33')); expect(lineAmount(big)).toBe(33333333);
    const back = fromRateDb(3, 33333.333333333336); expect(lineAmount(back)).toBe(100000); expect(rateText(33333.3333)).toBe('333.3333');
  });
  it('the books store the exact total, and nothing drifts (purchase and sale, then edit)', () => {
    const env = mk(); call(env, 'auth:setup', { username: 'owner', fullName: 'O', password: 'StrongPass1' }); call(env, 'demo:load');
    const sup = call(env, 'suppliers:list').data[0].id, mat = call(env, 'items:list', { type: 'MATERIAL' }).data[0].id;
    const id = call(env, 'purchases:create', { supplierId: sup, freight: 0, paid: 0, method: 'CREDIT', lines: [{ itemId: mat, qty: 3, rate: 100000 / 3 }] }).data;
    const p = call(env, 'purchases:get', { id }).data; expect(p.total).toBe(100000); expect(p.lines[0].amount).toBe(100000);
    expect(call(env, 'purchases:update', { id, data: { supplierId: sup, freight: 0, paid: 0, method: 'CREDIT', lines: [{ itemId: mat, qty: 7, rate: 90000 / 7 }] } }).ok).toBe(true);
    expect(call(env, 'purchases:get', { id }).data.total).toBe(90000);
    expect(runAudit(env.db).checks.filter((c) => !c.ok).map((c) => c.title)).toEqual([]);
  });
});
