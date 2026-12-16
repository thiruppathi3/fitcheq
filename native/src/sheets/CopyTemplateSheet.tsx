// "Copy from template": puts another template's week on screen, to change and then save. Nothing is written until Save.
import { useState } from 'react';
import { View } from 'react-native';
import { SelectField } from '@/ui/Field';
import { Sheet } from '@/ui/Sheet';
import { Button, T } from '@/ui/primitives';

export function CopyTemplateSheet({ sources, what, onCopy, onClose }: { sources: { id: string; name: string }[]; what: string; onCopy: (id: string) => void; onClose: () => void }) {
  const [id, setId] = useState(sources[0].id);
  return (
    <Sheet title="Copy from template" onClose={onClose}>
      <View style={{ gap: 14, marginTop: 6 }}>
        <T muted small>{what + ' on screen is replaced by the one you pick. Change what differs, then press Save.'}</T>
        <SelectField label="Copy from" value={id} options={sources.map((s) => [s.id, s.name] as const)} onChange={setId} />
        <Button kind="dark" label="Copy" onPress={() => { onCopy(id); onClose(); }} />
      </View>
    </Sheet>
  );
}
