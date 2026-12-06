import { BrowserWindow, dialog, app, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

/** Paper sizes. Width in CSS px (96 dpi) is what the HTML documents are laid out for: 80 mm = 302 px, 58 mm = 219 px, A4 = 794 x 1123 px. */
export type Page = 'A4' | 'A4L' | '80' | '58';
export const PAGE_PX: Record<Page, number> = { A4: 794, A4L: 1123, '80': 302, '58': 219 };
const MM_PER_PX = 25.4 / 96;
export interface DocIn { html: string; page: Page; bw?: boolean; name?: string }
export interface PrintOpts { printer?: string; silent?: boolean; copies?: number }

const clean = (s: string) => String(s || 'document').replace(/[^\w.-]+/g, '_').slice(0, 80);

/** Renders the document in a hidden window so print / PDF / PNG all use exactly the same HTML as the on-screen preview. */
async function render(d: DocIn): Promise<{ win: BrowserWindow; height: number }> {
  const w = new BrowserWindow({ show: false, width: PAGE_PX[d.page], height: 40, useContentSize: true, minHeight: 0, backgroundColor: '#FFFFFF', webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true, offscreen: false } });
  // Printed papers never need scripts, network or navigation: lock the page down so a crafted name/remark can never run code.
  const lock = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:">`;
  const html = /<head[^>]*>/i.test(d.html) ? d.html.replace(/<head[^>]*>/i, (m) => m + lock) : lock + d.html;
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const url = 'data:text/html;charset=utf-8;base64,' + Buffer.from(html, 'utf8').toString('base64');
  try { await w.loadURL(url); } catch { await new Promise((r) => setTimeout(r, 200)); await w.loadURL(url); }   // one retry: a window created right after another was destroyed can fail its first load
  await w.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(()=>0) : 0').catch(() => 0);
  await new Promise((r) => setTimeout(r, 120));   // let images decode
  const height = Number(await w.webContents.executeJavaScript('Math.ceil(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight))')) || 800;
  return { win: w, height };
}
const sizeFor = (page: Page, h: number) => page === '80' || page === '58'
  ? { width: (page === '80' ? 80 : 58) * 1000, height: Math.max(60, Math.ceil(h * MM_PER_PX) + 6) * 1000 }   // roll paper: as long as the content (microns)
  : undefined;

export async function printDoc(d: DocIn, o: PrintOpts): Promise<{ ok: boolean; reason?: string }> {
  const { win, height } = await render(d);
  try {
    return await new Promise((resolve) => win.webContents.print({
      silent: !!o.silent, deviceName: o.printer || '', printBackground: true, color: !d.bw, copies: Math.min(20, Math.max(1, o.copies ?? 1)), landscape: d.page === 'A4L',
      margins: { marginType: 'none' }, ...(sizeFor(d.page, height) ? { pageSize: sizeFor(d.page, height)! } : { pageSize: 'A4' as const }),
    }, (ok, reason) => resolve({ ok, reason: ok ? undefined : reason })));
  } finally { win.destroy(); }
}

async function toPdf(d: DocIn): Promise<Buffer> {
  const { win, height } = await render(d);
  try {
    const s = sizeFor(d.page, height);
    return await win.webContents.printToPDF({ printBackground: true, landscape: d.page === 'A4L', margins: { marginType: 'none' }, pageSize: s ? { width: s.width / 25400, height: s.height / 25400 } : 'A4' });
  } finally { win.destroy(); }
}
async function toPng(d: DocIn): Promise<Buffer> {
  const { win, height } = await render(d);
  try {
    const px = PAGE_PX[d.page], scale = 2;
    win.webContents.setZoomFactor(scale); win.setContentSize(px * scale, Math.min(16000, height + 2) * scale);
    await new Promise((r) => setTimeout(r, 250));
    return (await win.webContents.capturePage()).toPNG();
  } finally { win.destroy(); }
}

/** Asks where to save, writes the file, returns its path (or canceled). */
async function save(parent: BrowserWindow | undefined, kind: 'pdf' | 'png', name: string, make: () => Promise<Buffer>): Promise<{ file?: string; canceled?: boolean }> {
  const def = path.join(app.getPath('documents'), `${clean(name)}.${kind}`);
  const r = parent ? await dialog.showSaveDialog(parent, { title: kind === 'pdf' ? 'Save PDF' : 'Save picture (PNG)', defaultPath: def, filters: [{ name: kind.toUpperCase(), extensions: [kind] }] }) : await dialog.showSaveDialog({ defaultPath: def });
  if (r.canceled || !r.filePath) return { canceled: true };
  fs.writeFileSync(r.filePath, await make()); return { file: r.filePath };
}
export const savePdf = (parent: BrowserWindow | undefined, d: DocIn) => save(parent, 'pdf', d.name ?? 'document', () => toPdf(d));
export const savePng = (parent: BrowserWindow | undefined, d: DocIn) => save(parent, 'png', d.name ?? 'document', () => toPng(d));
/** For the self-test: renders to bytes without a dialog. */
export const _pdf = toPdf, _png = toPng;
/** Only shows a saved PDF/PNG in its folder - never an arbitrary path. */
export const reveal = (file: string) => { if (path.isAbsolute(file) && /\.(pdf|png)$/i.test(file) && fs.existsSync(file)) shell.showItemInFolder(file); };

export async function listPrinters(win: BrowserWindow) {
  const ps = await win.webContents.getPrintersAsync();
  return ps.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!p.isDefault, status: p.status }));
}
