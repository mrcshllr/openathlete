import XCTest

@testable import OpenAthleteWatch

final class WorkoutFileTests: XCTestCase {
  private let start = Date(timeIntervalSince1970: 1_800_000_000)
  private func at(_ seconds: Double) -> Date { start.addingTimeInterval(seconds) }

  /// Ten minutes with a point every 10 s, 30 m each
  private func file(laps: [Double] = []) -> WorkoutFile {
    var file = WorkoutFile(start: start, end: at(600), tcxSport: "Running")
    file.lapStarts = laps.map(at)
    file.route = (0...60).map {
      .init(time: at(Double($0) * 10), latitude: 47.4 + Double($0) * 0.00027, longitude: 11, altitude: 700)
    }
    file.heartRate = (0...60).map {
      .init(start: at(Double($0) * 10), end: at(Double($0) * 10), value: 140)
    }
    file.distance = (0..<60).map {
      .init(start: at(Double($0) * 10), end: at(Double($0 + 1) * 10), value: 30)
    }
    return file
  }

  private func values(_ tag: String, in tcx: String, of parent: String) -> [String] {
    tcx.components(separatedBy: "<\(parent)").dropFirst().compactMap {
      $0.components(separatedBy: "<\(tag)>").dropFirst().first?
        .components(separatedBy: "</\(tag)>").first
    }
  }

  func testWritesEachLapWithItsTimeAndDistance() {
    let tcx = file(laps: [0, 120, 300]).tcx()
    XCTAssertEqual(values("TotalTimeSeconds", in: tcx, of: "Lap "), ["120.0", "180.0", "300.0"])
    XCTAssertEqual(values("DistanceMeters", in: tcx, of: "Lap "), ["360.0", "540.0", "900.0"])
    XCTAssertEqual(tcx.components(separatedBy: "<Trackpoint>").count - 1, 61)
  }

  func testAWorkoutWithoutLapsIsOneLap() {
    XCTAssertEqual(file().laps, [DateInterval(start: start, end: at(600))])
  }

  func testLapsLeaveNoGapAndNoSplinter() {
    let laps = file(laps: [0.2, 300, 300.4, 599.8]).laps
    XCTAssertEqual(
      laps, [DateInterval(start: start, end: at(300)), DateInterval(start: at(300), end: at(600))])
  }

  func testAPauseCountsInNoLap() {
    var file = file(laps: [0, 300])
    file.pauses = [DateInterval(start: at(250), end: at(360))]
    XCTAssertEqual(
      values("TotalTimeSeconds", in: file.tcx(), of: "Lap "), ["250.0", "240.0"])
  }

  func testAValueIsNotHeldForever() {
    var file = file()
    file.heartRate = [.init(start: start, end: start, value: 140)]
    XCTAssertEqual(file.tcx().components(separatedBy: "<HeartRateBpm>").count - 1, 7)
  }

  func testThinsOutALongTrack() {
    var file = file()
    file.end = at(120_000)
    file.route = (0..<120_000).map {
      .init(time: at(Double($0)), latitude: 47, longitude: 11, altitude: nil)
    }
    XCTAssertEqual(file.tcx().components(separatedBy: "<Trackpoint>").count - 1, 40_000)
  }

  func testPrefersTheAthletesSensors() {
    let watch = WorkoutFile.Sample(start: at(0), end: at(10), value: 30)
    let pod = WorkoutFile.Sample(start: at(1), end: at(9), value: 28, isSensor: true)
    let later = WorkoutFile.Sample(start: at(60), end: at(70), value: 31)
    XCTAssertEqual(WorkoutFile.preferringSensors([watch, pod, later]), [pod, later])
  }

  func testWithoutSeriesThereIsNothingToSend() {
    XCTAssertFalse(WorkoutFile(start: start, end: at(600), tcxSport: "Other").hasPoints)
    XCTAssertTrue(file().hasPoints)
  }
}
