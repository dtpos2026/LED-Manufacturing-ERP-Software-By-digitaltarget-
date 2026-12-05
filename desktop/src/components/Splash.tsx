import { useEffect, useState, type ReactNode } from 'react';
import { Globe, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { CONTACT, type Contact } from '@/branding.contact';
import { GeoMark } from './art';

declare global { interface Window { __DT_CONTACT_PREVIEW?: Contact } }
/** Opening screen: shown once per launch, skippable (click / Enter / Esc). Not shown in automated tests (navigator.webdriver) unless ?splash=1. */
export const splashWanted = () => typeof window !== 'undefined' && (/[?&]splash=1/.test(window.location.search) || !navigator.webdriver);
const SHOW_MS = 5200;

const Svg = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden>{children}</svg>;
const ICONS: Record<string, ReactNode> = {
  facebook: <Svg><path d="M14 8.5V7c0-.7.2-1 1-1h2V3h-3c-3 0-4 1.8-4 4v1.5H7V12h3v9h4v-9h3l.5-3.5H14z" /></Svg>,
  instagram: <Svg><path d="M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zm0 2a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H7zm5 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM17.3 6.2a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2z" /></Svg>,
  youtube: <Svg><path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3L10 15z" /></Svg>,
  linkedin: <Svg><path d="M4.5 9h3.8v11H4.5V9zm1.9-5.5a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM10.5 9h3.6v1.5c.6-1 1.8-1.8 3.5-1.8 3.4 0 4 2.2 4 5.100V20h-3.800v-5.400c0-1.300 0-2.900-1.800-2.900s-2 1.400-2 2.800V20h-3.800V9z" /></Svg>,
};
const wa = (n: string) => `https://wa.me/${n.replace(/\D/g, '')}`;

export default function Splash({ onDone }: { onDone: () => void }) {
  const c = window.__DT_CONTACT_PREVIEW ?? CONTACT; const [out, setOut] = useState(false);
  const finish = () => { if (!out) { setOut(true); setTimeout(onDone, 450); } };
  useEffect(() => { const t = setTimeout(finish, SHOW_MS); const k = (e: KeyboardEvent) => ['Enter', 'Escape', ' '].includes(e.key) && finish(); window.addEventListener('keydown', k); return () => { clearTimeout(t); window.removeEventListener('keydown', k); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const socials = (Object.entries(c.social) as [string, string][]).filter(([, v]) => v);
  const hasContact = c.phones.length || c.whatsapp || c.emails.length || c.website || c.address || socials.length;
  const d = (n: number) => ({ animationDelay: `${n}s` });
  return (
    <div className={`splash ${out ? 'splash-out' : ''}`} onClick={finish} role="presentation">
      <div className="splash-bg" />{Array.from({ length: 14 }, (_, i) => <i key={i} className="splash-dot" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.7}s`, animationDuration: `${7 + (i % 5)}s` }} />)}
      <div className="relative z-10 h-full flex flex-col items-center justify-center text-center px-8">
        <div className="splash-logo"><img src="./favicon.svg" alt="" width={150} height={150} /></div>
        <h1 className="splash-title" style={d(0.9)}>LED BULB MANUFACTURING ERP</h1>
        <div className="splash-line" style={d(1.4)} />
        <p className="splash-sub" style={d(1.6)}>Manufacturing &amp; Accounts Management</p>
        <div className="mt-7 flex items-center gap-3 splash-rise" style={d(1.9)}><GeoMark size={34} /><div className="text-left leading-tight"><div className="text-xl font-extrabold tracking-wide text-white">DIGITAL TARGET</div><div className="text-xs tracking-[.2em] text-purple-200 uppercase">{c.companyLine}</div></div></div>
        {hasContact ? (
          <div className="splash-card splash-rise" style={d(2.3)} onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap justify-center gap-x-8 gap-y-2 text-[15px]">
              {c.phones.map((p) => <a key={p} href={`tel:${p.replace(/\s/g, '')}`} className="splash-link"><Phone size={16} />{p}</a>)}
              {c.whatsapp && <a href={wa(c.whatsapp)} target="_blank" rel="noreferrer" className="splash-link"><MessageCircle size={16} />WhatsApp</a>}
              {c.emails.map((m) => <a key={m} href={`mailto:${m}`} className="splash-link"><Mail size={16} />{m}</a>)}
              {c.website && <a href={c.website} target="_blank" rel="noreferrer" className="splash-link"><Globe size={16} />{c.website.replace(/^https?:\/\//, '')}</a>}
              {c.address && <span className="splash-link"><MapPin size={16} />{c.address}</span>}
            </div>
            {socials.length > 0 && <div className="flex justify-center gap-3 mt-4">{socials.map(([k, v], i) => <a key={k} href={v} target="_blank" rel="noreferrer" aria-label={k} className="splash-social splash-rise" style={d(2.7 + i * 0.12)}>{ICONS[k]}</a>)}</div>}
          </div>
        ) : null}
        <div className="splash-bar"><span style={{ animationDuration: `${SHOW_MS}ms` }} /></div>
        <div className="absolute bottom-5 text-xs text-purple-200/70">Powered by Digital Target · Click anywhere to continue</div>
      </div>
    </div>
  );
}
