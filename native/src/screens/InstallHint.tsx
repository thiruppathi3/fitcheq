// A small card on the sign-in screen (web only) that helps people put the app on their home screen. Hidden once installed.
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { isInstalled, isIosBrowser, useInstallPrompt } from '@/lib/pwa';
import { Card, Button, T } from '@/ui/primitives';

export function InstallHint() {
  const { canInstall, install } = useInstallPrompt();
  const [hidden, setHidden] = useState(false);
  if (Platform.OS !== 'web' || hidden || isInstalled()) return null;
  if (!canInstall && !isIosBrowser()) return null;
  return (
    <Card style={{ marginBottom: 16, gap: 8 }}>
      <T weight={600}>Add Fitcheq to your home screen</T>
      {canInstall
        ? <T muted small>It opens full screen, like any other app.</T>
        : <T muted small>Tap the Share button in Safari, then “Add to Home Screen”.</T>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {canInstall ? <Button small kind="dark" label="Install" onPress={() => { void install(); }} /> : null}
        <Button small label="Not now" onPress={() => setHidden(true)} />
      </View>
    </Card>
  );
}
