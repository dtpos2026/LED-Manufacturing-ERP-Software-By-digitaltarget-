/** Money is stored as integer paisa. These helpers are the only place where rupees <-> paisa conversion happens. */
export const toPaisa = (rupees: number): number => Math.round((rupees + Number.EPSILON) * 100);
export const toRupees = (paisa: number): number => paisa / 100;
export const roundQty = (q: number): number => Math.round((q + Number.EPSILON) * 1000) / 1000;
export const formatPKR = (paisa: number): string =>
  'PKR ' + (paisa / 100).toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
