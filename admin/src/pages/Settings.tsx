import { useEffect, useState } from 'react';
import { ERP_MODULES } from '@dt/contracts';
import { supabase } from '@/supabase';
import { callFn } from '@/lib/fn';
import { useAuth } from '@/auth';
import { logActivity } from '@/lib/log';
import { Field, Panel, Title } from '@/components/ui';

export default function Settings() {
  const { role, user } = useAuth(); const sup = role === 'superAdmin';
  const [s, setS] = useState({ supportEmail: '', supportPhone: '', note: '' }); const [mods, setMods] = useState<string[]>([...ERP_MODULES]); const [msg, setMsg] = useState('');
  useEffect(() => { void supabase.from('system_settings').select('key,value').in('key', ['global', 'product_led-erp']).then(({ data }) => { for (const x of data ?? []) { if (x.key === 'global') setS({ supportEmail: '', supportPhone: '', note: '', ...x.value }); else setMods(x.value.defaultModules ?? [...ERP_MODULES]); } }); }, []);
  const save = async () => { try { const { error } = await supabase.from('system_settings').upsert([{ key: 'global', value: s }, { key: 'product_led-erp', value: { productId: 'led-erp', name: 'LED Bulb Manufacturing ERP', defaultModules: mods } }]); if (error) throw error; await logActivity('settings.updated'); setMsg('Saved.'); } catch (e) { setMsg((e as Error).message); } };
  const backup = async () => { try { const d = await callFn('exportData'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' })); a.download = `dt-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setMsg('Backup downloaded.'); } catch (e) { setMsg((e as Error).message); } };
  return (<><Title title="Settings" sub="Global settings and product defaults." />
    <Panel title="Account"><div className="text-sm">Signed in as <b>{user?.email}</b> · role <b>{role}</b></div></Panel>
    <div className="h-5" /><Panel title="Support contact & product defaults" right={sup && <button className="btn btn-primary" onClick={save}>Save</button>}>
      <div className="grid grid-cols-2 gap-4"><Field label="Support email"><input className="input" disabled={!sup} value={s.supportEmail} onChange={(e) => setS({ ...s, supportEmail: e.target.value })} /></Field><Field label="Support phone"><input className="input" disabled={!sup} value={s.supportPhone} onChange={(e) => setS({ ...s, supportPhone: e.target.value })} /></Field>
        <div className="col-span-2"><Field label="Internal note"><input className="input" disabled={!sup} value={s.note} onChange={(e) => setS({ ...s, note: e.target.value })} /></Field></div></div>
      <div className="mt-4 text-sm font-semibold">Default modules for new companies (LED ERP)</div><div className="grid grid-cols-4 gap-2 mt-2">{ERP_MODULES.map((m) => <label key={m} className="text-sm flex gap-2"><input type="checkbox" disabled={!sup} checked={mods.includes(m)} onChange={() => setMods((x) => (x.includes(m) ? x.filter((y) => y !== m) : [...x, m]))} />{m}</label>)}</div>{msg && <div className="mt-3 text-sm">{msg}</div>}</Panel>
    {sup && <><div className="h-5" /><Panel title="Backup" right={<button className="btn btn-ghost" onClick={() => void backup()}>Download backup (JSON)</button>}><div className="text-sm text-muted">The free database plan has no automatic backups. Download a copy of every table now and then (monthly is a good habit) and keep it safe.</div></Panel></>}</>);
}
