import Foundation

/// How close the map is, in quarters of a zoom level: each step makes it a
/// fifth larger or smaller, a whole level twice as large. Tiles exist for
/// whole levels only; in between, those of the nearest one are scaled.
struct MapZoom: Equatable {
  static let stepsPerLevel = 4

  private var steps: Int

  init(level: Int) { steps = level * Self.stepsPerLevel }

  /// As the tiles count it: 17.25 is a quarter of a level closer than 17
  var value: Double { Double(steps) / Double(Self.stepsPerLevel) }

  mutating func move(by change: Int, within levels: ClosedRange<Int>) {
    steps = min(
      levels.upperBound * Self.stepsPerLevel,
      max(levels.lowerBound * Self.stepsPerLevel, steps + change))
  }

  /// The position among all steps, 1 for the farthest
  func number(within levels: ClosedRange<Int>) -> Int {
    steps - levels.lowerBound * Self.stepsPerLevel + 1
  }

  static func count(within levels: ClosedRange<Int>) -> Int {
    levels.count * stepsPerLevel - stepsPerLevel + 1
  }

  /// The level whose tiles show a zoom. Halfway it is the farther one: fewer
  /// tiles to load or draw, and its signs are larger.
  static func tiles(for zoom: Double) -> Int { Int((zoom - 0.01).rounded()) }
}

/// Counts the Digital Crown's steps from its value, which only ever runs on.
/// The same crown turns pages in whole steps and zooms the map in parts.
struct CrownTurn {
  private var counted = 0.0

  /// The steps of that size since the last call
  mutating func steps(to value: Double, of size: Double = 1) -> Int {
    let steps = ((value - counted) / size).rounded()
    counted += steps * size
    return Int(steps)
  }
}
