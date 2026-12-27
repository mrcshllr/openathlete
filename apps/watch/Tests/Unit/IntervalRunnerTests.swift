import XCTest

@testable import OpenAthleteWatch

final class IntervalRunnerTests: XCTestCase {
  private func runner(seconds: [Double]) -> IntervalRunner {
    let steps = seconds.enumerated().map { index, value in
      PlannedStep.step(
        PlannedStep.Step(
          stepOrder: index + 1, intensity: "ACTIVE", description: "", durationType: "TIME",
          durationValue: value, targetType: "HEART_RATE", targetValueLow: 140,
          targetValueHigh: 160))
    }
    let session = PlannedSession(
      eventId: 1, name: "Test", sport: "RUNNING", description: "", steps: steps)
    return IntervalRunner(session: session, profile: nil)
  }

  private func run(_ runner: IntervalRunner, seconds: Int) {
    let metrics = MetricsEngine(sport: .running, profile: nil)
    metrics.addHeartRate(150)
    runner.begin(activeTime: 0, distance: 0, calories: 0)
    for t in 1...seconds { _ = runner.tick(activeTime: Double(t), metrics: metrics) }
  }

  func testStepRunningAtTheEndCounts() {
    let runner = runner(seconds: [60, 120])
    run(runner, seconds: 100)
    runner.end(activeTime: 100)
    XCTAssertEqual(runner.results.map(\.duration), [60, 40])
    XCTAssertEqual(runner.results.last?.average ?? 0, 150, accuracy: 0.1)
    XCTAssertEqual(runner.results.last?.inTarget, 1)
  }

  func testFinishedSessionGetsNoFurtherResult() {
    let runner = runner(seconds: [60])
    run(runner, seconds: 90)
    runner.end(activeTime: 90)
    XCTAssertEqual(runner.results.count, 1)
  }

  func testAStepLeftByMistakeGoesOn() {
    let runner = runner(seconds: [60, 120])
    let metrics = MetricsEngine(sport: .running, profile: nil)
    metrics.addHeartRate(150)
    run(runner, seconds: 20)
    XCTAssertFalse(runner.canGoBack)
    runner.advance(activeTime: 20, metrics: metrics)
    XCTAssertEqual(runner.index, 1)
    XCTAssertTrue(runner.back(activeTime: 24, metrics: metrics))
    XCTAssertEqual(runner.index, 0)
    XCTAssertTrue(runner.results.isEmpty)
    XCTAssertFalse(runner.canGoBack)
    // It ends when it would have, a minute after its start
    XCTAssertEqual(runner.status(activeTime: 24, metrics: metrics)?.remainingText, "0:36")
    XCTAssertEqual(runner.tick(activeTime: 60, metrics: metrics), .advanced)
    XCTAssertEqual(runner.results.map(\.duration), [60])
  }

  func testAStepDoneStartsAnew() {
    let runner = runner(seconds: [60, 120])
    let metrics = MetricsEngine(sport: .running, profile: nil)
    run(runner, seconds: 63)
    XCTAssertEqual(runner.index, 1)
    XCTAssertTrue(runner.back(activeTime: 63, metrics: metrics))
    XCTAssertEqual(runner.status(activeTime: 63, metrics: metrics)?.remainingText, "1:00")
    // The first round was run, and counts
    XCTAssertEqual(runner.results.map(\.duration), [60])
  }

  func testJumpsToAnyStepAndBack() {
    let runner = runner(seconds: [60, 120, 180])
    let metrics = MetricsEngine(sport: .running, profile: nil)
    run(runner, seconds: 10)
    XCTAssertFalse(runner.jump(to: 0, activeTime: 10, metrics: metrics))
    XCTAssertFalse(runner.jump(to: 3, activeTime: 10, metrics: metrics))
    XCTAssertTrue(runner.jump(to: 2, activeTime: 10, metrics: metrics))
    XCTAssertEqual(runner.status(activeTime: 10, metrics: metrics)?.remainingText, "3:00")
    XCTAssertEqual(runner.tick(activeTime: 190, metrics: metrics), .finished)
    // One more, once all are done
    XCTAssertTrue(runner.jump(to: 1, activeTime: 200, metrics: metrics))
    XCTAssertFalse(runner.finished)
    XCTAssertEqual(runner.index, 1)
  }

  func testPlaceOnTheTargetBar() {
    let target = StepTarget(kind: .power, low: 300, high: 320)
    XCTAssertEqual(target.position(300), 0.3, accuracy: 0.001)
    XCTAssertEqual(target.position(310), 0.5, accuracy: 0.001)
    XCTAssertEqual(target.position(320), 0.7, accuracy: 0.001)
    XCTAssertEqual(target.position(0), 0, accuracy: 0.001)
    XCTAssertEqual(target.position(900), 1, accuracy: 0.001)
    XCTAssertEqual(StepTarget(kind: .power, low: 300, high: 300).position(300), 0.5)
  }

  /// The measure of the step under its own name, and the average of the lap
  func testFieldsFollowTheTarget() {
    var m = MetricsSnapshot.preview
    m.lap.averagePower = 310
    let value = DataField.stepValue.value(m, interval: .preview)
    XCTAssertEqual([value.text, value.unit, value.label], ["312", "", "WATT Ø 3S"])
    XCTAssertEqual(value.status, .inRange)
    let average = DataField.stepAverage.value(m, interval: .preview)
    XCTAssertEqual([average.text, average.label], ["310", "R-WATT Ø"])
    XCTAssertEqual(DataField.stepNumber.value(m, interval: .preview).text, "2/6")
    // Without a session, the pace
    XCTAssertEqual(DataField.stepValue.value(m, interval: nil).label, "PACE")
  }

  func testSessionProfile() {
    let steps = RunStep.flatten(PlannedSession.preview.steps, profile: nil)
    let bars = SessionProfile.bars(steps, sport: .running)
    XCTAssertEqual(bars.count, 26)
    XCTAssertEqual(bars.reduce(0) { $0 + $1.seconds }, 4500)
    XCTAssertGreaterThan(bars[1].height, bars[2].height + 0.3)
    XCTAssertEqual(bars.map(\.height).max() ?? 0, bars[3].height)
    XCTAssertTrue(bars.allSatisfy { $0.height > 0.1 && $0.height <= 1 })
  }

  /// Three days without network: the week ahead still knows the day's session
  func testSessionsOfTheDaysAhead() throws {
    func session(_ id: Int, _ date: String) -> String {
      #"{"eventId":\#(id),"date":"\#(date)","name":"S","sport":"RUNNING","description":"","steps":[]}"#
    }
    let zones = #""metrics":{},"zones":{"HEARTRATE":[],"POWER":[],"PACE":[]}"#
    let json = """
      {"sessions":[\(session(1, "2026-12-28"))],
       "upcoming":[\(session(2, "2026-12-30")),\(session(3, "2027-01-01"))],\(zones)}
      """
    let today = try JSONDecoder().decode(TodayResponse.self, from: Data(json.utf8))
    let fetched = "2026-12-28"
    XCTAssertEqual(today.sessions(on: "2026-12-28", fetched: fetched).map(\.eventId), [1])
    XCTAssertEqual(today.sessions(on: "2026-12-29", fetched: fetched).map(\.eventId), [])
    XCTAssertEqual(today.sessions(on: "2026-12-30", fetched: fetched).map(\.eventId), [2])
    XCTAssertEqual(today.sessions(after: "2026-12-30").map(\.eventId), [3])

    // A server older than the week ahead
    let older = try JSONDecoder().decode(
      TodayResponse.self, from: Data("{\"sessions\":[],\(zones)}".utf8))
    XCTAssertEqual(older.sessions(after: fetched), [])
  }
}
