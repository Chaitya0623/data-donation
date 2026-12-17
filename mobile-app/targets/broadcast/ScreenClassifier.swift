import Foundation

/** A line of text Vision found on screen, in screen pixels (top-left origin). */
struct TextNode: Equatable {
  let text: String
  let left: Int
  let top: Int
  let right: Int
  let bottom: Int
}

enum ScreenVerdict: Equatable {
  /** A feed screen of a supported app: keep these nodes. */
  case feed(app: String, nodes: [TextNode])
  /** A private screen of any app (messages, typing, search, settings): keep nothing, count it. */
  case blocked(String)
  /** Not a supported feed (another app, the home screen): keep nothing. */
  case unknown
}

/**
 * Decides, from the text alone, whether a frame is a supported feed. iOS does
 * not tell a broadcast which app is on screen, so this is the only gate: a
 * frame is kept only when it is recognised as an X or Instagram feed and shows
 * nothing private. Everything else is dropped before anything is written.
 *
 * Order matters: notification banners are cut out first, then private screens
 * are blocked, then the app is recognised. Pure Foundation, so it is tested
 * with `scripts/test-ios.sh` (swiftc, no Xcode needed).
 */
enum ScreenClassifier {
  static func classify(_ input: [TextNode], height: Int) -> ScreenVerdict {
    guard height > 0, !input.isEmpty else { return .unknown }
    let nodes = withoutBanner(input, height: height)
    if keyboardVisible(nodes, height: height) { return .blocked("keyboard") }
    if let cue = privateCue(nodes) { return .blocked(cue) }

    // Instagram's launch screen ("from ∞ Meta"): not a feed.
    if nodes.contains(where: { $0.top > height * 80 / 100 && matches($0.text, #"Meta$"#) }) { return .unknown }

    let (x, instagram) = scores(nodes, height: height)
    if x >= 2 && x >= instagram { return .feed(app: "ocr:x", nodes: nodes) }
    if instagram >= 2 { return .feed(app: "ocr:instagram", nodes: nodes) }
    return .unknown
  }

  // MARK: Privacy

  /**
   * A notification banner (another app's message preview) slides over the
   * top of the screen. Its time reads "now" or "2m ago"; when one shows, the
   * whole top band is dropped.
   */
  static func withoutBanner(_ nodes: [TextNode], height: Int) -> [TextNode] {
    let band = height * 22 / 100
    let banner = nodes.contains { $0.top < band && matches($0.text, #"^(now|\d{1,2}[mh] ago)$"#) }
    return banner ? nodes.filter { $0.top >= band } : nodes
  }

  /** The on-screen keyboard: the donor is typing. Its keys are single letters. */
  static func keyboardVisible(_ nodes: [TextNode], height: Int) -> Bool {
    let lower = nodes.filter { $0.top > height * 55 / 100 }
    let keys = lower.filter { $0.text.count == 1 && $0.text.first!.isLetter }.count
    let named = lower.contains { ["space", "return", "go", "search", "send"].contains($0.text.lowercased()) && $0.bottom > height * 85 / 100 }
    return keys >= 8 || (keys >= 4 && named)
  }

  /** Words that only private screens show: messages, notifications, search, settings, compose, comments. */
  static func privateCue(_ nodes: [TextNode]) -> String? {
    for node in nodes {
      let text = node.text.lowercased()
        .replacingOccurrences(of: "…", with: "")
        .replacingOccurrences(of: "...", with: "")
        .trimmingCharacters(in: .whitespaces)
      if PRIVATE_EXACT.contains(text) { return text }
      if let prefix = PRIVATE_PREFIX.first(where: { text.hasPrefix($0) }) { return prefix }
    }
    return nil
  }

  // MARK: Apps

  /**
   * How much a frame looks like X and like Instagram. Local test builds also
   * keep frames scoring 1 ("near misses") to tune these cues on real screens.
   */
  static func scores(_ nodes: [TextNode], height: Int) -> (x: Int, instagram: Int) {
    let rows = rowsOf(nodes)
    return (xScore(rows, height: height), instagramScore(rows, height: height))
  }

  /** X: "Name @handle · 2h" headers, and the For you / Following tabs. */
  static func xScore(_ rows: [String], height: Int) -> Int {
    let headers = rows.filter { matches($0, #"@[A-Za-z0-9_]{1,15}\s*[·•]\s*(\d{1,2}[smhd]|[A-Z][a-z]{2} \d{1,2})\b"#) }.count
    let tabs = rows.contains { matches($0, #"\bFor you\b.*\bFollowing\b"#) } ? 1 : 0
    return headers * 2 + tabs
  }

  /** Instagram: its feed's fixed phrases and shapes. Each counts once. */
  static func instagramScore(_ rows: [String], height: Int) -> Int {
    let cues = [
      #"^Liked by "#,
      #"^View all [\d,]+ comments?$"#,
      #"^[\d,.]+[KM]? likes$"#,
      #"^Suggested for you$"#,
      #"^Sponsored$"#,
      #"^Instagram$"#,
      #"^Your story\b"#,
      #"(?i)original audio"#,
      // The current feed (2026): post ages, cut-off captions, Follow buttons, the Reels tab.
      #"^\d{1,2} (minute|hour|day|week)s? ago$"#,
      #"^(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}$"#,
      #"^[a-z0-9._]{2,30} .+(…|\.\.\.) ?more$"#,
      #"^Follow$"#,
      #"^Reels$"#,
    ]
    return cues.filter { cue in rows.contains { matches($0, cue) } }.count
  }

  /** Nodes on the same line, left to right, joined with spaces. */
  static func rowsOf(_ nodes: [TextNode]) -> [String] {
    var rows: [[TextNode]] = []
    for node in nodes.sorted(by: { ($0.top, $0.left) < ($1.top, $1.left) }) {
      let center = (node.top + node.bottom) / 2
      if let last = rows.last?.first, abs((last.top + last.bottom) / 2 - center) <= max(4, (last.bottom - last.top) / 2) {
        rows[rows.count - 1].append(node)
      } else {
        rows.append([node])
      }
    }
    return rows.map { $0.sorted { $0.left < $1.left }.map(\.text).joined(separator: " ") }
  }

  static func matches(_ text: String, _ pattern: String) -> Bool {
    text.range(of: pattern, options: .regularExpression) != nil
  }
}

private let PRIVATE_EXACT: Set<String> = [
  "messages", "message", "send message", "new message", "start a new message", "chats", "inbox", "direct",
  "primary", "requests", "type a message", "write a message", "notifications", "search", "search x",
  "edit profile", "settings", "settings and privacy", "your activity", "saved", "bookmarks", "drafts",
  "post your reply", "everyone can reply", "enter passcode", "touch id or enter passcode",
]
private let PRIVATE_PREFIX = ["add a comment for", "reply to @", "message @", "send message to"]
