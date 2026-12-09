import type { DashboardSummary } from '@shared/channels';
export function mockDashboard(range: 'month' | 'week' = 'month'): DashboardSummary {
  const days = range === 'week' ? ['2026-11-29','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05'] : ['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05'];
  const pick = (a: number[]) => a.slice(-days.length);
  return {
    today: '2026-12-05', rangeStart: days[0], plan: { name: 'Basic Plan', price: 1200000 }, todaySales: 24850000, todayPurchases: 9600000, productionToday: 1240, cashBalance: 182540000,
    salesChangePct: 12, purchasesChangePct: 8,
    assembly: [{ name: 'Body', qty: 12500, min: 2000, unit: 'pcs' }, { name: 'Chip', qty: 15200, min: 1000, unit: 'pcs' }, { name: 'Packing', qty: 18000, min: 1000, unit: 'pcs' }, { name: 'Miscellaneous Material', qty: 7800, min: 5000, unit: 'pcs' }],
    trade: [{ name: 'LED Bulb 9W', qty: 8500, min: 1000, unit: 'pcs' }, { name: 'LED Bulb 12W', qty: 6200, min: 1000, unit: 'pcs' }, { name: 'LED Bulb 15W', qty: 4800, min: 3000, unit: 'pcs' }],
    salesTrend: days.map((day, i) => ({ day, amount: pick([11, 15, 19, 16, 20, 17.5, 24.8])[i] * 1000000 })),
    salesUnitsTrend: days.map((day, i) => ({ day, units: pick([300, 800, 1100, 1000, 1150, 1000, 1240])[i] })),
    productionTrend: days.map((day, i) => ({ day, units: pick([500, 800, 1100, 1000, 1150, 1000, 1240])[i] })),
    recent: [
      { date: '2026-12-05', type: 'Sale', description: 'Sale Invoice #SI-2026-078', amount: 24850000 },
      { date: '2026-12-05', type: 'Purchase', description: 'Purchase #PO-2026-031', amount: 9600000 },
      { date: '2026-12-04', type: 'Production', description: 'Production Batch #PB-012', amount: null },
      { date: '2026-12-04', type: 'Sale', description: 'Sale Invoice #SI-2026-077', amount: 17500000 },
      { date: '2026-12-03', type: 'Return', description: 'Customer Return #R-004', amount: -1200000 },
    ],
    lowStock: [{ name: 'LED Chip 2835', qty: 450, min: 1000 }, { name: 'Packing Box (Small)', qty: 300, min: 1000 }, { name: 'Driver 12W', qty: 120, min: 500 }],
    analysis: { from: days[0], to: '2026-12-05', produced: 5640, reversed: 0, sold: 5190, returned: 40, stockNow: 19500, defective: 25, byProduct: [{ name: 'LED Bulb 9W', produced: 2400, sold: 2100, stock: 8500 }, { name: 'LED Bulb 12W', produced: 2000, sold: 1900, stock: 6200 }], drift: [], health: { total: 11, failed: 0, failedTitles: [] }, check: { orders: 14, mismatched: 0, details: [] } },
    receivables: { total: 41200000, parties: 12 }, payables: { total: 27500000, parties: 8 }, totals: { customers: 12, suppliers: 8 },
  };
}
