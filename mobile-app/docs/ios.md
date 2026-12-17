# iOS feed reading (tested on an iPhone, 2026-12-17)

iPhone apps cannot read other apps: there is no equivalent of Android's accessibility service. The
iOS route is a **screen broadcast** that the donor starts, read on the phone.

## Status after the first iPhone test (2026-12-17)

Tested on an iPhone 16 (iOS 27.2) with Xcode 27.3 and a free Apple account.

- **It works end to end.** Started from the app, the broadcast read X and Instagram on the phone and
  the app listed the posts: 18 X posts (right authors and text, ads included) and 2 Instagram posts
  from a few minutes of scrolling. Messages and the keyboard were blocked.
- **Judged not feasible for donors as the main route.** The donor must start the broadcast by hand
  every session and confirm iOS's prompt; no app can start it automatically, on a schedule or from a
  Shortcut. Android stays the always-on version. Options for iOS: occasional "donate a session"
  broadcasts, and/or platform data downloads (TikTok and YouTube watch history).
- Parser gaps seen: X counts mostly missing and some counts or "Translated from Turkish" in the text;
  one post listed twice. Instagram's current feed was barely recognised (1 in 30 screens), so its cues
  were widened (post ages, "… more" captions, Follow, Reels) but not yet re-tested.
- Text inside images and videos is read too (e.g. "POV: You're in a rom-com movie."), which gives some
  of a post's visual content.
- The app cannot stop the broadcast yet: stop it from the red indicator or Control Centre.

## Free-account test builds

Personal (free) teams cannot use App Groups, so the app and the extension cannot share files. For
testing only, a build can run in **local test mode**:

- add `ArbiterLocalTest` (Boolean, YES) and `ArbiterLocalTestToken` (a random string) to
  `targets/broadcast/Info.plist`, and the same token to `ios/ArbiterDataDonation/Info.plist`
  (never commit them);
- build with `CODE_SIGN_ENTITLEMENTS=` and your team, e.g.
  `xcodebuild -workspace ios/ArbiterDataDonation.xcworkspace -scheme ArbiterDataDonation -configuration Release -destination id=<UDID> DEVELOPMENT_TEAM=<TEAM> CODE_SIGN_STYLE=Automatic CODE_SIGN_ENTITLEMENTS= -allowProvisioningUpdates build`,
  then `xcrun devicectl device install app --device <UDID> <path to .app>`;
- the extension keeps snapshots in its own container and, while the broadcast runs, hands them to
  the app over a loopback socket that needs the token (`LoopbackServer`, `LoopbackClient`), so posts
  show in the app while the broadcast is on. Collection is always on in this mode;
- it also keeps frame counters (`stats`) and up to 300 near-miss frames (`nearmiss.jsonl`) for
  tuning. Copy them off with `xcrun devicectl device copy from --domain-type appDataContainer
  --domain-identifier com.anonymous.arbiterdatadonation.broadcast`.

Without both keys, or with the App Group present, none of this runs.

## How it works

```
Donor taps "Start feed reading" → iOS "Screen Broadcast" sheet → Start Broadcast
  └─ targets/broadcast (ReplayKit broadcast upload extension, Swift)
       SampleHandler       at most one frame a second, only while collection is on;
                           an unchanged screen is skipped (Fingerprint)
       ScreenReader        Apple Vision text recognition, on the phone
       ScreenClassifier    keeps the frame only if it is an X or Instagram feed with
                           nothing private on it; otherwise nothing is written
       SharedStore         text snapshots (same JSONL format as Android) in the App Group
  └─ modules/feed-observer-ios (Expo module, Swift)
       FeedObserverModule  same JS API as Android: status, batches, collection switch
       BroadcastPickerView Apple's picker, the only way an app may start a broadcast
  └─ src/core/x-ocr.ts, instagram-ocr.ts   parse rows of recognised text into posts
```

Snapshots from iOS have `app: "ocr:x"` or `"ocr:instagram"` and `screen: "broadcast"`; their
nodes are text lines with positions, without view ids or descriptions. From there on (merging,
the report, eligibility, donation) everything is shared with Android.

## Guardrails

- **Frames are never stored or sent.** The extension reads the text and drops the pixels.
- **Only recognised feeds are kept.** iOS does not tell a broadcast which app is on screen, so
  `ScreenClassifier` recognises X (its "Name @handle · 2h" headers, the For you / Following tabs)
  and Instagram (its fixed feed phrases). Every other app, the home screen and Control Centre give
  nothing.
- **Private screens are blocked** and counted, never kept: a visible keyboard (anything typed),
  and screens showing messages, notifications, search, settings, saved items, compose or comment
  boxes, or the passcode screen (`PRIVATE_EXACT`, `PRIVATE_PREFIX`).
- **Notification banners are cut out.** A banner reading "now" or "2m ago" drops the top fifth of
  that frame, so another app's message preview is not read.
- "Liked by NAME" names a connection: only the count is kept.
- The donor sees a red indicator while it runs and can stop it at any time.

Known gaps: a banner whose time is not "now"/"Nm ago" is not recognised; a frame of another app
that happens to look like a feed would be kept (its posts still need a recognisable header to be
saved). Check both on a real iPhone.

## What it reads (drafts)

- **X:** name, @handle, post age, text (not "Show more" or translation labels), quoted posts kept
  apart, ads, and reply/repost/like/view counts by their position under the icons.
- **Instagram:** handle, Sponsored / Suggested, caption, likes, comment count, post age. Header
  and caption a screen apart are joined, as on Android.
- Not read on iOS: which feed tab is showing (the selected tab is only a colour), post type
  (photo/video are pictures, not text), and the other apps. Add them one at a time, each with its
  own recognition cues and parser.

## Build and test

Needs **Xcode 16** on a Mac (this repo's Mac has only the Command Line Tools) or an **EAS build**,
and an **Apple Developer account**: the extension and the shared App Group must be signed by a
team. A paid membership is the reliable route; free accounts have limits on app groups and
extensions.

1. Change `ios.bundleIdentifier` in `app.json` (and the App Group, in `app.json`,
   `targets/broadcast/SharedStore.swift` and `modules/feed-observer-ios/ios/FeedObserverModule.swift`)
   from `com.anonymous…` to SimPPL's own id, and set `ios.appleTeamId`.
2. `npx expo prebuild -p ios --clean`, then `npx expo run:ios --device`, or
   `npx eas-cli@latest build -p ios --profile development`.
3. On the iPhone: open the app → **Start feed reading** → Start Broadcast, switch collection on,
   scroll X and Instagram for a few minutes, then open **Developer tools** in the app to see the
   raw text snapshots and recognised posts.
4. Save a few snapshots as fixtures in `test/x-ocr.test.ts` and `test/instagram-ocr.test.ts`
   (replacing the synthetic ones), and fix the parsers until they pass. Check that messages, the
   keyboard, notifications and other apps give nothing.
5. Measure: memory (broadcast extensions are stopped above about 50 MB), battery and heat over 30
   minutes, and what happens on lock and restart.

Checks that run without Xcode:

```sh
npm run test:ios   # classifier tests, and typechecks the extension against the macOS SDK
```

## Distribution

TestFlight for a pilot. App Store review of a broadcast extension that reads other apps is
uncertain: describe the research purpose, the on-device reading, and that frames are never stored
or sent.
