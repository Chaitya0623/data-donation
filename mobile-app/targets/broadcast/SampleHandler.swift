import CoreMedia
import Foundation
import ImageIO
import ReplayKit

/**
 * The iOS feed reader. iOS sends this extension every frame of the screen
 * broadcast the donor started (Control Centre or the button in the app). At
 * most once a second, and only while collection is on, it:
 *
 *  1. skips the frame if the screen has not changed;
 *  2. reads its text on the phone (ScreenReader, Apple Vision);
 *  3. keeps it only if ScreenClassifier recognises an X or Instagram feed with
 *     nothing private on it (messages, typing, search, notifications...);
 *  4. writes the text and its positions as a snapshot line, the same format
 *     as Android, for the app to parse.
 *
 * Frames are never stored or sent: the pixels are dropped once read. Broadcast
 * extensions get about 50 MB of memory, so work is done one frame at a time.
 */
final class SampleHandler: RPBroadcastSampleHandler {
  private static let interval: CFAbsoluteTime = 1.0

  private let reader = ScreenReader()
  private let writer = SnapshotWriter()
  private var lastRead: CFAbsoluteTime = 0
  private var lastFingerprint: [UInt8] = []
  private var lastSignature: Int?
  /** Counters for test builds: frames received, read, and what each was judged as. */
  private var stats: [String: Int] = [:]
  private var statsSavedAt: CFAbsoluteTime = 0
  private var server: LoopbackServer?

  override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
    writer.setBroadcasting(true)
    SharedStore.defaults?.set(SharedStore.now(), forKey: "startedAt")
    SharedStore.defaults?.removeObject(forKey: "stats")
    server = LoopbackServer(writer: writer) { [weak self] in self?.statusForApp() ?? [:] }
    server?.start()
  }

  /** What the app shows while the broadcast runs (local test builds, via LoopbackServer). */
  private func statusForApp() -> [String: Any] {
    let defaults = SharedStore.defaults
    return [
      "serviceEnabled": true,
      "serviceConnected": true,
      "collecting": writer.isCollecting,
      "batteryUnrestricted": true,
      "pendingSnapshots": SharedStore.pendingSnapshots(),
      "blockedScreens": defaults?.integer(forKey: SharedStore.Key.blocked) ?? 0,
      "droppedBecauseFull": defaults?.integer(forKey: SharedStore.Key.droppedFull) ?? 0,
      "lastCaptureAt": defaults?.double(forKey: SharedStore.Key.lastCaptureAt) ?? 0,
      "lastApp": defaults?.string(forKey: SharedStore.Key.lastApp) ?? NSNull(),
    ]
  }

  override func broadcastFinished() {
    server?.stop()
    server = nil
    saveStats(force: true)
    SharedStore.defaults?.set(SharedStore.now(), forKey: "finishedAt")
    writer.setBroadcasting(false)
  }

  private func count(_ key: String) {
    stats[key, default: 0] += 1
    saveStats(force: false)
  }

  /** Saved at most every five seconds: only counts, never text. */
  private func saveStats(force: Bool) {
    let now = CFAbsoluteTimeGetCurrent()
    guard force || now - statsSavedAt > 5 else { return }
    statsSavedAt = now
    SharedStore.defaults?.set(stats, forKey: "stats")
  }

  override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer, with sampleBufferType: RPSampleBufferType) {
    guard sampleBufferType == .video else { return }
    writer.heartbeat()
    count("frames")
    let now = CFAbsoluteTimeGetCurrent()
    guard now - lastRead >= Self.interval else { return }
    lastRead = now
    guard writer.isCollecting else { return count("notCollecting") }
    guard let pixels = CMSampleBufferGetImageBuffer(sampleBuffer) else { return count("noPixels") }
    let orientation = Self.orientation(of: sampleBuffer)
    autoreleasepool { read(pixels, orientation: orientation) }
  }

  private func read(_ pixels: CVPixelBuffer, orientation: CGImagePropertyOrientation) {
    let fingerprint = Fingerprint.of(pixels)
    if Fingerprint.similar(fingerprint, lastFingerprint) { return count("unchanged") }
    lastFingerprint = fingerprint

    let result = reader.read(pixels, orientation: orientation)
    count(result.nodes.isEmpty ? "noText" : "read")
    let verdict = ScreenClassifier.classify(result.nodes, height: result.height)
    switch verdict {
    case .unknown: count("unknown")
    case .blocked: count("blocked")
    case let .feed(app, _): count(app)
    }
    switch verdict {
    case .unknown:
      // Local test builds only: keep frames that nearly passed, to tune the cues.
      guard SharedStore.localTest else { return }
      let nodes = ScreenClassifier.withoutBanner(result.nodes, height: result.height)
      let (x, instagram) = ScreenClassifier.scores(nodes, height: result.height)
      guard max(x, instagram) >= 1 else { return }
      if let line = Self.encode(app: "ocr:nearmiss-x\(x)-ig\(instagram)", nodes: nodes, width: result.width, height: result.height) {
        writer.appendNearMiss(line: line)
      }
    case .blocked:
      writer.countBlocked()
    case let .feed(app, nodes):
      let signature = nodes.map(\.text).joined(separator: "\n").hashValue
      if signature == lastSignature { return }
      lastSignature = signature
      if let line = Self.encode(app: app, nodes: nodes, width: result.width, height: result.height) {
        writer.append(line: line, app: app)
      }
    }
  }

  /** {"v":1,"app":"ocr:x","at":…,"screen":"broadcast","size":[w,h],"nodes":[{"t":…,"b":[l,t,r,b]}]} */
  static func encode(app: String, nodes: [TextNode], width: Int, height: Int) -> String? {
    let snapshot: [String: Any] = [
      "v": 1,
      "app": app,
      "at": SharedStore.now(),
      "screen": "broadcast",
      "size": [width, height],
      "nodes": nodes.map { ["t": $0.text, "b": [$0.left, $0.top, $0.right, $0.bottom]] },
    ]
    guard let data = try? JSONSerialization.data(withJSONObject: snapshot) else { return nil }
    return String(data: data, encoding: .utf8)
  }

  private static func orientation(of buffer: CMSampleBuffer) -> CGImagePropertyOrientation {
    #if os(iOS)
      if let raw = CMGetAttachment(buffer, key: RPVideoSampleOrientationKey as CFString, attachmentModeOut: nil) as? NSNumber,
         let value = CGImagePropertyOrientation(rawValue: raw.uint32Value) {
        return value
      }
    #endif
    return .up
  }
}
