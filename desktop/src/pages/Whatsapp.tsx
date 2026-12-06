import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, MessageCircle, RefreshCw } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { Btn, useAct } from '@/components/kit';
import { WA_EVENT, WA_KEY } from '@/lib/whatsapp';

const HOME = 'https://web.whatsapp.com/';
/** WhatsApp Web inside the software: the QR code appears right here. Scan it once (WhatsApp → Linked devices → Link a device) and the login is remembered on this computer.
 *  The invoice and receipt WhatsApp buttons open this page with the customer's chat ready. */
export default function Whatsapp() {
  const { act } = useAct(); const ref = useRef<any>(null); const [loading, setLoading] = useState(true);
  const first = useMemo(() => { try { const u = sessionStorage.getItem(WA_KEY); sessionStorage.removeItem(WA_KEY); return u || HOME; } catch { return HOME; } }, []);
  const ua = useMemo(() => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] ?? '124.0.0.0'} Safari/537.36`, []);
  useEffect(() => {
    const el = ref.current; if (!el) return; const stop = () => setLoading(false); el.addEventListener('did-stop-loading', stop);
    const go = () => { try { const u = sessionStorage.getItem(WA_KEY); if (u) { sessionStorage.removeItem(WA_KEY); setLoading(true); el.loadURL(u); } } catch { /* webview not ready yet */ } };
    window.addEventListener(WA_EVENT, go); return () => { el.removeEventListener('did-stop-loading', stop); window.removeEventListener(WA_EVENT, go); };
  }, []);
  const inApp = !!window.erp;
  return (<div className="flex flex-col h-full min-h-[560px]"><PageTitle title="WhatsApp" sub="Scan the QR code once with your phone: WhatsApp → Linked devices → Link a device. You stay signed in on this computer." />
    <div className="flex items-center gap-2 mb-3"><MessageCircle size={18} style={{ color: '#25D366' }} /><span className="text-sm text-muted flex-1">Official WhatsApp Web. Messages stay between you and WhatsApp; the ERP never reads them.</span>
      <Btn sm onClick={() => { setLoading(true); ref.current?.reload?.(); }}><RefreshCw size={14} />Reload</Btn>{inApp && <Btn sm onClick={() => void act('whatsapp:open', {})}><ExternalLink size={14} />Open in a separate window</Btn>}</div>
    <div className="card flex-1 overflow-hidden relative" style={{ minHeight: 480 }}>
      {inApp ? createElement('webview', { ref, src: first, partition: 'persist:whatsapp', useragent: ua, style: { position: 'absolute', inset: 0, width: '100%', height: '100%' } })
        : <div className="p-10 text-center text-muted">WhatsApp opens inside the installed software.</div>}
      {inApp && loading && <div className="absolute inset-0 grid place-items-center text-muted text-sm pointer-events-none">Loading WhatsApp…</div>}</div></div>);
}
