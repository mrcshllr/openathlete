import Foundation

/// Metres above the sea on a square grid
struct HeightGrid {
  let side: Int
  let heights: [Float]

  /// From a picture with 8 bits each of red, green and blue: the Terrarium
  /// coding of Mapterhorn's tiles
  /// - order: where red, green and blue are in each pixel
  init?(
    side: Int, pixels: UnsafePointer<UInt8>, bytesPerRow: Int, bytesPerPixel: Int, order: [Int]
  ) {
    guard side > 1, order.count == 3, order.allSatisfy({ $0 < bytesPerPixel }) else { return nil }
    let (red, green, blue) = (order[0], order[1], order[2])
    self.side = side
    var heights = [Float](repeating: 0, count: side * side)
    for row in 0..<side {
      var pixel = pixels + row * bytesPerRow
      for column in 0..<side {
        heights[row * side + column] =
          Float(pixel[red]) * 256 + Float(pixel[green]) + Float(pixel[blue]) / 256 - 32768
        pixel += bytesPerPixel
      }
    }
    self.heights = heights
  }
}

enum Hillshade {
  /// How dark each value of a square part of the grid lies in the shade, lit
  /// from the north-west as on paper maps: 0 for none. Beyond the grid, its
  /// edge goes on.
  /// - metres: between two values of the grid
  static func shade(
    _ grid: HeightGrid, column: Int, row: Int, side: Int, metres: Float
  ) -> [UInt8] {
    let last = grid.side - 1
    // Towards the light, 45° high
    let light = SIMD3<Float>(-0.5, -0.5, 0.7071)
    let flat = light.z
    var result = [UInt8](repeating: 0, count: side * side)
    for y in 0..<side {
      let middle = min(last, max(0, row + y))
      let up = max(0, middle - 1) * grid.side
      let down = min(last, middle + 1) * grid.side
      for x in 0..<side {
        let here = min(last, max(0, column + x))
        let left = max(0, here - 1)
        let right = min(last, here + 1)
        let east =
          (grid.heights[middle * grid.side + right] - grid.heights[middle * grid.side + left])
          / (Float(right - left) * metres)
        let south =
          (grid.heights[down + here] - grid.heights[up + here])
          / (Float((down - up) / grid.side) * metres)
        let normal = 1 / (1 + east * east + south * south).squareRoot()
        let lit = (-east * light.x - south * light.y + light.z) * normal
        // Only darker than flat ground: the colours stay bright in the sun
        let dark = max(0, min(1, (flat - lit) / flat))
        result[y * side + x] = UInt8(dark * 110)
      }
    }
    return result
  }
}
