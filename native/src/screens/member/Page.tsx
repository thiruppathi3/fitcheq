// The scrolling page every member tab sits in. On phones a centred column (max 560 wide, like .member in style.css) with the big header;
// from 900 px up the owner's page: the full width of the main area, padded like .smain, with the 26 px heading (.shead).
import type { ComponentRef, ReactNode, RefObject } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { breakpoints, colors, fw } from '@/theme/tokens';
import { BannerSlot } from '@/screens/BannerSlot';
import { T } from '@/ui/primitives';

export type ScrollRef = RefObject<ComponentRef<typeof ScrollView> | null>;

// `sticky` is a bar that stays at the top of the screen once the heading has scrolled away (the week picker and strip on Diet and Workouts);
// `intro` sits between the heading and that bar. `onBarHeight` and `onBodyY` report where the bar and the content below it are, for scrolling to a spot under the bar.
export function Page({ eyebrow, title, eyebrowColor, sectionFirst, noDeletionBanner, scrollRef, sticky, intro, onBarHeight, onBodyY, children }: { eyebrow?: string; title: string; eyebrowColor?: string; sectionFirst?: boolean; noDeletionBanner?: boolean; scrollRef?: ScrollRef; sticky?: ReactNode; intro?: ReactNode; onBarHeight?: (h: number) => void; onBodyY?: (y: number) => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width > breakpoints.wide;
  const fit = wide ? { width: '100%' as const, maxWidth: 1120 } : undefined;
  const heading = (
    <>
      {noDeletionBanner ? null : <View style={{ marginTop: wide ? 0 : 6 }}><BannerSlot /></View>}
      <View style={{ marginTop: wide ? 0 : 6, marginBottom: wide ? 18 : sectionFirst ? 10 : 14 }}>
        {eyebrow ? <T muted color={eyebrowColor}>{eyebrow}</T> : null}
        <T size={wide ? 26 : 30} weight={700} style={{ marginTop: 2, letterSpacing: wide ? -0.5 : -0.6, fontFamily: fw[700] }}>{title}</T>
      </View>
    </>
  );
  return (
    <View style={{ flex: 1, width: '100%', maxWidth: wide ? undefined : 560, alignSelf: wide ? 'stretch' : 'center', backgroundColor: colors.bg }}>
      <ScrollView ref={scrollRef} stickyHeaderIndices={sticky ? [1] : undefined} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={wide ? { paddingHorizontal: 30, paddingTop: 26, paddingBottom: 48 } : { paddingHorizontal: 16, paddingTop: Math.max(14, insets.top), paddingBottom: 28 }}>
        {/* separate children, not a fragment: the ScrollView keeps its sticky child by position (the second one) */}
        {sticky ? <View style={fit}>{heading}{intro}</View> : null}
        {sticky ? <View onLayout={(e) => onBarHeight?.(e.nativeEvent.layout.height)} style={[fit, { backgroundColor: colors.bg, paddingBottom: 6, zIndex: 2 }]}>{sticky}</View> : null}
        {sticky ? <View onLayout={(e) => onBodyY?.(e.nativeEvent.layout.y)} style={fit}>{children}</View> : <View style={fit}>{heading}{children}</View>}
      </ScrollView>
    </View>
  );
}

// Two columns on wide screens (.mgrid in style.css), one stacked column on phones: `left` first, then `right`.
// `pullLeft` / `pullRight`: that column starts with a Section heading, whose top margin is dropped so both columns start level (.mgrid > div > .sec:first-child).
export function Cols({ left, right, pullLeft, pullRight }: { left: ReactNode; right: ReactNode; pullLeft?: boolean; pullRight?: boolean }) {
  const wide = useWindowDimensions().width > breakpoints.wide;
  if (!wide) return <>{left}{right}</>;
  return <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}><View style={{ flex: 1, minWidth: 0, marginTop: pullLeft ? -14 : 0 }}>{left}</View><View style={{ flex: 1, minWidth: 0, marginTop: pullRight ? -14 : 0 }}>{right}</View></View>;
}
