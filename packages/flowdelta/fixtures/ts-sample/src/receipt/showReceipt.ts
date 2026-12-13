/**
 * @flow Show a receipt  @feature Checkout  @actor Shopper  @trigger route "/receipt"
 */
export function showReceipt(show: (m: string) => void) {
  show('Receipt'); // @outcome ok The receipt opens
}
