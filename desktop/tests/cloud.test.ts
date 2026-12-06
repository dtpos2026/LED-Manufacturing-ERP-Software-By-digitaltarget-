import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import * as CL from '../electron/services/cloud';
import { openDb, migrate } from '../electron/db/database';
import { SYSTEM } from '../electron/services/core';
import { registry } from '../electron/ipc/registry';

const cfg = { projectId: 'demo' };
const dev = { computerName: 'PC1', windowsVersion: 'Windows 11', appVersion: '1.0.0', company: 'Noor LED' };
const mk = (replies: Array<{ ok?: boolean; status?: number; body?: unknown }> = []) => { const calls: { url: string; body?: any }[] = []; const f: CL.Fetch = async (url, init) => { calls.push({ url, body: init?.body ? JSON.parse(init.body) : undefined }); const r = replies.shift() ?? {}; return { ok: r.ok ?? true, status: r.status ?? 200, json: async () => r.body ?? {} }; }; return { f, calls }; };
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dt-')), 'cloud-state.json');

describe('cloud link (Spark plan)', () => {
  it('creates a stable 32-hex device id', () => { const f = tmp(); const a = CL.loadState(f), b = CL.loadState(f); expect(a.deviceId).toMatch(/^[0-9a-f]{32}$/); expect(b.deviceId).toBe(a.deviceId); });
  it('first message opens a ticket then adds the message; server-side timestamps', async () => {
    const { f, calls } = mk(); const file = tmp(); const st = CL.loadState(file);
    const id = await CL.sendMessage(f, cfg, st, dev, '  Printer not working  ', (s) => CL.saveState(file, s));
    expect(id).toMatch(/^[0-9a-f]{32}$/); expect(calls).toHaveLength(2);
    const t = calls[0].body.writes[0]; expect(t.update.fields.source.stringValue).toBe('app'); expect(t.update.fields.companyId.stringValue).toBe('app'); expect(t.updateTransforms[0]).toEqual({ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' });
    expect(calls[1].body.writes[0].update.fields.text.stringValue).toBe('Printer not working');
    await CL.sendMessage(f, cfg, st, dev, 'again', (s) => CL.saveState(file, s)); expect(calls).toHaveLength(3);   // same ticket reused
    await expect(CL.sendMessage(f, cfg, st, dev, '   ', () => undefined)).rejects.toThrow();
  });
  it('reads staff replies, hides cleared messages and forgets a deleted ticket', async () => {
    const st: CL.CloudState = { deviceId: 'a'.repeat(32), ticketId: 'b'.repeat(32) };
    const doc = (id: string, from: string, text: string, t: string) => ({ name: `x/${id}`, fields: { from: { stringValue: from }, text: { stringValue: text }, createdAt: { timestampValue: t } } });
    const body = { documents: [doc('1', 'customer', 'hi', '2026-01-01T10:00:00Z'), doc('2', 'staff', 'hello', '2026-01-01T11:00:00Z')] };
    expect((await CL.readThread(mk([{ body }]).f, cfg, st, () => undefined)).map((m) => m.from)).toEqual(['customer', 'staff']);
    st.clearedAt = Date.parse('2026-01-01T10:30:00Z'); expect((await CL.readThread(mk([{ body }]).f, cfg, st, () => undefined)).map((m) => m.text)).toEqual(['hello']);
    expect(await CL.readThread(mk([{ ok: false, status: 404 }]).f, cfg, st, () => undefined)).toEqual([]); expect(st.ticketId).toBeUndefined();
  });
  it('heartbeat sends only whitelisted fields; empty location is omitted', async () => {
    const { f, calls } = mk(); const st: CL.CloudState = { deviceId: 'c'.repeat(32) };
    await CL.reportDevice(f, cfg, st, dev, { source: 'none' }); const w = calls[0].body.writes[0].update.fields; expect(Object.keys(w).sort()).toEqual(['appVersion', 'company', 'computerName', 'deviceId', 'source', 'windowsVersion']);
    await CL.reportDevice(f, cfg, st, dev, { lat: 31.5, lng: 74.3, accuracy: 20, source: 'gps', city: 'Lahore', country: 'Pakistan' }); expect(calls[1].body.writes[0].update.fields.lat.doubleValue).toBe(31.5);
  });
  it('IP fallback gives a city-level place, and fails soft when offline', async () => {
    const p = await CL.ipPlace(mk([{ body: { success: true, latitude: 31.5, longitude: 74.3, city: 'Lahore', country: 'Pakistan' } }]).f); expect(p).toMatchObject({ source: 'ip', city: 'Lahore' });
    const off: CL.Fetch = async () => { throw new Error('offline'); }; expect(await CL.ipPlace(off)).toEqual({ source: 'none' });
  });
});

describe('audit clear', () => {
  it('Owner clears history, the clearing itself is recorded, and the protection trigger stays', () => {
    const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations')); const env: any = { db, session: { userId: 1, username: 'owner', permissions: ['users.manage'] } };
    const ctx = SYSTEM;
    db.prepare("INSERT INTO audit_logs(username, action) VALUES ('x','a'),('x','b')").run();
    const n = (registry['audit:clear'].fn as any)(env, { reason: 'test' }, ctx); expect(n).toBeGreaterThanOrEqual(2);
    const rows = db.prepare('SELECT action, details FROM audit_logs').all() as any[]; expect(rows).toHaveLength(1); expect(rows[0].action).toBe('audit.cleared'); expect(rows[0].details).toContain('test');
    expect(() => db.prepare('DELETE FROM audit_logs').run()).toThrow(/AUDIT_IMMUTABLE/);
  });
});

describe('POS walk-in customer', () => {
  it('is created once with a proper code and reused', async () => {
    const { posWalkIn } = await import('../electron/services/sales');
    const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations'));
    const a = posWalkIn(db, SYSTEM), b = posWalkIn(db, SYSTEM); expect(a).toBeGreaterThan(0); expect(b).toBe(a);
    expect((db.prepare('SELECT code FROM customers WHERE id=?').get(a) as any).code).toBeTruthy();
  });
});

describe('company settings', () => {
  it('saves with no logo (empty string), stores the warranty switch', async () => {
    const { dispatch } = await import('../electron/ipc/registry');
    const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations'));
    const env: any = { db, session: { userId: null, username: 'o', fullName: 'O', role: 'Owner', permissions: ['settings.manage'] }, setSession() {} };
    const base = { name: 'Noor LED', logo: '', reminderDays: 7, footerLang: 'both' };
    expect((await dispatch(env, 'settings:saveCompany', { ...base, showWarranty: false })).ok).toBe(true);
    expect(((await dispatch(env, 'settings:get', {})) as any).data.showWarranty).toBe(false);
    expect((await dispatch(env, 'settings:saveCompany', { ...base, showWarranty: true })).ok).toBe(true); expect(((await dispatch(env, 'settings:get', {})) as any).data.showWarranty).toBe(true);
    expect((await dispatch(env, 'settings:saveCompany', { ...base, logo: 'not-an-image' })).ok).toBe(false);
  });
});
