import crypto from 'node:crypto';
import fs from 'node:fs';

/**
 * Spark-plan cloud link: the app talks to Firestore over its public REST API without any login. Firestore rules (firebase/firestore.rules)
 * restrict this to two things only: a support chat identified by a random 32-hex ticket id, and a device heartbeat with location.
 * Nothing from the ERP's business data is ever sent.
 */
export interface CloudCfg { projectId: string }
export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;
export interface CloudState { deviceId: string; ticketId?: string; consent?: boolean; clearedAt?: number }
export interface ChatMsg { id: string; from: 'customer' | 'staff'; text: string; at: number }

const hex = () => crypto.randomBytes(16).toString('hex');
const API = (p: string) => `https://firestore.googleapis.com/v1/projects/${p}/databases/(default)/documents`;

export function loadState(file: string): CloudState {
  try { const s = JSON.parse(fs.readFileSync(file, 'utf8')) as CloudState; if (/^[0-9a-f]{32}$/.test(s.deviceId)) return s; } catch { /* first run */ }
  const s: CloudState = { deviceId: hex() }; saveState(file, s); return s;
}
export const saveState = (file: string, s: CloudState) => fs.writeFileSync(file, JSON.stringify(s));

const val = (v: unknown): Record<string, unknown> => typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : { stringValue: String(v) };
/** One atomic write; fields named in `serverTime` are stamped by the server (the rules require request.time). */
async function commit(f: Fetch, cfg: CloudCfg, path: string, data: Record<string, unknown>, serverTime: string[]): Promise<void> {
  const name = `projects/${cfg.projectId}/databases/(default)/documents/${path}`;
  const fields: Record<string, unknown> = {}; for (const [k, v] of Object.entries(data)) if (v !== undefined && v !== null && v !== '') fields[k] = val(v);
  const r = await f(`${API(cfg.projectId)}:commit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({ writes: [{ update: { name, fields }, updateTransforms: serverTime.map((fieldPath) => ({ fieldPath, setToServerValue: 'REQUEST_TIME' })) }] }) });
  if (!r.ok) throw new Error(r.status === 403 ? 'The server refused this request.' : `Cannot reach Digital Target (${r.status}).`);
}

export interface Place { lat?: number; lng?: number; accuracy?: number; source: 'gps' | 'ip' | 'none'; city?: string; country?: string }
/** City-level fallback when the computer gives no GPS fix (Windows location off / denied). */
export async function ipPlace(f: Fetch): Promise<Place> {
  try { const r = await f('https://ipwho.is/', { signal: AbortSignal.timeout(8_000) }); const j = await r.json(); if (j?.success && typeof j.latitude === 'number') return { lat: j.latitude, lng: j.longitude, accuracy: 25_000, source: 'ip', city: String(j.city ?? '').slice(0, 80), country: String(j.country ?? '').slice(0, 80) }; } catch { /* offline */ }
  return { source: 'none' };
}

export interface Dev { computerName: string; windowsVersion: string; appVersion: string; company: string }
export async function reportDevice(f: Fetch, cfg: CloudCfg, st: CloudState, dev: Dev, place: Place): Promise<void> {
  await commit(f, cfg, `appDevices/${st.deviceId}`, { deviceId: st.deviceId, computerName: dev.computerName.slice(0, 80), windowsVersion: dev.windowsVersion.slice(0, 80), appVersion: dev.appVersion.slice(0, 20), company: dev.company.slice(0, 120),
    lat: place.lat, lng: place.lng, accuracy: place.accuracy, source: place.source, city: place.city, country: place.country }, ['lastSeen']);
}

/** Sends a customer message, opening a ticket on the first one. Returns the ticket id. */
export async function sendMessage(f: Fetch, cfg: CloudCfg, st: CloudState, dev: Dev, text: string, save: (s: CloudState) => void): Promise<string> {
  const t = text.trim().slice(0, 2000); if (!t) throw new Error('Type a message first.');
  if (!st.ticketId) {
    const id = hex();
    await commit(f, cfg, `supportTickets/${id}`, { source: 'app', status: 'open', subject: t.slice(0, 80), company: dev.company.slice(0, 120) || 'Unnamed company', companyId: 'app', deviceId: st.deviceId }, ['createdAt']);
    st.ticketId = id; save(st);
  }
  await commit(f, cfg, `supportTickets/${st.ticketId}/messages/${hex()}`, { from: 'customer', text: t }, ['createdAt']);
  return st.ticketId;
}

/** Reads the chat. A missing / deleted ticket (staff pressed "Delete chat") starts a fresh conversation next time. */
export async function readThread(f: Fetch, cfg: CloudCfg, st: CloudState, save: (s: CloudState) => void): Promise<ChatMsg[]> {
  if (!st.ticketId) return [];
  const r = await f(`${API(cfg.projectId)}/supportTickets/${st.ticketId}/messages?orderBy=createdAt&pageSize=300`, { signal: AbortSignal.timeout(15_000) });
  if (r.status === 403 || r.status === 404) { st.ticketId = undefined; save(st); return []; }
  if (!r.ok) throw new Error('Cannot reach Digital Target right now.');
  const j = await r.json();
  const out: ChatMsg[] = (j.documents ?? []).map((d: any) => ({ id: String(d.name).split('/').pop()!, from: d.fields?.from?.stringValue === 'staff' ? 'staff' : 'customer', text: String(d.fields?.text?.stringValue ?? ''), at: Date.parse(d.fields?.createdAt?.timestampValue ?? d.createTime ?? '') || 0 }));
  return out.filter((m) => m.at > (st.clearedAt ?? 0));
}
