/** @flow Save a draft  @feature Checkout  @actor Shopper  @trigger tap "Save draft" */
export function saveDraft(ok: boolean, show: (m: string) => void) {
  if (ok) {
    show('Saved');
    // @outcome ok The draft is saved
  } else {
    show('Not saved'); // @outcome error Say it was not saved  @when it was refused
  }
}
