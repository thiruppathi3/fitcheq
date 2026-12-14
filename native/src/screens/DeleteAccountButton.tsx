// The "Delete account" button on the Gym tab, for members and trainers (FIT-123). Once a request is waiting for the owner the button is
// greyed out and says so, so nobody sends a second one; the page behind it already shows the request as sent.
// The frames (member layout, staff shell) read the person's request once and share it here; a screen drawn on its own sees no request.
import { createContext, useContext, type ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import type { DeletionRequest } from '@/data/types';
import { requestedOn } from '@/lib/deletion';
import { Button, T } from '@/ui/primitives';
import { useMyDeletionRequest } from './useMyDeletionRequest';

const Ctx = createContext<DeletionRequest | null>(null);

export function MyDeletionRequestProvider({ children }: { children: ReactNode }) {
  const { data } = useMyDeletionRequest();
  return <Ctx.Provider value={data ?? null}>{children}</Ctx.Provider>;
}

export function DeleteAccountButton() {
  const router = useRouter(), request = useContext(Ctx);
  if (request?.status === 'pending') {
    return (
      <View style={{ marginTop: 10, gap: 6 }}>
        <Button kind="danger" label="Deletion requested" disabled />
        <T muted small>{'You asked on ' + requestedOn(request.requested_at) + '. It is waiting for your gym owner. To stop it, ask your gym owner to ignore the request.'}</T>
      </View>
    );
  }
  return <View style={{ marginTop: 10 }}><Button kind="danger" label="Delete account" onPress={() => router.navigate('/delete-account' as never)} /></View>;
}
