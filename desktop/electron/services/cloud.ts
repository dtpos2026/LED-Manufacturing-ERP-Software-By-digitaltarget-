import { machineKey } from './machine';
import crypto from 'node:crypto';
import fs from 'node:fs';

/**
 * Cloud link to the Digital Target Supabase project. The app calls one public Edge Function (`app`) that offers only: the licence check,
 * a support chat identified by a random 32-hex ticket id, and a device heartbeat with location. The database itself is closed to the
 * public. Nothing from the ERP's business data is ever sent.
 */
export type Post = (fn: string, data: Record<string, unknown>) => Promise<any>;
export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;
export interface CloudState { deviceId: string; ticketId?: string; consent?: boolean; clearedAt?: number; place?: Place }
export interface ChatMsg { id: string; from: 'customer' | 'staff'; text: string; at: number }

const hex = () => crypto.randomBytes(16).toString('hex');

export function loadState(file: string): CloudState {
  try { const s = JSON.parse(fs.readFileSync(file, 'utf8')) as CloudState; if (/^[0-9a-f]{32}$/.test(s.deviceId)) return s; } catch { /* first run */ }
  const s: CloudState = { deviceId: machineKey('cloud') ?? hex() }; saveState(file, s); return s;
}
export const saveState = (file: string, s: CloudState) => fs.writeFileSync(file, JSON.stringify(s));

export interface Place { lat?: number; lng?: number; accuracy?: number; source: 'gps' | 'ip' | 'none'; city?: string; country?: string }
/** City-level fallback when the computer gives no GPS fix (Windows location off / denied). */
export async function ipPlace(f: Fetch): Promise<Place> {
  try { const r = await f('https://ipwho.is/', { signal: AbortSignal.timeout(8_000) }); const j = await r.json(); if (j?.success && typeof j.latitude === 'number') return { lat: j.latitude, lng: j.longitude, accuracy: 25_000, source: 'ip', city: String(j.city ?? '').slice(0, 80), country: String(j.country ?? '').slice(0, 80) }; } catch { /* offline */ }
  return { source: 'none' };
}

const km = (a: Place, b: Place) => { const R = 6371, r = Math.PI / 180, dLat = (b.lat! - a.lat!) * r, dLng = (b.lng! - a.lng!) * r; const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat! * r) * Math.cos(b.lat! * r) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
/** The place of a computer is PINNED the first time an exact (GPS / Windows) fix is known and then stays put: approximate city guesses never replace it, and small drifts between fixes are ignored.
 *  Only a real move (more than 1 km away) pins the new position. Returns the place to report. */
export function decidePlace(st: CloudState, fresh: Place): { place: Place; moved: boolean } {
  const pin = st.place && st.place.source === 'gps' && typeof st.place.lat === 'number' ? st.place : undefined;
  if (fresh.source === 'gps' && typeof fresh.lat === 'number' && typeof fresh.lng === 'number') {
    if (!pin || km(pin, fresh) > 1) { st.place = { ...fresh }; return { place: st.place, moved: !!pin }; }
    return { place: pin, moved: false };
  }
  return { place: pin ?? fresh, moved: false };
}

export interface Dev { computerName: string; windowsVersion: string; appVersion: string; company: string; logo?: string }
export async function reportDevice(post: Post, st: CloudState, dev: Dev, place: Place): Promise<void> {
  await post('device.report', { deviceId: st.deviceId, computerName: dev.computerName.slice(0, 80), windowsVersion: dev.windowsVersion.slice(0, 80), appVersion: dev.appVersion.slice(0, 20), company: dev.company.slice(0, 120), ...(dev.logo ? { logo: dev.logo } : {}),
    consent: !!st.consent, lat: place.lat, lng: place.lng, accuracy: place.accuracy, source: place.source, city: place.city, country: place.country });
}

/** Sends a customer message, opening a ticket on the first one. Returns the ticket id. */
export async function sendMessage(post: Post, st: CloudState, dev: Dev, text: string, save: (s: CloudState) => void): Promise<string> {
  const t = text.trim().slice(0, 2000); if (!t) throw new Error('Type a message first.');
  const id = st.ticketId ?? hex();
  await post('support.send', { ticketId: id, deviceId: st.deviceId, text: t, company: dev.company.slice(0, 120), computerName: dev.computerName.slice(0, 80) });
  if (!st.ticketId) { st.ticketId = id; save(st); }
  return id;
}

/** Reads the chat. A missing / deleted ticket (staff pressed "Delete chat") starts a fresh conversation next time. */
export async function readThread(post: Post, st: CloudState, save: (s: CloudState) => void): Promise<ChatMsg[]> {
  if (!st.ticketId) return [];
  const r = await post('support.thread', { ticketId: st.ticketId, deviceId: st.deviceId });
  if (r?.missing) { st.ticketId = undefined; save(st); return []; }
  const out: ChatMsg[] = (r?.messages ?? []).map((m: any) => ({ id: String(m.id), from: m.from === 'staff' ? 'staff' : 'customer', text: String(m.text ?? ''), at: Number(m.at) || 0 }));
  return out.filter((m) => m.at > (st.clearedAt ?? 0));
}
