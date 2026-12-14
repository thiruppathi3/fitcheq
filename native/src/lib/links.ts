// The web build understands the same links as the old app: #preview=owner|trainer|member (sample data) and #as=owner|trainer|member
// (pre-fills the trial sign-in). Phones have no address bar, so these are always empty there.
import { Platform } from 'react-native';
import type { PreviewRole } from './mockClient';

const hash = (): string => (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.hash : '');
export const previewFromLocation = (): PreviewRole | null => (hash().match(/preview=(owner|trainer|member)/) || [])[1] as PreviewRole | null ?? null;
// #preview=owner&requests: the owner's sample data starts with some members and a trainer asking to delete their account (FIT-123)
export const sampleRequestsFromLocation = (): boolean => /[#&]requests\b/.test(hash());
const asIn = (h: string): string | null => (h.match(/as=(\w+)/) || [])[1] ?? null;
// also remembered from when the app loaded: it moves to /login before the sign-in screen appears, and the address loses the #as=
const loadedWith = asIn(hash());
export const asFromLocation = (): string | null => asIn(hash()) ?? loadedWith;
export const clearHash = (): void => { if (Platform.OS === 'web' && typeof window !== 'undefined') window.history.replaceState(null, '', window.location.pathname); };
