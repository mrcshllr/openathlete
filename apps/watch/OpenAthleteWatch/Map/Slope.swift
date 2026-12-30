import Foundation

/// What lies over the vector map. The raw value is stored in the settings:
/// never rename a case.
enum MapOverlay: String, CaseIterable, Codable, Identifiable {
  case none, slope, avalanche

  var id: String { rawValue }

  var title: String {
    switch self {
    case .none: return "Keine"
    case .slope: return "Hangneigung"
    case .avalanche: return "Lawinenhänge"
    }
  }
}

/// How steep the ground is at a place, in degrees
struct TerrainSlope: Codable, Equatable {
  /// Around the place, one height beside the other
  var here: Double
  /// The steepest of all within `reach`
  var steepest: Double

  /// Metres around the place
  static let reach: Double = 50
}

/// The steepness of the ground from the heights. They lie about 13 m apart:
/// a step or a wall smaller than that does not show.
enum Slope {
  /// As swisstopo's slope map colours them
  static let classes: [(from: Int, color: MapStyle.Color)] = [
    (30, MapStyle.Color(0xF7E21E)), (35, MapStyle.Color(0xF68A1E)),
    (40, MapStyle.Color(0xDE1450)), (45, MapStyle.Color(0xB26EBE)),
    (50, MapStyle.Color(0x46464E)),
  ]
  /// Contour lines, rocks and shade stay readable under it
  static let opacity = 0.62

  /// Metres of height per metre to the east and to the south
  typealias Gradient = SIMD2<Float>

  static func degrees(_ gradient: Gradient) -> Double {
    atan(Double((gradient * gradient).sum().squareRoot())) * 180 / .pi
  }

  /// By Horn, from the eight heights around: a single wrong one makes no
  /// slope. Beyond the grid, its edge goes on.
  /// - metres: between two values of the grid
  static func gradient(_ grid: HeightGrid, column: Int, row: Int, metres: Float) -> Gradient {
    let last = grid.side - 1
    let here = min(last, max(0, column))
    let middle = min(last, max(0, row))
    let (left, right) = (max(0, here - 1), min(last, here + 1))
    let (up, down) = (max(0, middle - 1), min(last, middle + 1))
    func height(_ x: Int, _ y: Int) -> Float { grid.heights[y * grid.side + x] }
    let east =
      height(right, up) + 2 * height(right, middle) + height(right, down)
      - height(left, up) - 2 * height(left, middle) - height(left, down)
    let south =
      height(left, down) + 2 * height(here, down) + height(right, down)
      - height(left, up) - 2 * height(here, up) - height(right, up)
    return Gradient(
      east / (4 * Float(right - left) * metres), south / (4 * Float(down - up) * metres))
  }

  /// A square part of the grid as a picture of its classes: red, green, blue
  /// and alpha for each pixel, the colours multiplied by the alpha.
  /// - side: the values of the grid along the part
  /// - pixels: the picture's side. Between the values the slope is
  ///   interpolated, not the colours: a class then ends in a clean line.
  static func picture(
    _ grid: HeightGrid, column: Int, row: Int, side: Int, metres: Float, pixels: Int
  ) -> [UInt8] {
    let ground = Ground(
      grid, column: column, row: row, side: side, metres: metres, pixels: pixels)
    let steps = classes.map { entry -> (limit: Float, color: (UInt8, UInt8, UInt8, UInt8)) in
      let steepness = Float(tan(Double(entry.from) * .pi / 180))
      func byte(_ value: Double) -> UInt8 { UInt8((value * opacity * 255).rounded()) }
      return (
        steepness * steepness,
        (byte(entry.color.red), byte(entry.color.green), byte(entry.color.blue), byte(1))
      )
    }
    var picture = [UInt8](repeating: 0, count: pixels * pixels * 4)
    for y in 0..<pixels {
      for x in 0..<pixels {
        let here = ground.gradient(x, y)
        let steepness = here.x * here.x + here.y * here.y
        guard steepness >= steps[0].limit, let step = steps.last(where: { steepness >= $0.limit })
        else { continue }
        let pixel = (y * pixels + x) * 4
        picture[pixel] = step.color.0
        picture[pixel + 1] = step.color.1
        picture[pixel + 2] = step.color.2
        picture[pixel + 3] = step.color.3
      }
    }
    return picture
  }

  /// The steepest value of the grid within a circle; nil when none lies in it
  /// - x, y: the middle in values of the grid from its corner, also outside
  static func steepest(
    _ grid: HeightGrid, x: Double, y: Double, metres: Double, reach: Double = TerrainSlope.reach
  ) -> Double? {
    let radius = reach / metres
    func range(_ middle: Double) -> Range<Int> {
      let first = max(0, Int((middle - radius - 0.5).rounded(.up)))
      return first..<max(first, min(grid.side, Int((middle + radius - 0.5).rounded(.down)) + 1))
    }
    var result: Double?
    for row in range(y) {
      for column in range(x)
      where hypot(Double(column) + 0.5 - x, Double(row) + 0.5 - y) <= radius {
        let slope = degrees(gradient(grid, column: column, row: row, metres: Float(metres)))
        result = max(result ?? 0, slope)
      }
    }
    return result
  }

  /// The slope at a place within the grid, between its values
  static func here(_ grid: HeightGrid, x: Double, y: Double, metres: Double) -> Double {
    let (left, top) = ((x - 0.5).rounded(.down), (y - 0.5).rounded(.down))
    let (right, down) = (Float(x - 0.5 - left), Float(y - 0.5 - top))
    func value(_ dx: Int, _ dy: Int) -> Gradient {
      gradient(grid, column: Int(left) + dx, row: Int(top) + dy, metres: Float(metres))
    }
    let upper = value(0, 0) * (1 - right) + value(1, 0) * right
    let lower = value(0, 1) * (1 - right) + value(1, 1) * right
    return degrees(upper * (1 - down) + lower * down)
  }
}

/// A square part of the heights, read between their values for each pixel of a
/// picture
struct Ground {
  private let wide: Int
  private let gradients: [Slope.Gradient]
  private let heights: [Float]
  /// Where each pixel lies between the values
  private let places: [(index: Int, share: Float)]

  init(_ grid: HeightGrid, column: Int, row: Int, side: Int, metres: Float, pixels: Int) {
    // One value more on each side: squares side by side meet without a seam
    let wide = side + 2
    var gradients = [Slope.Gradient](repeating: .zero, count: wide * wide)
    var heights = [Float](repeating: 0, count: wide * wide)
    let last = grid.side - 1
    for y in 0..<wide {
      for x in 0..<wide {
        let (gridX, gridY) = (column + x - 1, row + y - 1)
        gradients[y * wide + x] = Slope.gradient(grid, column: gridX, row: gridY, metres: metres)
        heights[y * wide + x] =
          grid.heights[min(last, max(0, gridY)) * grid.side + min(last, max(0, gridX))]
      }
    }
    self.wide = wide
    self.gradients = gradients
    self.heights = heights
    places = (0..<pixels).map { pixel in
      let place = (Float(pixel) + 0.5) * Float(side) / Float(pixels) + 0.5
      let index = min(wide - 2, Int(place))
      return (index, place - Float(index))
    }
  }

  @inline(__always)
  func gradient(_ x: Int, _ y: Int) -> Slope.Gradient {
    let ((left, right), (top, down)) = (places[x], places[y])
    let index = top * wide + left
    let upper = gradients[index] * (1 - right) + gradients[index + 1] * right
    let lower = gradients[index + wide] * (1 - right) + gradients[index + wide + 1] * right
    return upper * (1 - down) + lower * down
  }

  @inline(__always)
  func height(_ x: Int, _ y: Int) -> Float {
    let ((left, right), (top, down)) = (places[x], places[y])
    let index = top * wide + left
    let upper = heights[index] * (1 - right) + heights[index + 1] * right
    let lower = heights[index + wide] * (1 - right) + heights[index + wide + 1] * right
    return upper * (1 - down) + lower * down
  }
}
