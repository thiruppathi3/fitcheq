/** @step Add up the items  @layer business */
export function calculateItemsSubtotal(items: { price: number; qty: number }[]): number {
  return items.reduce((sum, i) => sum + i.price * i.qty, 0);
}

/** @step Work out the taxes  @layer business   Each tax rate is applied to the subtotal. */
export function calculateTaxes(subtotal: number, rates: number[]): number {
  return rates.reduce((sum, r) => sum + Math.round(subtotal * r), 0);
}

/**
 * @step Platform fee  @layer business
 * A tiered percentage of the subtotal, capped.
 */
export const calculatePlatformFee = (subtotal: number): number => Math.min(Math.round(subtotal * 0.02), 5000);

/** @step Apply the coupons  @layer business */
export function applyDiscounts(subtotal: number, coupons: string[]): number {
  return coupons.length ? Math.round(subtotal * 0.1) : 0;
}

/** @step Remember a price quote  @layer business */
export function rememberQuote(total: number): number {
  return total;
}
