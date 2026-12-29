import { toPaisa } from '@/components/kit';

/**
 * One item line: pieces x price per piece = total. Type the price and the total follows; type the total and the price per piece is worked out
 * with decimals (like Vyapar), while the total you typed stays exact. Prices are kept in paisa with decimals, so 3 pieces for 1,000.00 is
 * 333.3333 each and still totals exactly 1,000.00.
 */
export interface PriceLine { qty: string; rate: string; tot?: string; exact?: number }
export const toRate = (s: string) => Math.round(Number(s || 0) * 100 * 1e6) / 1e6;
export const rateText = (paisa: number) => String(Number((paisa / 100).toFixed(4)));
export const lineRate = (l: PriceLine) => l.exact ?? toRate(l.rate);
export const lineAmount = (l: PriceLine) => (Number(l.qty) > 0 ? Math.round(Number(l.qty) * lineRate(l)) : l.tot ? toPaisa(l.tot) : 0);
export const amountText = (l: PriceLine) => (l.tot !== undefined ? l.tot : Number(l.qty) > 0 && (l.rate || l.exact !== undefined) ? (lineAmount(l) / 100).toFixed(2) : '');
export const fromRateDb = (qty: number, ratePaisa: number): PriceLine => ({ qty: String(qty), rate: rateText(ratePaisa), exact: ratePaisa });
export function onQty(l: PriceLine, v: string): PriceLine {
  const n = { ...l, qty: v };
  if (l.tot !== undefined && l.exact === undefined && Number(v) > 0 && l.tot !== '') { n.exact = toPaisa(l.tot) / Number(v); n.rate = rateText(n.exact); n.tot = undefined; }
  else if (l.exact !== undefined) n.tot = undefined;
  return n;
}
export const onRate = (l: PriceLine, v: string): PriceLine => ({ ...l, rate: v, exact: undefined, tot: undefined });
export function onTotal(l: PriceLine, v: string): PriceLine {
  const q = Number(l.qty);
  if (v === '') return { ...l, tot: '', exact: undefined, rate: '' };
  if (!(q > 0)) return { ...l, tot: v, exact: undefined };
  const exact = toPaisa(v) / q; return { ...l, tot: v, exact, rate: rateText(exact) };
}
