import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, FileDown, Image as ImageIcon, Printer } from 'lucide-react';
import { call } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { useShowWarranty } from '@/lib/prefs';
import { DEFAULT_PREFS, PAGE_PX, RECEIPT_TEMPLATES, markDataUrl, purchaseInvoiceHtml, receiptHtml, saleInvoiceHtml, scrapeTables, tableDocHtml, type Company, type Page, type PrintPrefs } from '@/lib/docs';
import { Btn, Modal, useQuery, useToast } from './kit';

/** What a PrintBar prints. Tables (ledgers, reports, day-book...) are read from the on-screen `.print-area`. */
export type DocSpec = { kind: 'sale'; data: any } | { kind: 'purchase'; data: any } | { kind: 'receipt'; data: any } | { kind: 'table'; title: string; sub?: string };

export function usePrintCtx() {
  const co = useQuery<any>('settings:get'); const pr = useQuery<PrintPrefs>('print:getSettings'); const { theme } = useTheme();
  const own = theme.brandSource === 'company' && !!co.data?.logo;   // theme mode: the theme's logo (or its built-in mark) goes on every paper
  const logo = own ? co.data?.logo : theme.logoUrl && theme.logoUrl.startsWith('data:') ? theme.logoUrl : markDataUrl(/^v/i.test(theme.brandName), theme.primary);
  const company: Company = { name: co.data?.name, tagline: co.data?.tagline, address: co.data?.address, phone: co.data?.phone, email: co.data?.email, ntn: co.data?.ntn, logo };
  return { company, prefs: { ...DEFAULT_PREFS, ...(pr.data ?? {}) } as PrintPrefs, accent: theme.primary, lang: co.data?.footerLang as string | undefined, ready: !!co.data };
}
export interface Built { html: string; page: Page; thermal: boolean }
export interface Ov { template?: number; width?: '80' | '58'; bw?: boolean }

/** Builds the document HTML for a spec. Pure apart from reading `.print-area` for table documents. */
export function buildDoc(spec: DocSpec, ctx: ReturnType<typeof usePrintCtx>, showW: boolean, ov: Ov = {}): Built {
  const { company, prefs, accent } = ctx;
  if (spec.kind === 'receipt') {
    const width = ov.width ?? prefs.receiptWidth, bw = ov.bw ?? prefs.receiptBw;
    return { html: receiptHtml(spec.data, company, { template: ov.template ?? prefs.receiptTemplate, width, bw, accent, note: prefs.receiptNote, showLogo: prefs.showLogo }), page: width, thermal: true };
  }
  const look = { accent, bw: ov.bw ?? prefs.docBw };
  if (spec.kind === 'sale') return { html: saleInvoiceHtml(spec.data, company, look, { showWarranty: showW, lang: ctx.lang }), page: 'A4', thermal: false };
  if (spec.kind === 'purchase') return { html: purchaseInvoiceHtml(spec.data, company, look), page: 'A4', thermal: false };
  const areas = Array.from(document.querySelectorAll('.print-area')), root = areas[areas.length - 1];
  const tables = root ? scrapeTables(root) : [];
  const page: Page = tables.some((t) => t.headers.length > 8) ? 'A4L' : 'A4';
  const notes = tables.length ? [] : [root ? ((root as HTMLElement).innerText || '').trim().slice(0, 4000) : 'Nothing to print.'];
  return { html: tableDocHtml({ title: spec.title, sub: spec.sub, tables, notes }, company, look, page), page, thermal: false };
}

/** Preview, Print, PDF and PNG for any document. Print goes straight to the printer chosen in Settings → Printing. */
export function PrintBar({ name, doc, sub }: { name: string; doc?: DocSpec; sub?: string }) {
  const toast = useToast(); const ctx = usePrintCtx(); const showW = useShowWarranty(); const [open, setOpen] = useState(false);
  const spec: DocSpec = doc ?? { kind: 'table', title: name.replace(/[-_]+/g, ' '), sub };
  const send = async (b: Built, ch: 'doc:print' | 'doc:pdf' | 'doc:png', bw: boolean) => {
    try {
      const rc = b.thermal;
      const r = await call<{ file?: string; canceled?: boolean; printed?: boolean }>(ch, { html: b.html, page: b.page, bw, name, printer: rc ? ctx.prefs.receiptPrinter : ctx.prefs.docPrinter, silent: ctx.prefs.silent, copies: ctx.prefs.copies });
      if (r?.file) toast('Saved: ' + r.file); else if (r?.printed) toast('Sent to the printer'); 
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  const quick = (ch: 'doc:print' | 'doc:pdf' | 'doc:png') => { const b = buildDoc(spec, ctx, showW); void send(b, ch, spec.kind === 'receipt' ? ctx.prefs.receiptBw : ctx.prefs.docBw); };
  return <div className="flex gap-2 no-print"><Btn onClick={() => setOpen(true)} title="See the branded document before printing"><Eye size={16} />Preview</Btn><Btn onClick={() => quick('doc:print')} title="Print on the printer chosen in Settings → Printing"><Printer size={16} />Print</Btn><Btn onClick={() => quick('doc:pdf')}><FileDown size={16} />PDF</Btn><Btn onClick={() => quick('doc:png')}><ImageIcon size={16} />PNG</Btn>
    {open && <DocPreview name={name} spec={spec} ctx={ctx} showW={showW} onClose={() => setOpen(false)} send={send} />}</div>;
}

function DocPreview({ name, spec, ctx, showW, onClose, send }: { name: string; spec: DocSpec; ctx: ReturnType<typeof usePrintCtx>; showW: boolean; onClose: () => void; send: (b: Built, ch: 'doc:print' | 'doc:pdf' | 'doc:png', bw: boolean) => Promise<void> }) {
  const rc = spec.kind === 'receipt'; const [tpl, setTpl] = useState(ctx.prefs.receiptTemplate), [width, setWidth] = useState<'80' | '58'>(ctx.prefs.receiptWidth), [bw, setBw] = useState(rc ? ctx.prefs.receiptBw : ctx.prefs.docBw);
  const built = useMemo(() => buildDoc(spec, ctx, showW, { template: tpl, width, bw }), [spec, ctx, showW, tpl, width, bw]);
  const ref = useRef<HTMLIFrameElement>(null); const [h, setH] = useState(600);
  const fit = () => { const d = ref.current?.contentDocument; if (d) setH(Math.max(300, d.documentElement.scrollHeight + 4)); };
  useEffect(() => { const t = setTimeout(fit, 150); return () => clearTimeout(t); }, [built.html]);
  const w = PAGE_PX[built.page], scale = built.page === 'A4L' ? 0.8 : 1;
  return <Modal wide title={`Preview – ${name}`} onClose={onClose} footer={<><Btn onClick={() => void send(built, 'doc:png', bw)}><ImageIcon size={16} />Save PNG</Btn><Btn onClick={() => void send(built, 'doc:pdf', bw)}><FileDown size={16} />Save PDF</Btn><Btn kind="primary" onClick={() => void send(built, 'doc:print', bw)}><Printer size={16} />Print</Btn></>}>
    <div className="flex flex-wrap items-center gap-3 mb-3 text-sm">
      {rc && <><span className="font-semibold">Paper</span>{(['80', '58'] as const).map((x) => <button key={x} onClick={() => setWidth(x)} className={`rounded-lg border px-3 py-1 ${width === x ? 'bg-primary text-white border-primary' : 'border-line'}`}>{x} mm</button>)}
        <span className="font-semibold ml-3">Design</span>{RECEIPT_TEMPLATES.map((t) => <button key={t.id} title={t.hint} onClick={() => setTpl(t.id)} className={`rounded-lg border px-3 py-1 ${tpl === t.id ? 'bg-primary text-white border-primary' : 'border-line'}`}>{t.id}. {t.name}</button>)}</>}
      <label className="flex items-center gap-2 ml-auto"><input type="checkbox" checked={bw} onChange={(e) => setBw(e.target.checked)} />Black &amp; white</label></div>
    <div className="rounded-xl p-4 overflow-auto grid justify-center" style={{ background: 'color-mix(in srgb, var(--text) 8%, var(--bg))', maxHeight: '58vh' }}>
      <div style={{ width: w * scale, height: h * scale }}><iframe ref={ref} title="preview" sandbox="allow-same-origin" srcDoc={built.html} onLoad={fit} style={{ width: w, height: h, border: 0, background: '#fff', boxShadow: '0 4px 18px rgb(0 0 0 / .25)', transform: `scale(${scale})`, transformOrigin: 'top left' }} /></div></div>
    <p className="text-xs text-muted mt-2">Printer, paper and receipt design are set in Settings → Printing.</p></Modal>;
}
