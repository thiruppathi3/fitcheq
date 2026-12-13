/** @flow Missing parts  @feature Checkout */
export function brokenFlow() { return 1; }

/** @flow Odd vocabulary  @feature Billing  @actor Visitor  @trigger tap "x" */
export function oddFlow() {
  // @calls load
  return 2; // @outcome ok Done
}
