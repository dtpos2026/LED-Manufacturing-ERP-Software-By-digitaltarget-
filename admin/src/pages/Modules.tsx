import { useEffect, useState } from 'react';
import { CORE_MODULES, ERP_MODULES } from '@dt/contracts';
import { supabase } from '@/supabase';
import { useAuth } from '@/auth';
import { useLive } from '@/lib/data';
import { logActivity } from '@/lib/log';
import { Panel, Title } from '@/components/ui';

interface Co { id: string; name: string }
const LABEL = (m: string) => m.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
export default function Modules() {
  const { role } = useAuth(); const admin = role === 'superAdmin' || role === 'admin';
  const cos = useLive<Co>('companies');
  const [cid, setCid] = useState(''); const [on, setOn] = useState<string[]>([]); const [ver, setVer] = useState(0); const [msg, setMsg] = useState('');
  useEffect(() => { if (!cid) return; void supabase.from('module_configs').select('enabled,version').eq('company_id', cid).eq('product_id', 'led-erp').maybeSingle().then(({ data }) => { setOn(data ? data.enabled : [...ERP_MODULES]); setVer(data ? data.version ?? 0 : 0); setMsg(''); }); }, [cid]);
  const toggle = (m: string) => setOn((o) => (o.includes(m) ? o.filter((x) => x !== m) : [...o, m]));
  const save = async () => {
    try { const enabled = [...new Set([...CORE_MODULES, ...on])]; const { error } = await supabase.from('module_configs').upsert({ company_id: cid, product_id: 'led-erp', enabled, version: ver + 1 }); if (error) throw error; setVer(ver + 1); setOn(enabled); await logActivity('modules.updated', { enabled: enabled.length }, cid); setMsg('Saved. The customer\'s app applies this at its next licence check.'); }
    catch (e) { setMsg((e as Error).message.includes('permission') ? 'You do not have permission to do this.' : (e as Error).message); }
  };
  return (<><Title title="Modules" sub="Choose which ERP modules each company may use. Core modules (Dashboard, Settings, Backup) can never be disabled." />
    <div className="card p-4 mb-5 flex items-center gap-3"><select className="input max-w-sm" value={cid} onChange={(e) => setCid(e.target.value)}><option value="">Select company…</option>{cos.rows.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
    {cid && <Panel title="Enabled modules" right={admin && <button className="btn btn-primary" onClick={save}>Save changes</button>}>
      <div className="grid grid-cols-3 gap-3">{ERP_MODULES.map((m) => { const core = (CORE_MODULES as string[]).includes(m); return (<label key={m} className="flex items-center gap-3 rounded-lg border border-line px-4 py-3 text-sm"><input type="checkbox" disabled={core || !admin} checked={core || on.includes(m)} onChange={() => toggle(m)} />{LABEL(m)}{core && <span className="ml-auto text-xs text-muted">always on</span>}</label>); })}</div>
      {msg && <div className="mt-4 text-sm">{msg}</div>}</Panel>}</>);
}
