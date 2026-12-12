import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate } from '../electron/db/database';
import { dispatch, type Env } from '../electron/ipc/registry';

const mk = () => { const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations')); const env: Env = { db, session: null, setSession(s) { env.session = s; } }; return env; };
const call = (env: Env, ch: string, p?: unknown) => dispatch(env, ch, p) as any;

describe('Complimentary / Featured mode', () => {
  it('defaults to Complimentary (simple), switches both ways, and keeps all data', () => {
    const env = mk(); call(env, 'auth:setup', { username: 'owner', fullName: 'O', password: 'StrongPass1' });
    expect(call(env, 'settings:get').data.uiMode).toBe('simple');
    expect(call(env, 'settings:saveMode', { mode: 'featured' }).data).toBe('featured'); expect(call(env, 'settings:get').data.uiMode).toBe('featured');
    expect(call(env, 'settings:saveMode', { mode: 'simple' }).data).toBe('simple'); expect(call(env, 'settings:get').data.uiMode).toBe('simple');
    expect(call(env, 'settings:saveMode', { mode: 'anything-else' }).data).toBe('simple');   // unknown values fall back to the safe default
    // every feature channel still works in Complimentary mode: the mode only changes what the screens show
    for (const ch of ['accounts:list', 'reports:trialBalance', 'health:run', 'audit:list', 'warehouses:list']) expect(call(env, ch, {}).ok, ch).toBe(true);
  });
  it('only a user who can manage settings may change the mode', () => {
    const env = mk(); call(env, 'auth:setup', { username: 'owner', fullName: 'O', password: 'StrongPass1' });
    const role = call(env, 'users:saveRole', { name: 'Viewer', permissions: ['dashboard.view'] }).data; call(env, 'users:save', { username: 'view', fullName: 'V', roleId: role, password: 'ViewPass123' });
    call(env, 'auth:logout'); call(env, 'auth:login', { username: 'view', password: 'ViewPass123' });
    expect(call(env, 'settings:saveMode', { mode: 'featured' }).ok).toBe(false); expect(call(env, 'settings:get').data.uiMode).toBe('simple');
  });
});

describe('Profit & Loss shows production costs carried into stock on their own line', () => {
  it('does not mix the 5400 offset into expenses, and net profit is unchanged', () => {
    const env = mk(); call(env, 'auth:setup', { username: 'owner', fullName: 'O', password: 'StrongPass1' });
    const day = '2026-12-10';
    expect(call(env, 'accounts:manualJournal', { date: day, description: 'applied', lines: [{ accountCode: '3000', debit: 500, credit: 0 }, { accountCode: '5400', debit: 0, credit: 500 }] }).ok).toBe(true);
    expect(call(env, 'accounts:manualJournal', { date: day, description: 'labour paid', lines: [{ accountCode: '6000', debit: 300, credit: 0 }, { accountCode: '1000', debit: 0, credit: 300 }] }).ok).toBe(true);
    const pl = call(env, 'reports:profitLoss', { from: day, to: day }).data;
    expect(pl.expenses.map((e: any) => e.code)).toEqual(['6000']);
    expect(pl.grossExpenses).toBe(300); expect(pl.absorbed).toBe(500); expect(pl.totalExpenses).toBe(-200); expect(pl.netProfit).toBe(200);
  });
});
