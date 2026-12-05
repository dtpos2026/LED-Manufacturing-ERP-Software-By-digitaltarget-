import { Construction } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { Title } from '@/components/ui';

const INFO: Record<string, [string, string]> = {
  '/licenses': ['Licenses', 'Generate, renew, suspend and revoke licences (Cloud Functions, Phase B)'], '/devices': ['Devices', 'Register, suspend and block Windows devices (Phase C)'],
  '/modules': ['Modules', 'Enable or disable ERP modules per company (Phase B)'], '/billing': ['Billing', 'Payments, invoices and renewals (Phase E)'], '/support': ['Support', 'Two-way tickets with customers (Phase E)'],
  '/activity': ['Activity Log', 'Full audit trail of admin actions (Phase E)'], '/admins': ['Admins & Roles', 'Create staff accounts and roles via custom claims (Phase A2)'], '/settings': ['Settings', 'Global settings (Phase E)'],
};
export default function Soon() {
  const [t, d] = INFO[useLocation().pathname] ?? ['Module', ''];
  return (<><Title title={t} sub={d} /><div className="card p-12 text-center fade-up"><Construction size={42} className="mx-auto text-brand-2" /><p className="mt-3 font-semibold">Scheduled for an upcoming phase</p><p className="text-sm text-muted mt-1">Its Firestore collection and security rules already exist.</p></div></>);
}
