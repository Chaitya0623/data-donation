import CoreVideo
import Foundation
import ImageIO
import Vision

/** Reads the text of one frame on the phone with Apple Vision. The frame itself is never kept. */
final class ScreenReader {
  struct Result {
    let nodes: [TextNode]
    let width: Int
    let height: Int
  }

  func read(_ pixels: CVPixelBuffer, orientation: CGImagePropertyOrientation) -> Result {
    var width = CVPixelBufferGetWidth(pixels)
    var height = CVPixelBufferGetHeight(pixels)
    if [.left, .right, .leftMirrored, .rightMirrored].contains(orientation) { swap(&width, &height) }

    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    // Handles, hashtags and counts are not dictionary words: no autocorrect.
    request.usesLanguageCorrection = false
    request.minimumTextHeight = 0.008
    if #available(iOS 16.0, macOS 13.0, *) { request.automaticallyDetectsLanguage = true }

    let handler = VNImageRequestHandler(cvPixelBuffer: pixels, orientation: orientation, options: [:])
    do {
      try handler.perform([request])
    } catch {
      return Result(nodes: [], width: width, height: height)
    }
    let w = Double(width)
    let h = Double(height)
    let nodes = (request.results ?? []).compactMap { observation -> TextNode? in
      guard let candidate = observation.topCandidates(1).first else { return nil }
      let text = candidate.string.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !text.isEmpty else { return nil }
      // Vision boxes are normalised with the origin at the bottom left.
      let box = observation.boundingBox
      return TextNode(
        text: String(text.prefix(2000)),
        left: Int(box.minX * w),
        top: Int((1 - box.maxY) * h),
        right: Int(box.maxX * w),
        bottom: Int((1 - box.minY) * h)
      )
    }
    return Result(nodes: nodes.sorted { ($0.top, $0.left) < ($1.top, $1.left) }, width: width, height: height)
  }
}

/** A coarse sample of a frame's brightness: an unchanged screen is not read again. */
enum Fingerprint {
  static func of(_ pixels: CVPixelBuffer) -> [UInt8] {
    CVPixelBufferLockBaseAddress(pixels, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
    let planar = CVPixelBufferIsPlanar(pixels)
    let base = planar ? CVPixelBufferGetBaseAddressOfPlane(pixels, 0) : CVPixelBufferGetBaseAddress(pixels)
    guard let base else { return [] }
    let width = planar ? CVPixelBufferGetWidthOfPlane(pixels, 0) : CVPixelBufferGetWidth(pixels)
    let height = planar ? CVPixelBufferGetHeightOfPlane(pixels, 0) : CVPixelBufferGetHeight(pixels)
    let stride = planar ? CVPixelBufferGetBytesPerRowOfPlane(pixels, 0) : CVPixelBufferGetBytesPerRow(pixels)
    // Planar YUV: the first plane is brightness. BGRA: read the green byte.
    let step = planar ? 1 : 4
    let offset = planar ? 0 : 1
    let bytes = base.assumingMemoryBound(to: UInt8.self)
    var sample: [UInt8] = []
    sample.reserveCapacity(16 * 32)
    for row in 0..<32 {
      for column in 0..<16 {
        let y = row * height / 32 + height / 64
        let x = column * width / 16 + width / 32
        sample.append(bytes[y * stride + x * step + offset])
      }
    }
    return sample
  }

  static func similar(_ a: [UInt8], _ b: [UInt8]) -> Bool {
    guard a.count == b.count, !a.isEmpty else { return false }
    var total = 0
    for index in a.indices { total += abs(Int(a[index]) - Int(b[index])) }
    return total / a.count < 2
  }
}
