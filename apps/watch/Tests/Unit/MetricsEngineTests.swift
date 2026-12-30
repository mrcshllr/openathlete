import CoreLocation
import XCTest

@testable import OpenAthleteWatch

/// The same numbers on every run
private struct Noise: RandomNumberGenerator {
  var state: UInt64 = 42
  mutating func next() -> UInt64 {
    state = state &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
    return state ^ (state >> 29)
  }
}

final class MetricsEngineTests: XCTestCase {
  private var noise = Noise()
  private let start = Date(timeIntervalSince1970: 1_800_000_000)

  /// Runs `speed` as the watch measures it: distance in bursts, a GPS speed
  /// that wavers, an absolute altitude off by a metre or two
  private func record(
    seconds: Int, grade: Double = 0, gps: Bool = true, speed: (Int) -> Double
  ) -> [MetricsSnapshot] {
    let engine = MetricsEngine(sport: .running, profile: nil, rollingMinutes: 3)
    var distance = 0.0
    var nextBurst = 3
    var wander = 0.0
    var snapshots: [MetricsSnapshot] = []
    for t in 1...seconds {
      let v = speed(t)
      distance += v
      if t == nextBurst {
        engine.setBuilderDistance(distance)
        nextBurst += Int.random(in: 2...7, using: &noise)
      }
      let now = start.addingTimeInterval(Double(t))
      if gps {
        wander = 0.7 * wander + Double.random(in: -0.2...0.2, using: &noise)
        engine.addLocation(
          CLLocation(
            coordinate: CLLocationCoordinate2D(
              latitude: 47 + distance / 111_320, longitude: 11),
            altitude: 700, horizontalAccuracy: 5, verticalAccuracy: 5, course: 0,
            courseAccuracy: 5, speed: max(0, v + wander), speedAccuracy: 0.4, timestamp: now),
          counting: true)
      }
      let height = distance * grade
      engine.setBarometer(height + Double.random(in: -0.15...0.15, using: &noise))
      engine.setAltitude(700 + height + Double.random(in: -1.5...1.5, using: &noise))
      engine.tick(now: now, activeTime: Double(t), elapsedTime: Double(t), isActive: true)
      snapshots.append(engine.snapshot)
    }
    return snapshots
  }

  private func pace(_ speed: Double?) -> Double { 1000 / (speed ?? 0.001) }

  /// The largest change of a pace within 5 s, in s/km
  private func largestLeap(_ values: [Double]) -> Double {
    (5..<values.count).map { abs(values[$0] - values[$0 - 5]) }.max() ?? 0
  }

  func testEvenPaceStaysCalm() {
    let run = record(seconds: 600) { _ in 3 }.dropFirst(120)
    let paces = run.map { pace($0.speed) }
    let ngp = run.map { pace($0.gradeAdjustedSpeed) }
    let rolling = run.map { pace($0.rollingNormalizedGradedSpeed) }
    print("even: pace \(paces.min()!)-\(paces.max()!) leap \(largestLeap(paces))")
    print("even: ngp \(ngp.min()!)-\(ngp.max()!) leap \(largestLeap(ngp))")
    XCTAssertLessThan(largestLeap(paces), 20)
    XCTAssertLessThan(largestLeap(ngp), 25)
    XCTAssertLessThan(largestLeap(rolling), 5)
    for value in paces { XCTAssertEqual(value, 333, accuracy: 25) }
    for value in ngp { XCTAssertEqual(value, 333, accuracy: 30) }
  }

  func testClimbCountsInNGP() {
    let run = record(seconds: 300, grade: 0.08) { _ in 2.5 }.dropFirst(60)
    let expected = 2.5 * MetricsEngine.effortFactor(0.08)
    for m in run {
      XCTAssertEqual(m.grade ?? 0, 0.08, accuracy: 0.03)
      XCTAssertEqual(m.gradeAdjustedSpeed ?? 0, expected, accuracy: expected * 0.15)
    }
  }

  func testAverageNGPIsNotWeighted() {
    // Half slow, half fast on the flat: weighted to the 4th power 3.4
    let run = record(seconds: 1200) { $0 <= 600 ? 2 : 4 }
    XCTAssertEqual(run.last?.normalizedGradedSpeed ?? 0, 3, accuracy: 0.1)
    XCTAssertEqual(run.last?.rollingNormalizedGradedSpeed ?? 0, 4, accuracy: 0.1)
    XCTAssertEqual(run.last?.lap.normalizedGradedSpeed ?? 0, 3, accuracy: 0.1)
  }

  func testDescentIsNotShownAsAWalk() {
    // 4:10 /km at -12 %: Minetti's curve made 7:40 of it
    let run = record(seconds: 300, grade: -0.12) { _ in 4 }.dropFirst(60)
    for m in run { XCTAssertEqual(pace(m.gradeAdjustedSpeed), 274, accuracy: 25) }
    // Never a leap from one slope to the next
    for percent in -40..<40 {
      let step =
        MetricsEngine.effortFactor(Double(percent + 1) / 100)
        - MetricsEngine.effortFactor(Double(percent) / 100)
      XCTAssertLessThan(abs(step), 0.2)
    }
  }

  func testUnevenTrailKeepsNGPCalm() {
    // Every few seconds a little faster or slower, as between roots
    let run = record(seconds: 600, grade: -0.12) { 3 + 0.4 * sin(Double($0) / 2) }.dropFirst(120)
    let paces = run.map { pace($0.gradeAdjustedSpeed) }
    XCTAssertLessThanOrEqual(largestLeap(paces), 10.01)
    // In steps of 5 s, and not another one every second
    for value in paces { XCTAssertEqual((value / 5).rounded() * 5, value, accuracy: 0.01) }
    let changes = zip(paces, paces.dropFirst()).filter { abs($0 - $1) > 1 }.count
    XCTAssertLessThan(changes, paces.count / 10)
  }

  func testHikeKeepsNGPCalm() {
    // Uphill at a walk, every few seconds a little faster or slower
    let run = record(seconds: 900, grade: 0.15) { 1 + 0.25 * sin(Double($0) / 2) }.dropFirst(120)
    let paces = run.map { pace($0.gradeAdjustedSpeed) }
    for value in paces {
      XCTAssertEqual(value, 633, accuracy: 90)
      let step = value < 600 ? 15.0 : 30
      XCTAssertEqual((value / step).rounded() * step, value, accuracy: 0.01)
    }
    let changes = zip(paces, paces.dropFirst()).filter { abs($0 - $1) > 1 }.count
    XCTAssertLessThan(changes, paces.count / 10)
  }

  func testFastStartOfAnIntervalShowsInNGP() {
    let run = record(seconds: 200) { $0 <= 120 ? 2.5 : 4.5 }
    XCTAssertGreaterThan(run[139].gradeAdjustedSpeed ?? 0, 4)
  }

  func testFastStartOfAnIntervalShowsWithinTenSeconds() {
    let run = record(seconds: 200) { $0 <= 120 ? 2.5 : 4.5 }
    XCTAssertEqual(run[129].speed ?? 0, 4.5, accuracy: 0.5)
    // And does not fall back while the seconds before it are forgotten
    for m in run[131...] { XCTAssertGreaterThan(m.speed ?? 0, 4.0) }
  }

  func testWithoutGPSTheBurstsOfDistanceDoNotShow() {
    let run = record(seconds: 300, gps: false) { _ in 3 }.dropFirst(60)
    for m in run { XCTAssertEqual(m.speed ?? 0, 3, accuracy: 0.15) }
  }

  func testLapPaceDoesNotFollowTheBursts() {
    let run = record(seconds: 120) { _ in 3 }.dropFirst(30)
    for m in run { XCTAssertEqual(m.lap.averageSpeed ?? 0, 3, accuracy: 0.01) }
  }

  func testStandingStillEndsAtNoPace() {
    let run = record(seconds: 200, gps: false) { $0 <= 120 ? 3 : 0 }
    XCTAssertEqual(run.last?.speed ?? 1, 0, accuracy: 0.01)
  }

  func testWayWalkedDuringAPauseIsNotAdded() {
    let engine = MetricsEngine(sport: .skiTouring, profile: nil)
    // 100 m apart: recorded, paused, recorded
    for (index, counting) in [true, true, false, true].enumerated() {
      engine.addLocation(
        CLLocation(
          coordinate: CLLocationCoordinate2D(
            latitude: 47 + Double(index) * 100 / 111_320, longitude: 11),
          altitude: 700, horizontalAccuracy: 5, verticalAccuracy: 5, course: 0,
          courseAccuracy: 5, speed: 2, speedAccuracy: 0.4,
          timestamp: start.addingTimeInterval(Double(index) * 50)),
        counting: counting)
    }
    engine.tick(now: start, activeTime: 100, elapsedTime: 150, isActive: true)
    XCTAssertEqual(engine.snapshot.distance, 200, accuracy: 2)
  }

  // MARK: - Climbs

  /// Runs along `height` with sensors as they are on a wrist: a barometer
  /// that swings with wind and arm, an absolute altitude that wanders
  private func climb(_ seconds: Int, height: (Int) -> Double) -> MetricsSnapshot {
    let engine = MetricsEngine(sport: .trailRunning, profile: nil)
    var level = AltitudeLevel()
    var wander = 0.0
    for t in 1...seconds {
      let barometer = height(t) - height(1) + Double.random(in: -0.8...0.8, using: &noise)
      wander = 0.95 * wander + Double.random(in: -2...2, using: &noise)
      level.compare(absolute: 700 + height(t) + wander, barometer: barometer)
      engine.setBarometer(barometer)
      if let altitude = level.altitude(barometer: barometer) { engine.setAltitude(altitude) }
      engine.setBuilderDistance(Double(t) * 2)
      engine.tick(
        now: start.addingTimeInterval(Double(t)), activeTime: Double(t), elapsedTime: Double(t),
        isActive: true)
    }
    return engine.snapshot
  }

  func testFlatRunHasNoAscent() {
    let m = climb(6000) { _ in 0 }
    XCTAssertEqual(m.ascent, 0, accuracy: 3)
    XCTAssertEqual(m.descent, 0, accuracy: 3)
    XCTAssertEqual(m.altitude ?? 0, 700, accuracy: 3)
  }

  func testMountainRunCountsItsAscentOnce() {
    // Three times 300 m up in 25 minutes and down in 8
    let m = climb(5940) { t in
      let t = t % 1980
      return t <= 1500 ? Double(t) * 0.2 : 300 - Double(t - 1500) * 0.625
    }
    XCTAssertEqual(m.ascent, 900, accuracy: 20)
    XCTAssertEqual(m.descent, 900, accuracy: 20)
  }

  func testRollingHillsCount() {
    // 40 waves of 10 m
    let m = climb(4800) { t in 5 - 5 * cos(Double(t) / 120 * 2 * .pi) }
    XCTAssertEqual(m.ascent, 400, accuracy: 30)
  }

  func testLiftDuringAPauseIsNoAscent() {
    let engine = MetricsEngine(sport: .trailRunning, profile: nil)
    for t in 1...180 {
      let paused = (61...120).contains(t)
      engine.setBarometer(t <= 60 ? 0 : t <= 120 ? Double(t - 60) * 5 : 300)
      let active = Double(t <= 60 ? t : t <= 120 ? 60 : t - 60)
      engine.tick(
        now: start.addingTimeInterval(Double(t)), activeTime: active, elapsedTime: Double(t),
        isActive: !paused)
    }
    XCTAssertEqual(engine.snapshot.ascent, 0, accuracy: 0.1)
  }

  // MARK: - The other figures

  /// Apple Health adds the steps every few seconds, not one by one
  func testCadenceDoesNotFollowTheBursts() {
    let engine = MetricsEngine(sport: .running, profile: nil)
    var nextBurst = 3
    for t in 1...600 {
      if t == nextBurst {
        engine.setSteps((Double(t) * 170 / 60).rounded())
        nextBurst += Int.random(in: 2...7, using: &noise)
      }
      engine.tick(
        now: start.addingTimeInterval(Double(t)), activeTime: Double(t), elapsedTime: Double(t),
        isActive: true)
      if t > 60 { XCTAssertEqual(engine.snapshot.cadence ?? 0, 170, accuracy: 6) }
    }
    XCTAssertEqual(engine.snapshot.averageCadence ?? 0, 170, accuracy: 3)
  }

  func testSilentSensorsShowNothing() {
    let engine = MetricsEngine(sport: .roadBike, profile: nil)
    for t in 1...100 {
      if t <= 50 {
        engine.addHeartRate(150)
        engine.addPower(200)
        engine.addCyclingCadence(90)
      }
      engine.tick(
        now: start.addingTimeInterval(Double(t)), activeTime: Double(t), elapsedTime: Double(t),
        isActive: true)
      if t == 60 { XCTAssertEqual(engine.snapshot.power, 200) }
    }
    XCTAssertNil(engine.snapshot.heartRate)
    XCTAssertNil(engine.snapshot.power)
    XCTAssertNil(engine.snapshot.cadence)
    XCTAssertEqual(engine.snapshot.averageHeartRate, 150)
  }

  func testRateOfAscentIsThatOfTheClimbs() {
    // 10 minutes flat, 20 minutes at 720 m/h, 10 minutes flat
    let m = climb(2400) { t in Double(min(max(t - 600, 0), 1200)) * 0.2 }
    XCTAssertEqual(m.averageAscentSpeed ?? 0, 720, accuracy: 40)
    XCTAssertEqual(m.verticalSpeed ?? 1000, 0, accuracy: 100)
  }

  /// A ski tour at 3 km/h, with fixes that waver by a meter or two
  func testWaveringFixesDoNotMakeTheWayLonger() {
    let engine = MetricsEngine(sport: .skiTouring, profile: nil)
    var east = 0.0
    var north = 0.0
    for t in 1...1800 {
      east = 0.8 * east + Double.random(in: -1...1, using: &noise)
      north = 0.8 * north + Double.random(in: -1...1, using: &noise)
      let now = start.addingTimeInterval(Double(t))
      engine.addLocation(
        CLLocation(
          coordinate: CLLocationCoordinate2D(
            latitude: 47 + (Double(t) * 0.83 + north) / 111_320, longitude: 11 + east / 75_900),
          altitude: 700, horizontalAccuracy: 5, verticalAccuracy: 5, course: 0,
          courseAccuracy: 5, speed: 0.83, speedAccuracy: 0.4, timestamp: now),
        counting: true)
      engine.tick(now: now, activeTime: Double(t), elapsedTime: Double(t), isActive: true)
    }
    XCTAssertEqual(engine.snapshot.distance, 1494, accuracy: 120)
  }
}
