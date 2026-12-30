import XCTest

@testable import OpenAthleteWatch

final class AvalancheTests: XCTestCase {
  private var calendar: Calendar = {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(identifier: "Europe/Berlin")!
    return calendar
  }()

  private func date(_ text: String) -> Date { ISO8601DateFormatter().date(from: text)! }

  /// One for a day in December 2026, valid from 17:00 on the day before
  private func bulletin(
    _ day: Int, problems: String = "[]", id: String = "", published: String = "16:00"
  ) -> String {
    """
    {"id":"\(id)\(day)","regionIds":["DE-BY-30"],
     "publishedAt":"2026-12-\(day - 1)T\(published):00.000Z",
     "validFrom":"2026-12-\(day - 1)T16:00:00.000Z","validTo":"2026-12-\(day)T16:00:00.000Z",
     "source":{"name":"Lawinenwarndienst Bayern","website":"https://example.org","license":null},
     "dangerRatings":[{"level":2,"lower":"1800","upper":null,"period":"all_day"},
       {"level":1,"lower":null,"upper":"1800","period":"all_day"}],
     "problems":\(problems),"highlights":"","activity":"","snowpack":"","tendency":""}
    """
  }

  /// The region covers 11° to 11.5° east, 47.3° to 47.6° north
  private func report(_ bulletins: [String]) throws -> AvalancheReport {
    let json = """
      {"regions":[{"id":"DE-BY-30","name":"Werdenfelser Alpen","rings":[[[11,47.3],[11.5,47.3],
        [11.5,47.6],[11,47.6],[11,47.3]]]}],
       "bulletins":[\(bulletins.joined(separator: ","))],"incomplete":false}
      """
    return try AvalancheReport.read(Data(json.utf8))
  }

  private func state(_ report: AvalancheReport, _ time: String) -> (id: String?, days: Int?) {
    switch report.state(of: "DE-BY-30", at: date(time), calendar: calendar) {
    case .valid(let bulletin): return (bulletin.id, nil)
    case .old(let bulletin, let days): return (bulletin.id, days)
    case .none: return (nil, nil)
    }
  }

  func testShowsAValidBulletinElseOneOfTwoDaysAtMost() throws {
    let report = try report([bulletin(26), bulletin(28), bulletin(27)])
    // Valid until 17:00 on its day
    XCTAssertTrue(state(report, "2026-12-28T15:59:59Z") == ("28", nil))
    XCTAssertTrue(state(report, "2026-12-27T16:00:00Z") == ("28", nil))
    XCTAssertTrue(state(report, "2026-12-27T15:59:59Z") == ("27", nil))
    // Over: of today, of yesterday, of the day before yesterday until midnight
    XCTAssertTrue(state(report, "2026-12-28T16:00:00Z") == ("28", 0))
    XCTAssertTrue(state(report, "2026-12-28T23:30:00Z") == ("28", 1))
    XCTAssertTrue(state(report, "2026-12-30T22:59:00Z") == ("28", 2))
    XCTAssertTrue(state(report, "2026-12-30T23:01:00Z") == (nil, nil))
    XCTAssertTrue(state(report, "2027-01-15T12:00:00Z") == (nil, nil))
    // Not yet valid, and none for that region
    XCTAssertTrue(state(report, "2026-12-24T12:00:00Z") == (nil, nil))
    XCTAssertEqual(report.state(of: "AT-07-03", at: date("2026-12-28T12:00:00Z")), .none)
    XCTAssertEqual(report.bulletins(of: "DE-BY-30").map(\.id), ["28", "27", "26"])
    XCTAssertEqual(report.bulletins[0].level, 2)
  }

  func testACorrectedBulletinReplacesTheFirst() throws {
    let report = try report([
      bulletin(28), bulletin(28, id: "neu", published: "20:15"),
    ])
    XCTAssertTrue(state(report, "2026-12-28T10:00:00Z") == ("neu28", nil))
    XCTAssertTrue(state(report, "2026-12-29T10:00:00Z") == ("neu28", 1))
  }

  func testRefusesABulletinWithoutItsTime() {
    XCTAssertThrowsError(
      try report([bulletin(28).replacingOccurrences(of: "2026-12-28T16:00:00.000Z", with: "")]))
  }

  /// A cone: each side of the picture falls to another aspect
  private func cone(side: Int = 32, top: Double = 2200, rise: Double = 10) throws -> HeightGrid {
    var pixels: [UInt8] = []
    let middle = Double(side - 1) / 2
    for y in 0..<side {
      for x in 0..<side {
        let height = top - hypot(Double(x) - middle, Double(y) - middle) * rise
        let value = Int(((height + 32768) * 256).rounded())
        pixels += [UInt8(value >> 16 & 0xff), UInt8(value >> 8 & 0xff), UInt8(value & 0xff)]
      }
    }
    return try XCTUnwrap(
      HeightGrid(side: side, pixels: pixels, bytesPerRow: side * 3, bytesPerPixel: 3, order: [0, 1, 2]))
  }

  private enum Look { case nothing, pale, red, grey }

  /// How the slope looks towards an aspect, half way down the cone
  private func looks(
    _ report: AvalancheReport, at time: String, top: Double = 2200, longitude: Double = 11.2
  ) throws -> [Look] {
    let layer = AvalancheLayer(report, at: date(time), calendar: calendar)
    let latitude = 47.45 * Double.pi / 180
    let corner = SIMD2(
      (longitude + 180) / 360, (1 - log(tan(latitude) + 1 / cos(latitude)) / .pi) / 2)
    let picture = layer.picture(
      try cone(top: top), column: 0, row: 0, side: 32, metres: 13, pixels: 96, corner: corner,
      extent: 0.00001)
    return (0..<8).map { sector in
      let angle = Double(sector) * .pi / 4
      let (x, y) = (Int(48 + 30 * sin(angle)), Int(48 - 30 * cos(angle)))
      let pixel = Array(picture[(y * 96 + x) * 4..<(y * 96 + x) * 4 + 4])
      if pixel[3] == 0 { return .nothing }
      if Int(pixel[0]) > 3 * Int(pixel[1]) { return .red }
      return pixel[2] >= pixel[0] ? .grey : .pale
    }
  }

  func testHatchesWhatTheBulletinNames() throws {
    let problems = """
      [{"kind":"wind_slab","aspects":["NW","N","NE"],"lower":"1800","upper":null,"period":"all_day"},
       {"kind":"persistent_weak_layers","aspects":["E"],"lower":"treeline","upper":"2500","period":"later"}]
      """
    let report = try report([bulletin(28, problems: problems)])
    let day = "2026-12-28T10:00:00Z"
    XCTAssertEqual(
      try looks(report, at: day), [.red, .red, .red, .pale, .pale, .pale, .pale, .red])
    // Under 1800 m only the one from the tree line up
    XCTAssertEqual(
      try looks(report, at: day, top: 1800), [.pale, .pale, .red, .pale, .pale, .pale, .pale, .pale])
    XCTAssertEqual(Set(try looks(report, at: day, top: 1500)), [.pale])
    // Over, but not too old: in grey
    XCTAssertEqual(
      try looks(report, at: "2026-12-30T10:00:00Z"),
      [.grey, .grey, .grey, .pale, .pale, .pale, .pale, .grey])
    // Too old, or beside the region: nothing at all
    XCTAssertEqual(Set(try looks(report, at: "2026-12-31T10:00:00Z")), [.nothing])
    XCTAssertEqual(Set(try looks(report, at: day, longitude: 11.7)), [.nothing])
  }

  func testAProblemWithoutAspectsIsEverywhere() throws {
    let gliding = #"[{"kind":"gliding_snow","aspects":[],"lower":null,"upper":null,"period":"all_day"}]"#
    XCTAssertEqual(
      Set(try looks(report([bulletin(28, problems: gliding)]), at: "2026-12-28T10:00:00Z")), [.red])
    let none = gliding.replacingOccurrences(of: "gliding_snow", with: "no_distinct_avalanche_problem")
    XCTAssertEqual(
      Set(try looks(report([bulletin(28, problems: none)]), at: "2026-12-28T10:00:00Z")), [.pale])
  }

  func testKnowsTheRegionOfAPlace() throws {
    let layer = AvalancheLayer(try report([]), at: date("2026-12-28T10:00:00Z"))
    func world(_ longitude: Double, _ latitude: Double) -> SIMD2<Double> {
      let radians = latitude * .pi / 180
      return SIMD2((longitude + 180) / 360, (1 - log(tan(radians) + 1 / cos(radians)) / .pi) / 2)
    }
    XCTAssertEqual(layer.part(at: world(11.1, 47.4))?.regionId, "DE-BY-30")
    XCTAssertEqual(layer.part(at: world(11.1, 47.4))?.state, AvalancheState.none)
    XCTAssertNil(layer.part(at: world(11.6, 47.4)))
  }
}
