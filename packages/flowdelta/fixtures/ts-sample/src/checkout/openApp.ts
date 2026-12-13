import { checkStock as inStock } from '@/lib/stock';

declare function useCallback<T>(fn: T, deps: unknown[]): T;

/** @step Refresh the prices  @layer business */
export const refreshPrices = useCallback(async () => { /* reload */ }, []);

/**
 * @flow Open the app  @feature Checkout  @actor Shopper, Admin  @trigger route "/"
 * Everyone opens the same app; what they land on depends on who they are.
 */
export async function openApp(go: (page: string) => void, wiring: { load: () => Promise<void> }) {
  inStock();
  await refreshPrices();
  void wiring.load();   // @calls lib/a.ts#load  @for Shopper
  void wiring.load();   // @calls lib/b.ts#load  @for Admin
  // @outcome ok The shop front opens  @for Shopper
  // @outcome ok The admin desk opens  @for Admin
  go('home');
}
