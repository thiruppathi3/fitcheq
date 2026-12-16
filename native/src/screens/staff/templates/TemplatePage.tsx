// The page both template editors (diet and workout) share: the same buttons at the top, then the template picker, its name and Delete.
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { CopyTemplateSheet } from '@/sheets/CopyTemplateSheet';
import { Button } from '@/ui/primitives';
import { StaffPage } from '../StaffPage';
import { TemplateBar } from './TemplateBar';

export function TemplatePage({ title, sub, tabs, what, templates, sel, onSel, name, onName, onDelete, onCopy, extra, busy, onSave, children }: {
  title: string; sub: string; tabs?: ReactNode; what: string; templates: { id: string; name: string }[]; sel: string; onSel: (id: string) => void;
  name: string; onName: (v: string) => void; onDelete: () => void; onCopy: (id: string) => void; extra?: ReactNode; busy: boolean; onSave: () => void; children: ReactNode;
}) {
  const [copying, setCopying] = useState(false), sources = templates.filter((t) => t.id !== sel);
  return (
    <StaffPage title={title} sub={sub}>
      {tabs}
      {/* under the heading on both pages: beside it they would move with the length of the text and the number of buttons */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        {sel ? <Button label="New template" onPress={() => onSel('')} /> : null}
        {sources.length ? <Button label="Copy from template" onPress={() => setCopying(true)} /> : null}
        {extra}
        <Button kind="dark" label="Save template" busy={busy} onPress={onSave} />
      </View>
      <TemplateBar templates={templates} sel={sel} onSel={onSel} name={name} onName={onName} onDelete={onDelete} />
      {children}
      {copying ? <CopyTemplateSheet sources={sources} what={what} onCopy={onCopy} onClose={() => setCopying(false)} /> : null}
    </StaffPage>
  );
}
