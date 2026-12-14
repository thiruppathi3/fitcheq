// A staff page: the scrolling area with the page heading (.smain and .shead in style.css).
import { useEffect, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { breakpoints, colors } from '@/theme/tokens';
import { T } from '@/ui/primitives';
import { Loading } from '@/ui/staff';
import { useToast } from '@/ui/Toast';
import { BannerSlot } from '../BannerSlot';

export function StaffPage({ title, sub, actions, above, noDeletionBanner, children }: { title: string; sub?: ReactNode; actions?: ReactNode; above?: ReactNode; noDeletionBanner?: boolean; children?: ReactNode }) {
  const wide = useWindowDimensions().width > breakpoints.wide;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={wide ? { paddingTop: 26, paddingHorizontal: 30, paddingBottom: 48 } : { paddingTop: 18, paddingHorizontal: 16, paddingBottom: 40 }}>
      {noDeletionBanner ? null : <BannerSlot />}{/* the app-wide banner, e.g. a trainer's open request to delete their account */}
      {above}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, marginBottom: 18, flexWrap: 'wrap' }}>
        <View style={{ flexShrink: 1 }}>
          <T size={26} weight={700} style={{ letterSpacing: -0.5 }} >{title}</T>
          {sub ? (typeof sub === 'string' ? <T muted style={{ marginTop: 4 }}>{sub}</T> : <View style={{ marginTop: 4, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>{sub}</View>) : null}
        </View>
        {actions ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', flexShrink: 1, maxWidth: '100%' }}>{actions}</View> : null}
      </View>
      {children}
    </ScrollView>
  );
}

// A page whose data loads first: "Loading…" meanwhile, and the web app's "Something went wrong" page if a query fails.
export function Loaded({ title, queries, children }: { title: string; queries: Pick<UseQueryResult, 'isPending' | 'error'>[]; children: () => ReactNode }) {
  const { fail } = useToast();
  const error = queries.find((q) => q.error)?.error;
  useEffect(() => { if (error) fail(error); }, [error, fail]);
  if (error) return <StaffPage title="Something went wrong" sub="Please refresh the page." />;
  if (queries.some((q) => q.isPending)) return <StaffPage title={title}><Loading /></StaffPage>;
  return <>{children()}</>;
}
