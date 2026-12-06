// Staff-only actions for the Super Admin panel. The caller's Supabase login token is checked here and the role is read from public.admins.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Buffer } from 'node:buffer';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const db = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey' };
const DAY = 86_400_000, PLAN_DAYS: Record<string, number | null> = { trial: 14, monthly: 30, annual: 365, lifetime: null };
const PLANS = ['trial', 'monthly', 'annual', 'lifetime'], ROLES = ['superAdmin', 'admin', 'support', 'billing'];
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const normalizeKey = (k: string) => k.trim().toUpperCase().replace(/\s+/g, '');
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const grp = () => Array.from(randomBytes(4), (b) => ALPHA[b % ALPHA.length]).join('');
const newLicenseKey = () => `LED-${grp()}-${grp()}-${grp()}-${grp()}`;

/** Licence keys are kept encrypted (AES-256-GCM, key derived from the server-only signing secret) so staff can view them again later. */
const vaultKey = () => { const pem = (Deno.env.get('LICENSE_SIGNING_KEY') ?? '').replace(/\\n/g, '\n').trim(); return pem ? createHash('sha256').update('dt-key-vault:' + pem).digest() : null; };
const seal = (t: string) => { const k = vaultKey(); if (!k) return null; const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', k, iv), e = Buffer.concat([c.update(t, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), e]).toString('base64'); };
const unseal = (s: string) => { const k = vaultKey(); if (!k) throw new FnError(409, 'The licence signing key is not set on the server.'); const b = Buffer.from(s, 'base64'), d = createDecipheriv('aes-256-gcm', k, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); };
class FnError extends Error { constructor(public status: number, m: string) { super(m); } }
const bad = (m: string) => new FnError(400, m), notFound = (m: string) => new FnError(404, m), pre = (m: string) => new FnError(409, m);
interface Actor { uid: string; email: string; role: string }
const need = (a: Actor, roles: string[]) => { if (!roles.includes(a.role)) throw new FnError(403, 'Your role does not allow this action.'); return a; };
const s = (v: unknown, min: number, max: number, n: string) => { if (typeof v !== 'string' || v.trim().length < min || v.length > max) throw bad(`Invalid ${n}`); return v.trim(); };
const uuid = (v: unknown, n: string) => { if (typeof v !== 'string' || !/^[0-9a-f-]{36}$/i.test(v)) throw bad(`Invalid ${n}`); return v; };
const int = (v: unknown, min: number, max: number, n: string) => { if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw bad(`Invalid ${n}`); return v; };
const num = (v: unknown, min: number, n: string) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < min) throw bad(`Invalid ${n}`); return v; };

async function log(a: Actor | null, action: string, entity: string, entityId: string, companyId: string | null, details: Record<string, unknown> = {}) {
  await db.from('activity_logs').insert({ admin_id: a?.uid ?? 'system', admin_email: a?.email ?? null, role: a?.role ?? 'system', action, entity, entity_id: entityId, company_id: companyId, details, created_at: Date.now() });
}
async function lic(id: unknown) { const { data } = await db.from('licenses').select('*').eq('id', uuid(id, 'licenceId')).maybeSingle(); if (!data) throw notFound('Licence not found'); return data; }

const A: Record<string, (a: Actor, r: Record<string, any>) => Promise<unknown>> = {
  async generateLicense(a, r) {
    need(a, ['superAdmin', 'admin']); const companyId = uuid(r.companyId, 'companyId'), productId = s(r.productId, 1, 60, 'productId');
    if (!PLANS.includes(r.plan)) throw bad('Invalid plan'); const maxDevices = r.maxDevices == null ? 1 : int(r.maxDevices, 1, 500, 'maxDevices');
    const days = r.plan === 'lifetime' ? null : r.days != null ? int(r.days, 1, 3650, 'days') : PLAN_DAYS[r.plan];
    if (!(await db.from('companies').select('id').eq('id', companyId).maybeSingle()).data) throw notFound('Company not found');
    const key = newLicenseKey(), now = Date.now();
    const { data, error } = await db.from('licenses').insert({ company_id: companyId, product_id: productId, plan: r.plan, status: 'active', max_devices: maxDevices, key_hash: sha256(normalizeKey(key)), key_hint: key.slice(-4), key_enc: seal(key), expires_at: days == null ? null : now + days * DAY, notes: String(r.notes ?? '').slice(0, 300), created_at: now, updated_at: now, created_by: a.uid }).select('id').single();
    if (error) throw error; await log(a, 'license.generate', 'licenses', data.id, companyId, { plan: r.plan, maxDevices });
    return { licenseId: data.id, licenseKey: key };
  },
  async renewLicense(a, r) {
    need(a, ['superAdmin', 'admin', 'billing']); const l = await lic(r.licenseId); if (l.status === 'revoked') throw pre('A revoked licence cannot be renewed. Generate a new one.');
    const plan = r.plan ?? l.plan; if (!PLANS.includes(plan)) throw bad('Invalid plan'); const now = Date.now();
    const days = plan === 'lifetime' ? null : r.days != null ? int(r.days, 1, 3650, 'days') : PLAN_DAYS[plan];
    const from = l.expires_at && l.expires_at > now ? l.expires_at : now, expiresAt = days == null ? null : from + days * DAY;
    await db.from('licenses').update({ plan, expires_at: expiresAt, status: l.status === 'expired' ? 'active' : l.status, updated_at: now }).eq('id', l.id);
    await log(a, 'license.renew', 'licenses', l.id, l.company_id, { plan, expiresAt }); return { expiresAt };
  },
  async revealLicenseKey(a, r) {
    need(a, ['superAdmin', 'admin']); const l = await lic(r.licenseId);
    if (!l.key_enc) throw pre('This licence was created before key viewing existed, so its key cannot be shown. Generate a new licence for this company.');
    let key: string; try { key = unseal(l.key_enc); } catch (e) { if (e instanceof FnError) throw e; throw pre('The key cannot be decrypted (the signing key on the server was changed).'); }
    if (!r.silent) await log(a, 'license.reveal', 'licenses', l.id, l.company_id, {}); return { licenseKey: key };
  },
  /** For licences made before key viewing existed: staff type the key they already have; it is checked against the stored hash, then kept encrypted. */
  async attachLicenseKey(a, r) {
    need(a, ['superAdmin', 'admin']); const l = await lic(r.licenseId), key = s(r.licenseKey, 10, 100, 'licenceKey');
    if (sha256(normalizeKey(key)) !== l.key_hash) throw bad('This is not the key of this licence. Check the key and try again.');
    const enc = seal(normalizeKey(key)); if (!enc) throw pre('The licence signing key is not set on the server.');
    await db.from('licenses').update({ key_enc: enc, updated_at: Date.now() }).eq('id', l.id); await log(a, 'license.attachKey', 'licenses', l.id, l.company_id, {}); return { ok: true };
  },
  /** For old licences whose key was never stored: a one-way hash cannot be turned back into the key, so issue a NEW key for the same licence (same company, plan, expiry, computers). The old key stops working for new activations. */
  async regenerateLicenseKey(a, r) {
    need(a, ['superAdmin', 'admin']); const l = await lic(r.licenseId); if (l.status === 'revoked') throw pre('A revoked licence cannot get a new key. Generate a new licence.');
    const key = newLicenseKey(); const enc = seal(key); if (!enc) throw pre('The licence signing key is not set on the server.');
    await db.from('licenses').update({ key_hash: sha256(normalizeKey(key)), key_hint: key.slice(-4), key_enc: enc, updated_at: Date.now() }).eq('id', l.id);
    await log(a, 'license.newKey', 'licenses', l.id, l.company_id, {}); return { licenseKey: key };
  },
  async suspendLicense(a, r) { return setStatus(a, r, 'suspended'); },
  async revokeLicense(a, r) { return setStatus(a, r, 'revoked'); },
  async reactivateLicense(a, r) { return setStatus(a, r, 'active'); },
  async setDeviceStatus(a, r) {
    need(a, ['superAdmin', 'admin']); const id = s(r.deviceId, 8, 100, 'deviceId'); if (!['active', 'blocked', 'removed'].includes(r.status)) throw bad('Invalid status');
    const { data: d } = await db.from('devices').select('company_id').eq('id', id).maybeSingle(); if (!d) throw notFound('Device not found');
    await db.from('devices').update({ status: r.status }).eq('id', id); await log(a, `device.${r.status}`, 'devices', id, d.company_id, { reason: r.reason ?? null }); return { status: r.status };
  },
  /** Approves a password reset for one computer: it arrives in that computer's next licence check, and the software then offers "Forgot password?" on its sign-in screen. */
  async resetDevicePassword(a, r) {
    need(a, ['superAdmin', 'admin']); const id = s(r.deviceId, 8, 100, 'deviceId');
    const { data: d } = await db.from('devices').select('company_id').eq('id', id).maybeSingle(); if (!d) throw notFound('Device not found');
    const now = Date.now(); await db.from('devices').update({ reset_at: now }).eq('id', id); await log(a, 'device.passwordReset', 'devices', id, d.company_id, {}); return { resetAt: now };
  },
  /** Permanent deletes (Super Admin / Admin). Licence -> its computers go too; device -> its row, location and chats; company -> everything of that company. */
  async deleteLicense(a, r) {
    need(a, ['superAdmin', 'admin']); const l = await lic(r.licenseId);
    const { error } = await db.from('licenses').delete().eq('id', l.id); if (error) throw error;
    await log(a, 'license.delete', 'licenses', l.id, l.company_id, { plan: l.plan, hint: l.key_hint }); return { deleted: true };
  },
  async deleteDevice(a, r) {
    need(a, ['superAdmin', 'admin']); const id = s(r.deviceId, 8, 100, 'deviceId');
    const { data: d } = await db.from('devices').select('company_id,computer_name').eq('id', id).maybeSingle(); if (!d) throw notFound('Device not found');
    await db.from('support_tickets').delete().eq('device_id', id); await db.from('app_devices').delete().eq('device_id', id);
    const { error } = await db.from('devices').delete().eq('id', id); if (error) throw error;
    await log(a, 'device.delete', 'devices', id, d.company_id, { computer: d.computer_name ?? null }); return { deleted: true };
  },
  async deleteCompany(a, r) {
    need(a, ['superAdmin', 'admin']); const id = uuid(r.companyId, 'companyId');
    const { data: c } = await db.from('companies').select('id,name').eq('id', id).maybeSingle(); if (!c) throw notFound('Company not found');
    const { data: ds } = await db.from('devices').select('id').eq('company_id', id); const ids = (ds ?? []).map((x: any) => x.id);
    if (ids.length) { await db.from('support_tickets').delete().in('device_id', ids); await db.from('app_devices').delete().in('device_id', ids); }
    await db.from('payments').delete().eq('company_id', id);
    const { error } = await db.from('companies').delete().eq('id', id); if (error) throw error;
    await log(a, 'company.delete', 'companies', id, null, { name: c.name }); return { deleted: true };
  },
  async setMaxDevices(a, r) {
    need(a, ['superAdmin', 'admin']); const l = await lic(r.licenseId), m = int(r.maxDevices, 1, 500, 'maxDevices');
    await db.from('licenses').update({ max_devices: m, updated_at: Date.now() }).eq('id', l.id); await log(a, 'license.maxDevices', 'licenses', l.id, l.company_id, { maxDevices: m }); return { maxDevices: m };
  },
  async setAdminRole(a, r) {
    need(a, ['superAdmin']); const email = s(r.email, 3, 200, 'email').toLowerCase(), role = r.role;
    if (![...ROLES, 'none'].includes(role)) throw bad('Invalid role');
    let user: { id: string; email?: string } | undefined;
    for (let page = 1; page < 20 && !user; page++) { const { data } = await db.auth.admin.listUsers({ page, perPage: 200 }); user = data.users.find((u) => u.email?.toLowerCase() === email); if (data.users.length < 200) break; }
    if (!user) throw notFound('No user with this email. Create the account first (Supabase → Authentication → Users → Add user).');
    if (user.id === a.uid && role !== 'superAdmin') { const { count } = await db.from('admins').select('uid', { count: 'exact', head: true }).eq('role', 'superAdmin').neq('uid', a.uid); if (!count) throw pre('You are the only Super Admin. Promote someone else first.'); }
    if (role === 'none') await db.from('admins').delete().eq('uid', user.id);
    else await db.from('admins').upsert({ uid: user.id, email, role, updated_at: Date.now(), updated_by: a.uid });
    await log(a, 'admin.role', 'admins', user.id, null, { email, role }); return { uid: user.id, role };
  },
  async createInvoice(a, r) {
    need(a, ['superAdmin', 'billing']); const companyId = uuid(r.companyId, 'companyId');
    if (!Array.isArray(r.items) || !r.items.length || r.items.length > 50) throw bad('Add at least one item');
    const items = r.items.map((i: any) => ({ description: s(i.description, 1, 200, 'description'), qty: num(i.qty, 0.0001, 'qty'), rate: num(i.rate, 0, 'rate') }));
    if (!(await db.from('companies').select('id').eq('id', companyId).maybeSingle()).data) throw notFound('Company not found');
    const subtotal = Math.round(items.reduce((t: number, i: any) => t + i.qty * i.rate, 0)), discount = Math.round(r.discount == null ? 0 : num(r.discount, 0, 'discount')), total = subtotal - discount;
    if (total < 0) throw bad('Discount is larger than the invoice');
    const { data: n } = await db.rpc('next_counter', { p_name: 'invoice' }); const invoiceNo = `INV-${String(n).padStart(6, '0')}`, now = Date.now();
    const { data, error } = await db.from('billing').insert({ invoice_no: invoiceNo, company_id: companyId, license_id: r.licenseId ? uuid(r.licenseId, 'licenseId') : null, items, subtotal, discount, total, paid_amount: 0, status: 'unpaid', issued_at: now, due_date: r.dueDate ? int(r.dueDate, 0, 9e15, 'dueDate') : now + 7 * DAY, notes: String(r.notes ?? '').slice(0, 300), created_by: a.uid }).select('id').single();
    if (error) throw error; await log(a, 'invoice.create', 'billing', data.id, companyId, { invoiceNo, total }); return { invoiceId: data.id, invoiceNo };
  },
  async recordPayment(a, r) {
    need(a, ['superAdmin', 'billing']); const id = uuid(r.invoiceId, 'invoiceId'), amount = int(r.amount, 1, 9e12, 'amount');
    if (!['cash', 'bank', 'jazzcash', 'easypaisa', 'cheque', 'other'].includes(r.method)) throw bad('Invalid method');
    const { data, error } = await db.rpc('record_payment', { p_invoice: id, p_amount: amount, p_method: r.method, p_ref: String(r.reference ?? '').slice(0, 100), p_uid: a.uid, p_now: Date.now() });
    if (error) { const m = /^(NOT_FOUND|PRECONDITION|INVALID):(.*)$/.exec(error.message); if (m) throw new FnError(m[1] === 'NOT_FOUND' ? 404 : m[1] === 'INVALID' ? 400 : 409, m[2]); throw error; }
    await log(a, 'payment.record', 'payments', data.paymentId, data.companyId, { invoiceId: id, amount }); return { paymentId: data.paymentId, status: data.status };
  },
  async voidInvoice(a, r) {
    need(a, ['superAdmin']); const id = uuid(r.invoiceId, 'invoiceId'), reason = s(r.reason, 3, 300, 'reason');
    const { data: i } = await db.from('billing').select('*').eq('id', id).maybeSingle(); if (!i) throw notFound('Invoice not found');
    if (i.paid_amount > 0) throw pre('An invoice with payments cannot be voided');
    await db.from('billing').update({ status: 'void', void_reason: reason }).eq('id', id); await log(a, 'invoice.void', 'billing', id, i.company_id, { reason }); return { status: 'void' };
  },
  /** One-click backup of every table (JSON) for the Super Admin: the free plan has no automatic backups. */
  async exportData(a) {
    need(a, ['superAdmin']); const out: Record<string, unknown> = { exportedAt: new Date().toISOString() };
    for (const t of ['admins', 'companies', 'licenses', 'devices', 'themes', 'module_configs', 'billing', 'payments', 'support_tickets', 'support_messages', 'activity_logs', 'system_settings', 'app_devices']) out[t] = (await db.from(t).select('*').limit(50000)).data ?? [];
    await log(a, 'data.export', 'system', 'all', null); return out;
  },
};
async function setStatus(a: Actor, r: Record<string, any>, to: 'suspended' | 'revoked' | 'active') {
  need(a, ['superAdmin', 'admin']); const reason = typeof r.reason === 'string' ? r.reason.trim().slice(0, 300) : '';
  if (to !== 'active' && !reason) throw bad('A reason is required');
  const l = await lic(r.licenseId); if (l.status === 'revoked') throw pre('A revoked licence is permanent. Generate a new one.');
  if (to === 'active' && l.status !== 'suspended') throw pre('Only suspended licences can be reactivated');
  await db.from('licenses').update({ status: to, status_reason: to === 'active' ? null : reason, updated_at: Date.now() }).eq('id', l.id);
  await log(a, `license.${to === 'active' ? 'reactivate' : to === 'suspended' ? 'suspend' : 'revoke'}`, 'licenses', l.id, l.company_id, { reason: reason || null }); return { status: to };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const json = (o: unknown, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { ...CORS, 'Content-Type': 'application/json' } });
  try {
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: u } = await db.auth.getUser(token); if (!u?.user) throw new FnError(401, 'Please sign in.');
    const { data: adm } = await db.from('admins').select('role,email').eq('uid', u.user.id).maybeSingle(); if (!adm) throw new FnError(403, 'This account has no admin role.');
    const body = await req.json(); const fn = A[String(body?.fn)]; if (!fn || String(body.fn) === 'constructor') throw notFound('Unknown action');
    return json({ result: await fn({ uid: u.user.id, email: adm.email, role: adm.role }, body.data ?? {}) });
  } catch (e) {
    if (e instanceof FnError) return json({ error: { message: e.message } }, e.status);
    console.error(e); return json({ error: { message: 'Server error. Please try again.' } }, 500);
  }
});
