import XCTest

@testable import OpenAthleteWatch

final class DataPageTests: XCTestCase {
  func testSingleFieldIsTheLastAndLowest() {
    for layout in PageLayout.allCases {
      let rows = DataPageGrid.rows(layout)
      XCTAssertEqual(rows.flatMap { $0 }, Array(0..<layout.rawValue), "\(layout)")
      if layout == .five || layout == .seven {
        XCTAssertEqual(rows.last, [layout.rawValue - 1])
        XCTAssertEqual(rows.filter { $0.count == 1 }.count, 1)
      }
    }
  }

  /// The user's own pages keep their single field when it moves down
  func testStoredPagesKeepTheirSingleField() throws {
    let name = "DataPageTests"
    let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
    defaults.removePersistentDomain(forName: name)
    defer { defaults.removePersistentDomain(forName: name) }

    var settings = SportSettings.defaults(for: .running)
    settings.pages = [
      DataPage([.time, .pace, .heartRate, .distance, .cadence]),
      DataPage([.pace, .heartRate, .distance, .time]),
    ]
    defaults.set(
      try JSONEncoder().encode([Sport.running.rawValue: settings]), forKey: "sportSettings.v1")

    let expected: [[DataField]] = [
      [.pace, .heartRate, .distance, .cadence, .time],
      [.pace, .heartRate, .distance, .time],
    ]
    XCTAssertEqual(
      SettingsStore(defaults: defaults).settings(for: .running).pages.map(\.fields), expected)
    // Only once: the next start reads what the first one saved
    XCTAssertEqual(
      SettingsStore(defaults: defaults).settings(for: .running).pages.map(\.fields), expected)
  }

  func testAveragesCarryTheSameSign() {
    let averages: [DataField] = [
      .averagePace, .averageSpeed, .normalizedGradedPace, .normalizedGradedPaceRolling,
      .averageHeartRate, .power3s, .averagePower, .normalizedPower, .averageCadence,
      .averageAscentSpeed, .lapPace, .lapSpeed, .lapHeartRate, .lapPower,
      .lapNormalizedGradedPace, .lapAscentSpeed, .lastLapPace, .lastLapSpeed,
      .lastLapNormalizedGradedPace, .stepAverage, .climbGrade,
    ]
    let figures = DataField.allCases.filter { !$0.isGraphic }
    for field in figures {
      let isAverage = averages.contains(field)
      XCTAssertEqual(field.title.contains("Ø"), isAverage, field.title)
      XCTAssertEqual(field.label.contains("Ø"), isAverage, field.label)
      XCTAssertEqual(field.label(ngpMinutes: 5).contains("Ø"), isAverage, field.label)
    }
    XCTAssertEqual(Set(DataField.allCases.map(\.title)).count, DataField.allCases.count)
    XCTAssertEqual(Set(figures.map(\.label)).count, figures.count)
  }

  func testFiguresFillTheirCell() {
    // Six fields on an Ultra: 26 pt before the figures followed their cell
    XCTAssertGreaterThan(FieldCell.valueSize("4:50", in: CGSize(width: 105, height: 64)), 38)
    // Never wider than the cell
    let long = FieldCell.valueSize("1:12:45", in: CGSize(width: 90, height: 64))
    XCTAssertLessThanOrEqual(long * 3.8, 84.01)
  }

  func testGraphicUnderTwoFieldsGetsTheHeight() {
    let page = DataPage([.pace, .time, .heartRateTrend])
    XCTAssertEqual(DataPageGrid.rows(page), [[0, 1], [2]])
    XCTAssertEqual(DataPageGrid.weights(page), [1, 2])
    XCTAssertEqual(DataPageGrid.rows(DataPage([.pace, .time, .distance])), [[0], [1], [2]])
  }

  func testRowsOfItsOwn() throws {
    var page = DataPage([.pace, .time, .heartRate, .altitudeProfile])
    page.rows = [PageRow(count: 3, height: .small), PageRow(count: 1, height: .large)]
    page.styles = [nil, FieldStyle(colour: "zone"), nil, nil]
    XCTAssertEqual(DataPageGrid.rows(page), [[0, 1, 2], [3]])
    XCTAssertEqual(DataPageGrid.weights(page), [1, 2.6])
    let stored = try JSONDecoder().decode(DataPage.self, from: JSONEncoder().encode(page))
    XCTAssertEqual(stored, page)
    // A new field loses the old one's look, and the rows stay
    page.set(.cadence, at: 1)
    XCTAssertNil(page.style(1))
    XCTAssertNotNil(page.rows)
    // Rows for another number of fields do not
    page.fields.append(.distance)
    page.fitRows()
    XCTAssertNil(page.rows)
  }

  /// A row height of a newer app costs the arrangement, not the page
  func testUnknownRowKeepsThePage() throws {
    let json = #"{"layout":2,"fields":["pace","time"],"rows":[{"count":2,"height":"XL"}]}"#
    let page = try JSONDecoder().decode(DataPage.self, from: Data(json.utf8))
    XCTAssertEqual(page.fields, [.pace, .time])
    XCTAssertNil(page.rows)
  }

  func testZoneScale() throws {
    let scale = try XCTUnwrap(ZoneScale([120, 140, 160, 170]))
    XCTAssertEqual(scale.count, 5)
    XCTAssertEqual([90, 120, 139, 140, 175].map(scale.index), [0, 1, 1, 2, 4])
    XCTAssertEqual(scale.position(150), 0.5, accuracy: 0.001)
    XCTAssertEqual(scale.position(60), 0, accuracy: 0.001)
    XCTAssertEqual(scale.position(220), 1, accuracy: 0.001)
    XCTAssertNil(ZoneScale([]))
  }

  /// Hours of recording must not let the graphics' history grow
  func testHistoryOfTheGraphicsStaysSmall() {
    let engine = MetricsEngine(sport: .running, profile: nil)
    for second in 1...7200 {
      engine.setBuilderDistance(Double(second) * 3)
      engine.setAltitude(500 + Double(second) / 10)
      engine.addHeartRate(150)
      engine.tick(
        now: Date(timeIntervalSince1970: Double(second)), activeTime: Double(second),
        elapsedTime: Double(second), isActive: true)
      if second % 600 == 0 { engine.newLap() }
    }
    let m = engine.snapshot
    XCTAssertEqual(m.trend.count, 60)
    XCTAssertEqual(m.pastLaps.map(\.number), [8, 9, 10, 11, 12])
    XCTAssertLessThan(m.terrain.count, 160)
    XCTAssertGreaterThan(m.terrain.count, 70)
    // The whole way, from the start to near the end
    XCTAssertEqual(m.terrain.first ?? 0, 500, accuracy: 2)
    XCTAssertEqual(m.terrain.last ?? 0, 1220, accuracy: 40)
  }
}
