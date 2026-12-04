import { calculate, cents, sum } from './core.js';

export const units = ['pcs', 'sheets', 'sets', 'sq ft', 'jobs'];
export const charges = ['Design', 'Printing', 'Packing', 'Delivery', 'Installation'];

export function estimateTotals(draft, seller) {
  const gst = draft.scope !== 'non';
  const result = calculate({
    ...draft,
    type: gst ? 'GST' : 'Non-GST',
    profile_id: gst ? Number(draft.scope) : null,
    tax_rule: 'standard',
    items: draft.lines.map(line => ({
      quantity: line.kind === 'charge' ? 1 : line.quantity,
      price: line.price === '' ? 0 : line.price,
      rate: line.rate,
    })),
  }, seller ? [seller] : []);
  const grand = draft.rounding === 'rupee' ? Math.round(result.total) : result.total;
  return {
    ...result,
    taxable: sum(result.items, 'taxable'),
    rounding_adjustment: (cents(grand) - cents(result.total)) / 100,
    grand_total: grand,
  };
}
