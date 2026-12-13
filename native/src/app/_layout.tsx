import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Text, View } from 'react-native';
import * as Sentry from '@sentry/react-native';
import { Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold, useFonts } from '@expo-google-fonts/inter';
import { SessionProvider, useSession } from '@/session/Session';
import { ToastProvider } from '@/ui/Toast';
import { PreviewBar } from '@/screens/PreviewBar';
import { colors } from '@/theme/tokens';
import { initLogging, log } from '@/lib/log';

initLogging();          // before anything draws, so start-up problems are caught too

// Shows the right part of the app for whoever is signed in. Anything else redirects to the first allowed screen.
/** @step Pick the app for this role  @layer client   Members get the member app; owners and trainers get the staff app. */
export function Gate() {
  const { status, me, preview } = useSession();
  const role = me?.profile.role;
  // which screen is open, by route pattern ("/(staff)/members/[id]"), never by the real ids or names in the address
  const route = '/' + useSegments().join('/');
  useEffect(() => { log.screen(route); }, [route]);
  if (status === 'loading') return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}><ActivityIndicator color={colors.muted} /></View>;
  // @calls StaffHome  @for Owner, Trainer
  // @calls MemberLayout  @for Member
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {preview ? <PreviewBar /> : null}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Protected guard={status === 'out'}><Stack.Screen name="login" /></Stack.Protected>
        <Stack.Protected guard={status === 'in' && role === 'member'}><Stack.Screen name="(member)" /></Stack.Protected>
        <Stack.Protected guard={status === 'in' && role !== 'member'}><Stack.Screen name="(staff)" /></Stack.Protected>
      </Stack>
    </View>
  );
}

// reports a crash in the whole app, then offers a way back. (Pages inside the app have their own, smaller error screens.)
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> | void }) {
  useEffect(() => { log.error('ui.app_crashed', error); }, [error]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.bg }}>
      <Text style={{ fontSize: 20, fontWeight: '700', marginBottom: 8 }}>Something went wrong</Text>
      <Text style={{ marginBottom: 16, textAlign: 'center' }}>Please try again. If it keeps happening, tell your gym.</Text>
      <Text accessibilityRole="button" onPress={() => { void retry(); }} style={{ fontWeight: '700', textDecorationLine: 'underline' }}>Try again</Text>
    </View>
  );
}

function RootLayout() {
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => log.event('app.state', { state }));   // foreground / background
    return () => sub.remove();
  }, []);
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: 1 } },
    queryCache: new QueryCache({ onError: (error, query) => log.warn('query.failed', { query: String(query.queryKey[0]), error }) }),
  }));
  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={client}>
        <SessionProvider>
          <ToastProvider>
            <StatusBar style="dark" />
            <Gate />
          </ToastProvider>
        </SessionProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

// Wrap records taps (as breadcrumbs of component types only: labels can be people's names) and reports crashes
export default Sentry.wrap(RootLayout, { touchEventBoundaryProps: { labelName: 'fq-no-label' } });
