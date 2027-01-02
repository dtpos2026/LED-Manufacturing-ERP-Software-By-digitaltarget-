import { longDate } from './format';
import { CONTACT } from '../branding.contact';

/** Self-contained HTML documents (invoices, receipts, ledgers, reports). The same HTML is shown in the preview, sent to the printer, and saved as PDF / PNG,
 *  so what you preview is exactly what you get. Every document carries the customer's own company branding; a small "Powered by Digital Target" line stays at the bottom. */
export type Page = 'A4' | 'A4L' | '80' | '58';
export interface Company { name?: string | null; tagline?: string | null; address?: string | null; phone?: string | null; email?: string | null; ntn?: string | null; logo?: string | null }
export interface Look { accent: string; bw: boolean }
export interface PrintPrefs { docPrinter: string; receiptPrinter: string; receiptWidth: '80' | '58'; receiptTemplate: number; receiptBw: boolean; docBw: boolean; silent: boolean; copies: number; receiptNote: string; showLogo: boolean }
export const DEFAULT_PREFS: PrintPrefs = { docPrinter: '', receiptPrinter: '', receiptWidth: '80', receiptTemplate: 1, receiptBw: false, docBw: false, silent: false, copies: 1, receiptNote: 'Thank you for your business!', showLogo: true };
export const PAGE_PX: Record<Page, number> = { A4: 794, A4L: 1123, '80': 302, '58': 219 };

export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const money = (paisa: number) => ((paisa || 0) / 100).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Price per piece: shows the extra decimals only when the price has them (e.g. 333.3333), so qty x price always agrees with the printed total. */
const rateF = (paisa: number) => Number.isInteger(paisa || 0) ? money(paisa) : ((paisa || 0) / 100).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const qtyF = (n: number) => (Math.round((n || 0) * 1000) / 1000).toLocaleString('en-PK');
const nl = (s: unknown) => esc(s).replace(/\n/g, '<br>');
const cleanLogo = (l?: string | null) => (l && /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(l) ? l : '');
/** The built-in vector marks as an image, so printed papers can carry the theme's logo too. */
export const markDataUrl = (vMark: boolean, color: string) => 'data:image/svg+xml;base64,' + btoa(vMark ? `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><path d="M3 16 L16 16 L32 46 L48 16 L61 16 L36 62 L28 62 Z" fill="${color}"/><path d="M16 16 L32 46 L28 62 L3 16 Z" fill="#000" opacity=".22"/><path d="M40 1 L26 22 H34 L28 36 L47 13 H37 Z" fill="#fff"/></svg>` : `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><path fill="${color}" d="M6 6h26v26zM32 6h26v26zM6 32h26v26zM32 32h26v26z"/></svg>`);
const credit = `Powered by Digital Target${CONTACT.phones[0] ? ' · ' + CONTACT.phones[0] : ''}`;
const nowStamp = () => new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const ink = (l: Look) => (l.bw ? '#000' : l.accent);
const wrap = (title: string, css: string, body: string, l: Look) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#111}${l.bw ? 'html{filter:grayscale(1) contrast(1.15)}' : ''}
body{font-family:"Segoe UI",Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
img{max-width:100%}table{border-collapse:collapse;width:100%}tr{page-break-inside:avoid}thead{display:table-header-group}
@page{margin:0}${css}</style></head><body>${body}</body></html>`;

/* ---------------------------------------------------------------- A4 (invoices) ---------------------------------------------------------------- */
const A4_CSS = (a: string) => `
.pg{padding:14mm 13mm 12mm}
.hd{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;padding-bottom:12px;border-bottom:4px solid ${a}}
.brand{display:flex;gap:14px;align-items:center}.brand img{max-height:74px;max-width:150px;object-fit:contain}
.cn{font-size:25px;font-weight:800;color:${a};line-height:1.1;letter-spacing:.2px}.tg{font-size:12px;color:#555;margin-top:2px}.ct{font-size:11.5px;color:#333;margin-top:5px;line-height:1.5}
.dt{text-align:right}.kind{display:inline-block;background:${a};color:#fff;font-weight:800;letter-spacing:1.5px;font-size:12.5px;padding:5px 14px;border-radius:5px}
.no{font-size:19px;font-weight:800;margin-top:7px}.meta{font-size:12px;color:#333;margin-top:2px}
.rev{color:#c00;font-weight:900;font-size:18px;border:2px solid #c00;display:inline-block;padding:1px 9px;margin-top:6px;transform:rotate(-4deg)}
.boxes{display:flex;gap:14px;margin:14px 0}.box{flex:1;border:1px solid #d9d9e3;border-radius:7px;padding:9px 12px;font-size:12.5px;line-height:1.5}
.lb{font-size:10px;text-transform:uppercase;letter-spacing:1.2px;color:#777;margin-bottom:2px}.bn{font-weight:800;font-size:15px}
table.it th{background:${a};color:#fff;font-size:11.5px;text-align:left;padding:7px 8px}table.it td{padding:7px 8px;font-size:12.5px;border-bottom:1px solid #e6e6ee;vertical-align:top}
table.it tr:nth-child(even) td{background:#f8f8fb}.r{text-align:right!important;font-variant-numeric:tabular-nums}
.tot{display:flex;justify-content:flex-end;margin-top:12px}.tot table{width:290px}.tot td{padding:4px 8px;font-size:13px}.tot tr.g td{font-size:16px;font-weight:800;border-top:2px solid ${a};color:${a}}.tot tr.b td{font-weight:800}
.words{margin-top:10px;font-size:12px;color:#333}.terms{margin-top:16px;padding-top:9px;border-top:1px solid #ccc;font-size:10.5px;line-height:1.55;color:#333}.terms b{font-size:11.5px}
.ur{direction:rtl;font-family:"Noto Nastaliq Urdu","Jameel Noori Nastaleeq","Segoe UI",serif;font-size:12.5px;margin-top:6px;line-height:2}
.sig{display:flex;justify-content:space-between;margin-top:46px;font-size:11.5px}.sig div{width:170px;border-top:1px solid #000;text-align:center;padding-top:4px}
.ft{margin-top:18px;border-top:3px solid ${a};padding-top:7px;display:flex;justify-content:space-between;font-size:10.5px;color:#555}.ft b{color:${a}}`;
function header(co: Company, kind: string, no: string, date: string, extra = '') {
  const logo = cleanLogo(co.logo);
  const contact = [co.address, co.phone && 'Tel: ' + co.phone, co.email, co.ntn && 'NTN: ' + co.ntn].filter(Boolean).map(esc).join(' &nbsp;·&nbsp; ');
  return `<div class="hd"><div class="brand">${logo ? `<img src="${logo}">` : ''}<div><div class="cn">${esc(co.name || 'Your Company')}</div>${co.tagline ? `<div class="tg">${esc(co.tagline)}</div>` : ''}<div class="ct">${contact}</div></div></div>
  <div class="dt"><div class="kind">${esc(kind)}</div><div class="no">${esc(no)}</div><div class="meta">${esc(date)}</div>${extra}</div></div>`;
}
const footer = (co: Company) => `<div class="ft"><span>${esc(co.name || '')} · Printed ${esc(nowStamp())}</span><span><b>${esc(credit)}</b></span></div>`;

export function saleInvoiceHtml(s: any, co: Company, look: Look, o: { showWarranty?: boolean; lang?: string } = {}): string {
  const a = ink(look), w = o.showWarranty !== false, lang = o.lang ?? 'both', lines: any[] = s.lines ?? [];
  const head = ['#', 'Description', ...(w ? ['Batch', 'Expiry'] : []), 'Qty', 'Rate', 'Amount'];
  const rows = lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td>${w ? `<td>${esc(l.batch_no ?? '')}</td><td>${l.printed_expiry_date ? esc(longDate(l.printed_expiry_date)) : ''}</td>` : ''}<td class="r">${qtyF(l.qty)}</td><td class="r">${rateF(l.rate)}</td><td class="r">${money(l.amount)}</td></tr>`).join('');
  const bal = (s.total ?? 0) - (s.settled ?? s.paid_amount ?? 0);
  const terms = (s.terms_snapshot_en || s.terms_snapshot_ur) ? `<div class="terms"><b>Terms &amp; Conditions</b>${lang !== 'ur' && s.terms_snapshot_en ? `<div>${nl(s.terms_snapshot_en)}</div>` : ''}${lang !== 'en' && s.terms_snapshot_ur ? `<div class="ur">${nl(s.terms_snapshot_ur)}</div>` : ''}</div>` : '';
  const body = `<div class="pg">${header(co, 'SALES INVOICE', s.invoice_no, longDate(s.invoice_date), s.status === 'REVERSED' ? '<div class="rev">REVERSED</div>' : '')}
  <div class="boxes"><div class="box"><div class="lb">Bill to</div><div class="bn">${esc(s.customer_name)}</div>${[s.customer_phone, s.customer_address].filter(Boolean).map(esc).join('<br>')}</div>
  <div class="box" style="max-width:230px"><div class="lb">Payment</div><div class="bn">${bal <= 0 ? 'PAID' : (s.settled ?? s.paid_amount) > 0 ? 'PARTIAL' : 'UNPAID'}</div>Balance due: <b>Rs ${money(bal)}</b></div></div>
  <table class="it"><thead><tr>${head.map((h, i) => `<th class="${i >= head.length - 3 ? 'r' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
  <div class="tot"><table><tr><td>Subtotal</td><td class="r">${money(s.subtotal)}</td></tr>${s.discount > 0 ? `<tr><td>Discount</td><td class="r">-${money(s.discount)}</td></tr>` : ''}<tr class="g"><td>Total (PKR)</td><td class="r">${money(s.total)}</td></tr><tr><td>Received</td><td class="r">${money(s.settled ?? s.paid_amount)}</td></tr><tr class="b"><td>Balance due</td><td class="r">${money(bal)}</td></tr></table></div>
  ${terms}<div class="sig"><div>Customer signature</div><div>Authorised signature</div></div>${footer(co)}</div>`;
  return wrap('Invoice ' + s.invoice_no, A4_CSS(a), body, look);
}
export function purchaseInvoiceHtml(d: any, co: Company, look: Look): string {
  const a = ink(look), lines: any[] = d.lines ?? [], due = (d.total ?? 0) - (d.settled ?? d.paid_amount ?? 0);
  const rows = lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td class="r">${qtyF(l.qty)} ${esc(l.unit)}</td><td class="r">${rateF(l.rate)}</td><td class="r">${money(l.amount)}</td><td class="r">${money(l.freight_alloc)}</td><td class="r">${money(Math.round((l.amount + l.freight_alloc) / (l.qty || 1)))}</td></tr>`).join('');
  const body = `<div class="pg">${header(co, 'PURCHASE INVOICE', d.invoice_no, longDate(d.invoice_date), d.status === 'REVERSED' ? '<div class="rev">REVERSED</div>' : '')}
  <div class="boxes"><div class="box"><div class="lb">Supplier</div><div class="bn">${esc(d.supplier_name)}</div></div><div class="box" style="max-width:230px"><div class="lb">Payment</div><div class="bn">${esc(String(d.payment_status ?? '').replace(/_/g, ' '))}</div>Due: <b>Rs ${money(due)}</b></div></div>
  <table class="it"><thead><tr><th>#</th><th>Material</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th><th class="r">Freight share</th><th class="r">Landed / unit</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="tot"><table><tr><td>Subtotal</td><td class="r">${money(d.subtotal)}</td></tr><tr><td>Freight</td><td class="r">${money(d.freight)}</td></tr><tr class="g"><td>Total (PKR)</td><td class="r">${money(d.total)}</td></tr><tr><td>Paid</td><td class="r">${money(d.settled ?? d.paid_amount)}</td></tr><tr class="b"><td>Due</td><td class="r">${money(due)}</td></tr></table></div>
  <div class="sig"><div>Prepared by</div><div>Authorised signature</div></div>${footer(co)}</div>`;
  return wrap('Purchase ' + d.invoice_no, A4_CSS(a), body, look);
}

/* ---------------------------------------------------------------- ledgers & reports (any table) ---------------------------------------------------------------- */
export interface TableData { heading?: string; headers: string[]; rows: string[][]; align: ('l' | 'r')[]; foot?: string[][] }
export interface TableDoc { title: string; sub?: string; tables: TableData[]; notes?: string[] }
export function tableDocHtml(d: TableDoc, co: Company, look: Look, page: Page = 'A4'): string {
  const a = ink(look), fs = page === 'A4L' ? 11.5 : 12;
  const css = A4_CSS(a) + `.pg{padding:12mm 11mm}table.dt{margin-top:12px}table.dt th{background:${a};color:#fff;font-size:${fs - 0.5}px;text-align:left;padding:6px 7px;white-space:nowrap}table.dt td{padding:5px 7px;font-size:${fs}px;border-bottom:1px solid #e6e6ee}table.dt tr:nth-child(even) td{background:#f8f8fb}table.dt tfoot td{font-weight:800;border-top:2px solid ${a};background:#fff!important}.h3{font-weight:800;font-size:14px;margin-top:16px;color:${a}}.nt{font-size:11.5px;color:#222;margin-top:10px;white-space:pre-line;line-height:1.7}`;
  const tbl = d.tables.map((t) => `${t.heading ? `<div class="h3">${esc(t.heading)}</div>` : ''}<table class="dt"><thead><tr>${t.headers.map((h, i) => `<th class="${t.align[i] === 'r' ? 'r' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.length ? t.rows.map((r) => `<tr>${r.map((c, i) => `<td class="${t.align[i] === 'r' ? 'r' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${t.headers.length}" style="text-align:center;color:#777;padding:18px">No records</td></tr>`}</tbody>${t.foot?.length ? `<tfoot>${t.foot.map((r) => `<tr>${r.map((c, i) => `<td class="${t.align[i] === 'r' ? 'r' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tfoot>` : ''}</table>`).join('');
  const logo = cleanLogo(co.logo), contact = [co.address, co.phone && 'Tel: ' + co.phone, co.email, co.ntn && 'NTN: ' + co.ntn].filter(Boolean).map(esc).join(' &nbsp;·&nbsp; ');
  const body = `<div class="pg"><div class="hd"><div class="brand">${logo ? `<img src="${logo}">` : ''}<div><div class="cn">${esc(co.name || 'Your Company')}</div>${co.tagline ? `<div class="tg">${esc(co.tagline)}</div>` : ''}<div class="ct">${contact}</div></div></div>
  <div class="dt"><div class="kind">${esc(d.title.toUpperCase())}</div>${d.sub ? `<div class="meta" style="margin-top:7px;font-size:12.5px">${esc(d.sub)}</div>` : ''}<div class="meta">Printed ${esc(nowStamp())}</div></div></div>
  ${tbl}${(d.notes ?? []).map((n) => `<div class="nt">${esc(n)}</div>`).join('')}${footer(co)}</div>`;
  return wrap(d.title, css, body, look);
}
/** Reads the tables inside an on-screen `.print-area` so every ledger/report can be branded and printed the same way. */
export function scrapeTables(root: Element): TableData[] {
  const out: TableData[] = [];
  root.querySelectorAll('table').forEach((t) => {
    const hd = Array.from(t.querySelectorAll('thead th')); if (!hd.length) return;
    const txt = (c: Element) => ((c as HTMLElement).innerText ?? c.textContent ?? '').replace(/\s+/g, ' ').trim();
    const isR = (c: Element) => c.classList.contains('r') || c.classList.contains('text-right') || getComputedStyle(c).textAlign === 'right';
    const rows = Array.from(t.querySelectorAll('tbody tr')).map((r) => Array.from(r.children).map(txt)).filter((r) => !(r.length === 1));
    const foot = Array.from(t.querySelectorAll('tfoot tr')).map((r) => Array.from(r.children).map(txt));
    out.push({ headers: hd.map(txt), rows, align: hd.map((h) => (isR(h) ? 'r' : 'l')), foot });
  });
  return out;
}

/* ---------------------------------------------------------------- thermal receipts: 5 designs x (80 mm | 58 mm) ---------------------------------------------------------------- */
export const RECEIPT_TEMPLATES = [{ id: 1, name: 'Classic', hint: 'Typewriter style, dashed lines' }, { id: 2, name: 'Modern', hint: 'Clean, with a strong total box' }, { id: 3, name: 'Compact', hint: 'Short and economical on paper' }, { id: 4, name: 'Bold Banner', hint: 'Solid header, easy to read' }, { id: 5, name: 'Elegant', hint: 'Centered, serif, refined' }];
interface RcOpt { template: number; width: '80' | '58'; bw: boolean; accent: string; note: string; showLogo: boolean }
export function receiptHtml(s: any, co: Company, o: RcOpt): string {
  const N = o.width === '58', W = N ? 219 : 302, f = N ? 10.5 : 12, a = o.bw ? '#000' : o.accent, logo = o.showLogo ? cleanLogo(co.logo) : '', lines: any[] = s.lines ?? [];
  const bal = (s.total ?? 0) - (s.settled ?? s.paid_amount ?? 0), when = `${longDate(s.invoice_date)} ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  const info = [co.address, co.phone && 'Tel: ' + co.phone, co.ntn && 'NTN: ' + co.ntn].filter(Boolean).map(esc).join('<br>');
  const tot = (big: string) => `${s.discount > 0 ? `<div class="row"><span>Subtotal</span><span>${money(s.subtotal)}</span></div><div class="row"><span>Discount</span><span>-${money(s.discount)}</span></div>` : ''}${big}<div class="row"><span>Paid</span><span>${money(s.settled ?? s.paid_amount)}</span></div>${bal > 0 ? `<div class="row b"><span>Balance due</span><span>${money(bal)}</span></div>` : bal < 0 ? `<div class="row"><span>Change</span><span>${money(-bal)}</span></div>` : ''}`;
  const cust = s.customer_name && !/^walk/i.test(s.customer_name) ? `<div>Customer: ${esc(s.customer_name)}</div>` : '';
  const base = `body{width:${W}px;margin:0 auto;padding:${N ? 6 : 8}px ${N ? 6 : 9}px 10px;font-size:${f}px;line-height:1.35}.c{text-align:center}.row{display:flex;justify-content:space-between;gap:6px}.b{font-weight:700}.lg{display:block;margin:0 auto 4px;max-height:${N ? 44 : 56}px;max-width:${N ? 150 : 200}px;object-fit:contain}.cr{margin-top:8px;text-align:center;font-size:${f - 2.5}px;color:#444}`;
  let css = '', body = '';
  const item1 = (l: any) => `<div class="it"><div>${esc(l.name)}</div><div class="row"><span>${qtyF(l.qty)} x ${rateF(l.rate)}</span><span>${money(l.amount)}</span></div></div>`;
  if (o.template === 1) {
    css = `body{font-family:"Courier New",Consolas,monospace}.nm{font-size:${f + 4}px;font-weight:800}.d{border-top:1px dashed #000;margin:6px 0}.it{margin-bottom:3px}.tt{font-size:${f + 3}px;font-weight:800}`;
    body = `<div class="c">${logo ? `<img class="lg" src="${logo}">` : ''}<div class="nm">${esc(co.name || '')}</div>${co.tagline ? `<div>${esc(co.tagline)}</div>` : ''}<div>${info}</div></div><div class="d"></div><div class="row"><span>${esc(s.invoice_no)}</span><span>${esc(when)}</span></div>${cust}<div class="d"></div>${lines.map(item1).join('')}<div class="d"></div>${tot(`<div class="row tt"><span>TOTAL</span><span>Rs ${money(s.total)}</span></div>`)}<div class="d"></div><div class="c">${esc(o.note)}</div>`;
  } else if (o.template === 2) {
    css = `body{font-family:"Segoe UI",Arial,sans-serif}.hd{display:flex;gap:7px;align-items:center;justify-content:center;text-align:left}.hd img{max-height:${N ? 36 : 46}px;max-width:${N ? 60 : 80}px}.nm{font-size:${f + 4}px;font-weight:800;color:${a}}.tag{display:block;text-align:center;background:${a};color:#fff;font-weight:700;letter-spacing:2px;padding:2px 0;margin:7px 0;font-size:${f - 1}px}table{width:100%;border-collapse:collapse}td,th{padding:2px 0;vertical-align:top}th{text-align:left;border-bottom:1.5px solid #000;font-size:${f - 1}px}.r{text-align:right}.tb{background:${a};color:#fff;padding:6px 8px;margin:6px 0;display:flex;justify-content:space-between;font-weight:800;font-size:${f + 4}px}tr.l td{border-bottom:1px dotted #bbb}`;
    body = `<div class="hd">${logo ? `<img src="${logo}">` : ''}<div><div class="nm">${esc(co.name || '')}</div><div style="font-size:${f - 1.5}px">${info}</div></div></div><span class="tag">RECEIPT</span><div class="row"><span><b>${esc(s.invoice_no)}</b></span><span>${esc(when)}</span></div>${cust}
    <table style="margin-top:6px"><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Amount</th></tr></thead><tbody>${lines.map((l) => `<tr class="l"><td>${esc(l.name)}<div style="font-size:${f - 2}px;color:#555">@ ${rateF(l.rate)}</div></td><td class="r">${qtyF(l.qty)}</td><td class="r">${money(l.amount)}</td></tr>`).join('')}</tbody></table>${tot(`<div class="tb"><span>TOTAL</span><span>Rs ${money(s.total)}</span></div>`)}<div class="c" style="margin-top:6px">${esc(o.note)}</div>`;
  } else if (o.template === 3) {
    css = `body{font-family:Arial,sans-serif;font-size:${f - 1}px}.nm{font-weight:800;font-size:${f + 1.5}px}table{width:100%;border-collapse:collapse}td{padding:1px 0;vertical-align:top}.r{text-align:right;white-space:nowrap}.d{border-top:1px solid #000;margin:4px 0}`;
    body = `<div class="c"><div class="nm">${esc(co.name || '')}</div><div style="font-size:${f - 2.5}px">${[co.phone, co.address].filter(Boolean).map(esc).join(' · ')}</div></div><div class="d"></div><div class="row"><span>${esc(s.invoice_no)}</span><span>${esc(when)}</span></div>${cust}<div class="d"></div>
    <table>${lines.map((l, i) => `<tr><td>${i + 1}. ${esc(l.name)}</td><td class="r">${qtyF(l.qty)}x${rateF(l.rate)}</td><td class="r"><b>${money(l.amount)}</b></td></tr>`).join('')}</table><div class="d"></div>${tot(`<div class="row b" style="font-size:${f + 2}px"><span>TOTAL</span><span>Rs ${money(s.total)}</span></div>`)}<div class="c" style="margin-top:4px">${esc(o.note)}</div>`;
  } else if (o.template === 4) {
    css = `body{font-family:"Segoe UI",Arial,sans-serif;padding:0}.top{background:${a};color:#fff;text-align:center;padding:9px 6px}.top img{max-height:${N ? 40 : 50}px;filter:${o.bw ? 'none' : 'drop-shadow(0 0 2px #fff)'};background:#fff;border-radius:4px;padding:2px;margin-bottom:3px}.nm{font-size:${f + 5}px;font-weight:900;letter-spacing:1px;text-transform:uppercase}.in{padding:6px ${N ? 6 : 9}px}table{width:100%;border-collapse:collapse}th{background:#000;color:#fff;font-size:${f - 1.5}px;padding:3px 4px;text-align:left}td{padding:3px 4px;border-bottom:1px solid #999;vertical-align:top}.r{text-align:right}.tb{background:#000;color:#fff;padding:7px 8px;margin:6px 0;display:flex;justify-content:space-between;font-weight:900;font-size:${f + 5}px}.bx{border:2px solid #000;padding:4px 6px;margin:6px 0}`;
    body = `<div class="top">${logo ? `<img src="${logo}"><br>` : ''}<div class="nm">${esc(co.name || '')}</div>${co.tagline ? `<div style="font-size:${f - 1.5}px">${esc(co.tagline)}</div>` : ''}<div style="font-size:${f - 1.5}px;margin-top:2px">${info}</div></div><div class="in"><div class="bx"><div class="row"><b>${esc(s.invoice_no)}</b><span>${esc(when)}</span></div>${cust}</div>
    <table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amt</th></tr></thead><tbody>${lines.map((l) => `<tr><td>${esc(l.name)}</td><td class="r">${qtyF(l.qty)}</td><td class="r">${rateF(l.rate)}</td><td class="r">${money(l.amount)}</td></tr>`).join('')}</tbody></table>${tot(`<div class="tb"><span>TOTAL</span><span>Rs ${money(s.total)}</span></div>`)}<div class="c b">${esc(o.note)}</div></div>`;
  } else {
    css = `body{font-family:Georgia,"Times New Roman",serif}.nm{font-size:${f + 5}px;font-weight:700;letter-spacing:1px;color:${a}}.orn{letter-spacing:6px;color:${a}}.dbl{border-top:3px double #000;margin:7px 0}.it{margin-bottom:3px}.ld{display:flex;align-items:flex-end;gap:3px}.ld i{flex:1;border-bottom:1px dotted #555;margin-bottom:3px}.tt{font-size:${f + 4}px;font-weight:700;color:${a}}`;
    body = `<div class="c">${logo ? `<img class="lg" src="${logo}">` : ''}<div class="nm">${esc(co.name || '')}</div>${co.tagline ? `<div style="font-style:italic">${esc(co.tagline)}</div>` : ''}<div class="orn">✦ ✦ ✦</div><div style="font-size:${f - 1}px">${info}</div></div><div class="dbl"></div><div class="row"><span>No. ${esc(s.invoice_no)}</span><span>${esc(when)}</span></div>${cust}<div class="dbl"></div>
    ${lines.map((l) => `<div class="it"><div>${esc(l.name)}</div><div class="ld"><span style="font-size:${f - 1}px">${qtyF(l.qty)} × ${rateF(l.rate)}</span><i></i><span>${money(l.amount)}</span></div></div>`).join('')}<div class="dbl"></div>${tot(`<div class="row tt"><span>Total</span><span>Rs ${money(s.total)}</span></div>`)}<div class="dbl"></div><div class="c" style="font-style:italic">${esc(o.note)}</div>`;
  }
  return wrap('Receipt ' + s.invoice_no, base + css, body + `<div class="cr">${esc(credit)}</div>`, { accent: a, bw: o.bw });
}
export const sampleSale = () => ({ invoice_no: 'POS-00128', invoice_date: new Date().toISOString().slice(0, 10), customer_name: 'Walk-in customer', subtotal: 1290000, discount: 40000, total: 1250000, paid_amount: 1500000, status: 'POSTED',
  lines: [{ name: 'LED Bulb 9W Warm White', qty: 4, rate: 25000, amount: 100000 }, { name: 'LED Tube Light 18W', qty: 2, rate: 85000, amount: 170000 }, { name: 'Flood Light 50W', qty: 1, rate: 320000, amount: 320000 }, { name: 'Panel Light 24W', qty: 2, rate: 350000, amount: 700000 }] });
