// Builds docs/USER-GUIDE-ILLUSTRATED.pdf (+ .html): bilingual (English | اردو) guide with annotated screenshots.
// Run: node docs/guide/build-illustrated.mjs   (needs Playwright; screenshots are in docs/guide/shots)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { S, RULES } from './illustrated-content.mjs'; import { CONTACT } from './content.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '..');
const b64 = (f) => fs.readFileSync(path.join(here, f)).toString('base64');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const FONT = `@font-face{font-family:'DT Nastaliq';font-weight:400;src:url(data:font/woff2;base64,${b64('noto-nastaliq-urdu-arabic-400-normal.woff2')}) format('woff2')}@font-face{font-family:'DT Nastaliq';font-weight:700;src:url(data:font/woff2;base64,${b64('noto-nastaliq-urdu-arabic-700-normal.woff2')}) format('woff2')}`;
const img = (n) => `data:image/jpeg;base64,${fs.readFileSync(path.join(here, 'shots', n + '.jpg')).toString('base64')}`;
const mark = '<svg width="64" height="64" viewBox="0 0 64 64"><path fill="#fff" d="M6 6h26v26zM32 6h26v26zM6 32h26v26zM32 32h26v26z"/></svg>';
const urN = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
let sn = 0;
const secs = S.map((s) => {
  sn++;
  const figs = s.figs.map((f) => `<figure><div class="cap"><span>${esc(f.cap[0])}</span><span class="ur">${esc(f.cap[1])}</span></div><img src="${img(f.img)}"><div class="legend">${f.items.map((it, i) => `<div class="row"><div class="en"><b class="n${f.plain ? ' dot' : ''}">${f.plain ? '•' : i + 1}</b>${esc(it[0])}</div><div class="ur"><b class="n${f.plain ? ' dot' : ''}">${f.plain ? '•' : urN(i + 1)}</b>${esc(it[1])}</div></div>`).join('')}</div></figure>`).join('');
  const more = (s.more || []).map((m) => `<div class="row note"><div class="en">${esc(m[0])}</div><div class="ur">${esc(m[1])}</div></div>`).join('');
  return `<section id="${s.id}"><h2><span>${sn}. ${esc(s.t[0])}</span><span class="ur">${urN(sn)}. ${esc(s.t[1])}</span></h2><div class="row intro"><div class="en">${esc(s.intro[0])}</div><div class="ur">${esc(s.intro[1])}</div></div>${figs}${more}</section>`;
}).join('');
const rules = RULES.map((r) => `<div class="rule"><h3><span>${esc(r[0])}</span><span class="ur">${esc(r[1])}</span></h3><div class="row"><div class="en"><ul>${r[2].map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div><div class="ur"><ul>${r[3].map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div></div>`).join('');
const toc = S.map((s, i) => `<li><a href="#${s.id}"><span>${i + 1}. ${esc(s.t[0])}</span><span class="ur">${esc(s.t[1])} .${urN(i + 1)}</span></a></li>`).join('');
const phones = CONTACT.phones.map((p) => `<span dir="ltr">${p}</span>`).join(' · ');
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>User Guide — LED Manufacturing ERP</title><style>${FONT}
@page{size:A4;margin:11mm 10mm 13mm}
*{box-sizing:border-box}body{margin:0;font-family:'Segoe UI',Arial,sans-serif;color:#1f1530;font-size:10.2pt;line-height:1.5}
.ur{direction:rtl;text-align:right;font-family:'Jameel Noori Nastaleeq','DT Nastaliq',serif;line-height:2.15;font-size:10.6pt}
.cover{height:272mm;background:linear-gradient(150deg,#2a0650,#3C096C 45%,#7B2FBE);color:#fff;border-radius:6mm;padding:26mm 18mm;display:flex;flex-direction:column;justify-content:space-between;page-break-after:always;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.cover h1{font-size:30pt;margin:10mm 0 2mm;line-height:1.2}.cover .ur.t{font-size:24pt;line-height:1.9}.cover p{opacity:.88;margin:2mm 0}.cover .meta{font-size:10pt;opacity:.9;line-height:1.9}
.toc{page-break-after:always}.toc h2,section h2{color:#3C096C;border-bottom:2px solid #7B2FBE;padding-bottom:2mm;display:flex;justify-content:space-between;align-items:baseline;font-size:15pt;margin:0 0 3mm}
section h2 .ur{font-size:15pt}.toc ol{list-style:none;padding:0;margin:0}.toc li a{display:flex;justify-content:space-between;padding:1.6mm 0;border-bottom:1px dotted #cdb8e6;color:#3C096C;text-decoration:none}
section{margin:0 0 6mm;break-before:page}section h2{break-after:avoid}.row{display:flex;gap:6mm;margin:1.4mm 0;break-inside:avoid}.row>div{flex:1 1 0;min-width:0}.row.intro{background:#f3e8ff;border-radius:2mm;padding:2.5mm 4mm}
figure{margin:3mm 0 4mm;break-inside:avoid}.cap{display:flex;justify-content:space-between;background:#3C096C;color:#fff;padding:1.2mm 4mm;border-radius:2mm 2mm 0 0;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact}.cap .ur{font-size:10.5pt;line-height:1.8}
figure img{width:100%;display:block;border:1px solid #c9b3e3;border-top:0}.legend{margin-top:2mm}
.n{display:inline-flex;align-items:center;justify-content:center;min-width:5mm;height:5mm;border-radius:50%;background:#e11d48;color:#fff;font-size:8.5pt;margin-inline-end:2mm;vertical-align:1px;-webkit-print-color-adjust:exact;print-color-adjust:exact}.n.dot{background:none;color:#7B2FBE;font-size:12pt}
.row.note{background:#fafafa;border-inline-start:3px solid #7B2FBE;padding:1.5mm 3mm}
.rule h3{display:flex;justify-content:space-between;color:#7B2FBE;font-size:12pt;margin:4mm 0 1mm}.rule ul{margin:0;padding-inline-start:5mm}
.contact{margin-top:6mm;background:#3C096C;color:#fff;border-radius:3mm;padding:5mm;text-align:center;line-height:1.9;-webkit-print-color-adjust:exact;print-color-adjust:exact}.contact .ur{text-align:center}
</style></head><body>
<div class="cover"><div>${mark}<h1>User Guide</h1><div class="ur t">استعمال کی رہنمائی</div><p>LED Manufacturing ERP — Complete software, screen by screen</p><p class="ur">پورا سافٹ ویئر، ایک ایک اسکرین کے ساتھ</p></div>
<div class="meta">Red numbered arrows on each screenshot match the numbered points below it.<br>ہر اسکرین شاٹ پر سرخ نمبر والے تیر نیچے دیے نمبروں سے ملتے ہیں۔<br><br>Developed by <b>Digital Target</b> — Software &amp; Technologies<br>Version 1.7.0 · Screenshots use sample (demo) data</div></div>
<div class="toc"><h2><span>Contents</span><span class="ur">فہرست</span></h2><ol>${toc}<li><a href="#rules"><span>${S.length + 1}. Good practice</span><span class="ur">اچھا طریقہ .${urN(S.length + 1)}</span></a></li></ol></div>
${secs}<section id="rules"><h2><span>${S.length + 1}. Good practice</span><span class="ur">${urN(S.length + 1)}. اچھا طریقہ</span></h2>${rules}
<div class="contact"><b>Need help? / مدد چاہیے؟</b><br>WhatsApp / Call: ${phones}<br><span dir="ltr">${CONTACT.emails.join(' · ')}</span><br><span dir="ltr">${CONTACT.fb} · ${CONTACT.ig}</span></div></section></body></html>`;
fs.writeFileSync(path.join(out, 'USER-GUIDE-ILLUSTRATED.html'), html);
const { createRequire } = await import('node:module'); const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || 'playwright'); const b = await chromium.launch(); const p = await b.newPage();
await p.goto('file://' + path.join(out, 'USER-GUIDE-ILLUSTRATED.html')); await p.evaluate(() => document.fonts.ready);
await p.pdf({ path: path.join(out, 'USER-GUIDE-ILLUSTRATED.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#7B2FBE">Digital Target · LED Manufacturing ERP User Guide · <span class="pageNumber"></span>/<span class="totalPages"></span></div>', margin: { top: '11mm', bottom: '13mm', left: '10mm', right: '10mm' } });
await b.close(); console.log('done');
