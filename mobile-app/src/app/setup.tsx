import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { useDonation } from '../state/DonationProvider';
import { Button, Card, Note, Screen, Status, Title } from '../ui/kit';

export default function Setup() {
  const donation = useDonation();
  const { refresh } = donation;
  const enabled = !!donation.status?.serviceEnabled;

  // Coming back from Android settings: check again straight away.
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  return (
    <Screen>
      <Title body="Android asks you to allow this once. The app can then read the text of Instagram, X and YouTube screens, and only while you have collection switched on.">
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

      {enabled && <Button label="Done" onPress={() => router.back()} />}

      <Note>
        Android shows a strong warning for any app with this permission, because it can read the screen.
        This app only receives events from Instagram, X and YouTube, and its own code skips messages, stories,
        notifications, settings and every text field.
      </Note>
    </Screen>
  );
}
