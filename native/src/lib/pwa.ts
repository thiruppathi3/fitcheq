// Web app (PWA) support: registers the service worker and offers "install". Does nothing on iOS/Android builds or in a development run.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

const BASE = process.env.EXPO_BASE_URL ?? '';

export function registerServiceWorker() {
  if (Platform.OS !== 'web' || __DEV__ || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register(BASE + '/sw.js', { scope: BASE + '/' }).catch(() => {});   // the app works the same without it
}

// true when it was opened from the home screen, so there is nothing left to install
export function isInstalled(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches === true || (navigator as { standalone?: boolean }).standalone === true;
}

// iPhone and iPad Safari never offer an install prompt: the person has to use Share > Add to Home Screen
export function isIosBrowser(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const iPad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  return (/iPhone|iPad|iPod/.test(ua) || iPad) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

// Chrome and Edge on Android and desktop tell the page when the app can be installed; `install` opens their prompt
export function useInstallPrompt() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onReady = (e: Event) => { e.preventDefault(); setEvent(e as InstallEvent); };
    const onDone = () => setEvent(null);
    window.addEventListener('beforeinstallprompt', onReady);
    window.addEventListener('appinstalled', onDone);
    return () => { window.removeEventListener('beforeinstallprompt', onReady); window.removeEventListener('appinstalled', onDone); };
  }, []);
  const install = async () => { if (!event) return; await event.prompt(); await event.userChoice; setEvent(null); };
  return { canInstall: event !== null, install };
}
