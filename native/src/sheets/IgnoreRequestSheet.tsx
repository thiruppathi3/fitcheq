// "Ignore <name>'s request?": the owner leaves the account as it is. The person sees once that it was ignored, then the red banner goes.
import { useState } from 'react';
import { View } from 'react-native';
import { ignoreDeletionRequest } from '@/data/deletion';
import type { Profile } from '@/data/types';
import { Sheet } from '@/ui/Sheet';
import { Button, T } from '@/ui/primitives';
import { useToast } from '@/ui/Toast';

export function IgnoreRequestSheet({ person: p, onClose, onIgnored }: { person: Profile; onClose: () => void; onIgnored: () => void }) {
  const { toast, fail } = useToast();
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try { await ignoreDeletionRequest(p.id); onClose(); toast('Request ignored'); onIgnored(); } catch (e) { fail(e); setBusy(false); }
  }
  return (
    <Sheet title={'Ignore ' + p.full_name + '’s request?'} onClose={onClose}>
      <T>Their account stays as it is. They will see once that you ignored their request to delete it, and can ask again later.</T>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
        <Button kind="dark" label="Ignore request" busy={busy} onPress={go} />
        <Button label="Cancel" onPress={onClose} />
      </View>
    </Sheet>
  );
}
