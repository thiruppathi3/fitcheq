// What the owner sees when a member or trainer has asked to delete their account (FIT-123): a red label for lists and a red notice with the choices.
import { View } from 'react-native';
import type { DeletionRequest } from '@/data/types';
import { DELETION_DAYS, isOverdue, requestedAgo, requestedOn } from '@/lib/deletion';
import { colors } from '@/theme/tokens';
import { Button, T } from '@/ui/primitives';

const chip = { borderRadius: 99, paddingVertical: 3, paddingHorizontal: 9 } as const;

// One solid red pill that fits on a line: "Deletion requested · 2 days ago", and in a darker red "Overdue request · 9 days ago" once the
// 7 days promised to the person have passed
export function DeletionPill({ r }: { r: DeletionRequest }) {
  const late = isOverdue(r.requested_at);
  return <View style={[chip, { alignSelf: 'flex-start', backgroundColor: late ? '#8d2018' : colors.no }]}><T size={12} weight={600} color="#fff">{(late ? 'Overdue request · ' : 'Deletion requested · ') + requestedAgo(r.requested_at)}</T></View>;
}

// `remove` opens the usual Remove sheet (with its warning that it cannot be undone); `ignore` leaves the account and tells the person
export function DeletionNotice({ name, r, onRemove, onIgnore }: { name: string; r: DeletionRequest; onRemove: () => void; onIgnore: () => void }) {
  return (
    <View style={{ backgroundColor: colors.noTint, borderWidth: 1, borderColor: colors.no, borderRadius: 12, padding: 14, gap: 10, marginBottom: 16 }}>
      <T weight={700} color={colors.no}>{name + ' asked to delete their account'}</T>
      <T size={14}>{'Asked on ' + requestedOn(r.requested_at) + (isOverdue(r.requested_at) ? ' (more than ' + DELETION_DAYS + ' days ago; they were told it takes up to ' + DELETION_DAYS + ' days)' : '. They were told it takes up to ' + DELETION_DAYS + ' days') + '. Removing the account deletes all their data for good. If they asked by mistake, ignore the request and they will be told.'}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button small kind="danger" label="Remove account" onPress={onRemove} />
        <Button small label="Ignore request" onPress={onIgnore} />
      </View>
    </View>
  );
}
