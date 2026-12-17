import Foundation

/**
 * The queue of text snapshots shared by the broadcast extension (writer) and
 * the app (reader, modules/feed-observer-ios), in the App Group container.
 * Same layout and line format as Android's SnapshotStore:
 *
 *   feed_snapshots/current.jsonl                 the batch being written
 *   feed_snapshots/batch-<millis>-<lines>.jsonl  closed batches, oldest first
 *
 * Keep APP_GROUP in sync with app.json (ios.entitlements) and with
 * modules/feed-observer-ios/ios/FeedObserverModule.swift.
 */
enum SharedStore {
  static let appGroup = "group.com.anonymous.arbiterdatadonation"
  static let linesPerBatch = 50
  static let maxTotalBytes: Int64 = 25 * 1024 * 1024

  enum Key {
    static let collecting = "collecting"
    static let broadcasting = "broadcasting"
    static let heartbeatAt = "heartbeatAt"
    static let blocked = "blockedScreens"
    static let droppedFull = "droppedFull"
    static let lastCaptureAt = "lastCaptureAt"
    static let lastApp = "lastApp"
  }

  /**
   * Local test mode, for building with a free Apple account (personal teams
   * cannot use App Groups). Only when the extension's Info.plist has
   * `ArbiterLocalTest = YES` *and* the App Group is unavailable: snapshots go
   * to the extension's own container (copy them off with scripts/ios-pull.sh)
   * and collection is always on, since the app cannot reach the switch. Never
   * ship a build with that key: see docs/ios.md.
   */
  static let localTest: Bool = {
    let flagged = Bundle.main.object(forInfoDictionaryKey: "ArbiterLocalTest") as? Bool ?? false
    return flagged && FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) == nil
  }()

  static var defaults: UserDefaults? { localTest ? UserDefaults.standard : UserDefaults(suiteName: appGroup) }

  static var directory: URL? {
    let shared = localTest
      ? FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
      : FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)
    guard let root = shared else { return nil }
    let directory = root.appendingPathComponent("feed_snapshots", isDirectory: true)
    try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    return directory
  }

  static func now() -> Double { (Date().timeIntervalSince1970 * 1000).rounded() }

  /** Writer (frames) and loopback server (the app's requests) run on different threads. */
  static let lock = NSLock()

  /** The oldest closed batch, closing the current one if needed: {"id":…,"lines":[…]}. */
  static func readOldestBatch(_ writer: SnapshotWriter) -> [String: Any]? {
    lock.lock()
    defer { lock.unlock() }
    guard let directory else { return nil }
    if oldestBatch(directory) == nil { writer.rotateLocked() }
    guard let batch = oldestBatch(directory), let text = try? String(contentsOf: batch, encoding: .utf8) else { return nil }
    let lines = text.split(separator: "\n").map(String.init).filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
    return ["id": batch.lastPathComponent, "lines": lines]
  }

  /** Snapshots not yet handed to the app: lines in closed batches and the current file. */
  static func pendingSnapshots() -> Int {
    lock.lock()
    defer { lock.unlock() }
    guard let directory else { return 0 }
    let files = (try? FileManager.default.contentsOfDirectory(atPath: directory.path)) ?? []
    let closed = files.reduce(0) { sum, name in
      let parts = name.replacingOccurrences(of: ".jsonl", with: "").split(separator: "-")
      return sum + (name.hasPrefix("batch-") && parts.count == 3 ? Int(parts[2]) ?? 0 : 0)
    }
    let current = (try? String(contentsOf: directory.appendingPathComponent("current.jsonl"), encoding: .utf8))?
      .split(separator: "\n").count ?? 0
    return closed + current
  }

  static func acknowledge(_ name: String) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    guard let directory, name.range(of: #"^batch-\d+-\d+\.jsonl$"#, options: .regularExpression) != nil else { return false }
    return (try? FileManager.default.removeItem(at: directory.appendingPathComponent(name))) != nil
  }

  private static func oldestBatch(_ directory: URL) -> URL? {
    let files = (try? FileManager.default.contentsOfDirectory(atPath: directory.path)) ?? []
    return files
      .compactMap { name -> (String, Int64)? in
        let parts = name.split(separator: "-")
        guard name.hasPrefix("batch-"), parts.count == 3, let stamp = Int64(parts[1]) else { return nil }
        return (name, stamp)
      }
      .min { $0.1 < $1.1 }
      .map { directory.appendingPathComponent($0.0) }
  }
}

/** The extension's side: append snapshots, rotate batches, keep counters. */
final class SnapshotWriter {
  private var currentLines = 0
  private var lastHeartbeat: Double = 0

  var isCollecting: Bool { SharedStore.localTest || (SharedStore.defaults?.bool(forKey: SharedStore.Key.collecting) ?? false) }

  func setBroadcasting(_ broadcasting: Bool) {
    SharedStore.defaults?.set(broadcasting, forKey: SharedStore.Key.broadcasting)
    SharedStore.defaults?.set(SharedStore.now(), forKey: SharedStore.Key.heartbeatAt)
    if !broadcasting { rotate() }
  }

  /** Tells the app the broadcast is alive; at most every two seconds. */
  func heartbeat() {
    let now = SharedStore.now()
    guard now - lastHeartbeat > 2000 else { return }
    lastHeartbeat = now
    SharedStore.defaults?.set(now, forKey: SharedStore.Key.heartbeatAt)
  }

  func countBlocked() {
    guard let defaults = SharedStore.defaults else { return }
    defaults.set(defaults.integer(forKey: SharedStore.Key.blocked) + 1, forKey: SharedStore.Key.blocked)
  }

  func append(line: String, app: String) {
    SharedStore.lock.lock()
    defer { SharedStore.lock.unlock() }
    guard let directory = SharedStore.directory, let data = (line + "\n").data(using: .utf8) else { return }
    if totalBytes(directory) > SharedStore.maxTotalBytes {
      if let defaults = SharedStore.defaults {
        defaults.set(defaults.integer(forKey: SharedStore.Key.droppedFull) + 1, forKey: SharedStore.Key.droppedFull)
      }
      return
    }
    let current = directory.appendingPathComponent("current.jsonl")
    if !FileManager.default.fileExists(atPath: current.path) {
      FileManager.default.createFile(atPath: current.path, contents: nil, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
      currentLines = 0
    }
    guard let handle = try? FileHandle(forWritingTo: current) else { return }
    defer { try? handle.close() }
    _ = try? handle.seekToEnd()
    try? handle.write(contentsOf: data)
    currentLines += 1
    if currentLines >= SharedStore.linesPerBatch { rotateLocked() }
    SharedStore.defaults?.set(SharedStore.now(), forKey: SharedStore.Key.lastCaptureAt)
    SharedStore.defaults?.set(app, forKey: SharedStore.Key.lastApp)
  }

  /**
   * Local test builds: frames that nearly passed, kept apart from the queue
   * the app reads, to tune the cues (copy off with devicectl). Capped at 300.
   */
  func appendNearMiss(line: String) {
    guard SharedStore.localTest, let directory = SharedStore.directory?.deletingLastPathComponent() else { return }
    let file = directory.appendingPathComponent("nearmiss.jsonl")
    let lines = ((try? String(contentsOf: file, encoding: .utf8)) ?? "").split(separator: "\n").count
    guard lines < 300, let data = (line + "\n").data(using: .utf8) else { return }
    if !FileManager.default.fileExists(atPath: file.path) { FileManager.default.createFile(atPath: file.path, contents: nil) }
    guard let handle = try? FileHandle(forWritingTo: file) else { return }
    defer { try? handle.close() }
    _ = try? handle.seekToEnd()
    try? handle.write(contentsOf: data)
  }

  /** Closes the current batch so the app can read it. */
  func rotate() {
    SharedStore.lock.lock()
    defer { SharedStore.lock.unlock() }
    rotateLocked()
  }

  /** rotate(), for callers already holding SharedStore.lock. */
  func rotateLocked() {
    guard let directory = SharedStore.directory else { return }
    let current = directory.appendingPathComponent("current.jsonl")
    guard let text = try? String(contentsOf: current, encoding: .utf8) else { return }
    let lines = text.split(separator: "\n").count
    if lines == 0 {
      try? FileManager.default.removeItem(at: current)
    } else {
      var stamp = Int64(SharedStore.now())
      var target = directory.appendingPathComponent("batch-\(stamp)-\(lines).jsonl")
      while FileManager.default.fileExists(atPath: target.path) {
        stamp += 1
        target = directory.appendingPathComponent("batch-\(stamp)-\(lines).jsonl")
      }
      try? FileManager.default.moveItem(at: current, to: target)
    }
    currentLines = 0
  }

  private func totalBytes(_ directory: URL) -> Int64 {
    let files = (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.fileSizeKey])) ?? []
    return files.reduce(0) { sum, file in
      sum + Int64((try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0)
    }
  }
}
