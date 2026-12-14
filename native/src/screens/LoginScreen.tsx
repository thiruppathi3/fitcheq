// The sign-in screen (index.html #login): mobile number and password, plus the one-tap trial logins.
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { errorText } from '@/auth/auth';
import { CONFIG } from '@/config';
import { phone10 } from '@/lib/format';
import { asFromLocation } from '@/lib/links';
import { colors, fw } from '@/theme/tokens';
import { Field } from '@/ui/Field';
import { Button, T } from '@/ui/primitives';
import { useSession } from '@/session/Session';
import { InstallHint } from '@/screens/InstallHint';

const openLink = (url: string) => { Linking.openURL(url).catch(() => {}); };

/**
 * @flow Sign in  @feature Sign in & account  @actor Owner, Trainer, Member  @trigger tap "Sign in"  @touches Gym
 * Sign in with a mobile number and password, then land on the first page for the person's role. The steps are the same for all three roles up to the role check.
 */
export function LoginScreen() {
  const { signIn, bootError } = useSession();
  const pre = CONFIG.trialAccounts.find((a) => a.as === asFromLocation());
  const [phone, setPhone] = useState<string>(pre?.phone ?? '');
  const [password, setPassword] = useState<string>(pre?.password ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setErr(null);
    if (phone10(phone).length !== 10) return setErr('Enter your 10-digit mobile number.');   // @outcome error Say the number is missing  @when number missing
    if (!password) return setErr('Enter your password.');   // @outcome error Say the password is missing  @when password missing
    setBusy(true);
    try {
      await signIn(phone10(phone), password);   // @calls session/Session.tsx#signIn
    } catch (e) { setErr(errorText(e)); setBusy(false); }   // a plain sentence only (FIT-148)
  }

  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <View style={s.box}>
        <Text style={s.brand}>fitcheq<Text style={{ color: colors.ok }}>.</Text></Text>
        <T weight={600} muted style={{ marginTop: 26 }}>{CONFIG.gymLabel}</T>
        <Text accessibilityRole="header" style={s.h1}>Sign in</Text>
        <T muted>Use the mobile number and password your gym gave you.</T>
        <View style={{ gap: 14, marginTop: 22, marginBottom: 16 }}>
          <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="number-pad" autoComplete="username" placeholder="10-digit number" />
          <Field label="Password" value={password} onChangeText={setPassword} secure autoComplete="current-password" />
          {err || bootError ? <T color={colors.no} style={{ fontSize: 14 }}>{err ?? bootError}</T> : null}
          <Button big kind="dark" label={busy ? 'Signing in…' : 'Sign in'} onPress={submit} disabled={busy} />
        </View>
        {CONFIG.trialAccounts.length ? (
          <View style={{ gap: 10, marginBottom: 16 }}>
            <T muted small>Trying the Prozone trial? Tap to fill a login:</T>
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              {CONFIG.trialAccounts.map((a) => <Button key={a.as} small label={a.label} onPress={() => { setPhone(a.phone); setPassword(a.password); }} />)}
            </View>
            <T muted small>
              <Text accessibilityRole="link" style={{ textDecorationLine: 'underline', color: colors.fg }} onPress={() => openLink(CONFIG.appUrl + '/start/')}>See the walkthrough and all logins</Text>
            </T>
          </View>
        ) : null}
        <InstallHint />
        <T muted small>Forgot your password? Ask your gym to reset it.</T>
      </View>
      <T muted small style={{ marginTop: 40 }}>
        Fitcheq by <Text accessibilityRole="link" style={{ textDecorationLine: 'underline', color: colors.fg }} onPress={() => openLink('https://inraasolution.com')}>Inraa Solution</Text>
      </T>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24, paddingHorizontal: 20, backgroundColor: colors.bg },
  box: { width: '100%', maxWidth: 380 },
  brand: { fontFamily: fw[800], fontSize: 26, letterSpacing: -0.8, color: colors.fg },
  h1: { fontFamily: fw[700], fontSize: 30, letterSpacing: -0.6, color: colors.fg, marginTop: 4, marginBottom: 4 },
});
