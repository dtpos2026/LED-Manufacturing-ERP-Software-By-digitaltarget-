import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, getDocs, serverTimestamp, setLogLevel } from 'firebase/firestore';
import fs from 'node:fs';
import path from 'node:path';

let env: RulesTestEnvironment;
const theme = (companyId: string, version: number, uid = 'sa1', over: Record<string, unknown> = {}) => ({
  companyId, version, updatedBy: uid, updatedAt: Date.now(),
  config: { presetId: 'vibrant-red', primary: '#D90F18', secondary: '#111111', background: '#F3F4F7', sidebar: '#0E0E10', text: '#1A1A1A', appName: 'VIBRANT ERP', dashboardLayout: 'vibrant-light', ...over },
});

const as = (role: string, uid = role + '1') => env.authenticatedContext(uid, { role }).firestore();
const device = (companyId: string, deviceId = 'dev-' + companyId) => env.authenticatedContext('d-' + deviceId, { companyId, deviceId }).firestore();

beforeAll(async () => {
  setLogLevel('error');
  env = await initializeTestEnvironment({ projectId: 'demo-dt-rules', firestore: { rules: fs.readFileSync(path.join(__dirname, '../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(async () => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'companies/c1'), { companyId: 'c1', name: 'VIBRANT LED', archived: false, createdAt: 1 });
    await setDoc(doc(db, 'companies/c2'), { companyId: 'c2', name: 'Noor Traders', archived: false, createdAt: 1 });
    await setDoc(doc(db, 'themes/c1'), theme('c1', 3));
    await setDoc(doc(db, 'themes/c2'), theme('c2', 1));
    await setDoc(doc(db, 'moduleConfigurations/c1'), { companyId: 'c1', enabled: ['sales'], version: 1 });
    await setDoc(doc(db, 'licenses/L1'), { companyId: 'c1', status: 'active' });
    await setDoc(doc(db, 'supportTickets/t1'), { companyId: 'c1', status: 'open', createdAt: 1 });
    await setDoc(doc(db, 'supportTickets/t2'), { companyId: 'c2', status: 'open', createdAt: 1 });
    await setDoc(doc(db, 'payments/p1'), { companyId: 'c1', amount: 100, createdAt: 1 });
  });
});

describe('unauthenticated', () => {
  it('can read nothing and write nothing', async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'companies/c1')));
    await assertFails(getDoc(doc(db, 'themes/c1')));
    await assertFails(setDoc(doc(db, 'companies/x'), { companyId: 'x', name: 'Hack', archived: false }));
  });
  it('a signed-in user with no role is treated as nobody', async () => {
    const db = env.authenticatedContext('rando').firestore();
    await assertFails(getDoc(doc(db, 'companies/c1')));
  });
});

describe('companies', () => {
  const body = (id: string) => ({ companyId: id, name: 'New Co', archived: false, createdAt: Date.now() });
  it('admin and superAdmin can create; support and billing cannot', async () => {
    await assertSucceeds(setDoc(doc(as('admin'), 'companies/n1'), body('n1')));
    await assertSucceeds(setDoc(doc(as('superAdmin'), 'companies/n2'), body('n2')));
    await assertFails(setDoc(doc(as('support'), 'companies/n3'), body('n3')));
    await assertFails(setDoc(doc(as('billing'), 'companies/n4'), body('n4')));
  });
  it('document id must equal companyId, and a company cannot be created already archived', async () => {
    await assertFails(setDoc(doc(as('admin'), 'companies/n5'), body('other')));
    await assertFails(setDoc(doc(as('admin'), 'companies/n6'), { ...body('n6'), archived: true }));
  });
  it('companyId is immutable; delete is never allowed (archive instead)', async () => {
    await assertFails(updateDoc(doc(as('admin'), 'companies/c1'), { companyId: 'c9' }));
    await assertSucceeds(updateDoc(doc(as('admin'), 'companies/c1'), { archived: true }));
    await assertFails(deleteDoc(doc(as('superAdmin'), 'companies/c1')));
  });
  it('all staff can read; a device reads only its own company', async () => {
    for (const r of ['superAdmin', 'admin', 'support', 'billing']) await assertSucceeds(getDoc(doc(as(r), 'companies/c1')));
    await assertSucceeds(getDoc(doc(device('c1'), 'companies/c1')));
    await assertFails(getDoc(doc(device('c1'), 'companies/c2')));
  });
});

describe('themes (multi-company isolation)', () => {
  it('only superAdmin can write a theme, and only with version + 1', async () => {
    await assertSucceeds(setDoc(doc(as('superAdmin', 'sa1'), 'themes/c1'), theme('c1', 4)));
    await assertFails(setDoc(doc(as('admin', 'a1'), 'themes/c1'), theme('c1', 4, 'a1')));
    await assertFails(setDoc(doc(as('superAdmin', 'sa1'), 'themes/c1'), theme('c1', 3)));      // same version
    await assertFails(setDoc(doc(as('superAdmin', 'sa1'), 'themes/c1'), theme('c1', 9)));      // skipping versions
  });
  it('rejects malformed colours, unknown layouts and spoofed updatedBy', async () => {
    const db = as('superAdmin', 'sa1');
    await assertFails(setDoc(doc(db, 'themes/c1'), theme('c1', 4, 'sa1', { primary: 'red' })));
    await assertFails(setDoc(doc(db, 'themes/c1'), theme('c1', 4, 'sa1', { dashboardLayout: 'weird' })));
    await assertFails(setDoc(doc(db, 'themes/c1'), theme('c1', 4, 'someone-else')));
  });
  it('rejects an oversized embedded logo (> ~300 KB)', async () => {
    await assertFails(setDoc(doc(as('superAdmin', 'sa1'), 'themes/c1'), theme('c1', 4, 'sa1', { logoUrl: 'data:image/png;base64,' + 'A'.repeat(310000) })));
    await assertSucceeds(setDoc(doc(as('superAdmin', 'sa1'), 'themes/c1'), theme('c1', 4, 'sa1', { logoUrl: 'data:image/png;base64,AAAA' })));
  });
  it('a theme document cannot be written under another company id', async () => {
    await assertFails(setDoc(doc(as('superAdmin', 'sa1'), 'themes/c1'), theme('c2', 4)));
  });
  it('a device listens to its own theme only, and can never write it', async () => {
    await assertSucceeds(getDoc(doc(device('c1'), 'themes/c1')));
    await assertFails(getDoc(doc(device('c1'), 'themes/c2')));
    await assertFails(setDoc(doc(device('c1'), 'themes/c1'), theme('c1', 4, 'd-dev-c1')));
  });
  it('first save of a new company theme must start at version 1', async () => {
    await assertSucceeds(setDoc(doc(as('superAdmin', 'sa1'), 'themes/new'), theme('new', 1)));
    await assertFails(setDoc(doc(as('superAdmin', 'sa1'), 'themes/new2'), theme('new2', 5)));
  });
});

describe('licences & devices are server-written', () => {
  it('nobody can write a licence from the client, not even a superAdmin', async () => {
    await assertFails(setDoc(doc(as('superAdmin'), 'licenses/L2'), { companyId: 'c1', status: 'active' }));
    await assertFails(updateDoc(doc(as('superAdmin'), 'licenses/L1'), { status: 'revoked' }));
    await assertFails(setDoc(doc(device('c1'), 'devices/dev-c1'), { companyId: 'c1', status: 'active' }));
  });
  it('staff can read licences; devices cannot', async () => {
    await assertSucceeds(getDoc(doc(as('support'), 'licenses/L1')));
    await assertFails(getDoc(doc(device('c1'), 'licenses/L1')));
  });
});

describe('modules', () => {
  it('admin edits modules with version bump; devices only read their own', async () => {
    await assertSucceeds(setDoc(doc(as('admin'), 'moduleConfigurations/c1'), { companyId: 'c1', enabled: ['sales', 'reports'], version: 2 }));
    await assertFails(setDoc(doc(as('admin'), 'moduleConfigurations/c1'), { companyId: 'c1', enabled: [], version: 2 }));   // not bumped (now 2 -> 2)
    await assertFails(setDoc(doc(as('support'), 'moduleConfigurations/c1'), { companyId: 'c1', enabled: [], version: 3 }));
    await assertSucceeds(getDoc(doc(device('c1'), 'moduleConfigurations/c1')));
    await assertFails(getDoc(doc(device('c2'), 'moduleConfigurations/c1')));
  });
});

describe('billing & payments', () => {
  it('billing manager records payments; support cannot even read; payments are not deletable', async () => {
    await assertSucceeds(addDoc(collection(as('billing'), 'payments'), { companyId: 'c1', amount: 5000, createdAt: Date.now() }));
    await assertFails(addDoc(collection(as('billing'), 'payments'), { companyId: 'c1', amount: -1, createdAt: Date.now() }));
    await assertFails(getDoc(doc(as('support'), 'payments/p1')));
    await assertFails(deleteDoc(doc(as('billing'), 'payments/p1')));
    await assertFails(updateDoc(doc(as('billing'), 'payments/p1'), { amount: 1 }));
  });
});

describe('support tickets', () => {
  it('a device can open and read only its own company tickets', async () => {
    await assertSucceeds(getDoc(doc(device('c1'), 'supportTickets/t1')));
    await assertFails(getDoc(doc(device('c1'), 'supportTickets/t2')));
    await assertSucceeds(addDoc(collection(device('c1'), 'supportTickets'), { companyId: 'c1', status: 'open', createdAt: 1 }));
    await assertFails(addDoc(collection(device('c1'), 'supportTickets'), { companyId: 'c2', status: 'open', createdAt: 1 }));
  });
  it('messages are append-only and role-labelled', async () => {
    await assertSucceeds(addDoc(collection(as('support'), 'supportTickets/t1/messages'), { from: 'staff', text: 'Hi' }));
    await assertFails(addDoc(collection(as('support'), 'supportTickets/t1/messages'), { from: 'customer', text: 'spoof' }));
    await assertSucceeds(addDoc(collection(device('c1'), 'supportTickets/t1/messages'), { from: 'customer', text: 'Help' }));
    await assertFails(addDoc(collection(device('c1'), 'supportTickets/t2/messages'), { from: 'customer', text: 'Other co' }));
  });
});

const anon = () => env.unauthenticatedContext().firestore();
const TID = 'a'.repeat(32), DID = 'b'.repeat(32);
describe('Windows app on the Spark plan (no login)', () => {
  const ticket = (over: Record<string, unknown> = {}) => ({ source: 'app', status: 'open', subject: 'Printer help', company: 'Noor LED', companyId: 'app', deviceId: DID, createdAt: serverTimestamp(), ...over });
  it('can open a ticket and chat, but only with valid, size-limited data', async () => {
    await assertSucceeds(setDoc(doc(anon(), `supportTickets/${TID}`), ticket()));
    await assertFails(setDoc(doc(anon(), 'supportTickets/short'), ticket()));                          // id must be 32 hex
    await assertFails(setDoc(doc(anon(), `supportTickets/${'c'.repeat(32)}`), ticket({ status: 'solved' })));
    await assertFails(setDoc(doc(anon(), `supportTickets/${'d'.repeat(32)}`), ticket({ subject: 'x'.repeat(200) })));
    await assertFails(setDoc(doc(anon(), `supportTickets/${'e'.repeat(32)}`), ticket({ extra: 1 })));
    await assertFails(setDoc(doc(anon(), `supportTickets/${'f'.repeat(32)}`), ticket({ companyId: 'c1' })));   // cannot pose as a real company
    await assertSucceeds(addDoc(collection(anon(), `supportTickets/${TID}/messages`), { from: 'customer', text: 'Hello', createdAt: serverTimestamp() }));
    await assertFails(addDoc(collection(anon(), `supportTickets/${TID}/messages`), { from: 'staff', text: 'spoof', createdAt: serverTimestamp() }));
    await assertFails(addDoc(collection(anon(), `supportTickets/${TID}/messages`), { from: 'customer', text: 'x'.repeat(2001), createdAt: serverTimestamp() }));
    await assertFails(addDoc(collection(anon(), 'supportTickets/t1/messages'), { from: 'customer', text: 'into a real company ticket', createdAt: serverTimestamp() }));
  });
  it('reads its own chat by id, never lists tickets, cannot edit or delete', async () => {
    await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), `supportTickets/${TID}`), { source: 'app', status: 'open', subject: 's', company: 'n', companyId: 'app', deviceId: DID, createdAt: 1 }); });
    await assertSucceeds(getDoc(doc(anon(), `supportTickets/${TID}`)));
    await assertFails(getDoc(doc(anon(), 'supportTickets/t1')));
    await assertFails(getDocs(collection(anon(), 'supportTickets')));
    await assertFails(updateDoc(doc(anon(), `supportTickets/${TID}`), { status: 'closed' }));
    await assertFails(deleteDoc(doc(anon(), `supportTickets/${TID}`)));
  });
  it('staff can clear a chat and delete a ticket; support staff cannot delete', async () => {
    await env.withSecurityRulesDisabled(async (c) => { const d = c.firestore(); await setDoc(doc(d, `supportTickets/${TID}`), { source: 'app', status: 'open', subject: 's', company: 'n', companyId: 'app', deviceId: DID, createdAt: 1 }); await setDoc(doc(d, `supportTickets/${TID}/messages/m1`), { from: 'customer', text: 'hi' }); });
    await assertFails(deleteDoc(doc(as('support'), `supportTickets/${TID}/messages/m1`)));
    await assertSucceeds(deleteDoc(doc(as('admin'), `supportTickets/${TID}/messages/m1`)));
    await assertSucceeds(deleteDoc(doc(as('admin'), `supportTickets/${TID}`)));
  });
  it('device heartbeat: writes valid location only, panel staff read it', async () => {
    const hb = (over: Record<string, unknown> = {}) => ({ deviceId: DID, computerName: 'PC1', windowsVersion: 'Windows 11', appVersion: '1.0.0', company: 'Noor LED', lat: 31.5, lng: 74.3, accuracy: 20, source: 'gps', city: 'Lahore', country: 'Pakistan', lastSeen: serverTimestamp(), ...over });
    await assertSucceeds(setDoc(doc(anon(), `appDevices/${DID}`), hb()));
    await assertSucceeds(setDoc(doc(anon(), `appDevices/${DID}`), hb({ lat: 24.8 })));                // re-report (update)
    await assertFails(setDoc(doc(anon(), `appDevices/${DID}`), hb({ lat: 999 })));
    await assertFails(setDoc(doc(anon(), `appDevices/${DID}`), hb({ lastSeen: 1 })));
    await assertFails(setDoc(doc(anon(), `appDevices/${DID}`), hb({ isAdmin: true })));
    await assertFails(setDoc(doc(anon(), 'appDevices/not-hex'), hb({ deviceId: 'not-hex' })));
    await assertFails(getDoc(doc(anon(), `appDevices/${DID}`)));
    await assertSucceeds(getDoc(doc(as('support'), `appDevices/${DID}`)));
    await assertFails(deleteDoc(doc(as('support'), `appDevices/${DID}`)));
    await assertSucceeds(deleteDoc(doc(as('admin'), `appDevices/${DID}`)));
  });
});

describe('activity log', () => {
  it('staff can only append entries as themselves with a server timestamp; nobody edits or deletes', async () => {
    const db = as('admin', 'a1');
    const ref = await assertSucceeds(addDoc(collection(db, 'activityLogs'), { adminId: 'a1', action: 'company.created', createdAt: serverTimestamp() }));
    await assertFails(addDoc(collection(db, 'activityLogs'), { adminId: 'someone-else', action: 'x', createdAt: serverTimestamp() }));
    await assertFails(addDoc(collection(db, 'activityLogs'), { adminId: 'a1', action: 'x', createdAt: 123 }));   // forged time
    await assertFails(updateDoc(ref, { action: 'edited' }));
    await assertFails(deleteDoc(ref));                       // an ordinary admin cannot erase history
    await assertSucceeds(deleteDoc(doc(as('superAdmin'), ref.path)));   // only the Super Admin can clear it
  });
  it('only admins read the log', async () => {
    await assertSucceeds(getDoc(doc(as('admin'), 'activityLogs/none')));
    await assertFails(getDoc(doc(as('support'), 'activityLogs/none')));
  });
});

describe('settings, products and staff directory', () => {
  it('only superAdmin writes systemSettings and softwareProducts', async () => {
    await assertSucceeds(setDoc(doc(as('superAdmin'), 'systemSettings/global'), { maintenance: false }));
    await assertFails(setDoc(doc(as('admin'), 'systemSettings/global'), { maintenance: true }));
    await assertSucceeds(setDoc(doc(as('superAdmin'), 'softwareProducts/erp'), { name: 'DT Enterprise ERP' }));
    await assertFails(setDoc(doc(as('admin'), 'softwareProducts/erp2'), { name: 'x' }));
  });
  it('staff cannot make themselves admins (roles are claims set by functions)', async () => {
    await assertFails(setDoc(doc(as('admin', 'a1'), 'admins/a1'), { role: 'superAdmin' }));
    await assertSucceeds(getDoc(doc(as('admin', 'a1'), 'admins/a1')));
    await assertFails(getDoc(doc(as('admin', 'a1'), 'admins/other')));
  });
  it('a default-deny catches unknown collections', async () => {
    await assertFails(getDoc(doc(as('superAdmin'), 'secrets/anything')));
  });
});
