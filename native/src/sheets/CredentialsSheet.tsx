// "Login created": the message to send a new login or a reset password, to copy or send on WhatsApp. Ported from credSheet() in js/staff.js.
import { useState } from 'react';
import { Linking, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { first } from '@/data/staff';
import { CONFIG } from '@/config';
import { phone10, waLink } from '@/lib/format';
import { Sheet } from '@/ui/Sheet';
import { Button, T } from '@/ui/primitives';
import { CredBox } from '@/ui/staff';

export const loginMessage = (name: string, phone: string, pass: string, gym: string, link: string) =>
  'Hi ' + first(name) + ', your Fitcheq app login for ' + gym + ' is ready.\nOpen: ' + link + '\nMobile: ' + phone10(phone) + '\nPassword: ' + pass + '\nPlease change the password after signing in.';

export function CredentialsSheet({ name, phone, pass, gym, onClose }: { name: string; phone: string; pass: string; gym: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const msg = loginMessage(name, phone, pass, gym, CONFIG.appUrl);
  // if copying isn't allowed the text is still selectable, so it can be copied by hand
  const copy = async () => { try { await Clipboard.setStringAsync(msg); setCopied(true); } catch { /* leave the label as it is */ } };
  return (
    <Sheet title="Login created" onClose={onClose}>
      <T muted small>Send these to {name}. The password is shown only now.</T>
      <CredBox>{msg}</CredBox>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button kind="dark" label={copied ? 'Copied' : 'Copy message'} onPress={copy} />
        <Button label="Send on WhatsApp" onPress={() => { void Linking.openURL(waLink(phone, msg)); }} />
      </View>
    </Sheet>
  );
}
