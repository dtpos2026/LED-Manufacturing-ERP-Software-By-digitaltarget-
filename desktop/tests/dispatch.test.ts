import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate } from '../electron/db/database';
import { dispatch, registry, type Env } from '../electron/ipc/registry';
import type { Session } from '../electron/services/auth';

const mk = () => {
  const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations'));
  const env: Env = { db, session: null, setSession(s) { env.session = s; } };
  return env;
};
const call = (env: Env, ch: string, p?: unknown) => dispatch(env, ch, p) as any;

describe('IPC dispatch', () => {
  it('rejects unknown channels and anything before sign-in', () => {
    const env = mk();
    expect(call(env, 'nope:nothing').ok).toBe(false);
    expect(call(env, '__proto__').ok).toBe(false);
    expect(call(env, 'sales:list')).toMatchObject({ ok: false, error: 'Please sign in first' });
    expect(call(env, 'auth:status').data).toMatchObject({ needsSetup: true, session: null });
  });
  it('setup → login → permissions are enforced per channel', () => {
    const env = mk();
    expect(call(env, 'auth:setup', { username: 'owner', fullName: 'Owner', password: 'StrongPass1' }).ok).toBe(true);
    expect(call(env, 'sales:list').ok).toBe(true);
    const role = call(env, 'users:saveRole', { name: 'Viewer', permissions: ['dashboard.view'] }).data;
    call(env, 'users:save', { username: 'view', fullName: 'V', roleId: role, password: 'ViewPass123' });
    call(env, 'auth:logout');
    expect(call(env, 'auth:login', { username: 'view', password: 'ViewPass123' }).ok).toBe(true);
    expect(call(env, 'dashboard:summary').ok).toBe(true);
    expect(call(env, 'sales:list')).toMatchObject({ ok: false, error: 'You do not have permission to do this.' });
    expect(call(env, 'users:list').ok).toBe(false);
    expect(call(env, 'suppliers:save', { name: 'x' }).ok).toBe(false);
  });
  it('a failing write leaves no partial data behind', () => {
    const env = mk();
    call(env, 'auth:setup', { username: 'owner', fullName: 'Owner', password: 'StrongPass1' });
    const sup = call(env, 'suppliers:save', { name: 'S' }).data;
    const chip = call(env, 'items:save', { name: 'Chip', itemType: 'RAW' }).data;
    const bulb = call(env, 'items:save', { name: 'Bulb', itemType: 'FINISHED' }).data;
    call(env, 'bom:save', { productId: bulb, lines: [{ itemId: chip, qty: 5 }] });
    call(env, 'purchases:create', { supplierId: sup, lines: [{ itemId: chip, qty: 10, rate: 10 }] });
    const before = env.db.prepare('SELECT (SELECT COUNT(*) FROM production_orders) o, (SELECT COUNT(*) FROM stock_transactions) s, (SELECT COUNT(*) FROM journal_entries) j').get();
    const r = call(env, 'production:create', { productId: bulb, qty: 100 });
    expect(r).toMatchObject({ ok: false }); expect(r.error).toMatch(/Insufficient stock/);
    expect(env.db.prepare('SELECT (SELECT COUNT(*) FROM production_orders) o, (SELECT COUNT(*) FROM stock_transactions) s, (SELECT COUNT(*) FROM journal_entries) j').get()).toEqual(before);
  });
  it('every registered channel name matches the renderer allow-pattern', () => {
    for (const ch of Object.keys(registry)) expect(ch).toMatch(/^[a-z]+:[A-Za-z]+$/);
  });
});
