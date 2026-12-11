import { useEffect, useState } from 'react';
import { call } from './api';
export type UiMode = 'simple' | 'featured';
/** Routes / Accounts tabs / Settings tabs / reports that only appear in Featured (advanced) mode. Complimentary mode keeps the everyday ones. */
export const ADVANCED_ROUTES = ['/warehouses', '/sales-return', '/warranty', '/whatsapp'];
export const ADVANCED_ACCOUNT_TABS = ['ledger', 'day', 'tb', 'journal'];
export const ADVANCED_SETTINGS_TABS = ['closing', 'data', 'health', 'audit'];
export const ADVANCED_REPORTS = ['production', 'wastage', 'defective', 'bs'];

interface Prefs { showWarranty: boolean; mode: UiMode }
let cache: Prefs = { showWarranty: true, mode: 'simple' };
const subs = new Set<(p: Prefs) => void>();
let loading = false;
const load = () => { if (loading) return; loading = true; void call<{ showWarranty?: boolean; uiMode?: UiMode }>('settings:get').then((s) => { cache = { showWarranty: s.showWarranty !== false, mode: s.uiMode === 'featured' ? 'featured' : 'simple' }; subs.forEach((f) => f(cache)); }).catch(() => undefined).finally(() => { loading = false; }); };
if (typeof window !== 'undefined') window.addEventListener('dt-prefs-changed', load);
function usePrefs(): Prefs { const [p, setP] = useState(cache); useEffect(() => { subs.add(setP); load(); return () => { subs.delete(setP); }; }, []); return p; }
/** Complimentary (simple) mode is the default; Featured mode shows everything. */
export function useUiMode(): { mode: UiMode; simple: boolean } { const p = usePrefs(); return { mode: p.mode, simple: p.mode === 'simple' }; }
/** Company preference "Show warranty" (Settings > Company): controls printed invoices and the Warranty menu in both modes. */
export function useShowWarranty(): boolean { return usePrefs().showWarranty; }
/** Batch / printed-expiry inputs on the New-invoice form: Featured mode only (and only when warranty is on). Printed invoices are NOT affected by the mode. */
export function useShowBatchFields(): boolean { const p = usePrefs(); return p.showWarranty && p.mode === 'featured'; }
