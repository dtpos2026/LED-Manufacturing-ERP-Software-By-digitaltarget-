import { useEffect, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { COLLECTIONS, ERP_MODULES } from '@dt/contracts';
import { db } from '@/firebase';
import { useAuth } from '@/auth';
import { logActivity } from '@/lib/log';
import { Field, Panel, Title } from '@/components/ui';

export default function Settings() {
  const { role, user } = useAuth(); const sup = role === 'superAdmin';
  const [s, setS] = useState({ supportEmail: '', supportPhone: '', note: '' }); const [mods, setMods] = useState<string[]>([...ERP_MODULES]); const [msg, setMsg] = useState('');
  useEffect(() => { void getDoc(doc(db, COLLECTIONS.systemSettings, 'global')).then((x) => x.exists() && setS({ supportEmail: '', supportPhone: '', note: '', ...x.data() })); void getDoc(doc(db, COLLECTIONS.softwareProducts, 'led-erp')).then((x) => x.exists() && setMods(x.data().defaultModules ?? [...ERP_MODULES])); }, []);
  const save = async () => { try { await setDoc(doc(db, COLLECTIONS.systemSettings, 'global'), s, { merge: true }); await setDoc(doc(db, COLLECTIONS.softwareProducts, 'led-erp'), { productId: 'led-erp', name: 'LED Bulb Manufacturing ERP', defaultModules: mods }, { merge: true }); await logActivity('settings.updated'); setMsg('Saved.'); } catch (e) { setMsg((e as Error).message); } };
  return (<><Title title="Settings" sub="Global settings and product defaults." />
    <Panel title="Account"><div className="text-sm">Signed in as <b>{user?.email}</b> · role <b>{role}</b></div></Panel>
    <div className="h-5" /><Panel title="Support contact & product defaults" right={sup && <button className="btn btn-primary" onClick={save}>Save</button>}>
      <div className="grid grid-cols-2 gap-4"><Field label="Support email"><input className="input" disabled={!sup} value={s.supportEmail} onChange={(e) => setS({ ...s, supportEmail: e.target.value })} /></Field><Field label="Support phone"><input className="input" disabled={!sup} value={s.supportPhone} onChange={(e) => setS({ ...s, supportPhone: e.target.value })} /></Field>
        <div className="col-span-2"><Field label="Internal note"><input className="input" disabled={!sup} value={s.note} onChange={(e) => setS({ ...s, note: e.target.value })} /></Field></div></div>
      <div className="mt-4 text-sm font-semibold">Default modules for new companies (LED ERP)</div><div className="grid grid-cols-4 gap-2 mt-2">{ERP_MODULES.map((m) => <label key={m} className="text-sm flex gap-2"><input type="checkbox" disabled={!sup} checked={mods.includes(m)} onChange={() => setMods((x) => (x.includes(m) ? x.filter((y) => y !== m) : [...x, m]))} />{m}</label>)}</div>{msg && <div className="mt-3 text-sm">{msg}</div>}</Panel></>);
}
