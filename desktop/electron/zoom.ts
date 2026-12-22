import type { BrowserWindow } from 'electron';

/** The UI is designed on a 1600x900 canvas; the window fits it to the screen, and the user's own text-size choice is multiplied on top. */
const BASE_W = 1600, BASE_H = 900;
export const MIN_SCALE = 0.8, MAX_SCALE = 1.6;
let userScale = 1;
export const clampScale = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(n * 100) / 100)) : 1; };
export function fitZoom(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  const [w, h] = win.getContentSize();
  win.webContents.setZoomFactor(Math.min(3, Math.max(0.6, Math.min(w / BASE_W, h / BASE_H) * userScale)));
}
export function setUserScale(win: BrowserWindow, v: unknown): number { userScale = clampScale(v); fitZoom(win); return userScale; }
