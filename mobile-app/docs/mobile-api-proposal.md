# Proposal: mobile feed donations on Arbiter

Status: **proposal for the Arbiter backend team, not implemented on the server.**
Date: 2026-11-29. Client: `mobile-app/` (Android). It extends the browser extension's contract in
`docs/arbiter-api.md` (guide § A4); everything not mentioned here is unchanged.

## Why mobile needs a different shape

The extension reads the platform's own JSON, so every post arrives with `authorIsPrivate` as
the platform reported it. A phone app cannot read another app's network traffic (Android ignores
user certificates and Instagram and X pin theirs), so the Android app reads the **on-screen
text** through an Accessibility Service instead. Screen text shows the author's handle, display
name, post text and "Sponsored"/"Promoted" labels. It does **not** show whether the author's
account is private.

So the phone cannot apply the public/private rule (#1479) by itself. This proposal moves that one
check to Arbiter, which already collects these platforms: the phone asks about **authors only**,
and sends a post's content only after Arbiter has reported its author public.

## Flow

```
phone: screen text ─▶ on-device parser ─▶ local "sightings" ─▶ donor reviews
     ─▶ POST /mobile/authors  (handles only; Arbiter answers public / private / unknown; stores nothing)
     ─▶ POST /mobile/sightings (only sightings whose author was reported public)
```

Raw screen text, screenshots and anything not recognised as a feed post never leave the phone.

## Changes to existing routes

- `POST /api/v1/donations/pair`: accept `"browser": "android-app"`. `extensionVersion` holds the
  app version. Everything else is as for the extension (one-time code, upload-only key).
- `POST /api/v1/donations/consent`: accept `scopes.mobileFeedObserver: true` with
  `scopes.automaticUpload: false` (the app only uploads when the donor taps Donate). The notice
  text is in `mobile-app/src/core/consent.ts` (version `2026-11-29.1`) and needs the same legal
  and ethics review as the extension's notice.
- `GET /me` and `POST /withdraw` are unchanged. Withdraw must also erase mobile sightings.

## New routes (auth: donation key)

### `POST /api/v1/donations/mobile/authors`

```json
{ "platform": "instagram | x", "handles": ["natgeo", "reuters"] }
```

- At most 100 handles. Handles are case-insensitive.
- `200`:

```json
{ "authors": [
  { "handle": "natgeo", "authorIsPrivate": false },
  { "handle": "someone", "authorIsPrivate": true },
  { "handle": "newaccount", "authorIsPrivate": null }
] }
```

- `null` means Arbiter cannot tell right now. The phone treats it as private, keeps the post on
  the device and asks again next time.
- **The server must not store or log the handles** it is asked about. This route is how the
  handles of private accounts that appear in a donor's feed reach Arbiter at all, so it needs
  explicit sign-off from legal and ethics review.
- Rate limits as for `/presign`.

### `POST /api/v1/donations/mobile/sightings`

```json
{
  "batchId": "uuid-v4",
  "items": [
    {
      "itemId": "client key, echoed back",
      "platform": "x",
      "authorHandle": "Reuters",
      "authorIsPrivate": false,
      "authorName": "Reuters",
      "text": "Markets rally as inflation cools for a third month.",
      "isSponsored": false,
      "seenAt": "2026-11-29T10:00:00.000Z",
      "surface": "home",
      "kind": "video",
      "postedAt": "2026-11-29T01:00:00.000Z",
      "postedLabel": "9 hours ago",
      "location": "Kyiv, Ukraine",
      "audio": "Reuters · Original audio",
      "collaborators": ["reutersworld"],
      "verified": true,
      "durationSec": 628,
      "metrics": { "likes": 26683, "comments": 145, "reposts": 1041, "shares": 6102, "saves": 900, "views": 73000 }
    }
  ]
}
```

Every field after `seenAt` is optional and present only when the app showed it:

| Field | Meaning |
| --- | --- |
| `surface` | Which feed showed it: `home`, `reels`, `shorts`, `up_next` (the list under a video), `for_you`, `video` or `popular` (Reddit). The phone also knows `subscriptions` and `following` but never sends them: they show whom the donor follows. |
| `kind` | `photo`, `video`, `carousel`, `reel`, `short`, `live` or `post` |
| `postedAt` | Approximate posting time worked out on the phone from the age label, rounded down to the hour |
| `postedLabel` | The age label as shown ("9 hours ago", "November 24"), so the server can redo the maths |
| `location`, `audio`, `collaborators` | The post's tagged place, sound or song, and co-authors |
| `verified` | The platform's verified badge on the author |
| `durationSec` | Video length |
| `links` | *Proposed, not sent yet.* Up to 5 web links in the post's text (a shared article or site), e.g. `https://nytimes.com/2026/12/10/climate`. Some are cut off as the app shows them (`nytimes.com/2026/12/…` becomes `nytimes.com/2026/12`). Not the post's own address: the apps do not expose it. |
| `metrics` | Public counts as last seen on the post: `likes`, `comments`, `reposts`, `shares`, `saves`, `views`, `watching` (live). Counts shown as "566K" are rounded by the app. |

- At most 100 items; `batchId` is an idempotency key, as for presign.
- `seenAt` is the minute the feed first showed the post, rounded down. Nothing else
  viewer-specific is sent: no dwell, no seen count, no likes or follows. The phone also knows
  when Instagram marked a post "Suggested" (from an account the donor does not follow), which is
  useful for studying recommendations, but it is **kept on the phone**: on a feed of followed
  accounts, "not suggested" would reveal whom the donor follows. If the team wants it, it needs
  its own consent line.
- The phone does not see photos or videos, only their labels, and long captions are cut at
  "… more". Arbiter's collectors can fetch the full post and media by matching platform, author,
  text and `postedAt`.
- The server **checks the author again** and refuses any whose author it does not hold as public
  (`reason: "private" | "unknown_visibility"`), as the presign route does today.
- `200`:

```json
{ "items": [ { "itemId": "…", "status": "accepted | exists | rejected", "reason": "only when rejected" } ] }
```

The phone only uploads when the donor taps Donate, so these are short JSON requests, not S3 uploads.
If Arbiter would rather keep one ingestion path, the same items can go through `/presign` as
`kind: "sighting"` JSON objects instead. Tell us and the client will switch.

## What Arbiter does with a sighting

A sighting names a post, but it is not the post. The suggested handling is to match it to a post
Arbiter's collectors already hold (platform + author + text), or fetch it through those collectors,
and then record a feed exposure: "a donor's feed showed this public post at this minute". Feed
insights (guide § B4) can then count exposures from mobile alongside extension donations.

## Open questions for the backend team

1. Is the author-lookup route acceptable to legal and ethics review? If it isn't, the alternative
   is for the phone to download a list of hashed public handles. That is heavier, but nothing
   about private accounts leaves the phone.
2. Do you want sightings as their own route (above), or as `/presign` objects?
3. Should accounts the phone reads through be registered (`/accounts`) as the extension does? The
   accessibility tree does show the signed-in account on profile screens, but the app does not
   read it yet.
