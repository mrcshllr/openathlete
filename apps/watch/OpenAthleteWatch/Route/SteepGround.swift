import Foundation

/// A part of a route beside steep ground
struct SteepStretch: Equatable {
  /// Metres from the start of the route
  var start: Double
  var end: Double
  /// Degrees
  var steepest: Double

  var length: Double { end - start }
}

/// Where a route leads past ground on which slab avalanches break loose, from
/// the heights of the vector map
struct SteepGround: Equatable {
  let stretches: [SteepStretch]
  /// Metres of the route without heights: nothing is known there
  let unknown: Double

  /// Degrees from which a word is given
  static let limit = 35.0
  /// Metres to each side of the route that are looked at, as the app's tour
  /// check does
  static let reach = 30.0
  /// Metres before a stretch at which the watch speaks
  static let notice = 100.0
  /// Stretches this near to each other are one: a word for each would be many
  private static let gap = 150.0

  /// - steepest: at each sample of the route, nil without heights there
  init(distance: [Double], steepest: [Double?]) {
    var stretches: [SteepStretch] = []
    var unknown = 0.0
    let count = min(distance.count, steepest.count)
    for i in 0..<count {
      // A sample stands for half the way to each of its neighbours
      let start = (distance[max(0, i - 1)] + distance[i]) / 2
      let end = (distance[i] + distance[min(count - 1, i + 1)]) / 2
      guard let value = steepest[i] else {
        unknown += end - start
        continue
      }
      guard value >= Self.limit else { continue }
      if let last = stretches.last, start - last.end <= Self.gap {
        stretches[stretches.count - 1].end = end
        stretches[stretches.count - 1].steepest = max(last.steepest, value)
      } else {
        stretches.append(SteepStretch(start: start, end: end, steepest: value))
      }
    }
    self.stretches = stretches
    self.unknown = unknown
  }
}
