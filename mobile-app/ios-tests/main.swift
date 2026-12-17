// Tests for the iOS screen classifier, runnable without Xcode:
//   scripts/test-ios.sh
// Builds targets/broadcast/ScreenClassifier.swift with this file for macOS.
import Foundation

var failures = 0
func check(_ condition: Bool, _ name: String) {
  print(condition ? "✔ \(name)" : "✖ \(name)")
  if !condition { failures += 1 }
}

let H = 2532
var y = 300
func node(_ text: String, x: Int = 40, top: Int? = nil) -> TextNode {
  let t = top ?? { y += 60; return y }()
  return TextNode(text: text, left: x, top: t, right: x + 600, bottom: t + 40)
}

y = 150
let xFeed = [
  node("For you", x: 200, top: 200), node("Following", x: 700, top: 200),
  node("Jane Doe @janedoe · 2h"), node("Big turnout at the town hall tonight."),
  node("12", x: 120), node("Acme @acme · 5h"), node("Ad"),
]
if case let .feed(app, _) = ScreenClassifier.classify(xFeed, height: H) { check(app == "ocr:x", "x feed is recognised") } else { check(false, "x feed is recognised") }

y = 150
let instagram = [
  node("Instagram", top: 160), node("Your story", top: 420), node("natgeo"), node("Sponsored"),
  node("Liked by friend and others"), node("natgeo A view of the reef… more"), node("View all 56 comments"),
]
if case let .feed(app, _) = ScreenClassifier.classify(instagram, height: H) { check(app == "ocr:instagram", "instagram feed is recognised") } else { check(false, "instagram feed is recognised") }

y = 150
let messages = [node("Messages", top: 160), node("Jane Doe @janedoe · 2h"), node("See you tomorrow"), node("Following")]
check(ScreenClassifier.classify(messages, height: H) == .blocked("messages"), "a messages screen is blocked")

let keyboard = xFeed + "QWERTYUIOP".map { node(String($0), x: 20, top: 1900) }
check(ScreenClassifier.classify(keyboard, height: H) == .blocked("keyboard"), "a visible keyboard blocks the frame")

let commentBox = instagram + [node("Add a comment for natgeo…", top: 2300)]
check(ScreenClassifier.classify(commentBox, height: H) == .blocked("add a comment for"), "the comment box blocks the frame")

y = 700
let lowerFeed = [node("Jane Doe @janedoe · 2h"), node("Big turnout at the town hall tonight."), node("Acme @acme · 5h")]
let banner = lowerFeed + [node("WhatsApp", top: 120), node("now", x: 900, top: 120), node("Mum: call me when you land", top: 180)]
if case let .feed(_, nodes) = ScreenClassifier.classify(banner, height: H) {
  check(!nodes.contains { $0.text.hasPrefix("Mum") || $0.text == "WhatsApp" }, "a notification banner is cut out")
} else {
  check(false, "a notification banner is cut out")
}

y = 150
let other = [node("Weather"), node("Cupertino"), node("Partly cloudy")]
check(ScreenClassifier.classify(other, height: H) == .unknown, "another app is not kept")

check(ScreenClassifier.rowsOf([node("Jane Doe", x: 40, top: 500), node("@janedoe · 2h", x: 300, top: 502)]) == ["Jane Doe @janedoe · 2h"], "nodes on one line make one row")

y = 150
let splash = [node("Instagram", top: 900), node("from", top: 1700), node("∞0 Meta", top: 1760)]
check(ScreenClassifier.classify(splash, height: H) == .unknown, "the launch screen is not a feed")

y = 400
let newFeed = [node("natgeo"), node("Follow", x: 700), node("natgeo A view of the reef at dawn… more", top: 1500), node("3 hours ago")]
if case let .feed(app, _) = ScreenClassifier.classify(newFeed, height: H) { check(app == "ocr:instagram", "the current instagram feed is recognised") } else { check(false, "the current instagram feed is recognised") }

print(failures == 0 ? "all passed" : "\(failures) failed")
exit(failures == 0 ? 0 : 1)
