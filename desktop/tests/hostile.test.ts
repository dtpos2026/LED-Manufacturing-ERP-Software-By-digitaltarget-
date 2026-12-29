import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate } from '../electron/db/database';
import { dispatch, registry, type Env } from '../electron/ipc/registry';
import { runAudit } from '../electron/services/integrity';

const mk = () => { const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations')); const env: Env = { db, session: null, setSession(s) { env.session = s; } }; return env; };
const call = (env: Env, ch: string, p?: unknown) => dispatch(env, ch, p) as any;

/** Every channel is called with nonsense (wrong types, negatives, NaN, huge numbers, hostile text). Nothing may crash, and the books must stay clean. */
describe('hostile and careless input', () => {
  it('no channel crashes or corrupts data when given garbage', () => {
    const env = mk(); call(env, 'auth:setup', { username: 'owner', fullName: 'O', password: 'StrongPass1' }); call(env, 'demo:load');
    const skip = /^(auth:|maint:wipe|audit:clear|license:|cloud:|demo:|settings:saveMode)/;
    const junk: unknown[] = [undefined, null, 0, -1, 1e308, NaN, '', 'abc', "'; DROP TABLE journal_entries;--", '<script>alert(1)</script>', [], {}, [1, 2], { id: -5 }, { id: 'x' }, { id: 1e15 }, { amount: -100, qty: -1, rate: -1 }, { amount: 0.5, qty: 1e-9, rate: 1e20 }, { lines: 'nope' }, { lines: [{}] }, { from: 'x', to: 'y' }, { date: '2026-13-45' }, { name: 'x'.repeat(100000) }];
    const names = Object.keys(registry).filter((c) => !skip.test(c) && !/(delete|reset|clear)/i.test(c));
    let calls = 0, crashes: string[] = [];
    for (const ch of names) for (const j of junk) { calls++; try { const r = call(env, ch, j); if (!r || typeof r.ok !== 'boolean') crashes.push(`${ch}: bad reply`); else if (!r.ok && typeof r.error !== 'string') crashes.push(`${ch}: no error text`); } catch (e: any) { crashes.push(`${ch} <- ${JSON.stringify(j)?.slice(0, 40)}: THREW ${e.message}`); } }
    expect(crashes.slice(0, 5)).toEqual([]);
    expect(calls).toBeGreaterThan(2000);
    expect(runAudit(env.db).checks.filter((c) => !c.ok).map((c) => c.title)).toEqual([]);
    // the journals are still the originals: junk never wrote a half entry
    expect(env.db.prepare('SELECT COUNT(*) n FROM journal_entries WHERE is_posted=1 AND id NOT IN (SELECT entry_id FROM journal_entry_lines)').get()).toMatchObject({ n: 0 });
  });
  it('money that does not add up is refused, never rounded into the books', () => {
    const env = mk(); call(env, 'auth:setup', { username: 'owner', fullName: 'O', password: 'StrongPass1' }); call(env, 'demo:load');
    const sup = call(env, 'suppliers:list').data[0].id, mat = call(env, 'items:list', { type: 'MATERIAL' }).data[0].id;
    for (const bad of [{ qty: 0, rate: 100 }, { qty: -3, rate: 100 }, { qty: 1, rate: -1 }, { qty: NaN, rate: 100 }, { qty: 1e300, rate: 1e300 }]) expect(call(env, 'purchases:create', { supplierId: sup, freight: 0, paid: 0, method: 'CREDIT', lines: [{ itemId: mat, ...bad }] }).ok, JSON.stringify(bad)).toBe(false);
    for (const [q, r] of [[1e6, 1e12], [1e9, 1e9], [1e4, 2e9]]) expect(call(env, 'purchases:create', { supplierId: sup, freight: 0, paid: 0, method: 'CREDIT', lines: [{ itemId: mat, qty: q, rate: r }] }).error, `${q} x ${r}`).toMatch(/too large/);   // an extra zero is caught, not stored
    expect(call(env, 'expenses:create', { accountCode: '6100', amount: 1e15, method: 'CASH' }).ok).toBe(false);
    expect(call(env, 'purchases:create', { supplierId: sup, freight: 0, paid: 0, method: 'CREDIT', lines: [{ itemId: mat, qty: 3, rate: 100000 / 3 }] }).ok).toBe(true);   // normal decimals still fine
    expect(call(env, 'purchases:create', { supplierId: sup, freight: 0, paid: 999999999, method: 'CASH', lines: [{ itemId: mat, qty: 1, rate: 100 }] }).ok).toBe(false);   // paying more than the invoice
    expect(runAudit(env.db).checks.filter((c) => !c.ok)).toEqual([]);
  });
});

describe('dates follow the computer clock, not UTC', () => {
  it('at 1 am in Pakistan an entry is dated today, not yesterday', async () => {
    const { today } = await import('../electron/services/core');
    const real = Date.prototype.getTimezoneOffset;
    try { Date.prototype.getTimezoneOffset = () => -300; /* UTC+5 */ const RealDate = Date; const fixed = new RealDate('2026-12-29T20:00:00Z').getTime();   // 29 Dec 20:00 UTC = 30 Dec 01:00 PKT
      const spy = class extends RealDate { constructor(...a: any[]) { super(...(a.length ? (a as [any]) : [fixed])); } } as any; (globalThis as any).Date = spy; expect(today()).toBe('2026-12-30'); (globalThis as any).Date = RealDate; }
    finally { Date.prototype.getTimezoneOffset = real; }
  });
});
