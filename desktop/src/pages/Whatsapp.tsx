import { MessageCircle, QrCode, ShieldCheck, Smartphone } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { Btn, useAct } from '@/components/kit';
import { openWhatsApp } from '@/lib/whatsapp';

/** WhatsApp Web in its own window. First time: scan the QR code with the phone (WhatsApp > Linked devices). The login is remembered on this computer. */
export default function Whatsapp() {
  const { act, busy } = useAct();
  return (<><PageTitle title="WhatsApp" sub="Chat with customers and suppliers without leaving the ERP." />
    <div className="card p-8 max-w-3xl text-center"><MessageCircle size={56} className="mx-auto" style={{ color: '#25D366' }} />
      <h2 className="text-2xl font-extrabold mt-3">Open WhatsApp</h2><p className="text-muted mt-1">Click the button. A WhatsApp window opens and shows a QR code the first time.</p>
      <Btn kind="primary" className="mt-5 !px-8 !py-3 !text-base" disabled={busy} onClick={() => void act('whatsapp:open', {})}><QrCode size={18} />Open WhatsApp &amp; scan QR</Btn>
      <ol className="text-left max-w-md mx-auto mt-8 space-y-3 text-sm">
        <li className="flex gap-3"><Smartphone size={18} className="shrink-0 mt-0.5" />On your phone open WhatsApp → <b>Settings → Linked devices → Link a device</b>.</li>
        <li className="flex gap-3"><QrCode size={18} className="shrink-0 mt-0.5" />Scan the QR code shown in the window. You stay signed in on this computer.</li>
        <li className="flex gap-3"><ShieldCheck size={18} className="shrink-0 mt-0.5" />This uses the official WhatsApp Web. Messages stay between you and WhatsApp; the ERP never reads them.</li></ol>
      <p className="text-xs text-muted mt-6">Tip: the invoice and receipt screens have a WhatsApp button that opens the customer's chat with the message ready to send.</p></div></>);
}
