// Keeps a staff page's figures fresh without making it chatty: it reloads every 10 minutes, but only while that exact page is on screen and
// the app is open, and again when the person comes back to a page that has gone 10 minutes old. There is also a Refresh button for right now.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import * as Router from 'expo-router';
import type { UseQueryResult } from '@tanstack/react-query';
import { updatedAgo } from '@/lib/updated';
import { Button, T } from '@/ui/primitives';

export const LIVE_EVERY_MS = 10 * 60 * 1000;
// whether this page is the one on screen (a tab stays mounted after the person leaves it); outside a navigator, as in some tests, it counts as on screen
const useOnScreen: () => boolean = (Router as { useIsFocused?: () => boolean }).useIsFocused ?? (() => true);

type Q = Pick<UseQueryResult, 'refetch' | 'dataUpdatedAt' | 'isFetching'>;

export function useLive(queries: Q[]) {
  const focused = useOnScreen();
  const [open, setOpen] = useState(() => AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const [now, setNow] = useState(() => Date.now());
  const qs = useRef(queries), loadedAt = useRef(0);
  const live = focused && open;
  // the oldest of the page's loads, so "Updated" never claims more than is true
  const at = queries.length && queries.every((q) => q.dataUpdatedAt) ? Math.min(...queries.map((q) => q.dataUpdatedAt)) : 0;
  const busy = queries.some((q) => q.isFetching);
  useEffect(() => { qs.current = queries; loadedAt.current = at; });

  const refresh = useCallback(async () => { await Promise.all(qs.current.map((q) => q.refetch())); }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setOpen(st === 'active'));
    return () => sub.remove();
  }, []);
  // the page just came back on screen: reload it if it has gone 10 minutes old
  useEffect(() => { if (live && loadedAt.current > 0 && Date.now() - loadedAt.current >= LIVE_EVERY_MS) void refresh(); }, [live, refresh]);
  // while the page is on screen: reload every 10 minutes, and keep the "x min ago" wording current
  useEffect(() => {
    if (!live) return;
    const reload = setInterval(() => { void refresh(); }, LIVE_EVERY_MS), tick = setInterval(() => setNow(Date.now()), 30000);
    for (const t of [reload, tick]) (t as { unref?: () => void }).unref?.();   // a page's timer never keeps a process alive
    return () => { clearInterval(reload); clearInterval(tick); };
  }, [live, refresh]);

  return { refresh, busy, label: updatedAgo(at, now) };
}

// "Updated 3 min ago" and the Refresh button, for a page's actions
export function LiveBar({ live }: { live: { refresh: () => void; busy: boolean; label: string } }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <T muted small>{live.label}</T>
      <Button small icon="clock" label="Refresh" busy={live.busy} onPress={live.refresh} />
    </View>
  );
}
