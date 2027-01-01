import Foundation

/// How close the map is, in quarters of a zoom level: each step makes it a
/// fifth larger or smaller, a whole level twice as large. Tiles exist for
/// whole levels only; in between, those of the nearest one are scaled.
struct MapZoom: Equatable {
  static let stepsPerLevel = 4
  /// Of the crown's value: a whole level takes as much turning as a page
  static let crownStep = 1 / Double(stepsPerLevel)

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
/// The same crown turns pages in whole steps and zooms the map in parts. It
/// clicks at each part on the pages too: watchOS ignores another stride once
/// the view is there.
struct CrownTurn {
  /// How far the value runs either way, more than anyone turns. Not simply
  /// more: watchOS slows down with the number of strides in it, with 800,000
  /// until the app hung.
  static let range = 25_000.0

  private var counted = 0.0

  /// The steps of that size since the last call. Three quarters count as one:
  /// resting where a page has just turned, the crown does not turn it back at
  /// the next touch.
  mutating func steps(to value: Double, of size: Double = 1) -> Int {
    let turned = (value - counted) / size
    let steps = (abs(turned) + 0.25).rounded(.down) * (turned < 0 ? -1 : 1)
    counted += steps * size
    return Int(steps)
  }
}
