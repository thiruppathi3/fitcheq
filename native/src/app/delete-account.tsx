// FIT-123: "Delete your account" for a member and for a trainer: one page for both. It sits outside the member and staff frames (like the sign-in page),
// opened from the Gym tab, with a Back link. The root layout lets only a signed-in member or trainer open it.
import { Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { DeleteAccountBody } from '@/screens/DeleteAccountScreen';
import { Page } from '@/screens/member/Page';
import { colors } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import { T } from '@/ui/primitives';

export default function DeleteAccount() {
  const router = useRouter();
  return (
    <Page title="Delete your account" noDeletionBanner>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Gym" onPress={() => router.navigate('/gym' as never)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 14, alignSelf: 'flex-start' }}>
        <Icon name="back" size={18} color={colors.muted} /><T weight={600} muted>Back to Gym</T>
      </Pressable>
      <DeleteAccountBody />
    </Page>
  );
}
export { RouteError as ErrorBoundary } from '@/screens/member/RouteError';
