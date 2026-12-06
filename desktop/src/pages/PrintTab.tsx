import { useEffect, useMemo, useState } from 'react';
import { Printer, RefreshCw, Bluetooth, Usb, FileText, Receipt } from 'lucide-react';
import { call } from '@/lib/api';
import { Btn, Field, Inp, Sel, useAct, useQuery, useToast } from '@/components/kit';
import { usePrintCtx } from '@/components/PrintBar';
import { DEFAULT_PREFS, PAGE_PX, RECEIPT_TEMPLATES, receiptHtml, sampleSale, saleInvoiceHtml, type PrintPrefs } from '@/lib/docs';

interface PrinterInfo { name: string; displayName: string; isDefault: boolean }

/** Which printer, which paper, which receipt design. Printing then goes straight to that printer (Bluetooth, USB, network or normal office printers, as long as Windows can see them). */
export function PrintTab() {
  const ctx = usePrintCtx(); const { act, busy } = useAct(); const toast = useToast();
  const [f, setF] = useState<PrintPrefs>(DEFAULT_PREFS); const [loaded, setLoaded] = useState(false);
  const prn = useQuery<PrinterInfo[]>('printers:list');
  useEffect(() => { if (ctx.ready && !loaded) { setF(ctx.prefs); setLoaded(true); } }, [ctx.ready, ctx.prefs, loaded]);
  const set = <K extends keyof PrintPrefs>(k: K, v: PrintPrefs[K]) => setF((x) => ({ ...x, [k]: v }));
  const list = prn.data ?? [];
  const thumbs = useMemo(() => RECEIPT_TEMPLATES.map((t) => ({ ...t, html: receiptHtml(sampleSale(), ctx.company, { template: t.id, width: f.receiptWidth, bw: f.receiptBw, accent: ctx.accent, note: f.receiptNote, showLogo: f.showLogo }) })), [ctx.company, ctx.accent, f.receiptWidth, f.receiptBw, f.receiptNote, f.showLogo]);
  const save = () => act('print:saveSettings', f, 'Printing settings saved');
  const test = async (kind: 'receipt' | 'a4') => {
    const r = kind === 'receipt' ? { html: receiptHtml(sampleSale(), ctx.company, { template: f.receiptTemplate, width: f.receiptWidth, bw: f.receiptBw, accent: ctx.accent, note: f.receiptNote, showLogo: f.showLogo }), page: f.receiptWidth, bw: f.receiptBw, printer: f.receiptPrinter }
      : { html: saleInvoiceHtml({ ...sampleSale(), invoice_no: 'INV-TEST', customer_name: 'Test Customer', customer_phone: '0300 0000000', paid_amount: 500000 }, ctx.company, { accent: ctx.accent, bw: f.docBw }, { showWarranty: false }), page: 'A4', bw: f.docBw, printer: f.docPrinter };
    try { await call('doc:print', { ...r, name: 'test', silent: f.silent, copies: 1 }); toast('Test page sent to the printer'); } catch (e) { toast((e as Error).message, 'err'); }
  };
  const opt = (v: string, set1: (s: string) => void, label: string) => <Field label={label}><Sel value={v} onChange={(e) => set1(e.target.value)}><option value="">Windows default printer</option>{list.map((p) => <option key={p.name} value={p.name}>{p.displayName}{p.isDefault ? ' (default)' : ''}</option>)}{v && !list.some((p) => p.name === v) && <option value={v}>{v} (not found now)</option>}</Sel></Field>;
  return <div className="space-y-5 max-w-6xl">
    <div className="card p-5"><div className="flex items-center gap-2 mb-1"><Printer className="text-primary" /><div className="font-bold text-lg">Printers</div><Btn sm className="ml-auto" onClick={() => prn.reload()}><RefreshCw size={14} />Refresh list</Btn></div>
      <p className="text-sm text-muted mb-4">Thermal receipt printers (58 mm and 80 mm), Bluetooth printers, USB and network printers, and normal office printers (HP, Canon, Epson…) all work. They only need to appear in Windows <b>Settings → Printers &amp; scanners</b>. {prn.error ? <span className="text-red-600">Could not read the printer list: {prn.error}</span> : list.length === 0 && !prn.loading ? <span className="text-orange-600">No printer found yet.</span> : null}</p>
      <div className="grid grid-cols-2 gap-4">{opt(f.receiptPrinter, (v) => set('receiptPrinter', v), 'Receipt printer (POS, thermal)')}{opt(f.docPrinter, (v) => set('docPrinter', v), 'Invoices, ledgers and reports printer (A4)')}</div>
      <div className="grid grid-cols-3 gap-4 mt-4"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.silent} onChange={(e) => set('silent', e.target.checked)} />Print directly (no Windows dialog)</label>
        <Field label="Copies"><Inp type="number" min={1} max={10} value={f.copies} onChange={(e) => set('copies', Math.min(10, Math.max(1, Number(e.target.value) || 1)))} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.docBw} onChange={(e) => set('docBw', e.target.checked)} />Invoices &amp; reports in black &amp; white</label></div>
      <div className="mt-4 rounded-lg bg-primary/5 p-3 text-xs text-muted flex gap-4"><span className="flex items-center gap-1.5"><Bluetooth size={14} />Bluetooth: pair the printer in Windows Bluetooth settings once, then choose it here.</span><span className="flex items-center gap-1.5"><Usb size={14} />USB / network: install the printer driver, then choose it here.</span></div></div>
    <div className="card p-5"><div className="flex items-center gap-2 mb-3"><Receipt className="text-primary" /><div className="font-bold text-lg">Receipt (POS slip)</div></div>
      <div className="flex flex-wrap items-center gap-5 mb-4 text-sm"><span className="font-semibold">Paper width</span>{(['80', '58'] as const).map((w) => <label key={w} className="flex items-center gap-1.5"><input type="radio" checked={f.receiptWidth === w} onChange={() => set('receiptWidth', w)} />{w} mm</label>)}
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.receiptBw} onChange={(e) => set('receiptBw', e.target.checked)} />Black &amp; white</label><label className="flex items-center gap-2"><input type="checkbox" checked={f.showLogo} onChange={(e) => set('showLogo', e.target.checked)} />Print logo on receipts</label></div>
      <Field label="Message at the bottom of the receipt"><Inp value={f.receiptNote} maxLength={120} onChange={(e) => set('receiptNote', e.target.value)} /></Field>
      <div className="grid grid-cols-5 gap-3 mt-4">{thumbs.map((t) => (
        <button key={t.id} onClick={() => set('receiptTemplate', t.id)} className={`rounded-xl border p-2 text-left ${f.receiptTemplate === t.id ? 'border-primary ring-2 ring-primary/30' : 'border-line'}`}>
          <div className="text-sm font-bold">{t.id}. {t.name}</div><div className="text-[11px] text-muted mb-1.5">{t.hint}</div>
          <div className="overflow-hidden rounded bg-white" style={{ height: 300, width: '100%' }}><iframe title={t.name} sandbox="allow-same-origin" srcDoc={t.html} tabIndex={-1} style={{ width: PAGE_PX[f.receiptWidth], height: 640, border: 0, pointerEvents: 'none', transform: `scale(${(f.receiptWidth === '80' ? 0.6 : 0.8)})`, transformOrigin: 'top left' }} /></div></button>))}</div></div>
    <div className="flex gap-2"><Btn kind="primary" disabled={busy} onClick={() => void save()}>Save printing settings</Btn><Btn onClick={() => void test('receipt')}><Receipt size={16} />Print test receipt</Btn><Btn onClick={() => void test('a4')}><FileText size={16} />Print test invoice (A4)</Btn></div>
  </div>;
}
