import { z } from 'zod';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a 6-digit HEX colour like #3C096C');

/** Per-company branding. Stored at themes/{companyId}; `version` increases on every save. */
export const ThemeConfigSchema = z.object({
  presetId: z.enum(['dt-purple', 'vibrant-red', 'vibrant-orange-dark', 'vibrant-orange', 'corporate-blue', 'emerald-green', 'modern-dark', 'custom']),
  mode: z.enum(['light', 'dark']).default('light'),
  primary: hex,
  secondary: hex,
  background: hex,
  sidebar: hex,
  text: hex,
  appName: z.string().min(1).max(80),
  footerText: z.string().max(160).default('Powered by Digital Target'),
  loginTitle: z.string().max(80).default(''),
  loginSubtitle: z.string().max(160).default(''),
  logoUrl: z.string().url().nullable().default(null),
  /** One of the three approved screen designs. Colours are independent of the layout. */
  dashboardLayout: z.enum(['vibrant-light', 'vibrant-dark', 'simple']).default('vibrant-light'),
  brandName: z.string().min(1).max(40).default('DIGITAL TARGET'),
  brandTagline: z.string().max(60).default('Software & Technologies'),
  headerSlogan: z.string().max(60).default(''),
  /** Whose logo and name appear in the corner, on the sign-in screen and on printed papers: the theme's own brand, or the customer's company. */
  brandSource: z.enum(['theme', 'company']).default('theme'),
});
export type ThemeConfig = z.infer<typeof ThemeConfigSchema>;

export const ThemeDocSchema = z.object({
  companyId: z.string().min(1),
  version: z.number().int().nonnegative(),
  config: ThemeConfigSchema,
  updatedAt: z.number(),
  updatedBy: z.string(),
});
export type ThemeDoc = z.infer<typeof ThemeDocSchema>;

const base = { mode: 'light' as const, footerText: 'Powered by Digital Target', loginTitle: '', loginSubtitle: '', logoUrl: null, dashboardLayout: 'vibrant-light' as const, brandName: 'VIBRANT', brandTagline: 'LED Lights | ERP System', headerSlogan: 'Live in innovation', brandSource: 'theme' as const };

export const THEME_PRESETS: Record<Exclude<ThemeConfig['presetId'], 'custom'>, ThemeConfig> = {
  'dt-purple':           { ...base, presetId: 'dt-purple', primary: '#3C096C', secondary: '#7B2CBF', background: '#F4F2F8', sidebar: '#240046', text: '#1F1B2D', appName: 'VIBRANT LED Manufacturing & Accounts ERP' },
  'vibrant-red':         { ...base, presetId: 'vibrant-red', primary: '#D90F18', secondary: '#111111', background: '#F3F4F7', sidebar: '#0E0E10', text: '#1A1A1A', appName: 'VIBRANT LED Manufacturing & Accounts ERP', dashboardLayout: 'vibrant-light', brandName: 'VIBRANT', brandTagline: 'LED Lights | ERP System', headerSlogan: 'Live in innovation' },
  'vibrant-orange-dark': { ...base, presetId: 'vibrant-orange-dark', mode: 'dark', primary: '#F57C00', secondary: '#FFB74D', background: '#161616', sidebar: '#0B0B0B', text: '#F5F5F5', appName: 'VIBRANT LED Manufacturing & Accounts ERP', dashboardLayout: 'vibrant-dark', brandName: 'VIBRANT', brandTagline: 'LED Manufacturing & Accounts ERP' },
  'vibrant-orange':      { ...base, presetId: 'vibrant-orange', primary: '#F57C00', secondary: '#111111', background: '#F7F7F8', sidebar: '#12151C', text: '#1A1A1A', appName: 'VIBRANT LED ERP System', dashboardLayout: 'simple', brandName: 'VIBRANT', brandTagline: 'LED Lights' },
  'corporate-blue':      { ...base, presetId: 'corporate-blue', primary: '#1D4ED8', secondary: '#0EA5E9', background: '#F3F6FB', sidebar: '#0F2A5C', text: '#0F172A', appName: 'VIBRANT LED Manufacturing & Accounts ERP', dashboardLayout: 'vibrant-light' },
  'emerald-green':       { ...base, presetId: 'emerald-green', primary: '#059669', secondary: '#10B981', background: '#F2F8F5', sidebar: '#064E3B', text: '#0B1F18', appName: 'VIBRANT LED Manufacturing & Accounts ERP', dashboardLayout: 'simple' },
  'modern-dark':         { ...base, presetId: 'modern-dark', mode: 'dark', primary: '#8B5CF6', secondary: '#22D3EE', background: '#0F1117', sidebar: '#0A0C12', text: '#E5E7EB', appName: 'VIBRANT LED Manufacturing & Accounts ERP', dashboardLayout: 'vibrant-dark' },
};

export const DEFAULT_THEME: ThemeConfig = THEME_PRESETS['dt-purple'];
