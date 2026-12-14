// Gym and hours (owner): name, address, phone, about and the opening hours every member sees in their Gym tab.
// Ported from vGymProfile(), readHours() and saveGym() in js/staff.js.
import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { saveGym } from '@/data/settings';
import { WDL } from '@/lib/dates';
import { hoursSummary, openState, schedOf } from '@/lib/hours';
import { copyMonday, defaultSchedule, readHours, rowsOf, type HourRow } from '@/lib/hoursForm';
import { useSession } from '@/session/Session';
import { breakpoints, colors } from '@/theme/tokens';
import { CheckLine, Field } from '@/ui/Field';
import { TimeField } from '@/ui/TimeField';
import { Banner, Button, T } from '@/ui/primitives';
import { Panel } from '@/ui/staff';
import { useToast } from '@/ui/Toast';
import { StaffPage } from './StaffPage';
import { useStaff } from './StaffContext';

// a time is "changed" (not saved yet) when it differs from the saved one; with nothing saved, every suggested (filled) time counts.
// A day ticked Closed saves no times, so its times are never marked.
const changedTime = (row: HourRow, saved: HourRow | null, f: 'a1' | 'b1' | 'a2' | 'b2') => !row.closed && (saved ? saved[f] !== row[f] : row[f] !== '');
const hasUnsaved = (rows: HourRow[], saved: HourRow[] | null) => rows.some((r, i) => (saved ? saved[i].closed !== r.closed : r.closed) || (['a1', 'b1', 'a2', 'b2'] as const).some((f) => changedTime(r, saved ? saved[i] : null, f)));

// one day: its name, a Closed box, and the morning and evening sessions (.hrow)
// `saved` is what the database holds for this day (null: nothing was ever saved). Whatever differs from it is drawn in red.
function HoursRow({ i, row, saved, onChange }: { i: number; row: HourRow; saved: HourRow | null; onChange: (r: HourRow) => void }) {
  const phone = useWindowDimensions().width <= breakpoints.stack, d = WDL[i];
  const timeChanged = (f: 'a1' | 'b1' | 'a2' | 'b2') => changedTime(row, saved, f);
  const slots = (
    <>
      <View style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }, row.closed && { opacity: 0.35 }]} pointerEvents={row.closed ? 'none' : 'auto'}>
        <TimeField compact clearable hideLabel label={d + ' opens'} value={row.a1} changed={timeChanged('a1')} onChange={(v) => onChange({ ...row, a1: v })} /><T size={12} color="#a1a1a6">to</T>
        <TimeField compact clearable hideLabel label={d + ' closes'} value={row.b1} changed={timeChanged('b1')} onChange={(v) => onChange({ ...row, b1: v })} />
      </View>
      <View style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }, row.closed && { opacity: 0.35 }]} pointerEvents={row.closed ? 'none' : 'auto'}>
        <TimeField compact clearable hideLabel label={d + ' reopens'} value={row.a2} changed={timeChanged('a2')} onChange={(v) => onChange({ ...row, a2: v })} /><T size={12} color="#a1a1a6">to</T>
        <TimeField compact clearable hideLabel label={d + ' closes again'} value={row.b2} changed={timeChanged('b2')} onChange={(v) => onChange({ ...row, b2: v })} />
      </View>
    </>
  );
  const day = <T size={14} weight={700} style={{ width: phone ? undefined : 92 }}>{d}</T>;
  const closed = <View style={{ width: phone ? undefined : 86 }}><CheckLine label="Closed" value={row.closed} changed={saved ? saved.closed !== row.closed : row.closed} onChange={(v) => onChange({ ...row, closed: v })} /></View>;
  return phone ? (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>{day}{closed}</View>
      {slots}
    </View>
  ) : (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{day}{closed}{slots}</View>
  );
}

export default function GymProfileScreen() {
  const { me } = useStaff(), { updateGym } = useSession(), { toast, fail } = useToast(), g = me.gym;
  const [name, setName] = useState(g.name), [address, setAddress] = useState(g.address || ''), [phone, setPhone] = useState(g.phone || ''), [about, setAbout] = useState(g.about || '');
  const [rows, setRows] = useState<HourRow[]>(() => rowsOf(schedOf(g) || defaultSchedule()));
  const [busy, setBusy] = useState(false);
  const st = openState(schedOf(g));
  const stored = schedOf(g), savedRows = stored ? rowsOf(stored) : null;   // null: never saved from this form (the column defaults to an empty list)
  const unsaved = hasUnsaved(rows, savedRows);

  async function save() {
    if (!name.trim()) return toast('Enter the gym name', true);
    let schedule;
    try { schedule = readHours(rows); } catch (e) { return toast((e as Error).message, true); }
    setBusy(true);
    const row = { name, address: address || null, phone: phone || null, about: about || null, schedule, hours: hoursSummary(schedule) };
    try { await saveGym(g.id, row); updateGym(row); toast('Gym details saved'); } catch (e) { fail(e); }
    setBusy(false);
  }
  return (
    <StaffPage title="Gym and hours" sub={'Shown in every member’s Gym tab.' + (st ? ' Right now: ' + st.text + '.' : '')}>
      <View style={{ maxWidth: 760 }}>
        <Panel pad>
          <View style={{ gap: 14 }}>
            <Field label="Gym name" value={name} onChangeText={setName} required />
            <Field label="Address" value={address} onChangeText={setAddress} />
            <Field label="Phone" value={phone} onChangeText={setPhone} />
            <Field label="About" value={about} onChangeText={setAbout} multiline rows={3} />
            <View accessible accessibilityRole="header" accessibilityLabel="Opening hours" style={{ marginTop: 6 }}><T size={14} weight={700}>Opening hours</T></View>
            {!savedRows ? (
              <Banner tone="wa" icon="clock">
                <T size={13}>Your opening hours are not saved yet, so the times below are only a suggestion. {g.hours ? 'Members still see “' + g.hours + '”. ' : ''}Check them and press Save gym details.</T>
              </Banner>
            ) : null}
            {unsaved ? <T size={13} color={colors.no} weight={600}>Red marks what is not saved yet. Press Save gym details to keep it.</T> : null}
            <T size={13} muted>Morning and evening sessions. Leave the second session empty if the gym stays open all day.</T>
            <View style={{ gap: 6 }}>{rows.map((r, i) => <HoursRow key={i} i={i} row={r} saved={savedRows ? savedRows[i] : null} onChange={(nr) => setRows((all) => all.map((x, k) => (k === i ? nr : x)))} />)}</View>
            <View style={{ flexDirection: 'row' }}><Button small label="Copy Monday to Tuesday–Saturday" onPress={() => { setRows(copyMonday); toast('Copied. Press Save to keep it.'); }} /></View>
            <View style={{ flexDirection: 'row' }}><Button kind="dark" label="Save gym details" busy={busy} onPress={save} /></View>
          </View>
        </Panel>
      </View>
    </StaffPage>
  );
}
