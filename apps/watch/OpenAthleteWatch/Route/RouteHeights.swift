import Foundation

/// One climb of a route, from its foot to its top
struct RouteClimb: Codable, Equatable {
  /// Metres from the start of the route
  var start: Double
  var end: Double
  /// Metres from the foot up to the top
  var gain: Double

  var length: Double { end - start }
  /// Percent
  var grade: Double { length > 0 ? gain / length * 100 : 0 }
}

/// The heights along a route: its picture, and its climbs
struct RouteHeights {
  let distance: [Double]
  let altitude: [Double]
  let climbs: [RouteClimb]
  let lowest: Double
  let highest: Double

  var total: Double { distance.last ?? 0 }

  // What counts as a climb worth a page and a word: less is the terrain's
  // ordinary up and down
  private static let leastGain = 50.0
  private static let leastLength = 300.0
  private static let leastGrade = 3.0
  /// Down by this much, a climb is over; less is a dip on its way up. A long
  /// climb bears a deeper one: a tenth of what it has gained.
  private static let dip = 20.0

  init(distance: [Double], altitude: [Double]) {
    let count = min(distance.count, altitude.count)
    self.distance = Array(distance.prefix(count))
    self.altitude = Array(altitude.prefix(count))
    lowest = self.altitude.min() ?? 0
    highest = self.altitude.max() ?? 0
    climbs = Self.climbs(self.distance, self.altitude)
  }

  // MARK: - Climbs

  private static func climbs(_ distance: [Double], _ altitude: [Double]) -> [RouteClimb] {
    guard distance.count > 1 else { return [] }
    var found: [RouteClimb] = []
    var foot = 0
    var top = 0
    func close() {
      if let climb = climb(distance, altitude, from: foot, to: top) { found.append(climb) }
    }
    for i in 1..<distance.count {
      let gain = altitude[top] - altitude[foot]
      if altitude[i] > altitude[top] {
        top = i
      } else if altitude[top] - altitude[i] >= max(dip, gain / 10) {
        close()
        foot = i
        top = i
      } else if altitude[i] < altitude[foot] {
        // Lower than where the little rise began: it starts anew from here
        foot = i
        top = i
      }
    }
    close()
    return found
  }

  private static func climb(
    _ distance: [Double], _ altitude: [Double], from foot: Int, to top: Int
  ) -> RouteClimb? {
    // The level way to the foot and the ridge behind the top are not part of
    // the climb: it starts where all that follows is steeper than the least
    // slope, and ends where nothing steeper follows. Measured against a ramp
    // of that slope, which the steps of the height data do not mislead.
    func overRamp(_ index: Int) -> Double { altitude[index] - leastGrade / 100 * distance[index] }
    var first = foot
    for index in foot...top where overRamp(index) <= overRamp(first) { first = index }
    var last = first
    for index in first...top where overRamp(index) > overRamp(last) { last = index }
    let climb = RouteClimb(
      start: distance[first], end: distance[last], gain: altitude[last] - altitude[first])
    guard climb.gain >= leastGain, climb.length >= leastLength, climb.grade >= leastGrade else {
      return nil
    }
    return climb
  }

  // MARK: - Heights

  func altitude(at metres: Double) -> Double {
    Self.height(distance, altitude, at: metres)
  }

  private static func height(_ distance: [Double], _ altitude: [Double], at metres: Double) -> Double {
    guard let last = distance.indices.last else { return 0 }
    var low = 0
    var high = last
    while low < high {
      let middle = (low + high + 1) / 2
      if distance[middle] <= metres { low = middle } else { high = middle - 1 }
    }
    guard low < last, distance[low + 1] > distance[low] else { return altitude[low] }
    let share = max(0, min(1, (metres - distance[low]) / (distance[low + 1] - distance[low])))
    return altitude[low] + (altitude[low + 1] - altitude[low]) * share
  }

  /// The slope around a place in percent, over a stretch long enough that the
  /// steps of the height data do not show. Within a climb, the stretch ends
  /// with it: the way down behind the top is not part of its last metres.
  func grade(
    at metres: Double, over span: Double = 100, within bounds: ClosedRange<Double>? = nil
  ) -> Double {
    let from = max(bounds?.lowerBound ?? 0, metres - span / 2)
    let to = min(bounds?.upperBound ?? total, metres + span / 2)
    return to > from ? (altitude(at: to) - altitude(at: from)) / (to - from) * 100 : 0
  }

  /// How steep, for the colours of a climb: under 8, 14 and 20 %, and above
  static func steepness(_ grade: Double) -> Int {
    grade < 8 ? 0 : grade < 14 ? 1 : grade < 20 ? 2 : 3
  }

  /// A stretch of the route as so many points at even distances, for its
  /// picture: a display is some 200 points wide, a long route has thousands
  /// of samples
  func line(from: Double, to: Double, points: Int) -> [(distance: Double, altitude: Double)] {
    guard to > from, points > 1 else { return [] }
    return (0..<points).map { index in
      let metres = from + (to - from) * Double(index) / Double(points - 1)
      return (metres, altitude(at: metres))
    }
  }
}
