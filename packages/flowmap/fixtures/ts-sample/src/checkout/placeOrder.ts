import { applyDiscounts, calculateItemsSubtotal, calculatePlatformFee, calculateTaxes } from '@/lib/price';
import { saveOrder } from '@/lib/orders';

/**
 * @flow Place an order  @feature Checkout  @actor Shopper  @trigger tap "Place order"  @touches Cart, Order
 * The shopper pays for the cart: the price is worked out, then the order is saved.
 */
export async function placeOrder(cart: { items: { price: number; qty: number }[]; rates: number[]; coupons: string[] }, show: (m: string) => void) {
  if (!cart.items.length) return show('Your cart is empty'); // @outcome error Say the cart is empty  @when cart is empty
  const subtotal = calculateItemsSubtotal(cart.items);
  const taxes = calculateTaxes(subtotal, cart.rates);
  const fee = calculatePlatformFee(subtotal);
  const discount = applyDiscounts(subtotal, cart.coupons);
  try {
    await saveOrder(subtotal + taxes + fee - discount);
  } catch {
    show('Could not save'); // @outcome error Show the error  @when the order was refused
    return;
  }
  // @outcome ok Order placed
  show('Order placed');
  // @links Show a receipt
}
