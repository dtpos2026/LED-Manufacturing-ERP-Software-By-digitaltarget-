import { z } from 'zod';
import { ADMIN_ROLES, COLLECTIONS } from '@dt/contracts';
import { Actor, Deps, FnError, logActivity, requireRole } from './shared';

/** Super Admin only. Role is stored in Firebase Auth custom claims (what the security rules read) and mirrored in admins/{uid}. */
export async function setAdminRole(d: Deps, actor: Actor | null, input: unknown) {
  const a = requireRole(actor, ['superAdmin']); const x = z.object({ email: z.email(), role: z.enum([...ADMIN_ROLES, 'none']) }).parse(input);
  let user; try { user = await d.auth.getUserByEmail(x.email); } catch { throw new FnError('not-found', 'No Firebase user with this email. Create the account first (Firebase Console → Authentication).'); }
  if (user.uid === a.uid && x.role !== 'superAdmin') {
    const others = (await d.db.collection(COLLECTIONS.admins).where('role', '==', 'superAdmin').get()).docs.filter((s) => s.id !== a.uid);
    if (others.length === 0) throw new FnError('failed-precondition', 'You are the only Super Admin. Promote someone else first.');
  }
  if (x.role === 'none') { await d.auth.setCustomUserClaims(user.uid, {}); await d.db.doc(`${COLLECTIONS.admins}/${user.uid}`).delete(); }
  else { await d.auth.setCustomUserClaims(user.uid, { role: x.role }); await d.db.doc(`${COLLECTIONS.admins}/${user.uid}`).set({ uid: user.uid, email: x.email, role: x.role, updatedAt: d.now(), updatedBy: a.uid }); }
  await logActivity(d, a, 'admin.role', 'admins', user.uid, null, { email: x.email, role: x.role });
  return { uid: user.uid, role: x.role };
}
