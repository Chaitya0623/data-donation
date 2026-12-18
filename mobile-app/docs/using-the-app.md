# Using the app

How a donor (or a tester) uses Arbiter Data Donation once it is installed. To install or build it,
see [build.md](build.md).

## What it does, in one paragraph

While feed reading is on, the app notes which **public** posts Instagram, X and other apps show
you in their feeds: who posted, the text, counts, and whether it was an ad. Everything stays on
your phone until you review it and tap **Donate**. Only Instagram and X posts are sent, and only
when Arbiter confirms the author's account is public. Messages, search, your profile, anything you
type and other apps are never read.

## Android (the main version)

### First-time setup (about 2 minutes)

1. Open the app → **Turn on feed reading**. The setup screen opens Android's Accessibility settings.
2. Find **Arbiter Data Donation** under *Downloaded apps* and switch it on.
   - Greyed out? Android 13+ blocks this for apps installed outside the Play Store. Go to
     Settings → Apps → Arbiter Data Donation → ⋮ → **Allow restricted settings**, then try again.
     The setup screen has a button for this.
3. Back in the app, accept the **battery exemption** prompt. Without it, some phones (OnePlus,
   Samsung, Xiaomi) stop feed reading in the background.
4. On the home screen, switch **Collection** on.

### Day to day

- Use Instagram, X, YouTube and the other apps as usual. There's nothing to start or stop.
- Pause any time with the **Collection** switch. Nothing is read while it is off.
- Feed reading keeps going with the app closed. Posts are processed next time you open the app.

### Review and donate

1. Home → **Review your feed**: every recognised post, newest first. Switch off any you don't want
   to share.
2. **See what your feed showed you**: a summary for today, 7 days or all time (accounts shown most,
   ads, suggested posts, post types). It is computed on the phone and never sent.
3. **Donate**:
   - With a **pairing code** from Arbiter: enter it on the Connect screen, then Donate.
   - Without Arbiter: choose **Use demo mode**. Nothing is sent; Donate shows exactly what a real
     donation would send.

### Stopping for good

Switch the app off under Settings → Accessibility, or uninstall it. Uninstalling deletes
everything it stored.

## iPhone (test version)

iPhones don't let one app read another in the background, so on iOS the app reads the screen only
during a **broadcast** you start yourself, each time. It currently recognises X and Instagram.

1. Open the app → **Start feed reading** → in iOS's sheet, tap **Start Broadcast** (wait for the
   3-second countdown). A red indicator shows while it runs.
2. Scroll X or Instagram slowly. The phone reads the screen's text at most once a second.
   Screenshots are never saved; only recognised feed text is kept.
3. Go back to the app **while the broadcast is still running** (test builds only) and open
   **Review your feed**. Posts appear within a few seconds.
4. Stop with the red indicator or from Control Centre (tap the red Screen Recording button).
   The app can't stop it yet.

Review, the summary and Donate then work as on Android.

## Developer tools

Home → **Developer tools** shows the last raw screens the app read, with their text, and which
posts were recognised. Use it to check what is being read and to save examples for tuning the
parsers (see "Tuning the parsers" in the [README](../README.md)).

## What is never read or kept

- Messages, notifications, search, settings, login and compose screens; your own profile, likes,
  saves and history.
- Anything typed: text fields, passwords, and on iPhone any screen with the keyboard open.
- Other apps. On iPhone, notification banners are cut out of the frame.
- Screenshots and video: the phone keeps text only, and raw text is deleted once parsed.

Full list, with where each rule lives in the code: README → "Privacy rules".
