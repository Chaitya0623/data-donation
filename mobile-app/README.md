# Arbiter Data Donation mobile app

Cross-platform Expo starter for the privacy-first companion app. It currently
implements the local product flow and two feed-capture feasibility experiments:

1. Import a JSON platform export through the native file picker.
2. Review public and ineligible items locally.
3. Give explicit donation consent.
4. Enter an Arbiter pairing code.
5. View the upload queue boundary.
6. Compare an embedded mobile-web session with Android app-window capture.

The UI deliberately does not pretend to upload data yet. The real integration
needs the deployed Arbiter API base URL and the donation API contract described
in the repository guide.

## Test locally without Arbiter

From the home screen, choose **Connect to Arbiter**, then choose **Use local
demo mode**. This marks the app as locally connected, lets you approve reviewed
items, and provides a **Simulate local upload** action. Demo mode never sends
data over the network and is not an Arbiter account connection.

## Current import support

The app currently selects and parses JSON files on-device. It accepts a top
level array or an object containing `posts`, `data`, `items`, or `records`.
Records are eligible only when they explicitly indicate public visibility
(`authorIsPrivate: false`, `isPublic: true`, or `visibility: "public"` /
`"everyone"`). ZIP exports and production-specific Instagram/X/TikTok/Facebook
schemas still need dedicated adapters.

## Feed-capture feasibility experiments

Open **Test feed capture approaches** from the home screen.

- **Embedded mobile web** loads Instagram's mobile website in a WebView. The
  participant browses inside this app; this is not the native Instagram app.
  The prototype does not inspect page data, inject scripts, or intercept
  requests. Login may be blocked by Instagram's embedded-browser policies.
- **Native app-window capture** is an Android 14+ prototype using Android's
  system screen-sharing permission and app picker. It samples a frame every two
  seconds, up to 30 frames total until they are deleted, and keeps the images
  in the app's private cache. It does not run OCR, access another app's cache,
  or upload frames. Use the in-app delete action to remove them and reset the
  limit. A local Expo config plugin installs the native Android service and
  React Native bridge during prebuild, so these changes survive regeneration
  of the ignored `android/` directory.

For the native capture test, choose a single target app in Android's system
picker, scroll through non-sensitive content, return to Arbiter, stop the
session, inspect the latest frame, and delete the frames afterward. Avoid
messages, notifications, and private screens. On Android versions before 14,
the app-window picker is unavailable, so this prototype refuses to start.

Native capture has not been implemented for iOS. The embedded-web mode is
cross-platform in source, but needs an iOS native build to test. These
experiments are local-only and are not connected to the Arbiter upload flow.

## Run

```sh
npm install
npm start
```

Then press `a` for Android, `i` for iOS, or `w` for web. Type checking and a
web build are available with:

```sh
npm run typecheck
npx expo export --platform web
```

The Android capture prototype requires a native development build; Expo Go
cannot provide its MediaProjection service. Build and launch it with:

```sh
npx expo run:android
```
