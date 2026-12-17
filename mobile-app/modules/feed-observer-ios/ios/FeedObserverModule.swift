import ExpoModulesCore
import Network
import ReplayKit
import UIKit

/**
 * The app side of the iOS feed reader, with the same JS API as Android's
 * FeedObserverModule (src/native/feedObserver.ts). The broadcast extension
 * (targets/broadcast) writes snapshots to the App Group; this module reports
 * its status, hands batches to JS and deletes them once parsed.
 *
 * Keep APP_GROUP and the extension id in sync with targets/broadcast.
 */
public class FeedObserverModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FeedObserver")

    AsyncFunction("getStatus") { () -> [String: Any] in
      LoopbackClient.enabled ? LoopbackClient.status() : SnapshotQueue.status()
    }

    AsyncFunction("setCollecting") { (collecting: Bool) in
      SnapshotQueue.defaults?.set(collecting, forKey: "collecting")
    }

    // Android only: iOS has no accessibility service or battery exemption.
    AsyncFunction("openAccessibilitySettings") {}
    AsyncFunction("openBatterySettings") {}

    AsyncFunction("openAppDetails") {
      if let url = URL(string: UIApplication.openSettingsURLString) {
        UIApplication.shared.open(url)
      }
    }.runOnQueue(.main)

    AsyncFunction("readBatch") { () -> [String: Any]? in
      LoopbackClient.enabled ? LoopbackClient.readBatch() : SnapshotQueue.readOldestBatch()
    }

    AsyncFunction("acknowledgeBatch") { (id: String) -> Bool in
      LoopbackClient.enabled ? LoopbackClient.acknowledge(id) : SnapshotQueue.acknowledge(id)
    }

    AsyncFunction("clearSnapshots") {
      SnapshotQueue.clear()
    }

    View(BroadcastPickerView.self) {}
  }
}

/** The App Group queue, read side. Layout: targets/broadcast/SharedStore.swift. */
enum SnapshotQueue {
  static let appGroup = "group.com.anonymous.arbiterdatadonation"
  private static let batchName = try! NSRegularExpression(pattern: "^batch-(\\d+)-(\\d+)\\.jsonl$")

  static var defaults: UserDefaults? { UserDefaults(suiteName: appGroup) }

  static var directory: URL? {
    guard let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) else { return nil }
    let directory = root.appendingPathComponent("feed_snapshots", isDirectory: true)
    try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    return directory
  }

  static func status() -> [String: Any] {
    let defaults = defaults
    let now = Date().timeIntervalSince1970 * 1000
    let heartbeat = defaults?.double(forKey: "heartbeatAt") ?? 0
    // The extension writes a heartbeat every two seconds while the broadcast runs.
    let broadcasting = (defaults?.bool(forKey: "broadcasting") ?? false) && now - heartbeat < 8000
    return [
      "serviceEnabled": broadcasting,
      "serviceConnected": broadcasting,
      "collecting": defaults?.bool(forKey: "collecting") ?? false,
      "batteryUnrestricted": true,
      "pendingSnapshots": pendingSnapshots(),
      "blockedScreens": defaults?.integer(forKey: "blockedScreens") ?? 0,
      "droppedBecauseFull": defaults?.integer(forKey: "droppedFull") ?? 0,
      "lastCaptureAt": defaults?.double(forKey: "lastCaptureAt") ?? 0,
      "lastApp": defaults?.string(forKey: "lastApp") ?? NSNull(),
    ]
  }

  static func readOldestBatch() -> [String: Any]? {
    guard let directory else { return nil }
    var batch = oldestBatch(directory)
    if batch == nil {
      let current = directory.appendingPathComponent("current.jsonl")
      guard let size = try? current.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > 0 else { return nil }
      // Close the extension's current batch: a rename is atomic, and the
      // extension starts a new file on its next write.
      let lines = ((try? String(contentsOf: current, encoding: .utf8)) ?? "").split(separator: "\n").count
      let target = directory.appendingPathComponent("batch-\(Int64(Date().timeIntervalSince1970 * 1000))-\(lines).jsonl")
      try? FileManager.default.moveItem(at: current, to: target)
      batch = oldestBatch(directory)
    }
    guard let batch, let text = try? String(contentsOf: batch, encoding: .utf8) else { return nil }
    let lines = text.split(separator: "\n").map(String.init).filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
    return ["id": batch.lastPathComponent, "lines": lines]
  }

  static func acknowledge(_ name: String) -> Bool {
    guard let directory, matches(name) != nil else { return false }
    return (try? FileManager.default.removeItem(at: directory.appendingPathComponent(name))) != nil
  }

  static func clear() {
    if let directory { try? FileManager.default.removeItem(at: directory) }
    for key in ["blockedScreens", "droppedFull", "lastCaptureAt", "lastApp"] {
      defaults?.removeObject(forKey: key)
    }
  }

  private static func pendingSnapshots() -> Int {
    guard let directory else { return 0 }
    let files = (try? FileManager.default.contentsOfDirectory(atPath: directory.path)) ?? []
    let closed = files.compactMap { name -> Int? in
      guard let match = matches(name), let range = Range(match.range(at: 2), in: name) else { return nil }
      return Int(name[range])
    }.reduce(0, +)
    let current = (try? String(contentsOf: directory.appendingPathComponent("current.jsonl"), encoding: .utf8))?
      .split(separator: "\n").count ?? 0
    return closed + current
  }

  private static func oldestBatch(_ directory: URL) -> URL? {
    let files = (try? FileManager.default.contentsOfDirectory(atPath: directory.path)) ?? []
    let oldest = files.compactMap { name -> (String, Int64)? in
      guard let match = matches(name), let range = Range(match.range(at: 1), in: name), let stamp = Int64(name[range]) else { return nil }
      return (name, stamp)
    }.min { $0.1 < $1.1 }
    return oldest.map { directory.appendingPathComponent($0.0) }
  }

  private static func matches(_ name: String) -> NSTextCheckingResult? {
    batchName.firstMatch(in: name, range: NSRange(name.startIndex..., in: name))
  }
}

/**
 * Apple's broadcast picker, which is the only way an app may start a screen
 * broadcast. Its own icon is hidden: the JS button drawn underneath shows
 * through, and a tap anywhere opens iOS's "Screen Broadcast" sheet with
 * Arbiter preselected.
 */
class BroadcastPickerView: ExpoView {
  private let picker = RPSystemBroadcastPickerView(frame: .zero)

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    picker.showsMicrophoneButton = false
    picker.preferredExtension = Bundle.main.bundleIdentifier.map { "\($0).broadcast" }
    addSubview(picker)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    picker.frame = bounds
    for case let button as UIButton in picker.subviews {
      button.frame = bounds
      button.setImage(nil, for: .normal)
      button.setImage(nil, for: .highlighted)
    }
  }
}

/**
 * Local test builds only: a free Apple account has no App Group, so the app
 * asks the running broadcast for its snapshots over a loopback socket (see
 * targets/broadcast/LoopbackServer.swift). Enabled only when the App Group is
 * unavailable and this build carries an ArbiterLocalTestToken.
 */
enum LoopbackClient {
  private static let port: UInt16 = 47213

  private static var token: String? {
    Bundle.main.object(forInfoDictionaryKey: "ArbiterLocalTestToken") as? String
  }

  static var enabled: Bool {
    token != nil && FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: SnapshotQueue.appGroup) == nil
  }

  static func status() -> [String: Any] {
    if let data = request("status"),
       let value = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
      return value
    }
    // No answer: the broadcast is not running.
    return [
      "serviceEnabled": false, "serviceConnected": false, "collecting": false, "batteryUnrestricted": true,
      "pendingSnapshots": 0, "blockedScreens": 0, "droppedBecauseFull": 0, "lastCaptureAt": 0, "lastApp": NSNull(),
    ]
  }

  static func readBatch() -> [String: Any]? {
    guard let data = request("read") else { return nil }
    return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
  }

  static func acknowledge(_ id: String) -> Bool {
    guard let data = request("ack \(id)") else { return false }
    return String(data: data, encoding: .utf8) == "true"
  }

  /** One request, one response; nil if the broadcast does not answer within three seconds. */
  private static func request(_ command: String) -> Data? {
    guard let token, let port = NWEndpoint.Port(rawValue: port) else { return nil }
    let connection = NWConnection(host: "127.0.0.1", port: port, using: .tcp)
    let queue = DispatchQueue(label: "org.simppl.arbiter.loopback.client")
    let done = DispatchSemaphore(value: 0)
    var buffer = Data()
    var failed = false
    var finished = false
    let finish: (Bool) -> Void = { failure in
      queue.async {
        guard !finished else { return }
        finished = true
        failed = failure
        done.signal()
      }
    }

    func receive() {
      connection.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) { data, _, complete, error in
        if let data { buffer.append(data) }
        if error != nil { finish(true) } else if complete { finish(false) } else { receive() }
      }
    }

    connection.stateUpdateHandler = { state in
      switch state {
      case .ready:
        connection.send(content: Data("\(token) \(command)".utf8), completion: .contentProcessed { error in
          if error != nil { finish(true) } else { receive() }
        })
      case .failed, .waiting:
        finish(true)
      default:
        break
      }
    }
    connection.start(queue: queue)
    let timedOut = done.wait(timeout: .now() + 3) == .timedOut
    connection.cancel()
    var result: Data?
    queue.sync { result = timedOut || failed || buffer.isEmpty ? nil : buffer }
    guard let result, String(data: result, encoding: .utf8) != "denied", String(data: result, encoding: .utf8) != "null" else {
      return nil
    }
    return result
  }
}
