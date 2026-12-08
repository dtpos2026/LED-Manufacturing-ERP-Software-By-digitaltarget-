import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../db/database';
import { AppError, Ctx, all, one, run, lastId, audit } from './core';

export interface Session { userId: number; username: string; fullName: string; role: string; permissions: string[]; mustChange?: boolean; hasPin?: boolean }

export const hashPassword = (pw: string): string => { const salt = randomBytes(16); return `scrypt$${salt.toString('hex')}$${scryptSync(pw, salt, 64).toString('hex')}`; };
export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, s, h] = stored.split('$'); if (alg !== 'scrypt' || !s || !h) return false;
  const a = scryptSync(pw, Buffer.from(s, 'hex'), 64), b = Buffer.from(h, 'hex'); return a.length === b.length && timingSafeEqual(a, b);
}
const Pw = z.string().min(8, 'Password must be at least 8 characters').max(128);
const Username = z.string().trim().min(3, 'Username must be at least 3 characters').max(40).regex(/^[A-Za-z0-9._@+-]+$/, 'Username cannot contain spaces. Use letters, numbers and . _ - @ only (for example: admin or admin123)');

export const needsSetup = (db: Db) => one<{ n: number }>(db, 'SELECT COUNT(*) n FROM users')!.n === 0;

/** First run: creates the Owner account. Refuses once any user exists. */
export function setupOwner(db: Db, x: { username: string; fullName: string; password: string }): Session {
  if (!needsSetup(db)) throw new AppError('ALREADY_SETUP', 'Setup has already been completed');
  const u = Username.parse(x.username), pw = Pw.parse(x.password); if (!x.fullName?.trim()) throw new AppError('NAME', 'Full name is required');
  const id = lastId(run(db, 'INSERT INTO users(username,full_name,password_hash,role_id) VALUES (?,?,?,1)', u, x.fullName.trim(), hashPassword(pw)));
  audit(db, { userId: id, username: u }, 'user.setup', 'users', id);
  return sessionFor(db, id);
}
export function sessionFor(db: Db, userId: number): Session {
  const u = one<any>(db, 'SELECT u.id, u.username, u.full_name, r.name role, u.role_id, u.must_change, (u.pin_hash IS NOT NULL) has_pin FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=? AND u.is_active=1', userId);
  if (!u) throw new AppError('NO_USER', 'User not found or disabled');
  return { userId: u.id, username: u.username, fullName: u.full_name, role: u.role, mustChange: !!u.must_change, hasPin: !!u.has_pin, permissions: all<{ key: string }>(db, 'SELECT p.key FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id WHERE rp.role_id=?', u.role_id).map((p) => p.key) };
}

/** Failed-login counters live in the database, so closing and re-opening the software does NOT reset them.
 *  5 wrong tries lock that user for 30 s, then the wait doubles each time (1 min, 2 min ... up to 15 min). */
type Fail = { n: number; until: number };
const getFail = (db: Db, key: string): Fail | undefined => { try { const v = one<{ value: string }>(db, 'SELECT value FROM app_meta WHERE key=?', 'lock:' + key)?.value; return v ? (JSON.parse(v) as Fail) : undefined; } catch { return undefined; } };
const setFail = (db: Db, key: string, f: Fail) => run(db, 'INSERT INTO app_meta(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', 'lock:' + key, JSON.stringify(f));
const clearFail = (db: Db, key: string) => run(db, 'DELETE FROM app_meta WHERE key=?', 'lock:' + key);
const nextFail = (f: Fail | undefined, now: number): Fail => { const n = (f?.n ?? 0) + 1; return { n, until: n >= 5 ? now + Math.min(15 * 60_000, 30_000 * 2 ** (n - 5)) : 0 }; };
const PIN_MAX = 10;   // after 10 wrong PIN tries in a row the PIN is switched off until the user signs in with the password
export function login(db: Db, username: string, password: string, now = Date.now()): Session {
  const key = username.trim().toLowerCase().slice(0, 64), f = getFail(db, key);
  if (f && f.until > now) throw new AppError('LOCKED', `Too many attempts. Try again in ${Math.ceil((f.until - now) / 1000)} seconds.`);
  const u = one<any>(db, 'SELECT * FROM users WHERE username=?', username.trim());
  if (!u || !u.is_active || !verifyPassword(password, u.password_hash)) {
    setFail(db, key, nextFail(f, now));
    audit(db, { userId: null, username: username.trim() }, 'login.failed'); throw new AppError('BAD_LOGIN', 'Incorrect username or password');
  }
  clearFail(db, key); clearFail(db, 'pin:' + key); run(db, "UPDATE users SET last_login_at=datetime('now') WHERE id=?", u.id);
  audit(db, { userId: u.id, username: u.username }, 'login'); return sessionFor(db, u.id);
}

export const listRoles = (db: Db) => all(db, 'SELECT r.*, (SELECT COUNT(*) FROM users WHERE role_id=r.id) users FROM roles r ORDER BY r.id');
export const listPermissions = (db: Db) => all(db, 'SELECT * FROM permissions ORDER BY key');
export const rolePermissions = (db: Db, roleId: number) => all<{ key: string }>(db, 'SELECT p.key FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id WHERE rp.role_id=?', roleId).map((p) => p.key);
export const listUsers = (db: Db) => all(db, 'SELECT u.id, u.username, u.full_name, u.is_active, u.last_login_at, r.name role, u.role_id FROM users u JOIN roles r ON r.id=u.role_id ORDER BY u.username');

const ownerCount = (db: Db) => one<{ n: number }>(db, 'SELECT COUNT(*) n FROM users WHERE role_id=1 AND is_active=1')!.n;
export function saveUser(db: Db, ctx: Ctx, x: { id?: number; username: string; fullName: string; roleId: number; password?: string; isActive?: boolean }): number {
  if (!x.fullName?.trim()) throw new AppError('NAME', 'Full name is required');
  if (!one(db, 'SELECT 1 FROM roles WHERE id=?', x.roleId)) throw new AppError('ROLE', 'Select a role');
  if (x.id) {
    const cur = one<any>(db, 'SELECT * FROM users WHERE id=?', x.id); if (!cur) throw new AppError('NOT_FOUND', 'User not found');
    const stillOwner = x.roleId === 1 && x.isActive !== false;
    if (cur.role_id === 1 && cur.is_active && !stillOwner && ownerCount(db) <= 1) throw new AppError('LAST_OWNER', 'The last active Owner cannot be demoted or disabled');
    run(db, 'UPDATE users SET full_name=?, role_id=?, is_active=? WHERE id=?', x.fullName.trim(), x.roleId, x.isActive === false ? 0 : 1, x.id);
    if (x.password) run(db, 'UPDATE users SET password_hash=? WHERE id=?', hashPassword(Pw.parse(x.password)), x.id);
    audit(db, ctx, 'user.update', 'users', x.id, { role: x.roleId, active: x.isActive }); return x.id;
  }
  const id = lastId(run(db, 'INSERT INTO users(username,full_name,password_hash,role_id) VALUES (?,?,?,?)', Username.parse(x.username), x.fullName.trim(), hashPassword(Pw.parse(x.password ?? '')), x.roleId));
  audit(db, ctx, 'user.create', 'users', id); return id;
}
export function changeOwnPassword(db: Db, ctx: Ctx, oldPw: string, newPw: string): void {
  const u = one<any>(db, 'SELECT * FROM users WHERE id=?', ctx.userId); if (!u || !verifyPassword(oldPw, u.password_hash)) throw new AppError('BAD_LOGIN', 'Current password is incorrect');
  run(db, 'UPDATE users SET password_hash=? WHERE id=?', hashPassword(Pw.parse(newPw)), u.id); audit(db, ctx, 'user.password', 'users', u.id);
}
export function saveRole(db: Db, ctx: Ctx, x: { id?: number; name: string; permissions: string[] }): number {
  if (!x.name?.trim()) throw new AppError('NAME', 'Role name is required');
  let id = x.id;
  if (id) { if (id === 1) throw new AppError('SYSTEM_ROLE', 'The Owner role always has every permission'); run(db, 'UPDATE roles SET name=? WHERE id=?', x.name.trim(), id); run(db, 'DELETE FROM role_permissions WHERE role_id=?', id); }
  else id = lastId(run(db, 'INSERT INTO roles(name) VALUES (?)', x.name.trim()));
  for (const k of x.permissions) { const p = one<any>(db, 'SELECT id FROM permissions WHERE key=?', k); if (!p) throw new AppError('PERM', `Unknown permission ${k}`); run(db, 'INSERT INTO role_permissions(role_id,permission_id) VALUES (?,?)', id, p.id); }
  audit(db, ctx, 'role.save', 'roles', id, { permissions: x.permissions.length }); return id;
}

// ---------------- default account, own login, PIN and approved reset ----------------
const Pw6 = z.string().min(6, 'Password must be at least 6 characters').max(128);
const PinRe = /^\d{4}$/;

/** A brand-new installation gets one Owner account, admin / 123. The first sign-in forces the customer to choose their own username and password. */
export function ensureDefaultOwner(db: Db): void {
  if (!needsSetup(db)) return;
  run(db, 'INSERT INTO users(username,full_name,password_hash,role_id,must_change) VALUES (?,?,?,1,1)', 'admin', 'Administrator', hashPassword('123'));
}
export const defaultInUse = (db: Db) => !!one(db, 'SELECT 1 FROM users WHERE must_change=1 AND is_active=1');

/** Replaces the default login with the customer's own username, password (and optional PIN). */
export function completeSetup(db: Db, ctx: Ctx, x: { fullName: string; username: string; password: string; pin?: string }): Session {
  const u = one<any>(db, 'SELECT * FROM users WHERE id=?', ctx.userId); if (!u || !u.must_change) throw new AppError('NOT_NEEDED', 'Your account is already set up.');
  if (!x.fullName?.trim()) throw new AppError('NAME', 'Enter your name');
  const name = Username.parse(x.username), pw = Pw6.parse(x.password);
  if (pw === '123' || name.toLowerCase() === 'admin' && pw === '123') throw new AppError('WEAK', 'Choose a password different from the default');
  const dup = one(db, 'SELECT 1 FROM users WHERE username=? AND id<>?', name, u.id); if (dup) throw new AppError('TAKEN', 'This username is already used. Choose another.');
  if (x.pin && !PinRe.test(x.pin)) throw new AppError('PIN', 'The PIN must be exactly 4 digits');
  run(db, 'UPDATE users SET username=?, full_name=?, password_hash=?, pin_hash=?, must_change=0 WHERE id=?', name, x.fullName.trim(), hashPassword(pw), x.pin ? hashPassword(x.pin) : null, u.id);
  audit(db, { userId: u.id, username: name }, 'user.ownLogin', 'users', u.id); return sessionFor(db, u.id);
}
export function setPin(db: Db, ctx: Ctx, password: string, pin: string | null): boolean {
  const u = one<any>(db, 'SELECT * FROM users WHERE id=?', ctx.userId); if (!u || !verifyPassword(password, u.password_hash)) throw new AppError('BAD_LOGIN', 'Your password is incorrect');
  if (pin !== null && !PinRe.test(pin)) throw new AppError('PIN', 'The PIN must be exactly 4 digits');
  run(db, 'UPDATE users SET pin_hash=? WHERE id=?', pin === null ? null : hashPassword(pin), u.id); audit(db, ctx, pin === null ? 'user.pinRemoved' : 'user.pinSet', 'users', u.id); return pin !== null;
}
export function loginPin(db: Db, username: string, pin: string, now = Date.now()): Session {
  const key = 'pin:' + username.trim().toLowerCase().slice(0, 64), f = getFail(db, key);
  if (f && f.until > now) throw new AppError('LOCKED', `Too many attempts. Try again in ${Math.ceil((f.until - now) / 1000)} seconds.`);
  if ((f?.n ?? 0) >= PIN_MAX) throw new AppError('PIN_OFF', 'PIN sign-in is switched off after too many wrong tries. Please sign in with your password.');
  const u = one<any>(db, 'SELECT * FROM users WHERE username=?', username.trim());
  if (!u || !u.is_active || u.must_change || !u.pin_hash || !PinRe.test(pin) || !verifyPassword(pin, u.pin_hash)) {
    setFail(db, key, nextFail(f, now)); audit(db, { userId: null, username: username.trim() }, 'login.pinFailed'); throw new AppError('BAD_PIN', 'Incorrect PIN');
  }
  clearFail(db, key); run(db, "UPDATE users SET last_login_at=datetime('now') WHERE id=?", u.id); audit(db, { userId: u.id, username: u.username }, 'login.pin'); return sessionFor(db, u.id);
}
/** Used after Digital Target approved a reset for this computer: sets a new password for an Owner account. */
export function resetOwnerPassword(db: Db, username: string, newPassword: string): void {
  const u = one<any>(db, 'SELECT * FROM users WHERE username=? AND role_id=1 AND is_active=1', username.trim()); if (!u) throw new AppError('NO_USER', 'No Owner account with this username.');
  run(db, 'UPDATE users SET password_hash=?, pin_hash=NULL, must_change=0 WHERE id=?', hashPassword(Pw6.parse(newPassword)), u.id);
  clearFail(db, u.username.toLowerCase()); clearFail(db, 'pin:' + u.username.toLowerCase()); audit(db, { userId: u.id, username: u.username }, 'user.passwordResetApproved', 'users', u.id);
}
export const ownerNames = (db: Db) => all<{ username: string }>(db, 'SELECT username FROM users WHERE role_id=1 AND is_active=1 ORDER BY id').map((r) => r.username);

export const signInChoices = (db: Db) => all<{ username: string; fullName: string; role: string; hasPin: number }>(db, 'SELECT u.username username, u.full_name fullName, r.name role, (u.pin_hash IS NOT NULL) hasPin FROM users u JOIN roles r ON r.id=u.role_id WHERE u.is_active=1 ORDER BY u.role_id, u.full_name COLLATE NOCASE LIMIT 60').map((u) => ({ ...u, hasPin: !!u.hasPin }));
