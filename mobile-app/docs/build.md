# Building the demo

How to build the app from this repo and run it on your own phone, to reproduce the demo. Android
takes about 30 minutes the first time; iPhone about an hour plus Xcode's download. To use the app
once it's installed, see [using-the-app.md](using-the-app.md).

You don't need an Arbiter account: **demo mode** runs the whole flow without sending anything.

## Common setup

- A Mac (needed for iPhone; Android also builds on Linux or Windows).
- Node.js 20 or newer, and git.

```sh
git clone <this repo>
cd data-donation/mobile-app
npm install
npm test            # parser tests, about 80, should all pass
```

The app doesn't run in Expo Go: it has its own native code, so you build it yourself.

## Android

### What you need

- **Android Studio** (for the SDK and a JDK). After installing, open it once and let it install
  the default SDK.
- An Android phone (Android 11 or newer) with Instagram and/or X installed and signed in.
  Emulators work for Instagram and YouTube, but X blocks logins from emulators.
- On the phone: Settings → About phone → tap **Build number** 7 times, then Developer options →
  **USB debugging** on. Connect it with a cable and accept the prompt.

### Development build (for working on the code)

```sh
npx expo run:android
```

This generates `android/`, builds, installs and starts the app. It needs the Mac's dev server
running to open, so use the standalone build below for anything longer than a coding session.

### Standalone build (for a demo or a day of testing)

```sh
npx expo prebuild -p android        # only if android/ doesn't exist yet
cd android && ./gradlew assembleRelease
~/Library/Android/sdk/platform-tools/adb install -r app/build/outputs/apk/release/app-release.apk
```

The APK has the JavaScript bundled in and runs without the Mac. It is signed with the debug key,
which is fine for testing but not for distribution. You can also copy the APK to any Android phone
and install it from Files (allow "Install unknown apps" when asked).

Then follow [using-the-app.md](using-the-app.md) → Android: turn on feed reading, allow restricted
settings if the switch is greyed out, accept the battery exemption, switch Collection on.

### Checking it works

1. Scroll Instagram or X for a minute, then open the app → **Review your feed**. Posts should be
   listed with author and text.
2. **Developer tools** shows the raw screens read and what was recognised from each.
3. Open a message thread or search in Instagram, then check Developer tools: nothing from them
   should appear.

## iPhone

The iPhone version reads the screen during a broadcast the user starts each time; see
[ios.md](ios.md) for how it works and why. It recognises X and Instagram.

### What you need

- **Xcode** from the Mac App Store. The current Xcode needs a recent macOS; if the App Store
  refuses, update macOS first. Open Xcode once, accept the licence and install the iOS platform.
- **CocoaPods**: `brew install cocoapods`.
- An **Apple ID** added in Xcode → Settings → Accounts (or via a project's Signing & Capabilities →
  Team → Add an Account).
  - A **free account** works for testing, with limits: installs expire after 7 days, and the app
    and broadcast can't share storage, so you need the local test mode below.
  - A **paid Apple Developer team** ($99/year) removes those limits and is needed for TestFlight.
- An iPhone with X and/or Instagram, connected by cable, **Trust** tapped, and Settings → Privacy &
  Security → **Developer Mode** on (the phone restarts). If Developer Mode isn't listed, open
  Xcode → Window → Devices and Simulators once with the phone plugged in.

Find your phone's id and your team id:

```sh
xcrun devicectl list devices                       # the iPhone's identifier (UDID)
defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier | grep teamID
```

### With a paid team

1. In `app.json`, set `ios.appleTeamId`, and change `ios.bundleIdentifier` and the App Group from
   `com.anonymous…` to your own id. The App Group also appears in `targets/broadcast/SharedStore.swift`
   and `modules/feed-observer-ios/ios/FeedObserverModule.swift`.
2. Build and install:
   ```sh
   npx expo prebuild -p ios --clean
   npx expo run:ios --device --configuration Release
   ```
   Or build in the cloud: `npx eas-cli@latest build -p ios`.

### With a free account (local test mode)

Free accounts can't use App Groups, so the broadcast passes what it reads to the app over a local
connection protected by a random token. This mode is for testing only and must never be committed.

1. Make a token: `openssl rand -hex 16`.
2. In `targets/broadcast/Info.plist`, add `ArbiterLocalTest` (Boolean, YES) and
   `ArbiterLocalTestToken` (String, the token).
3. Generate the project, then add the same `ArbiterLocalTestToken` to
   `ios/ArbiterDataDonation/Info.plist`:
   ```sh
   npx expo prebuild -p ios --clean
   ```
4. Build and install (replace `<UDID>` and `<TEAM>`):
   ```sh
   cd ios
   xcodebuild -workspace ArbiterDataDonation.xcworkspace -scheme ArbiterDataDonation \
     -configuration Release -destination id=<UDID> -derivedDataPath build/device \
     DEVELOPMENT_TEAM=<TEAM> CODE_SIGN_STYLE=Automatic CODE_SIGN_ENTITLEMENTS= \
     -allowProvisioningUpdates build
   xcrun devicectl device install app --device <UDID> \
     build/device/Build/Products/Release-iphoneos/ArbiterDataDonation.app
   ```
   If a Mac prompt asks to let `codesign` use the keychain, enter your Mac password and choose
   **Always Allow**.
5. On the iPhone: Settings → General → **VPN & Device Management** → your Apple ID → **Trust**.
6. Before committing anything, remove the two keys from `targets/broadcast/Info.plist`
   (`git diff` should show no change to it).

### Checking it works

Follow [using-the-app.md](using-the-app.md) → iPhone. Posts should appear in **Review your feed**
while the broadcast runs. If nothing appears, see Troubleshooting.

Checks that need no iPhone:

```sh
npm run test:ios    # screen classifier tests, and typechecks the broadcast extension
```

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Android: accessibility switch greyed out | App info → ⋮ → **Allow restricted settings** (Android 13+, sideloaded apps). |
| Android: reading stops after a while | Accept the battery exemption; on some phones also allow background activity in the app's battery settings. |
| Android: app won't open without the Mac | You installed the development build. Install the standalone APK. |
| Xcode: "Developer Mode disabled" | Turn on Developer Mode on the iPhone (see above). |
| Xcode: provisioning profile doesn't match the App Group entitlement | Free account. Use local test mode (`CODE_SIGN_ENTITLEMENTS=`). |
| iPhone: app won't open, "Untrusted Developer" | Settings → General → VPN & Device Management → Trust. |
| iPhone: broadcast "on" but nothing appears | Reinstalling the app ends a running broadcast, even if the red indicator stays. Stop it from Control Centre and start it again from the app. |
| iPhone: app stops opening after a week | Free-account installs expire after 7 days. Build and install again. |

To see what the iPhone broadcast actually read (local test mode only), copy its counters and files
off the phone:

```sh
xcrun devicectl device info files --device <UDID> --domain-type appDataContainer \
  --domain-identifier com.anonymous.arbiterdatadonation.broadcast
```

## Before sharing results

The repo is public. Don't commit captured screens, test-account details, signing tokens or your
team id. Save tuning examples as fixtures only after removing anything personal, and delete raw
captures once the parsers are fixed.
