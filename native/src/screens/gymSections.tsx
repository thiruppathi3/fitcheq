// The gym's own information as the member app shows it on the Gym tab, shared with the trainer's Gym tab: opening hours, address and
// phone rows, events, messages and facilities. Nothing here is about one person (membership, plan, fees or "my trainer").
import { Text, View } from 'react-native';
import type { Facility, GymEvent, Notice } from '@/data/types';
import { WDL, dayIdx, fmt, key, MO, parse, today } from '@/lib/dates';
import { dayHours, type Schedule } from '@/lib/hours';
import { colors, fw } from '@/theme/tokens';
import { Group, Pill, Row, Section, T } from '@/ui/primitives';
import { PhoneNumber, WhatsAppButton } from '@/ui/PhoneActions';

// a label on the left and a value on the right, in a grouped list
export function InfoRow({ label, value, first }: { label: string; value: string; first?: boolean }) {
  return <Row first={first}><T muted style={{ flex: 1 }}>{label}</T><T muted style={{ fontSize: 14, textAlign: 'right', flexShrink: 1 }} selectable>{value}</T></Row>;
}

// FIT-132: a phone row with the number as a call link, and optionally the WhatsApp icon (the trainer's number has one, the gym's does not)
export function PhoneRow({ phone, first, whatsapp }: { phone: string; first?: boolean; whatsapp?: boolean }) {
  return (
    <Row first={first}>
      <T muted style={{ flex: 1 }}>Phone</T>
      {whatsapp ? <WhatsAppButton phone={phone} style={{ marginRight: 10 }} /> : null}
      <PhoneNumber phone={phone} />
    </Row>
  );
}

// today's line is a card of its own inside the list. A row is inset on the left for its divider, so a background alone would start
// right at the text and look cut off: the margin, border and padding here keep the text in line with the other days (6 + 1 + 7 = 14).
const todayRow = { gap: 8, backgroundColor: '#fff', borderWidth: 1, borderTopWidth: 1, borderColor: colors.fg, borderTopColor: colors.fg, borderRadius: 10, marginHorizontal: 6, marginLeft: 6, marginVertical: 4, paddingHorizontal: 7, paddingLeft: 7 };

export function HoursSection({ sc }: { sc: Schedule }) {
  const td = dayIdx(today());
  return (
    <>
      <Section title="Opening hours" />
      <Group>
        {/* today has the tag beside its name, so its two sessions go on a line each */}
        {sc.map((d, i) => (
          <Row key={i} first={i === 0} style={i === td ? todayRow : undefined}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <T weight={i === td ? 700 : 400} muted={i !== td}>{WDL[i]}</T>
              {i === td ? <Pill tone="no">Today</Pill> : null}
            </View>
            <T style={{ flex: 1, fontSize: i === td ? 13.5 : 14, textAlign: 'right' }} weight={i === td ? 700 : 400} muted={i !== td}>{i === td ? dayHours(d).split(', ').join('\n') : dayHours(d)}</T>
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
