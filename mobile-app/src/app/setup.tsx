import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Platform } from 'react-native';

import { BroadcastButton } from '../native/BroadcastButton';

import { useDonation } from '../state/DonationProvider';
import { Button, Card, Note, Screen, Status, Title } from '../ui/kit';

export default function Setup() {
  return Platform.OS === 'ios' ? <IosSetup /> : <AndroidSetup />;
}

/**
 * iPhone: apps cannot read other apps, so feed reading is a screen broadcast
 * the donor starts. The broadcast reads the screen's text on the phone and
 * keeps only X and Instagram feed posts; the picture is never saved or sent.
 */
function IosSetup() {
  const donation = useDonation();
  const { refresh } = donation;
  const running = !!donation.status?.serviceEnabled;

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  return (
    <Screen>
      <Title body="iPhone apps cannot read other apps, so this app uses a screen broadcast that only you can start. While it runs, your iPhone reads the text on the screen, on the phone itself, and keeps only the X and Instagram feed posts it recognises. The picture of your screen is never saved or sent.">
        Start feed reading
      </Title>

      <Card>
        <Status
          label="Status"
          value={running ? 'Feed reading is on' : 'Feed reading is off'}
          tone={running ? 'success' : 'warning'}
        />
      </Card>

      {!running && (
        <Card>
          <Status
            label="Step 1"
            value="Start the screen broadcast"
            detail='Tap the button, check that "Arbiter feed donation" is chosen, then tap Start Broadcast. Leave the microphone off.'
          />
          <BroadcastButton label="Start feed reading" />
        </Card>
      )}

      {running && <Button label="Done" onPress={() => router.back()} />}

      <Note>
        A red indicator at the top of the screen shows while it runs. To stop, tap it, or use Screen Recording in
        Control Centre. If it stops (for example after a restart), start it again here. Screens with messages,
        notifications, search, comments or the keyboard are skipped, and so is every other app.
      </Note>
    </Screen>
  );
}

function AndroidSetup() {
  const donation = useDonation();
  const { refresh } = donation;
  const enabled = !!donation.status?.serviceEnabled;
  // Older builds of the native module do not report it: treat as fine.
  const batteryOk = donation.status?.batteryUnrestricted !== false;

  // Coming back from Android settings: check again straight away.
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  return (
    <Screen>
      <Title body="Android asks you to allow this once. The app can then read the text of Instagram, X, YouTube, Facebook, TikTok, LinkedIn, Reddit and Truth Social screens, and only while you have collection switched on.">
        Allow feed reading
      </Title>

      <Card>
        <Status
          label="Status"
          value={enabled ? 'Feed reading is on' : 'Feed reading is off'}
          tone={enabled ? 'success' : 'warning'}
        />
      </Card>

      {!enabled && (
        <>
          <Card>
            <Status
              label="Step 1"
              value="Open accessibility settings"
              detail='Find "Arbiter feed donation" (it may be under "Downloaded apps" or "Installed apps"), open it and switch it on.'
            />
            <Button label="Open accessibility settings" onPress={() => void donation.openAccessibilitySettings()} />
          </Card>

          <Card>
            <Status
              label="If the switch is greyed out"
              value="Allow restricted settings"
              detail='Android 13 and newer block this for apps installed outside the Play Store. Open App info, tap ⋮ (top right), choose "Allow restricted settings", then repeat step 1.'
            />
            <Button label="Open App info" kind="secondary" onPress={() => void donation.openAppDetails()} />
          </Card>
        </>
      )}

      {enabled && !batteryOk && (
        <Card>
          <Status
            label="Step 2"
            value="Let it keep running"
            detail="Some phones (OnePlus, Samsung, Xiaomi) stop apps in the background to save battery, which also stops feed reading. Allow Arbiter to run without battery restrictions."
            tone="warning"
          />
          <Button label="Allow background running" onPress={() => void donation.openBatterySettings()} />
          <Note>
            If your phone shows a list instead, find Arbiter and choose “Don’t optimise” or “Unrestricted”. On
            OnePlus also check Settings → Battery → Battery optimisation.
          </Note>
        </Card>
      )}

      {enabled && <Button label="Done" onPress={() => router.back()} />}

      <Note>
        Android shows a strong warning for any app with this permission, because it can read the screen.
        This app only receives events from Instagram, X, YouTube, Facebook, TikTok, LinkedIn, Reddit and Truth Social, and its own code skips messages, stories,
        notifications, settings and every text field.
      </Note>
    </Screen>
  );
}
