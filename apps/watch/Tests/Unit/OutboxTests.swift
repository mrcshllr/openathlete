import XCTest

@testable import OpenAthleteWatch

final class OutboxTests: XCTestCase {
  private var directory: URL!

  override func setUp() {
    directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
  }

  override func tearDown() { try? FileManager.default.removeItem(at: directory) }

  private func workout(daysAgo: Double = 0, name: String = "Trailrunning am Morgen") -> OutgoingWorkout {
    OutgoingWorkout(
      id: UUID(), start: Date().addingTimeInterval(-daysAgo * 86400), sport: "TRAIL_RUNNING",
      name: name)
  }

  func testWaitsThroughARestartUntilTheServerHasIt() {
    let workout = workout()
    Outbox(directory: directory).add(workout)
    let outbox = Outbox(directory: directory)
    XCTAssertEqual(outbox.waiting.map(\.id), [workout.id])
    outbox.answer(0, to: workout.id)
    outbox.answer(503, to: workout.id)
    outbox.answer(404, to: workout.id)
    XCTAssertEqual(Outbox(directory: directory).waiting.count, 1)
    outbox.answer(201, to: workout.id)
    XCTAssertTrue(outbox.waiting.isEmpty)
    XCTAssertTrue(Outbox(directory: directory).waiting.isEmpty)
  }

  func testGivesUpOnAFileTheServerCannotReadAndAfterTwoWeeks() {
    let outbox = Outbox(directory: directory)
    let refused = workout()
    outbox.add(refused)
    outbox.answer(400, to: refused.id)
    XCTAssertTrue(outbox.waiting.isEmpty)
    XCTAssertTrue(outbox.wasRefused)
    outbox.add(workout(daysAgo: 15))
    XCTAssertTrue(Outbox(directory: directory).waiting.isEmpty)
  }

  func testTheFormHoldsTheFileAndWhatTheServerAsksFor() {
    let workout = workout(name: String(repeating: "ä", count: 120))
    let form = String(decoding: workout.form(tcx: "<tcx/>"), as: UTF8.self)
    XCTAssertTrue(form.contains("name=\"sport\"\r\n\r\nTRAIL_RUNNING\r\n"))
    XCTAssertTrue(form.contains("name=\"workoutId\"\r\n\r\n\(workout.id.uuidString.lowercased())\r\n"))
    XCTAssertTrue(form.contains("name=\"name\"\r\n\r\n\(String(repeating: "ä", count: 100))\r\n"))
    XCTAssertTrue(form.contains("filename=\"workout.tcx\""))
    XCTAssertTrue(form.hasSuffix("\r\n\r\n<tcx/>\r\n--\(OutgoingWorkout.boundary)--\r\n"))
  }
}
