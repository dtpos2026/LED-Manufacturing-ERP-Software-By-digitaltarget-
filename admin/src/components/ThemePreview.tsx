import type { ThemeConfig } from '@dt/contracts';

/** Miniature, colour-accurate mock of each approved Windows layout, driven by the draft theme. */
export default function ThemePreview({ t }: { t: ThemeConfig }) {
  const dark = t.mode === 'dark', body = t.background, card = dark ? 'rgba(255,255,255,.08)' : '#fff', ink = t.text;
  const Side = ({ w = 15, pill }: { w?: number; pill?: boolean }) => (
    <div style={{ width: `${w}%`, background: t.sidebar }} className="shrink-0 p-[3%] flex flex-col gap-[3%]">
      <div className="h-[9%] rounded-sm" style={{ background: 'rgba(255,255,255,.85)', width: '60%', margin: '0 auto' }} />
      {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className={`h-[6%] ${pill ? 'rounded-md' : ''}`} style={{ background: i === 0 ? t.primary : 'rgba(255,255,255,.18)' }} />)}
    </div>);
  const Kpi = ({ alt }: { alt?: boolean }) => (<div className="flex-1 rounded-md p-[6%] flex items-center gap-[8%]" style={{ background: card, borderBottom: t.dashboardLayout === 'vibrant-light' ? 'none' : `2px solid ${t.primary}` }}>
    <div className="h-[70%] aspect-square rounded-full" style={{ background: alt && t.dashboardLayout === 'simple' ? '#14161C' : t.primary }} /><div className="flex-1 space-y-[6%]"><div className="h-[18%] rounded-sm" style={{ background: ink, opacity: .35, width: '70%' }} /><div className="h-[28%] rounded-sm" style={{ background: ink, opacity: .85, width: '90%' }} /></div></div>);
  const Panel = ({ head, flex = 1 }: { head: string; flex?: number }) => (<div className="rounded-md overflow-hidden flex flex-col" style={{ background: card, flex }}><div className="h-[22%]" style={{ background: head }} />
    <div className="flex-1 p-[5%] flex flex-col justify-center gap-[10%]">{[80, 60, 70].map((w, i) => <div key={i} className="h-[10%] rounded-full" style={{ background: i === 1 ? '#F59E0B' : '#22C55E', width: `${w}%`, opacity: .85 }} />)}</div></div>);
  const L = t.dashboardLayout;
  return (
    <div className="rounded-xl overflow-hidden border border-line shadow-md" style={{ aspectRatio: '16 / 10', background: body, color: ink }}>
      {L === 'simple' ? (
        <div className="flex h-full"><Side w={16} pill /><div className="flex-1 flex flex-col"><div className="h-[14%] bg-white flex items-center px-[4%]" style={{ borderBottom: `2px solid ${t.primary}` }}><div className="h-[28%] w-[22%] rounded-sm" style={{ background: '#111', opacity: .8 }} /></div>
          <div className="flex-1 p-[3%] flex flex-col gap-[3%]"><div className="flex gap-[2%] h-[20%]"><Kpi /><Kpi alt /><Kpi /><Kpi alt /></div>
            <div className="flex gap-[2%] flex-1"><div className="flex-[1.6] rounded-md p-[3%]" style={{ background: card }}><svg viewBox="0 0 100 40" className="w-full h-full"><polyline fill="none" stroke={t.primary} strokeWidth="2.5" points="2,30 25,22 50,16 75,20 98,6" /></svg></div>
              <div className="flex-1 grid grid-cols-2 gap-[4%]">{[0, 1, 2, 3].map((i) => <div key={i} className="rounded-md" style={{ background: 'rgba(0,0,0,.07)' }} />)}</div></div></div></div></div>
      ) : (
        <div className="flex flex-col h-full"><div className="h-[13%] flex items-center px-[3%] relative" style={{ background: t.sidebar }}><div className="h-[34%] w-[16%] rounded-sm" style={{ background: 'rgba(255,255,255,.9)' }} />
          <div className="absolute right-0 bottom-0 h-[28%] w-[38%]" style={{ background: t.primary, clipPath: 'polygon(8% 0,100% 0,100% 100%,0 100%)' }} /></div>
          <div className="flex flex-1"><Side w={14} /><div className="flex-1 p-[2.5%] flex flex-col gap-[2.5%]"><div className="flex gap-[2%] h-[19%]"><Kpi /><Kpi /><Kpi /><Kpi /></div>
            <div className="flex gap-[2%] flex-1"><Panel head={t.primary} /><Panel head={t.primary} /></div><div className="flex gap-[2%] flex-1"><Panel head={L === 'vibrant-light' ? t.sidebar : t.primary} /><Panel head={L === 'vibrant-light' ? t.sidebar : t.primary} /></div></div></div></div>
      )}
    </div>
  );
}
