// A place at the top of every page for a banner that belongs to the whole app (today: the request to delete an account, FIT-123).
// The app's frames (member and staff layouts) fill it; a page drawn on its own, as the tests do, has nothing there.
import { createContext, useContext, type ReactNode } from 'react';

const Slot = createContext<ReactNode>(null);
export const BannerSlotProvider = Slot.Provider;
export const BannerSlot = () => <>{useContext(Slot)}</>;
