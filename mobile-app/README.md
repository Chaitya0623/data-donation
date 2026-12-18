# Arbiter Data Donation: mobile app

An Android app that records which **public** posts Instagram, X and YouTube show a donor in the native apps,
so they can donate that feed to Arbiter, just as the browser extension does on desktop. Facebook,
TikTok, LinkedIn, Reddit and Truth Social are also read, as first drafts: they stay on the phone
(see below). An iOS version (screen broadcast with on-device text recognition, X and Instagram)
works on an iPhone but needs the donor to start it each session: see [docs/ios.md](docs/ios.md).

[![30-second demo video: posts from five feeds collected into Arbiter on the phone](docs/media/arbiter-demo-poster.jpg)](docs/media/arbiter-demo.mp4)

*30-second demo (click to play). Accounts and numbers in it are made up; TikTok and LinkedIn are first drafts.*

- **Using the app** (donors and testers): [docs/using-the-app.md](docs/using-the-app.md)
- **Building the demo yourself** (Android and iPhone): [docs/build.md](docs/build.md)

## How it works

```
Instagram / X app on screen
  └─ FeedAccessibilityService (Kotlin)   reads on-screen text while collection is on
       └─ raw snapshots, on device       filesDir/feed_snapshots/*.jsonl
            └─ parser (TypeScript)       recognises feed posts, drops everything else
                 └─ sightings, on device the donor reviews them, switches any off
                      └─ Donate          Arbiter checks each author → only public posts are sent
```

- **Why accessibility:** a phone app can't read another app's network traffic (Android ignores
  user certificates, and the apps pin theirs), and having a vision model read screenshots costs GPU
  time for every frame. The accessibility tree gives structured text (author handle, post text,
  "Sponsored" labels) for free, on the phone. This is the same information TalkBack reads aloud.
- **Why the server checks privacy:** screen text doesn't show whether an author's account is
  private. Arbiter already collects these platforms, so the app asks it about authors before
  sending any content. See [docs/mobile-api-proposal.md](docs/mobile-api-proposal.md). **Those
  routes don't exist on Arbiter yet**, so use demo mode until they do.

## Privacy rules (where they live)

See also [docs/field-notes.md](docs/field-notes.md): guardrails in plain terms, battery and heat,
and findings from the real-phone tests.

| Rule | Where |
| --- | --- |
| Only Instagram, X, YouTube, Facebook, TikTok, LinkedIn, Reddit and Truth Social deliver events | `plugins/feed-observer/res/xml/feed_observer_service.xml` |
| Nothing is read while collection is paused | `FeedAccessibilityService.onAccessibilityEvent` |
| Text fields and passwords are never read | `FeedAccessibilityService.collect` |
| Message, story, notification, settings, login and compose screens are skipped | `FeedAccessibilityService.isBlockedScreen`, `src/core/platforms.ts` |
| Instagram is read only while the Home or Reels tab is selected and no sheet is open (Messages, Search, Profile, comments, share sheets open inside the same screen) | `FeedAccessibilityService.onFeedTab`, `src/core/instagram.ts` |
| Facebook, TikTok, LinkedIn, Reddit and Truth Social are read only while a feed tab (Home, Popular, Video, Reels, For You, Following) is selected, so notifications, inboxes, friends lists and profiles are not; if the app does not report its selected tab, nothing is read | `FeedAccessibilityService.onLabelledFeedTab` (`FEED_TAB_LABELS`) |
| Only Instagram and X are sent; YouTube, Facebook, TikTok, LinkedIn, Reddit and Truth Social stay on the phone | `DONATED_PLATFORMS` in `src/core/consent.ts` |
| Screens with a search box (the query, typed-ahead suggestions, results) are skipped whole | `FeedAccessibilityService.hasSearchBox`, `SEARCH_BOX_ID` |
| The donor's own library (history, likes, saves, playlists, profile) is skipped whole | `showsPrivateLibrary`, `PRIVATE_LIBRARY_LABEL` |
| A video the donor opened is not counted, only what the feed showed | `src/core/youtube.ts` |
| Anything not recognised as a feed post is dropped; raw snapshots are deleted once parsed | the per-app parsers in `src/core/`, `DonationProvider.processSnapshots` |
| Only posts whose author Arbiter reports exactly public may be sent; unknown is private | `src/core/payload.ts` (`isEligible`) |
| Only named fields are sent: no dwell, seen counts, likes or follows. "Suggested", and the Subscriptions and Following feeds, stay on the phone (they reveal whom the donor follows). LinkedIn's connection degree and "X likes this" lines, Truth Social's "X ReTruthed" lines and Reddit posters' usernames are never kept | `src/core/payload.ts` (`toUploadItem`) |
| No cloud backup of app data | `app.json` (`android.allowBackup: false`) |
| Key in secure storage, and scrubbed from errors | `src/state/storage.ts`, `src/core/arbiter.ts` (`scrub`) |

## Run it

Full steps, including the standalone Android build and the iPhone: [docs/build.md](docs/build.md).

Needs a device or emulator with Instagram and/or X installed, plus a JDK and the Android SDK. It
doesn't work in Expo Go, which can't load the native module.

```sh
npm install
npx expo run:android      # prebuilds android/ from the config plugin, builds, installs
```

Then, in the app: **Turn on feed reading** (Android settings) → switch **Collection** on →
scroll Instagram or X → come back → **Review your feed** → **Donate** (demo mode or a pairing
code).

APKs installed outside the Play Store: on Android 13+, the accessibility switch is greyed out
until you open App info → ⋮ → **Allow restricted settings**. The setup screen links to it.

## Checks

```sh
npm test                 # parser, merge, eligibility and payload tests (Node's test runner)
npm run test:ios         # iOS screen classifier tests + typecheck of the broadcast extension (no Xcode needed)
npx tsc --noEmit
npx expo lint
npx expo-doctor
```

## YouTube (tested on real screens, 2026-11-30)

YouTube 21.47 was tested end to end on a test account: feed and related-video cards, Shorts, feed
ad cards and pre-roll ads are recognised from their accessibility descriptions
([src/core/youtube.ts](src/core/youtube.ts)). YouTube posts **stay on the phone** for now: Arbiter's
upload contract does not list YouTube. Add it to `DONATED_PLATFORMS` once the backend accepts it.

## Feed report

**See what your feed showed you** ([src/app/report.tsx](src/app/report.tsx), logic in
[src/core/report.ts](src/core/report.ts)) summarises the posts on the phone for today, 7 days or all
time: posts and accounts, the share of the Instagram Home feed from accounts the donor does not
follow ("Suggested"), ads and who paid for them, the accounts shown most, which app and part of the
app, post types, the most viewed and most liked posts, and how fresh posts were. It is computed on
the phone and never sent; **Share this summary** hands a plain-text version to Android's share sheet
only when the donor taps it.

## Instagram (tested on real screens, 2026-12-01)

Instagram was tested on a test account on the emulator: Home-feed posts (header, display name,
caption, "Sponsored") and Reels (author, name, caption, not the sound line) are recognised in
[src/core/instagram.ts](src/core/instagram.ts). A post's header and caption are often a screen
apart; `mergeSightings` joins them. Messages, Search, Profile, the comments sheet and the share
sheet were checked: nothing from them is saved. Not yet seen on a real screen: an ad (a new account
gets none at first) and a carousel caption past its first slide.

## Facebook, TikTok and LinkedIn (first drafts, 2026-12-08)

[src/core/facebook.ts](src/core/facebook.ts), [src/core/tiktok.ts](src/core/tiktok.ts) and
[src/core/linkedin.ts](src/core/linkedin.ts) were written from the labels these apps give screen
readers, **not from captured screens**, and their tests are synthetic. Nothing from them is sent
to Arbiter. Before enabling donations for any of them:

1. Capture a few minutes of each feed on a real phone and check the feed-tab rule lets the feed
   through and keeps notifications, inboxes and profiles out.
2. Replace the synthetic fixtures with real ones and fix the parsers until they pass.
3. Add the platform to `DONATED_PLATFORMS` and the donor notice, and confirm Arbiter accepts it
   (the browser extension already sends Facebook; TikTok is "coming soon" there).

## Reddit and Truth Social (first drafts, 2026-12-09)

[src/core/reddit.ts](src/core/reddit.ts) and [src/core/truthsocial.ts](src/core/truthsocial.ts)
were written without either app installed: **not from captured screens**, and their tests are
synthetic. Package names: `com.reddit.frontpage` and `com.truthsocial.android.app`. Same steps as
above before enabling donations.

- **Reddit**: a feed card is anchored on its community ("r/pics") or, for ads, the advertiser
  ("u/AcmeCloud • Promoted"). The home feed names the community, not the poster, so
  `authorHandle` is "r/community" and posters' usernames are not kept. Reads the title, post age,
  photo/video/gallery, upvotes and comments, and also handles a card read as one merged
  description ("r/pics, 3 hours ago, Title, 8.4k upvotes, 210 comments"). Read only while the
  Home or Popular feed is selected; Popular is its own feed value (`popular`).
- **Truth Social**: laid out like X. A post is a "@handle" followed within three nodes by its age
  or "Sponsored"; the display name sits above it. Reads text, verified badge, photo/video, and
  reply, ReTruth and like counts. A quoted truth (a handle with no buttons before the next post)
  is kept out of the text and not counted as a post. "X ReTruthed" lines are never kept. Read
  only while Home/Feed, For You or Following is selected.

Likely first fixes once real screens exist: the tab labels (if the selected tab is not reported,
nothing is read, by design), and whether Reddit merges each card into one description.

## X (tested on a real phone, 2026-12-08)

[src/core/x.ts](src/core/x.ts) reads X's Home timeline: display name, @handle, verified badge, post
age, text (not translation or Grok labels), photo/video, reply/repost/like/view counts, and ads.
A quoted post is not taken for the author. Two gaps: X's tab bar does not say which tab (For you,
Following, a list) is showing, so X posts have no feed; and posts whose header shows no @handle
(some business accounts) are skipped, since Arbiter checks authors by handle. X blocks logins
from emulators, so it needs a real phone.

## Links in posts (2026-12-12)

The apps do not expose a post's own address (its permalink or ID) to screen readers, so the phone
cannot record it. What it does record is **web links inside the post**
([src/core/links.ts](src/core/links.ts)): links written in the text, and the full target of a
tappable link when Android passes it on (the service saves `URLSpan` targets as `u`). Up to five per
post, shown in the post list. They stay on the phone until Arbiter accepts a `links` field (see
[docs/mobile-api-proposal.md](docs/mobile-api-proposal.md)). Which apps pass full link targets is not
yet checked on a real phone; links written out in the text work everywhere.

## Tuning the parsers

Each app has its own parser in `src/core/`. Labels change between app releases (YouTube 21.47
changed its separators), so recheck on a real phone after big app updates. To measure and fix:

1. Use a **test account**. Turn collection on and scroll each app for a few minutes.
2. Open **Developer tools** in the app. It shows the last raw screens, their view ids and text,
   and which posts were recognised.
3. Share raw screens to yourself, save them as fixtures in `test/`, fix the parser until the tests
   pass, and record recall: posts recognised ÷ posts actually on screen.
4. Also check that DMs and stories in each app really are blocked. The blocked-screen check
   matches window class names; apps that open DMs inside their main screen (Instagram) need a
   rule like `FEED_TABS`.

## Layout

```
src/app/            screens (Expo Router): home, setup, feed, donate, connect, developer
src/core/           pure logic, no React Native: one parser per app (instagram, x, youtube, facebook, tiktok, linkedin, reddit, truthsocial; x-ocr and instagram-ocr for iOS), surface, platforms, sightings, payload, report, arbiter, consent
src/state/          DonationProvider (app state, snapshot processing, donation) and storage
src/native/         typed wrapper around the FeedObserver native module
plugins/            config plugin + Kotlin sources copied into android/ at prebuild
targets/broadcast/  iOS broadcast extension (Swift): text recognition, screen classifier, snapshot queue
modules/feed-observer-ios/  iOS side of the FeedObserver module, and the broadcast picker
ios-tests/          Swift tests for the screen classifier (scripts/test-ios.sh)
test/               node --test suites
docs/               using the app, building it, iOS, field notes, API proposal for the Arbiter backend team
```

`android/` and `ios/` are generated and git-ignored. Change native code in `plugins/feed-observer/`,
`targets/broadcast/` and `modules/feed-observer-ios/`, never in `android/` or `ios/`.

## Not built yet

- **An always-on iPhone version.** iOS only allows reading other apps during a broadcast the user
  starts each time (see [docs/ios.md](docs/ios.md)). Tested on an iPhone 2026-12-17; not feasible
  as the main route for donors. The app also can't stop a broadcast yet.
- **Platform data exports** (Instagram's "posts viewed", TikTok's watch history) as a second,
  after-the-fact source. Arbiter's current rule says imported history is never uploaded, so this
  is a policy decision first.
- **Distribution.** Google Play reviews accessibility apps that aren't for disability use strictly.
  Plan to distribute the pilot as an APK.
