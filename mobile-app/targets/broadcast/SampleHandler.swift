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

  override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
    writer.setBroadcasting(true)
  }

  override func broadcastFinished() {
    writer.setBroadcasting(false)
  }

  override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer, with sampleBufferType: RPSampleBufferType) {
    guard sampleBufferType == .video else { return }
    writer.heartbeat()
    let now = CFAbsoluteTimeGetCurrent()
    guard now - lastRead >= Self.interval else { return }
    lastRead = now
    guard writer.isCollecting, let pixels = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    let orientation = Self.orientation(of: sampleBuffer)
    autoreleasepool { read(pixels, orientation: orientation) }
  }

  private func read(_ pixels: CVPixelBuffer, orientation: CGImagePropertyOrientation) {
    let fingerprint = Fingerprint.of(pixels)
    if Fingerprint.similar(fingerprint, lastFingerprint) { return }
    lastFingerprint = fingerprint

    let result = reader.read(pixels, orientation: orientation)
    switch ScreenClassifier.classify(result.nodes, height: result.height) {
    case .unknown:
      return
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
