// Builds docs/USER-GUIDE-EN.html and docs/USER-GUIDE-UR.html (+ PDFs when Playwright is available). Run: node docs/guide/build.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { en, ur, CONTACT } from './content.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '..');
const b64 = (f) => fs.readFileSync(path.join(here, f)).toString('base64');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// Jameel Noori Nastaleeq is used when installed on the computer; otherwise the embedded Noto Nastaliq Urdu is the fallback.
const FONT = `@font-face{font-family:'DT Nastaliq';font-weight:400;src:url(data:font/woff2;base64,${b64('noto-nastaliq-urdu-arabic-400-normal.woff2')}) format('woff2')}@font-face{font-family:'DT Nastaliq';font-weight:700;src:url(data:font/woff2;base64,${b64('noto-nastaliq-urdu-arabic-700-normal.woff2')}) format('woff2')}`;
const mark = '<svg width="54" height="54" viewBox="0 0 64 64"><path fill="#fff" d="M6 6h26v26zM32 6h26v26zM6 32h26v26zM32 32h26v26z"/></svg>';
function page(L, lang) {
  const ur = lang === 'ur'; const ff = ur ? "'Jameel Noori Nastaleeq','DT Nastaliq','Noto Nastaliq Urdu',serif" : "'Segoe UI',Arial,sans-serif";
  const num = (n) => (ur ? String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]) : String(n));
  const sec = (h, body, id) => `<section id="${id}"><h2>${h}</h2>${body}</section>`;
  const intro = L.intro.map(([h, t], i) => sec(`${num(i + 1)}. ${h}`, `<p>${esc(t)}</p>`, `i${i}`)).join('');
  const mods = L.modules.map(([h, what, steps, tip], i) => sec(`${num(i + 1 + L.intro.length)}. ${h}`, `<p>${esc(what)}</p><h3>${L.steps}</h3><ol>${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol><div class="tip"><b>${L.tip}:</b> ${esc(tip)}</div>`, `m${i}`)).join('');
  const lic = sec(`${num(L.intro.length + L.modules.length + 1)}. ${L.licence[0]}`, `<p>${esc(L.licence[1])}</p>`, 'lic');
  const toc = [...L.intro.map((x, i) => [`i${i}`, x[0]]), ...L.modules.map((x, i) => [`m${i}`, x[0]]), ['lic', L.licence[0]]].map(([id, t], i) => `<li><a href="#${id}">${esc(t)}</a></li>`).join('');
  const nums = CONTACT.phones.map((p) => `<span dir="ltr">${p}</span>`).join(' · ');
  return `<!doctype html><html lang="${lang}" dir="${L.dir}"><head><meta charset="utf-8"><title>${esc(L.title)}</title><style>${FONT}
*{box-sizing:border-box}body{margin:0;font-family:${ff};color:#1f1530;line-height:${ur ? 2.3 : 1.65};font-size:${ur ? 17 : 15}px;background:#f5f2fa}
header{background:linear-gradient(135deg,#3C096C,#7B2FBE);color:#fff;padding:36px 48px;display:flex;gap:20px;align-items:center}header h1{margin:0;font-size:${ur ? 26 : 28}px;line-height:1.5}header p{margin:4px 0 0;opacity:.85}
main{max-width:900px;margin:0 auto;padding:28px 24px 60px}nav,section{background:#fff;border-radius:14px;padding:22px 28px;margin:0 0 18px;box-shadow:0 1px 3px #3c096c22;break-inside:avoid}
h2{margin:0 0 8px;color:#3C096C;font-size:${ur ? 22 : 20}px;line-height:1.7}h3{margin:14px 0 4px;font-size:15px;color:#7B2FBE}ol{padding-inline-start:26px;margin:4px 0}li{margin:3px 0}
.tip{margin-top:12px;background:#f3e8ff;border-inline-start:4px solid #7B2FBE;padding:8px 14px;border-radius:8px}nav ol{columns:2;column-gap:36px}nav a{color:#3C096C;text-decoration:none}
footer{background:#3C096C;color:#fff;text-align:center;padding:22px;line-height:2}footer a{color:#e9d5ff}@media print{body{background:#fff}header,footer{-webkit-print-color-adjust:exact;print-color-adjust:exact}section,nav{box-shadow:none;border:1px solid #e6dcf3}}
</style></head><body><header>${mark}<div><h1>${esc(L.title)}</h1><p>${esc(L.sub)}</p></div></header><main><nav><h2>${L.toc}</h2><ol>${toc}</ol></nav>${intro}${mods}${lic}</main>
<footer><b>${L.help}</b><br>WhatsApp / Call: ${nums}<br><span dir="ltr">${CONTACT.emails.join(' · ')}</span><br><span dir="ltr">${CONTACT.fb} · ${CONTACT.ig}</span></footer></body></html>`;
}
fs.writeFileSync(path.join(out, 'USER-GUIDE-EN.html'), page(en, 'en')); fs.writeFileSync(path.join(out, 'USER-GUIDE-UR.html'), page(ur, 'ur'));
console.log('guides written');
try {
  const { chromium } = await import('playwright'); const b = await chromium.launch(); const p = await b.newPage();
  for (const n of ['EN', 'UR']) { await p.goto('file://' + path.join(out, `USER-GUIDE-${n}.html`)); await p.evaluate(() => document.fonts.ready); await p.pdf({ path: path.join(out, `USER-GUIDE-${n}.pdf`), format: 'A4', printBackground: true, margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' } }); }
  await b.close(); console.log('pdfs written');
} catch (e) { console.log('PDF step skipped:', e.message); }
