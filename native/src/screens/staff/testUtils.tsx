// Shared set-up for the staff screen tests: signs in with sample data, fixes the clock to Sunday 6 Dec 2026 10:00, sets the window width.
import { act, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect, useRef, type ReactNode } from 'react';
import { Dimensions } from 'react-native';
import type { PreviewRole } from '@/lib/mockClient';
import { SessionProvider, useSession } from '@/session/Session';
import { ToastProvider } from '@/ui/Toast';
import { StaffProvider } from './StaffContext';

export const FAKE = { now: new Date(2026, 11, 6, 10, 0, 0), doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] as never };
const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
export const setWidth = (width: number) => { Dimensions.set({ window: { width, height: 900, scale: 1, fontScale: 1 }, screen: { width, height: 900, scale: 1, fontScale: 1 } }); };

function Boot({ role, children }: { role: PreviewRole; children: ReactNode }) {
  const { status, startPreview } = useSession(), started = useRef(false);
  useEffect(() => { if (status === 'out' && !started.current) { started.current = true; void startPreview(role); } }, [status, startPreview, role]);
  return status === 'in' ? <>{children}</> : null;
}

// show a staff screen as this role, at this window width, and wait for `ready` text to appear
export async function mountStaff(role: PreviewRole, node: ReactNode, ready: string, width = 1280) {
  setWidth(width);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });   // returned, so a test can reload what a screen shows after changing the sample data
  await render(
    <SafeAreaProvider initialMetrics={frame}>
      <QueryClientProvider client={client}>
        <SessionProvider><ToastProvider><Boot role={role}><StaffProvider>{node}</StaffProvider></Boot></ToastProvider></SessionProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await screen.findByText(ready, {}, { timeout: 15000 });
  return client;
}
export const resize = async (width: number) => { await act(async () => { setWidth(width); }); };
