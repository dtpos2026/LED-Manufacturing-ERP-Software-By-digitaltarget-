import { useEffect, useState } from 'react';

/** Text size / screen zoom chosen by the person (80%–160%). Remembered on this computer. */
const KEY = 'dt_ui_scale', MIN = 0.8, MAX = 1.6, STEP = 0.1;
const clamp = (n: number) => Math.min(MAX, Math.max(MIN, Math.round(n * 100) / 100));
export const getScale = (): number => { try { const v = Number(localStorage.getItem(KEY)); return v ? clamp(v) : 1; } catch { return 1; } };
export function setScale(v: number): number {
  const s = clamp(v); try { localStorage.setItem(KEY, String(s)); } catch { /* still applies for this session */ }
  window.dispatchEvent(new CustomEvent('dt-zoom', { detail: s }));
  void window.erp?.invoke('ui:setScale', { scale: s });
  return s;
}
export const zoomIn = () => setScale(getScale() + STEP), zoomOut = () => setScale(getScale() - STEP), zoomReset = () => setScale(1);
export const ZOOM_LIMITS = { MIN, MAX };

export function useScale(): number {
  const [s, setS] = useState(getScale);
  useEffect(() => { const h = (e: Event) => setS((e as CustomEvent<number>).detail); window.addEventListener('dt-zoom', h); return () => window.removeEventListener('dt-zoom', h); }, []);
  return s;
}
/** Ctrl + / Ctrl - / Ctrl 0 and Ctrl + mouse wheel, like a browser. Also re-applies the saved size when the app starts. */
export function useZoomKeys() {
  useEffect(() => {
    void window.erp?.invoke('ui:setScale', { scale: getScale() });
    const key = (e: KeyboardEvent) => { if (!e.ctrlKey && !e.metaKey) return; if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomIn(); } else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomOut(); } else if (e.key === '0') { e.preventDefault(); zoomReset(); } };
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey) return; e.preventDefault(); if (e.deltaY < 0) zoomIn(); else zoomOut(); };
    window.addEventListener('keydown', key); window.addEventListener('wheel', wheel, { passive: false });
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('wheel', wheel); };
  }, []);
}
