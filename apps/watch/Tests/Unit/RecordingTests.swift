import CoreLocation
import XCTest

@testable import OpenAthleteWatch

/// A recording must go on after a crash as if nothing had happened
final class RecordingTests: XCTestCase {
  private let start = Date(timeIntervalSince1970: 1_800_000_000)
  private var directory = URL(fileURLWithPath: "/")

  override func setUp() {
    directory = FileManager.default.temporaryDirectory
      .appendingPathComponent(UUID().uuidString, isDirectory: true)
  }

  override func tearDown() { try? FileManager.default.removeItem(at: directory) }

  private func copy<T: Codable>(_ value: T) throws -> T {
    try PropertyListDecoder().decode(T.self, from: PropertyListEncoder().encode(value))
  }

  private func fix(_ second: Int, metres: Double) -> CLLocation {
    CLLocation(
      coordinate: CLLocationCoordinate2D(latitude: 47 + metres / 111_320, longitude: 11),
      altitude: 700, horizontalAccuracy: 5, verticalAccuracy: 2, course: 0, speed: 3,
      timestamp: start.addingTimeInterval(Double(second)))
  }

  /// Up at 3 m/s and 10 %, a lap after 5 minutes. `builder` false: only the
  /// GPS measures the way, as on skis.
  private func run(
    _ engine: MetricsEngine, _ seconds: ClosedRange<Int>, builder: Bool = true
  ) {
    for t in seconds {
      let metres = Double(t) * 3
      if builder { engine.setBuilderDistance(metres) }
      engine.setCalories(Double(t) / 5)
      engine.addHeartRate(150)
      engine.setBarometer(metres / 10)
      engine.setAltitude(700 + metres / 10)
      engine.addLocation(fix(t, metres: metres), counting: true)
      engine.tick(
        now: start.addingTimeInterval(Double(t)), activeTime: Double(t), elapsedTime: Double(t),
        isActive: true)
      if t == 300 { engine.newLap() }
    }
  }

  // MARK: - Figures

  func testFiguresGoOnAfterACrash() throws {
    for builder in [true, false] {
      let sport: Sport = builder ? .trailRunning : .skiTouring
      let whole = MetricsEngine(sport: sport, profile: nil)
      run(whole, 1...900, builder: builder)

      let first = MetricsEngine(sport: sport, profile: nil)
      run(first, 1...600, builder: builder)
      let second = try copy(first)
      // 20 s without the app
      second.resume(activeTime: 620, afterPause: false)
      run(second, 621...900, builder: builder)

      XCTAssertEqual(second.sport, sport)
      XCTAssertEqual(second.totalDistance, whole.totalDistance, accuracy: 6)
      XCTAssertEqual(second.snapshot.ascent, whole.snapshot.ascent, accuracy: 3)
      XCTAssertEqual(second.snapshot.activeTime, 900)
      XCTAssertEqual(second.snapshot.lapNumber, 2)
      XCTAssertEqual(second.snapshot.lap.distance, whole.snapshot.lap.distance, accuracy: 6)
      XCTAssertEqual(second.snapshot.lastLap?.distance, whole.snapshot.lastLap?.distance)
      XCTAssertEqual(second.snapshot.averageHeartRate ?? 0, 150, accuracy: 0.1)
      XCTAssertEqual(
        second.snapshot.normalizedGradedSpeed ?? 0, whole.snapshot.normalizedGradedSpeed ?? 1,
        accuracy: 0.05)
    }
  }

  func testTheWayDuringABreakDoesNotCount() throws {
    let first = MetricsEngine(sport: .skiTouring, profile: nil)
    run(first, 1...600, builder: false)
    let second = try copy(first)
    second.resume(activeTime: 600, afterPause: true)
    // The watch was off for the next 300 s, on the way
    for t in 901...960 {
      second.addLocation(fix(t, metres: Double(t) * 3), counting: true)
      second.tick(
        now: start.addingTimeInterval(Double(t)), activeTime: Double(t - 300),
        elapsedTime: Double(t), isActive: true)
    }
    // 1800 m before and 177 after it, less the rests under 5 m at both ends;
    // with the way during the break it would be 2880
    XCTAssertEqual(second.totalDistance, 1970, accuracy: 15)
  }

  func testDistanceNeverFallsWhenHealthStartsOver() {
    var kept = HealthSum(least: 100)
    kept.update(5000)
    kept.restart()
    kept.update(5030)
    XCTAssertEqual(kept.total, 5030)

    var lost = HealthSum(least: 100)
    lost.update(5000)
    lost.restart()
    lost.update(12)
    XCTAssertEqual(lost.total, 5012)
    lost.update(40)
    XCTAssertEqual(lost.total, 5040)
    // A second crash, this time with the sum intact
    lost.restart()
    lost.update(45)
    XCTAssertEqual(lost.total, 5045)

    var late = HealthSum(least: 100)
    late.update(5000)
    late.restart()
    late.update(0)
    late.update(5060)
    XCTAssertEqual(late.total, 5060)
  }

  func testBarometerGoesOnFromTheAirPressure() throws {
    var barometer = Barometer()
    XCTAssertEqual(barometer.height(relative: 0, pressure: 95), 0)
    XCTAssertEqual(barometer.height(relative: 120, pressure: 93.65), 120)
    var again = try copy(barometer)
    again.restart()
    // 0.112 kPa less are 10 m up; the sensor itself says 0
    let height = again.height(relative: 0, pressure: 93.538)
    XCTAssertEqual(height, 130, accuracy: 1)
    XCTAssertEqual(again.height(relative: 5, pressure: 93.48), height + 5, accuracy: 0.001)
  }

  // MARK: - Pauses

  func testPausesStayPauses() throws {
    var clock = ActiveClock(start: start)
    clock.resume(at: start.addingTimeInterval(1))
    clock.pause(at: start.addingTimeInterval(100))
    clock.pause(at: start.addingTimeInterval(110))
    XCTAssertEqual(clock.activeTime(at: start.addingTimeInterval(160)), 100)
    var again = try copy(clock)
    XCTAssertTrue(again.isPaused)
    again.resume(at: start.addingTimeInterval(200))
    XCTAssertEqual(again.activeTime(at: start.addingTimeInterval(250)), 150)
    XCTAssertEqual(again.activeTime(at: start.addingTimeInterval(50)), 50)
    XCTAssertEqual(again.pauses.count, 1)
  }

  // MARK: - Planned session and route

  private var session: PlannedSession { .preview }

  func testPlannedSessionGoesOnInItsStep() throws {
    let metrics = MetricsEngine(sport: .running, profile: nil)
    metrics.addPower(310)
    let first = IntervalRunner(session: session, profile: nil)
    first.begin(activeTime: 0, distance: 0, calories: 0)
    for t in 1...1000 { _ = first.tick(activeTime: Double(t), metrics: metrics) }

    let second = IntervalRunner(session: try copy(session), profile: nil)
    second.restore(try copy(first.state))
    XCTAssertEqual(second.index, 1)
    XCTAssertEqual(second.results.count, 1)
    XCTAssertTrue(second.canGoBack)
    XCTAssertEqual(second.status(activeTime: 1000, metrics: metrics)?.remainingText, "1:20")
    for t in 1001...1080 { _ = second.tick(activeTime: Double(t), metrics: metrics) }
    XCTAssertEqual(second.index, 2)
    XCTAssertEqual(second.lastResult?.duration ?? 0, 180, accuracy: 0.1)
  }

  private var route: WatchRoute {
    let samples = 0...200
    return WatchRoute(
      routeId: 7, name: "Runde",
      waypoints: [
        RouteWaypoint(name: "A", distance: 1000, lap: true),
        RouteWaypoint(name: "B", distance: 3000, lap: true),
      ],
      updatedAt: "",
      profile: .init(
        distance: samples.map { Double($0) * 25 }, altitude: samples.map { _ in 700 },
        latlng: samples.map { [47 + Double($0) * 25 / 111_320, 11] }),
      track: .init(
        ascent: samples.map { _ in 0 }, descent: samples.map { _ in 0 },
        seconds: samples.map { Double($0) * 8 }))
  }

  func testRouteGoesOnWhereItWas() throws {
    let first = RouteFollower(route: route, kind: .run)
    for t in 0...600 {
      _ = first.update(fix(t, metres: Double(t) * 3).coordinate, accuracy: 5, activeTime: Double(t))
    }
    let second = RouteFollower(route: try copy(route), kind: .run)
    second.restore(try copy(first.state))
    XCTAssertEqual(second.progress, 1800, accuracy: 5)
    XCTAssertEqual(second.nextWaypoint, 1)
    // On past the next waypoint while the app was away: still reached
    let events = second.update(
      fix(1010, metres: 3030).coordinate, accuracy: 5, activeTime: 1010)
    XCTAssertEqual(events, [.waypoint(1)])
    XCTAssertEqual(second.dayFactor, first.dayFactor, accuracy: 0.1)
  }

  // MARK: - Files

  private var setup: RecordingSetup {
    RecordingSetup(
      start: start, sport: .trailRunning, settings: .defaults(for: .trailRunning),
      profile: AthleteProfile(today: .empty, sport: .trailRunning), session: session, route: route)
  }

  func testComesBackFromTheFiles() throws {
    let store = RecordingStore(directory: directory)
    XCTAssertTrue(store.isEmpty)
    let setup = self.setup
    let file = store.begin(setup)
    let engine = MetricsEngine(sport: .trailRunning, profile: nil)
    run(engine, 1...100)
    for t in 1...100 { file.append(TrackPoint(fix(t, metres: Double(t) * 3))) }
    file.save(
      RecordingState(
        savedAt: start.addingTimeInterval(95), clock: ActiveClock(start: start), lapStart: start,
        laps: [DateInterval(start: start, duration: 40)], metrics: engine, runner: nil,
        follower: nil, barometer: Barometer(), altitudeLevel: AltitudeLevel()))
    // Everything written so far is waited for
    _ = file.read()

    let found = try XCTUnwrap(RecordingStore(directory: directory).recordings().first)
    XCTAssertEqual(found.setup.sport, .trailRunning)
    XCTAssertEqual(found.setup.session, session)
    XCTAssertEqual(found.setup.route?.routeId, 7)
    XCTAssertEqual(found.setup.settings, setup.settings)
    XCTAssertEqual(found.track.count, 100)
    XCTAssertEqual(found.track.last, TrackPoint(fix(100, metres: 300)))
    XCTAssertEqual(found.end, start.addingTimeInterval(100))
    XCTAssertEqual(found.activeTime, 100)
    XCTAssertEqual(found.distance, 300, accuracy: 1)
    XCTAssertEqual(found.state?.laps.count, 1)

    found.file.delete()
    XCTAssertTrue(store.isEmpty)
  }

  func testAPointCutOffDoesNotSpoilTheTrack() throws {
    let file = RecordingStore(directory: directory).begin(setup)
    file.append(TrackPoint(fix(1, metres: 3)))
    _ = file.read()
    let folder = try XCTUnwrap(
      FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
        .first)
    let track = try FileHandle(forWritingTo: folder.appendingPathComponent("track.bin"))
    try track.seekToEnd()
    try track.write(contentsOf: Data(repeating: 7, count: 30))
    try track.close()

    let again = RecordingFile(folder)
    again.append(TrackPoint(fix(2, metres: 6)))
    let found = try XCTUnwrap(again.read())
    XCTAssertEqual(found.track, [1, 2].map { TrackPoint(fix($0, metres: Double($0) * 3)) })
    // Without its figures, the track still tells how long it was
    XCTAssertNil(found.state)
    XCTAssertEqual(found.activeTime, 2)
  }

  func testAFolderWithoutASetupIsRemoved() throws {
    let folder = directory.appendingPathComponent("1", isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    XCTAssertTrue(RecordingStore(directory: directory).recordings().isEmpty)
  }

  // MARK: - Action button

  func testActionButtonNamesTheSports() {
    for sport in Sport.allCases {
      let title = Sport.caseDisplayRepresentations[sport]?.title
      XCTAssertEqual(title.map { String(localized: $0) }, sport.title)
    }
    XCTAssertEqual(StartRecordingIntent.suggestedWorkouts.map(\.workoutStyle), Sport.allCases)
  }
}
