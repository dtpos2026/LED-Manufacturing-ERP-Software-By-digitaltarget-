import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DEFAULT_THEME, THEME_PRESETS, ThemeConfigSchema, type ThemeConfig } from '@dt/contracts';
import { call } from './api';

interface Ctx { theme: ThemeConfig; setTheme: (t: ThemeConfig) => Promise<void>; presets: typeof THEME_PRESETS }
const ThemeCtx = createContext<Ctx>(null!);
export const useTheme = () => useContext(ThemeCtx);

/** Writes a ThemeConfig into CSS variables. Dark mode derives surface/line from the background colour. */
export function applyTheme(t: ThemeConfig) {
  const r = document.documentElement.style, dark = t.mode === 'dark';
  r.setProperty('--primary', t.primary); r.setProperty('--secondary', t.secondary); r.setProperty('--bg', t.background);
  r.setProperty('--sidebar', t.sidebar); r.setProperty('--text', t.text);
  r.setProperty('--surface', dark ? `color-mix(in srgb, ${t.background} 88%, white)` : '#FFFFFF');
  r.setProperty('--line', dark ? 'rgb(255 255 255 / .10)' : '#E5E7EB');
  r.setProperty('--muted', dark ? '#9CA3AF' : '#6B7280');
  r.colorScheme = dark ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, set] = useState<ThemeConfig>(DEFAULT_THEME);
  useEffect(() => {
    const load = () => call<{ themeJson?: string | null }>('settings:get').then((s) => {
      const parsed = s.themeJson ? ThemeConfigSchema.safeParse(JSON.parse(s.themeJson)) : null;
      if (parsed?.success) {   // themes saved before every theme carried the VIBRANT branding: show the VIBRANT lock-up too
        const d = parsed.data, old = d.brandName === 'DIGITAL TARGET' && d.brandTagline === 'Software & Technologies';
        set(old ? { ...d, brandName: 'VIBRANT', brandTagline: 'LED Lights | ERP System', headerSlogan: d.headerSlogan || 'Live in innovation' } : d);
      }
    }).catch(() => undefined);
    void load(); window.addEventListener('dt-theme-changed', load); return () => window.removeEventListener('dt-theme-changed', load);   // Super Admin pushed a new theme
  }, []);
  useEffect(() => applyTheme(theme), [theme]);
  const value = useMemo<Ctx>(() => ({ theme, presets: THEME_PRESETS, setTheme: async (t) => { await call('settings:saveTheme', t); set(t); } }), [theme]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}
