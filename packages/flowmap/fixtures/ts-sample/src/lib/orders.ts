/** @step Save the order  @layer api */
export async function saveOrder(total: number): Promise<string> {
  return 'order-' + total;
}
