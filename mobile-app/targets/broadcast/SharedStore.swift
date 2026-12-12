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

  static var defaults: UserDefaults? { UserDefaults(suiteName: appGroup) }

  static var directory: URL? {
    guard let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) else { return nil }
    let directory = root.appendingPathComponent("feed_snapshots", isDirectory: true)
    try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    return directory
  }

  static func now() -> Double { (Date().timeIntervalSince1970 * 1000).rounded() }
}

/** The extension's side: append snapshots, rotate batches, keep counters. */
final class SnapshotWriter {
  private var currentLines = 0
  private var lastHeartbeat: Double = 0

  var isCollecting: Bool { SharedStore.defaults?.bool(forKey: SharedStore.Key.collecting) ?? false }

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
    if currentLines >= SharedStore.linesPerBatch { rotate() }
    SharedStore.defaults?.set(SharedStore.now(), forKey: SharedStore.Key.lastCaptureAt)
    SharedStore.defaults?.set(app, forKey: SharedStore.Key.lastApp)
  }

  /** Closes the current batch so the app can read it. */
  func rotate() {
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
