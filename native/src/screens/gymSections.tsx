// The gym's own information as the member app shows it on the Gym tab, shared with the trainer's Gym tab: opening hours, address and
// phone rows, events, messages and facilities. Nothing here is about one person (membership, plan, fees or "my trainer").
import { Text, View } from 'react-native';
import type { Facility, GymEvent, Notice } from '@/data/types';
import { WDL, dayIdx, fmt, key, MO, parse, today } from '@/lib/dates';
import { dayHours, type Schedule } from '@/lib/hours';
import { colors, fw } from '@/theme/tokens';
import { Group, Pill, Row, Section, T } from '@/ui/primitives';

// a label on the left and a value on the right, in a grouped list
export function InfoRow({ label, value, first }: { label: string; value: string; first?: boolean }) {
  return <Row first={first}><T muted style={{ flex: 1 }}>{label}</T><T muted style={{ fontSize: 14, textAlign: 'right', flexShrink: 1 }} selectable>{value}</T></Row>;
}

export function HoursSection({ sc }: { sc: Schedule }) {
  const td = dayIdx(today());
  return (
    <>
      <Section title="Opening hours" />
      <Group>
        {sc.map((d, i) => (
          <Row key={i} first={i === 0} style={i === td ? { backgroundColor: '#fff' } : undefined}>
            <T style={{ flex: 1 }} weight={i === td ? 600 : 400} muted={i !== td}>{WDL[i] + (i === td ? ' · today' : '')}</T>
            <T style={{ fontSize: 14, textAlign: 'right' }} weight={i === td ? 600 : 400} muted={i !== td}>{dayHours(d)}</T>
          </Row>
        ))}
      </Group>
    </>
  );
}

export function EventsSection({ events }: { events: GymEvent[] }) {
  if (!events.length) return null;
  return (
    <>
      <Section title="Events" />
      <Group>
        {events.map((e, i) => (
          <Row key={e.id} first={i === 0}>
            <View style={{ width: 42, alignItems: 'center' }}>
              <Text style={{ fontFamily: fw[700], fontSize: 18, lineHeight: 18, color: colors.fg }}>{parse(e.starts_on).getDate()}</Text>
              <Text style={{ fontFamily: fw[400], fontSize: 11, color: colors.muted, textTransform: 'uppercase' }}>{MO[parse(e.starts_on).getMonth()]}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <T weight={600}>{e.title}</T>
              <T muted style={{ fontSize: 13.5, lineHeight: 19 }}>{(e.starts_at ? e.starts_at.slice(0, 5) + ' · ' : '') + (e.details || '')}</T>
            </View>
          </Row>
        ))}
      </Group>
    </>
  );
}

export function MessagesSection({ notices }: { notices: Notice[] }) {
  if (!notices.length) return null;
  return (
    <>
      <Section title="Messages" />
      <Group>
        {notices.map((n, i) => (
          <Row key={n.id} first={i === 0}>
            <View style={{ flex: 1 }}>
              <T weight={600}>{n.title}</T>
              {n.body ? <T muted style={{ fontSize: 13.5, lineHeight: 19 }}>{n.body}</T> : null}
            </View>
            <T muted small>{fmt(key(new Date(n.created_at)))}</T>
          </Row>
        ))}
      </Group>
    </>
  );
}

export function FacilitiesSection({ fac }: { fac: Facility[] }) {
  if (!fac.length) return null;
  const cats = [...new Set(fac.map((f) => f.category || 'Other'))];
  return (
    <>
      <Section title="Facilities" />
      {cats.map((cat) => (
        <Group key={cat} style={{ marginTop: cats.indexOf(cat) ? 2 : 0 }}>
          {fac.filter((f) => (f.category || 'Other') === cat).map((f, i) => (
            <Row key={f.id} first={i === 0}>
              <View style={{ flex: 1 }}>
                <T weight={600}>{f.name}</T>
                <T muted style={{ fontSize: 13.5, lineHeight: 19 }}>{cat}{f.quantity > 1 ? ' · ' + f.quantity : ''}{f.note ? ' · ' + f.note : ''}</T>
              </View>
              {f.status === 'maintenance' ? <Pill tone="wa">Under repair</Pill> : f.status === 'new' ? <Pill tone="ok">New</Pill> : null}
            </Row>
          ))}
        </Group>
      ))}
    </>
  );
}
