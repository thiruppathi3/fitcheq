import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, useSegments } from 'expo-router';
import { useSession } from '@/session/Session';
import { PreviewBar } from '@/screens/PreviewBar';
import { colors } from '@/theme/tokens';
import { log } from '@/lib/log';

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
        {/* FIT-123: one delete-account page for members and trainers; the owner has none */}
        <Stack.Protected guard={status === 'in' && role !== 'admin'}><Stack.Screen name="delete-account" /></Stack.Protected>
      </Stack>
    </View>
  );
}
