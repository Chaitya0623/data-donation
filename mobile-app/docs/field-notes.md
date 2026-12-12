# Field notes: guardrails, device cost and real-phone findings

Last updated 2026-12-08. These notes cover what the Android app protects, what it costs the phone,
and what we learned testing on an emulator and on a real phone (OnePlus, Android 15). Update them
after each test session.

## Guardrails

iOS has its own guardrails (screen broadcast, frames never stored, private screens and
notification banners dropped): see [ios.md](ios.md).

The full table, with the file each rule lives in, is in the README under "Privacy rules". In short:

**What the app reads**
- Only the listed apps: Instagram, X, YouTube, Facebook, TikTok, LinkedIn, Reddit and Truth Social.
  Every other app is
  ignored by Android before our code runs.
- Only while collection is on. Pausing in the app stops reading at once.
- Never text fields or passwords, so nothing the donor types.
- Never messages, stories, notifications, settings, login or compose screens.
- Never screens with a search box: the query and its results are the donor's own action.
- Never the donor's library: history, likes, saves, playlists, profile.
- Instagram only while its Home or Reels tab is selected and no sheet is open. That keeps out
  Messages, Search, Profile, comments and share sheets, which open inside the same screen.
- Facebook, TikTok, LinkedIn, Reddit and Truth Social only while a feed tab is selected (Home,
  Popular, Video, Reels, For You, Following). If an app does not report which tab is selected, nothing is read: it fails closed.
- On YouTube, a video the donor opened is not counted, only what the feed showed.

**What stays on the phone**
- Raw screen reads are deleted as soon as they are parsed. Anything not recognised as a feed post is
  dropped.
- "Suggested for you", and the Subscriptions and Following feeds, are never sent: they reveal whom
  the donor follows.
- LinkedIn's "X likes this" lines and connection degree ("2nd") are never kept, nor Truth
  Social's "X ReTruthed" lines or the usernames of Reddit posters.
- YouTube, Facebook, TikTok, LinkedIn, Reddit and Truth Social are not sent at all yet. Only Instagram and X are, and only
  posts whose author Arbiter reports as public. Unknown counts as private.
- Sending is manual: the donor reviews posts, can switch any off, and taps Donate.
- No cloud backup of app data.

**Rules for the team**
- The repo is public. Never commit raw captures, screenshots, test-account details or real feed
  content. Test fixtures keep only public post text, and new platforms use synthetic fixtures until
  real ones are trimmed.
- Delete raw captures from your computer after tuning.
- Do not work around platform integrity checks (emulator detection, device attestation, sign-in
  challenges). If a platform blocks the emulator, use a real phone.

## Device cost: battery, heat, storage

**Not measured yet.** Nothing so far suggests a problem: the test phone did not get noticeably
warm during about an hour of use. But we have no numbers, and we need them before a pilot.

How the design keeps the cost down:

- **No screen recording, no image processing, no machine learning on the phone.** The app reads the
  same text the screen reader uses. That is far lighter than capturing frames or running a vision
  model, which is what makes phones heat up.
- **Throttled.** At most one screen read every 800 ms while one of the listed apps is scrolling, and
  nothing when the screen has not changed. Android batches events to at most one per 300 ms.
- **Bounded.** At most 400 elements, 40 levels deep and 2,000 characters per element per read.
- **Idle elsewhere.** In any other app, or with collection paused, the service does no work.
- **Storage is capped.** Raw reads go into 50-line batch files. They are capped at 25 MB in total,
  and the oldest are dropped past that. The app turns them into posts every 3 s while it is open,
  then deletes them.

To measure before a pilot (on a real phone, about 30 minutes each):

1. Battery: scroll each app for 15 minutes with collection on, then 15 with it paused. Compare
   Settings → Battery → app usage, or run `adb shell dumpsys batterystats --reset` and then read
   `adb shell dumpsys batterystats com.anonymous.arbiterdatadonation` afterwards.
2. Heat: `adb shell dumpsys thermalservice` before and after, collection on and paused.
3. Jank: scroll with collection on and watch for dropped frames, using
   `adb shell dumpsys gfxinfo com.instagram.android`.
4. Survival: leave collection on for a day of normal use. Phone makers (OnePlus, Samsung, Xiaomi)
   stop background services to save battery. Check the service is still bound with
   `adb shell dumpsys accessibility`. If it is not, donors need a step to exempt the app from battery
   optimisation.

## Real-phone findings (2026-12-08)

| App | Result |
| --- | --- |
| Instagram | Works: author, caption, Home or Reels, post type, counts, sound, ads. |
| X | Rewritten from real screens (src/core/x.ts): display name, @handle, verified badge, post age, text, photo/video, reply/repost/like/view counts, ads; quoted posts are no longer taken for the author. Gaps: X's tab bar does not report the selected tab, so For you and Following cannot be told apart; posts without a visible @handle are skipped. |
| YouTube 21.47 | Broke, then fixed. The new version separates label parts with en dashes and writes "verified" in lowercase, so no card matched. Feed ads have a new "Sponsored – headline" layout. Home has its own top tabs, and "Subs" (Subscriptions) is now detected. Shorts in the Home feed carry no channel name, so they are not recorded. |
| TikTok | The first draft worked on its first real screens, with no account: author, caption, For You, likes, shares, sound. Fixed: a "Follow NAME" button was taken as the caption. |
| LinkedIn | The first draft mostly worked: author, text, post age, ads. Fixed: the previous post's "579 reactions" was taken as an ad's author. To check: one post may have saved the author's job title instead of the post text. |
| Facebook | Not tested: no account. |
| Reddit, Truth Social | Not tested: first drafts written 2026-12-09 without the apps installed. |

## Testing notes

- **The emulator is fine for Instagram and YouTube, but not for X.** X refuses emulator logins
  ("Please use official X apps"). Google's sign-in on the emulator also locked a fresh test account
  ("unusual activity"), which left the Play Store unusable. Use a real phone for X, and for anything
  that needs a new account.
- **Use a USB cable for test sessions.** Wireless debugging dropped several times when the phone
  locked or its Wi-Fi changed. On macOS, VS Code (and Claude Code inside it) can lose the Local
  Network permission, so every LAN address fails with "No route to host"; start `adb pair` and the
  adb server from Terminal instead. Once, the Mac could not see the phone on the network at all until it
  was restarted. Set the screen timeout to 10 minutes while testing.
- **Capturing raw screens for tuning.** The app processes and deletes raw snapshots only while
  Arbiter is open, so scroll the other app without opening Arbiter, then copy
  `files/feed_snapshots/` with `adb shell run-as`. (`uiautomator dump` fails while a video
  is playing, and X autoplays.)
- **Keeping it running on a donor's phone.** Install the standalone build (`./gradlew
  assembleRelease`, JavaScript bundled in), never the development build. Feed reading is native,
  so it keeps going with the app closed and no network; posts are processed the next time the app
  opens (raw reads wait on the phone, capped at 25 MB). Setup and the home screen ask the donor to
  exempt the app from battery optimisation, so phone makers cannot stop it in the background.
- **The installed development build needs the Mac's dev server.** When testing stops, either install
  the standalone build or turn the app off under Settings → Accessibility, so it does not keep
  reading in the background.

## Next

1. X: find another way to tell For you from Following (the tab bar does not report it).
   Also check X's Messages: if they open inside X's main screen, the screen-name rule does not
   skip them. The X parser only keeps posts with a post header, so no message is saved, but
   the raw read would sit on the phone until Arbiter next opens.
2. Facebook, Reddit and Truth Social: test on a real phone.
3. Measure battery, heat and background survival (above).
4. Before enabling uploads for YouTube, Facebook, TikTok, LinkedIn, Reddit or Truth Social: real fixtures, the donor
   notice, and Arbiter accepting the platform.
