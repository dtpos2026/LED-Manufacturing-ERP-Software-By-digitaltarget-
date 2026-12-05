import { ipcMain } from 'electron';
import { z } from 'zod';
import { ThemeConfigSchema } from '@dt/contracts';
import type { Db } from '../db/database';
import { CHANNELS, type Channel, type IpcResult } from '../../shared/channels';
import { dashboardSummary } from '../services/dashboard';

type Handler = (db: Db, payload: unknown) => unknown;

const handlers: Record<Channel, Handler> = {
  'app:info': () => ({ name: 'LED Bulb Manufacturing ERP', version: process.env.npm_package_version ?? '0.1.0', developer: 'Digital Target - Software & Technologies' }),
  'dashboard:summary': (db, payload) => dashboardSummary(db, undefined, z.object({ range: z.enum(['month', 'week']).default('month') }).parse(payload ?? {}).range),
  'settings:get': (db) => {
    const row = db.prepare('SELECT name, tagline, address, phone, theme_json AS themeJson FROM company_settings WHERE id=1').get() as Record<string, unknown>;
    const m = Object.fromEntries((db.prepare(`SELECT key, value FROM app_meta WHERE key IN ('plan_name','plan_price')`).all() as { key: string; value: string }[]).map((r) => [r.key, r.value]));
    return { ...row, plan: m.plan_name ? { name: m.plan_name, price: Number(m.plan_price ?? 0) } : null };
  },
  'settings:saveTheme': (db, payload) => {
    const theme = ThemeConfigSchema.parse(payload);
    db.prepare(`UPDATE company_settings SET theme_json=?, updated_at=datetime('now') WHERE id=1`).run(JSON.stringify(theme));
    return theme;
  },
};

export function registerIpc(db: Db): void {
  for (const ch of CHANNELS) {
    ipcMain.handle(ch, (_e, payload: unknown): IpcResult<unknown> => {
      try { return { ok: true, data: handlers[ch](db, payload) }; }
      catch (err) {
        const msg = err instanceof z.ZodError ? err.issues.map((i) => i.message).join('; ') : (err as Error).message;
        return { ok: false, error: msg };
      }
    });
  }
}
