// The top of both template editors: which template is open, its name, and Delete (pressed twice, as a template is a week of work).
import { useState } from 'react';
import { View } from 'react-native';
import { Field, SelectField } from '@/ui/Field';
import { Button } from '@/ui/primitives';

export function TemplateBar({ templates, sel, onSel, name, onName, onDelete }: {
  templates: { id: string; name: string }[]; sel: string; onSel: (id: string) => void; name: string; onName: (v: string) => void; onDelete: () => void;
}) {
  const [sure, setSure] = useState(false);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 12, marginBottom: 12 }}>
      <SelectField label="Template" value={sel} options={[['', 'New template'], ...templates.map((t) => [t.id, t.name] as const)]} onChange={onSel} style={{ minWidth: 220, flexGrow: 1, maxWidth: 320 }} />
      <Field label="Template name" value={name} onChangeText={onName} placeholder="e.g. Weight loss" style={{ minWidth: 220, flexGrow: 1, maxWidth: 320 }} />
      {sel ? <Button kind="danger" label={sure ? 'Delete for good?' : 'Delete'} onPress={() => (sure ? onDelete() : setSure(true))} /> : null}
    </View>
  );
}

// another template of this gym already has the name (the database refuses it too)
export const nameTaken = (templates: { id: string; name: string }[], name: string, sel: string) =>
  templates.some((t) => t.id !== sel && t.name.trim().toLowerCase() === name.trim().toLowerCase());
