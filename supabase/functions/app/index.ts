// Public endpoint used by the Windows app: licence check, support chat and device heartbeat.
// Deployed with verify_jwt=false. It never reveals whether a licence key exists, and the tables stay closed to the public (RLS).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createHash, createPrivateKey, createPublicKey, sign as edSign } from 'node:crypto';
import { Buffer } from 'node:buffer';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey' };
const DAY = 86_400_000, GRACE_DAYS = 14, MAX_FAILS = 10, FAIL_WINDOW = 15 * 60_000;
const MODULES = ['dashboard', 'parties', 'purchases', 'rawMaterials', 'warehouses', 'products', 'bom', 'production', 'finishedStock', 'sales', 'pos', 'whatsapp', 'salesReturn', 'replacement', 'warranty', 'accounts', 'reports', 'settings', 'backup', 'auditLogs'];
const CORE = ['dashboard', 'settings', 'backup'];
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const normalizeKey = (k: string) => k.trim().toUpperCase().replace(/\s+/g, '');
const b64u = (b: Buffer) => b.toString('base64url');
class Bad extends Error {}
const str = (v: unknown, min: number, max: number, name: string) => { if (typeof v !== 'string' || v.length < min || v.length > max) throw new Bad(`Invalid ${name}`); return v; };
const hex32 = (v: unknown, name: string) => { if (typeof v !== 'string' || !/^[0-9a-f]{32}$/.test(v)) throw new Bad(`Invalid ${name}`); return v; };

function sign(payload: object) {
  const pem = (Deno.env.get('LICENSE_SIGNING_KEY') ?? '').replace(/\\n/g, '\n').trim();
  if (!pem) throw new Bad('SERVER SETUP: the licence signing key (LICENSE_SIGNING_KEY) is not set in Supabase yet.');
  const p = b64u(Buffer.from(JSON.stringify(payload)));
  try { return { payload: p, signature: b64u(edSign(null, Buffer.from(p), createPrivateKey(pem))) }; }
  catch (e) { console.error('signing failed', e); throw new Bad('SERVER SETUP: the licence signing key in Supabase is not valid. Run npm run setup:licence again.'); }
}

async function verifyLicense(r: Record<string, unknown>, ip = 'unknown') {
  const now = Date.now();
  const reply = (code: string, message: string, extra: Record<string, unknown> = {}) => ({ code, message, serverTime: now, ...extra });
  const licenseKey = str(r.licenseKey, 10, 100, 'licenceKey'), deviceId = str(r.deviceId, 8, 100, 'deviceId'), productId = str(r.productId, 1, 60, 'productId');
  const computerName = String(r.computerName ?? '').slice(0, 120), windowsVersion = String(r.windowsVersion ?? '').slice(0, 80), appVersion = String(r.appVersion ?? '').slice(0, 40);
  const who = sha256(deviceId), whoIp = 'ip:' + sha256(ip); // limit per computer AND per network address, so changing the device id does not bypass it
  const { count: fails } = await db.from('license_attempts').select('id', { count: 'exact', head: true }).in('who', [who, whoIp]).gt('at', now - FAIL_WINDOW);
  if ((fails ?? 0) >= MAX_FAILS) return reply('RATE_LIMITED', 'Too many attempts. Please try again in a few minutes.');
  const { data: l } = await db.from('licenses').select('*').eq('key_hash', sha256(normalizeKey(licenseKey))).maybeSingle();
  if (!l || l.product_id !== productId) {
    await db.from('license_attempts').insert([{ who, at: now }, { who: whoIp, at: now }]);
    await db.from('license_attempts').delete().lt('at', now - DAY);
    return reply('INVALID_KEY', 'This licence key is not valid.');
  }
  await db.from('license_attempts').delete().eq('who', who);
  const companyId: string = l.company_id;
  const { data: ds } = await db.from('devices').select('*').eq('id', deviceId).maybeSingle();
  if (ds && ds.company_id !== companyId) return reply('DEVICE_BOUND', 'This computer is registered to a different company.');
  if (ds && ds.status === 'pending') {
    await db.from('devices').update({ computer_name: computerName, windows_version: windowsVersion, app_version: appVersion, last_seen: now }).eq('id', deviceId);
    return reply('DEVICE_PENDING', 'This computer is waiting for approval from Digital Target. It opens automatically once approved.');
  }
  if (ds && ['blocked', 'removed'].includes(ds.status)) return reply('DEVICE_BLOCKED', 'This computer has been blocked. Contact Digital Target support.');
  const expired = l.expires_at != null && l.expires_at <= now;
  const status = l.status === 'active' && expired ? 'expired' : l.status;
  if (status === 'active' && !ds) {   // a computer this licence has not seen before: the FIRST one is accepted, every further one waits for the owner's approval
    const { count } = await db.from('devices').select('id', { count: 'exact', head: true }).eq('license_id', l.id).in('status', ['active', 'pending']);
    if ((count ?? 0) > 0) {
      await db.from('devices').insert({ computer_name: computerName, windows_version: windowsVersion, app_version: appVersion, license_id: l.id, company_id: companyId, product_id: productId, id: deviceId, status: 'pending', first_seen: now, last_seen: now });
      return reply('DEVICE_PENDING', 'This is a new computer for this licence. It was sent to Digital Target for approval and opens automatically once approved.');
    }
  }
  const base = { computer_name: computerName, windows_version: windowsVersion, app_version: appVersion, license_id: l.id, company_id: companyId, product_id: productId };
  if (!ds) await db.from('devices').insert({ ...base, id: deviceId, status: 'active', first_seen: now, last_seen: now });
  else if (now - (ds.last_seen ?? 0) > 5 * 60_000 || ds.app_version !== appVersion) await db.from('devices').update({ ...base, last_seen: now }).eq('id', deviceId);
  const { data: mc } = await db.from('module_configs').select('enabled').eq('company_id', companyId).eq('product_id', productId).maybeSingle();
  const modules = [...new Set([...CORE, ...((mc?.enabled as string[] | undefined) ?? MODULES).filter((m) => MODULES.includes(m))])];
  const { data: th } = await db.from('themes').select('version,config').eq('company_id', companyId).maybeSingle();
  const payload = { licenseKeyRef: sha256(l.key_hash).slice(0, 16), companyId, productId, deviceId, plan: l.plan, status, expiresAt: l.expires_at ?? null, modules, themeVersion: th?.version ?? 0, issuedAt: now, validUntil: Math.min(now + GRACE_DAYS * DAY, l.expires_at ?? Infinity), ...(status !== 'active' && l.status_reason ? { notice: String(l.status_reason).slice(0, 300) } : {}), ...(ds?.reset_at ? { resetAt: Number(ds.reset_at) } : {}) };
  const signed = sign(payload);
  if (status !== 'active') return reply(status === 'suspended' ? 'SUSPENDED' : status === 'revoked' ? 'REVOKED' : 'EXPIRED', status === 'expired' ? 'This licence has expired. Please renew.' : `This licence is ${status}${l.status_reason ? `: ${l.status_reason}` : ''}. Contact Digital Target support.`, { license: signed });
  return reply('OK', 'Licence verified.', { license: signed, theme: th ? { version: th.version, config: th.config } : null });
}

// ---- support chat (the ticket id is a random 32-hex secret kept on the customer's computer) ----
async function supportSend(r: Record<string, unknown>, ip = 'unknown') {
  const ticketId = hex32(r.ticketId, 'ticket'), deviceId = hex32(r.deviceId, 'device'), text = str(typeof r.text === 'string' ? r.text.trim() : r.text, 1, 2000, 'message'), now = Date.now();
  const company = String(r.company ?? '').slice(0, 120) || 'Unnamed company', computer = String(r.computerName ?? '').slice(0, 80);
  const { data: t } = await db.from('support_tickets').select('id,device_id').eq('id', ticketId).maybeSingle();
  if (t && t.device_id !== deviceId) throw new Bad('Invalid ticket');
  if (!t) {
    const since = now - 60 * 60_000;
    const { count: nt } = await db.from('support_tickets').select('id', { count: 'exact', head: true }).eq('device_id', deviceId).gt('created_at', since);
    if ((nt ?? 0) >= 5) throw new Bad('Too many new conversations. Please wait a while.');
    const { count: ni } = await db.from('license_attempts').select('id', { count: 'exact', head: true }).eq('who', 'tk:' + sha256(ip)).gt('at', since);
    if ((ni ?? 0) >= 20) throw new Bad('Too many new conversations. Please wait a while.');
    await db.from('license_attempts').insert({ who: 'tk:' + sha256(ip), at: now });
  }
  if (!t) await db.from('support_tickets').insert({ id: ticketId, source: 'app', device_id: deviceId, company_name: company, computer_name: computer, subject: text.slice(0, 80), status: 'open', created_at: now, last_message_at: now, unread_staff: true });
  else {
    const { count } = await db.from('support_messages').select('id', { count: 'exact', head: true }).eq('ticket_id', ticketId).eq('sender', 'app').gt('created_at', now - 10 * 60_000);
    if ((count ?? 0) >= 30) throw new Bad('Too many messages. Please wait a few minutes.');
    await db.from('support_tickets').update({ last_message_at: now, unread_staff: true, status: 'open', company_name: company }).eq('id', ticketId);
  }
  await db.from('support_messages').insert({ ticket_id: ticketId, sender: 'app', body: text, created_at: now });
  return { ticketId };
}
async function supportThread(r: Record<string, unknown>) {
  const ticketId = hex32(r.ticketId, 'ticket'), deviceId = hex32(r.deviceId, 'device');
  const { data: t } = await db.from('support_tickets').select('id,device_id').eq('id', ticketId).maybeSingle();
  if (!t || t.device_id !== deviceId) return { missing: true, messages: [] };
  const { data } = await db.from('support_messages').select('id,sender,body,created_at').eq('ticket_id', ticketId).order('created_at').limit(300);
  return { missing: false, messages: (data ?? []).map((m) => ({ id: m.id, from: m.sender === 'staff' ? 'staff' : 'customer', text: m.body, at: Number(m.created_at) })) };
}
async function report(r: Record<string, unknown>) {
  const deviceId = hex32(r.deviceId, 'device'), now = Date.now(), consent = r.consent === true;
  const num = (v: unknown, a: number, b: number) => (typeof v === 'number' && v >= a && v <= b ? v : null);
  const row: Record<string, unknown> = { device_id: deviceId, company_name: String(r.company ?? '').slice(0, 120), computer_name: String(r.computerName ?? '').slice(0, 80), app_version: String(r.appVersion ?? '').slice(0, 20), windows_version: String(r.windowsVersion ?? '').slice(0, 80), consent, last_seen: now };
  if (typeof r.logo === 'string') row.logo = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/.test(r.logo) && r.logo.length <= 12000 ? r.logo : null;
  if (consent) Object.assign(row, { source: r.source === 'gps' ? 'gps' : r.source === 'ip' ? 'ip' : 'none', accuracy: num(r.accuracy, 0, 1e8), lat: num(r.lat, -90, 90), lon: num(r.lng, -180, 180), city: String(r.city ?? '').slice(0, 80) || null, country: String(r.country ?? '').slice(0, 80) || null });
  else Object.assign(row, { source: 'none', accuracy: null, lat: null, lon: null, city: null, country: null });
  const { data: ex } = await db.from('app_devices').select('device_id').eq('device_id', deviceId).maybeSingle();
  if (!ex) row.first_seen = now;
  await db.from('app_devices').upsert(row, { onConflict: 'device_id' });
  return { ok: true };
}

/** The PUBLIC half of the licence key (public by nature). The Windows build fetches it so a build never ships without licence checking. */
async function publicKey() {
  const pem = (Deno.env.get('LICENSE_SIGNING_KEY') ?? '').replace(/\\n/g, '\n').trim();
  if (!pem) throw new Bad('SERVER SETUP: the licence signing key (LICENSE_SIGNING_KEY) is not set in Supabase yet.');
  try { return { publicKey: createPublicKey(createPrivateKey(pem)).export({ type: 'spki', format: 'pem' }).toString() }; } catch { throw new Bad('SERVER SETUP: the licence signing key in Supabase is not valid.'); }
}
const FNS: Record<string, (r: Record<string, unknown>, ip?: string) => Promise<unknown>> = { publicKey, verifyLicense, 'support.send': supportSend, 'support.thread': supportThread, 'device.report': report };
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
  try {
    if (req.method !== 'POST') return json({ error: { message: 'Unknown request' } }, 405);
    const raw = await req.text();
    if (raw.length > 20_000) return json({ error: { message: 'Request too large' } }, 413);
    const body = JSON.parse(raw); const fn = FNS[String(body?.fn)];
    if (!fn) return json({ error: { message: 'Unknown request' } }, 404);
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
    return json({ result: await fn(body.data ?? {}, ip) });
  } catch (e) {
    if (e instanceof Bad) return json({ error: { message: e.message } }, 400);
    console.error(e); return json({ error: { message: 'Server error. Please try again.' } }, 500);
  }
});
