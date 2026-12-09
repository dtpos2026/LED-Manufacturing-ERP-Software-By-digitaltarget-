/** Single allow-list of IPC channels, used by preload (renderer side) and main (handler side). */
/** Channels are declared once, in electron/ipc/registry.ts. The renderer may only send names of this shape; the main process rejects anything not registered. */
export const CHANNEL_PATTERN = /^[a-z]+:[A-Za-z]+$/;
export type Channel = string;
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string };

export type DashboardRange = 'month' | 'week';
export interface DashboardSummary {
  today: string; rangeStart: string; plan: { name: string; price: number } | null;
  todaySales: number; todayPurchases: number; productionToday: number; cashBalance: number;
  salesChangePct: number | null; purchasesChangePct: number | null;
  assembly: StockRow[]; trade: StockRow[];
  salesTrend: { day: string; amount: number }[];
  salesUnitsTrend: { day: string; units: number }[];
  productionTrend: { day: string; units: number }[];
  recent: { date: string; type: 'Sale' | 'Purchase' | 'Production' | 'Return'; description: string; amount: number | null }[];
  lowStock: { name: string; qty: number; min: number }[];
  receivables: { total: number; parties: number };
  payables: { total: number; parties: number };
  totals: { customers: number; suppliers: number };
  analysis: ProductionAnalysis;
}
export interface ProductionAnalysis {
  from: string; to: string; produced: number; reversed: number; sold: number; returned: number; stockNow: number; defective: number;
  byProduct: { name: string; produced: number; sold: number; stock: number }[];
  health: { total: number; failed: number; failedTitles: string[] };
  drift: { wh: string; name: string; shown: number; ledger: number }[];
  check: { orders: number; mismatched: number; details: { orderNo: string; expected: number; ledger: number }[] };
}
export interface StockRow { name: string; qty: number; min: number; unit: string }
