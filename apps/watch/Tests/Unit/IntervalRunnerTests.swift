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
}
