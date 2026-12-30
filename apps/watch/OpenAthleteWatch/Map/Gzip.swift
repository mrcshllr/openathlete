import Compression
import Foundation

enum Gzip {
  /// More than any tile has: a broken length must not take the memory
  private static let limit = 32 * 1024 * 1024

  static func unpack(_ data: Data) -> Data? {
    guard let (start, size) = body(of: data), size <= limit else { return nil }
    guard size > 0 else { return Data() }
    var result = Data(count: size)
    let written = result.withUnsafeMutableBytes { target in
      data.withUnsafeBytes { source in
        // Apple's "zlib" is the bare deflate stream, without gzip's header
        compression_decode_buffer(
          target.bindMemory(to: UInt8.self).baseAddress!, size,
          source.bindMemory(to: UInt8.self).baseAddress! + start, data.count - start - 8,
          nil, COMPRESSION_ZLIB)
      }
    }
    return written == size ? result : nil
  }
}
