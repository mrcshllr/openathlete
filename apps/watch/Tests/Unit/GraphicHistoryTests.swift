import XCTest

@testable import OpenAthleteWatch

final class GraphicHistoryTests: XCTestCase {
  /// A steady run at 4 m/s, with a lap after 1000 s and a faster one then
  private func record(_ seconds: Int, watts: (Int) -> Double? = { _ in nil }) -> GraphicHistory {
    var recorder = GraphicRecorder()
    var distance = 0.0
    var lapStart = (time: 0, distance: 0.0)
    for second in 1...seconds {
      let speed = second > 1000 ? 5.0 : 4.0
      distance += speed
      recorder.add(
        TrendPoint(heartRate: second > 1000 ? 160 : 140, speed: speed), watts: watts(second),
        seconds: 1, activeTime: Double(second), distance: distance, ascent: Double(second) / 6,
        lapTime: Double(second - lapStart.time), lapDistance: distance - lapStart.distance)
      if second == 1000 {
        recorder.newLap(distance: distance, time: 1000)
        lapStart = (second, distance)
      }
    }
    return recorder.history
  }

  func testKilometersAndClimbRates() {
    let history = record(1400)
    XCTAssertEqual(history.kilometerCount, 6)
    XCTAssertEqual(history.kilometers, [250, 250, 250, 250, 200, 200])
    XCTAssertEqual(history.climbRates.count, GraphicHistory.shownMinutes)
    // 10 m a minute are 600 m an hour
    for rate in history.climbRates { XCTAssertEqual(rate, 600, accuracy: 0.1) }
  }

  func testAgainstTheLastLap() throws {
    let history = record(1300)
    XCTAssertEqual(try XCTUnwrap(history.lastLapDistance), 1200, accuracy: 21)
    XCTAssertNil(record(500).lastLapDistance)
  }

  func testBestPower() throws {
    // 5 s at 600 W in 400 s at 200 W
    let best = record(400) { (100..<105).contains($0) ? 600 : 200 }.bestPower
    XCTAssertEqual(try XCTUnwrap(best[0]), 600, accuracy: 0.01)
    XCTAssertEqual(try XCTUnwrap(best[1]), 200 + 400 * 5 / 60, accuracy: 0.01)
    XCTAssertEqual(try XCTUnwrap(best[2]), 200 + 400 * 5 / 300, accuracy: 0.01)
    XCTAssertNil(best[3])
  }

  /// However long the recording, the lists stay short
  func testListsStayShort() {
    let history = record(20_000)
    XCTAssertEqual(history.minute.count, 60)
    XCTAssertEqual(history.hour.count, 240)
    XCTAssertLessThan(history.whole.count, 160)
    XCTAssertGreaterThan(history.whole.count, 60)
    XCTAssertEqual(history.kilometers.count, GraphicHistory.shownKilometers)
  }

  func testDecoupling() throws {
    XCTAssertNil(record(300).decoupling)
    // The same pace a heartbeat but for the second half's: 4/140 and 5/160
    let share = try XCTUnwrap(record(2000).decoupling)
    XCTAssertEqual(share, (1 - (5.0 / 160) / (4.0 / 140)) * 100, accuracy: 1)
  }

  func testTargetBand() {
    let band = TargetBand(low: 170, high: 180)
    XCTAssertEqual(band.position(175), 0.5, accuracy: 0.001)
    XCTAssertEqual(band.position(100), 0)
    XCTAssertEqual(band.ends.low, 155)
    XCTAssertEqual(band.status(181), .above)
  }

  func testGoals() {
    var snapshot = MetricsSnapshot.preview
    snapshot.distance = 6000
    let goals = RecordingGoals(distance: 12_000, time: nil, ascent: 0)
    XCTAssertEqual(goals.parts(snapshot).map { $0.done / $0.goal }, [0.5])
    XCTAssertTrue(RecordingGoals().isEmpty)
  }
}
