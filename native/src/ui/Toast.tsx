// A short message that fades in above the bottom tabs: 2.2 s for good news, 4.2 s for errors (same timings as the web app).
// While a dialog (Sheet) is open the message is drawn in the dialog's layer instead, in the same place on the screen: a dialog is a layer of its own
// on top of the page, so a message drawn in the page would be hidden behind its dimmed overlay (FIT-149). Only one of the two is ever shown.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fw } from '@/theme/tokens';
import { errorText } from '@/auth/auth';
import { log } from '@/lib/log';

interface ToastApi { toast: (msg: string, bad?: boolean) => void; fail: (e: unknown) => void }
const Ctx = createContext<ToastApi>({ toast: () => {}, fail: () => {} });
type Shown = { msg: string; bad: boolean };
// what a dialog needs: the message being shown, which open dialog is on top (only that one draws it), and a way to say "a dialog is open"
const LayerCtx = createContext<{ shown: Shown | null; top: number | null; newId: () => number; join: (id: number) => () => void } | null>(null);
export const useToast = (): ToastApi => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<Shown | null>(null), [stack, setStack] = useState<number[]>([]);
  const nextId = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const toast = useCallback((msg: string, bad = false) => {
    if (timer.current) clearTimeout(timer.current);
    setT({ msg, bad });
    timer.current = setTimeout(() => setT(null), bad ? 4200 : 2200);
  }, []);
  const fail = useCallback((e: unknown) => { log.warn('ui.error_shown', { error: e instanceof Error ? e : errorText(e) }); toast(errorText(e), true); }, [toast]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const api = useMemo(() => ({ toast, fail }), [toast, fail]);
  const newId = useCallback(() => ++nextId.current, []);
  const join = useCallback((id: number) => { setStack((s) => [...s, id]); return () => setStack((s) => s.filter((x) => x !== id)); }, []);
  const layer = useMemo(() => ({ shown: t, top: stack.length ? stack[stack.length - 1] : null, newId, join }), [t, stack, newId, join]);
  return (
    <Ctx.Provider value={api}>
      <LayerCtx.Provider value={layer}>
        {children}
        {t && stack.length === 0 ? <ToastBubble t={t} wrap={[s.wrap, { bottom: 86 + insets.bottom }]} /> : null}
      </LayerCtx.Provider>
    </Ctx.Provider>
  );
}

function ToastBubble({ t, wrap }: { t: Shown; wrap: StyleProp<ViewStyle> }) {
  return (
    <View pointerEvents="none" style={wrap}>
      <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[s.toast, t.bad && { backgroundColor: colors.no }]}><Text style={s.text}>{t.msg}</Text></View>
    </View>
  );
}

// Drawn by a dialog, in the dialog's own layer and in the usual place: shows the message there for as long as the dialog is open, and hides the page's own meanwhile.
// With one dialog on top of another, only the top one draws it.
export function SheetToast({ open }: { open: boolean }) {
  const layer = useContext(LayerCtx), join = layer?.join;
  const [id] = useState(() => layer?.newId() ?? 0);
  useEffect(() => (open && join ? join(id) : undefined), [open, join, id]);
  if (!open || !layer?.shown || layer.top !== id) return null;
  return <InDialog t={layer.shown} />;
}

function InDialog({ t }: { t: Shown }) {
  const insets = useSafeAreaInsets();   // read only when a message is drawn
  return <ToastBubble t={t} wrap={[s.wrap, { bottom: 86 + insets.bottom }]} />;
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 100 },
  toast: { backgroundColor: 'rgba(22,22,22,0.94)', paddingVertical: 11, paddingHorizontal: 18, borderRadius: 99, maxWidth: '90%' },
  text: { color: '#fff', fontFamily: fw[600], fontSize: 14 },
});
