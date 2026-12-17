import Foundation
import Network

/**
 * Local test builds only (SharedStore.localTest: a free Apple account, so no
 * App Group). While the broadcast runs, the extension answers the Arbiter app
 * over a loopback socket on the phone, so posts show in the app as they do
 * with the App Group. The socket accepts only connections from the phone
 * itself, and every request must carry the random token baked into both the
 * app's and the extension's Info.plist for this build (ArbiterLocalTestToken),
 * so other apps cannot read the snapshots.
 *
 * Protocol, one request per connection: "<token> read" → a batch as JSON or
 * "null"; "<token> ack <id>" → "true"/"false"; "<token> status" → JSON.
 */
final class LoopbackServer {
  static let port: UInt16 = 47213

  private let token: String
  private let writer: SnapshotWriter
  private let stats: () -> [String: Any]
  private let queue = DispatchQueue(label: "org.simppl.arbiter.loopback")
  private var listener: NWListener?

  init?(writer: SnapshotWriter, stats: @escaping () -> [String: Any]) {
    guard SharedStore.localTest,
          let token = Bundle.main.object(forInfoDictionaryKey: "ArbiterLocalTestToken") as? String,
          token.count >= 16 else { return nil }
    self.token = token
    self.writer = writer
    self.stats = stats
  }

  func start() {
    let parameters = NWParameters.tcp
    parameters.requiredInterfaceType = .loopback
    parameters.acceptLocalOnly = true
    guard let port = NWEndpoint.Port(rawValue: Self.port),
          let listener = try? NWListener(using: parameters, on: port) else { return }
    listener.newConnectionHandler = { [weak self] connection in self?.handle(connection) }
    listener.start(queue: queue)
    self.listener = listener
  }

  func stop() {
    listener?.cancel()
    listener = nil
  }

  private func handle(_ connection: NWConnection) {
    connection.start(queue: queue)
    connection.receive(minimumIncompleteLength: 1, maximumLength: 4096) { [weak self] data, _, _, _ in
      let request = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
      let response = self?.respond(to: request.trimmingCharacters(in: .whitespacesAndNewlines)) ?? "denied"
      connection.send(content: Data(response.utf8), completion: .contentProcessed { _ in connection.cancel() })
    }
  }

  private func respond(to request: String) -> String {
    let parts = request.split(separator: " ", maxSplits: 2).map(String.init)
    guard parts.count >= 2, parts[0] == token else { return "denied" }
    switch parts[1] {
    case "read":
      return SharedStore.readOldestBatch(writer).flatMap(Self.json) ?? "null"
    case "ack":
      return parts.count == 3 && SharedStore.acknowledge(parts[2]) ? "true" : "false"
    case "status":
      return Self.json(stats()) ?? "{}"
    default:
      return "denied"
    }
  }

  private static func json(_ value: Any) -> String? {
    guard let data = try? JSONSerialization.data(withJSONObject: value) else { return nil }
    return String(data: data, encoding: .utf8)
  }
}
