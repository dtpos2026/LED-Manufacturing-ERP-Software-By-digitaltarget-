import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Counts from 0 to `value` with ease-out. Re-runs when the value changes. */
export function useCountUp(value: number, ms = 1100): number {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (reduced()) { setV(value); return; }
    const start = performance.now(), a = from.current; let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms), e = 1 - Math.pow(1 - p, 3);
      setV(a + (value - a) * e); if (p < 1) raf = requestAnimationFrame(tick); else from.current = value;
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return v;
}
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) { return <>{format(useCountUp(value))}</>; }

/** Staggered entrance. `i` = order in the page; each step adds 70ms. */
export function Reveal({ i = 0, className = '', children }: { i?: number; className?: string; children: ReactNode }) {
  return <div className={`reveal ${className}`} style={{ '--i': i } as CSSProperties}>{children}</div>;
}

/** Width animates from 0 after first paint. */
export function useMounted(delay = 80) {
  const [m, setM] = useState(false);
  useEffect(() => { const t = setTimeout(() => setM(true), delay); return () => clearTimeout(t); }, [delay]);
  return m;
}
