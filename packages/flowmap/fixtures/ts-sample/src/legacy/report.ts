// An older report with its own untagged calculateTaxes: it must not be mistaken for the step in lib/price.
function calculateTaxes(n: number): number { return n; }

/** @flow Print a tax report  @feature Checkout  @actor Admin  @trigger command "print report" */
export function printReport(n: number) {
  console.log(calculateTaxes(n)); // @outcome ok The report is printed
}
