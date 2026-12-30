import Foundation

extension Gzip {
  /// Where the deflate stream starts, and the unpacked size from the last four
  /// bytes
  static func body(of data: Data) -> (start: Int, size: Int)? {
    let bytes = [UInt8](data.prefix(512))
    guard data.count >= 18, bytes[0] == 0x1f, bytes[1] == 0x8b, bytes[2] == 8 else { return nil }
    let flags = bytes[3]
    var at = 10
    if flags & 4 != 0 {
      guard at + 2 <= bytes.count else { return nil }
      at += 2 + Int(bytes[at]) + Int(bytes[at + 1]) << 8
    }
    // The file's name and a comment, each up to a zero
    for flag: UInt8 in [8, 16] where flags & flag != 0 {
      guard at < bytes.count, let end = bytes[at...].firstIndex(of: 0) else { return nil }
      at = end + 1
    }
    if flags & 2 != 0 { at += 2 }
    guard at + 8 <= data.count else { return nil }
    let size = data.suffix(4).reversed().reduce(0) { $0 << 8 | Int($1) }
    return (at, size)
  }
}
