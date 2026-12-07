import { useState } from 'react';
import { Upload, Download, FileSpreadsheet } from 'lucide-react';
import { Btn, Modal, useToast } from '@/components/kit';
import { call } from '@/lib/api';

export type ImportKind = 'suppliers' | 'customers' | 'rawMaterials' | 'products' | 'bom';
interface Res { total: number; created: number; skipped: number; failed: number; problems: { row: number; message: string }[]; missingColumns: string[]; ignoredColumns: string[] }
interface Pick { token: string; file: string; preview: Res }

/** Bulk import in three plain steps: 1) download the Excel template, 2) fill it and choose it, 3) check the preview and press Import. */
export function ImportButton({ kind, label, onDone }: { kind: ImportKind; label: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  return <><Btn onClick={() => setOpen(true)}><Upload size={16} />Import from Excel</Btn>{open && <ImportDialog kind={kind} label={label} onClose={() => setOpen(false)} onDone={onDone} />}</>;
}
function ImportDialog({ kind, label, onClose, onDone }: { kind: ImportKind; label: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast(); const [busy, setBusy] = useState(false); const [pick, setPick] = useState<Pick | null>(null); const [done, setDone] = useState<Res | null>(null); const [err, setErr] = useState('');
  const guard = async (fn: () => Promise<void>) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const template = () => guard(async () => { const r = await call<{ file?: string; canceled?: boolean }>('import:template', { kind }); if (r.file) toast(`Template saved: ${r.file}`); });
  const choose = () => guard(async () => { const r = await call<Pick & { canceled?: boolean }>('import:pick', { kind }); if (!r.canceled) { setPick(r); setDone(null); } });
  const commit = () => guard(async () => { const r = await call<Res>('import:commit', { token: pick!.token }); setDone(r); setPick(null); onDone(); toast(`${r.created} ${label.toLowerCase()} added`); });
  const R = done ?? pick?.preview;
  return <Modal wide title={`Import ${label} from Excel`} onClose={onClose} footer={<><Btn onClick={onClose}>{done ? 'Close' : 'Cancel'}</Btn>{pick && <Btn kind="primary" disabled={busy || pick.preview.created === 0 || pick.preview.missingColumns.length > 0} onClick={() => void commit()}>Import {pick.preview.created} {label.toLowerCase()}</Btn>}</>}>
    <ol className="text-sm space-y-3 mb-4">
      <li><b>1. Get the template.</b> An Excel file with the right columns and example rows. Excel (.xlsx) and CSV both work.<div className="mt-2"><Btn disabled={busy} onClick={() => void template()}><Download size={16} />Download template</Btn></div></li>
      <li><b>2. Fill it and choose it.</b> Delete the example rows, paste your own list, save the file.<div className="mt-2"><Btn kind="primary" disabled={busy} onClick={() => void choose()}><FileSpreadsheet size={16} />Choose file…</Btn>{pick && <span className="ml-3 text-muted">{pick.file}</span>}</div></li>
      <li><b>3. Check and import.</b> Nothing is saved until you press Import.</li>
    </ol>
    {err && <div className="text-red-600 text-sm mb-3">{err}</div>}
    {R && <div className="border border-line rounded-xl p-4 text-sm">
      <div className="flex gap-6 mb-2"><span>Rows read: <b>{R.total}</b></span><span className="text-emerald-700">{done ? 'Added' : 'Will be added'}: <b>{R.created}</b></span><span className="text-amber-700">Already exist (skipped): <b>{R.skipped}</b></span><span className={R.failed ? 'text-red-600' : ''}>Problems: <b>{R.failed}</b></span></div>
      {R.missingColumns.length > 0 && <div className="text-red-600 mb-2">The file has no column for: <b>{R.missingColumns.join(', ')}</b>. Use the template.</div>}
      {R.ignoredColumns.length > 0 && <div className="text-muted mb-2">Columns not used: {R.ignoredColumns.join(', ')}</div>}
      {R.problems.length > 0 && <div className="max-h-40 overflow-auto"><div className="font-semibold mb-1">Rows with problems (these are left out, the rest import normally)</div>{R.problems.slice(0, 50).map((p, i) => <div key={i} className="text-red-600">Row {p.row}: {p.message}</div>)}{R.problems.length > 50 && <div className="text-muted">…and {R.problems.length - 50} more</div>}</div>}
    </div>}
  </Modal>;
}
