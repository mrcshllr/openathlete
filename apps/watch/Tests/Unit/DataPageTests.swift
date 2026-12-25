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
      .lastLapNormalizedGradedPace,
    ]
    for field in DataField.allCases {
      let isAverage = averages.contains(field)
      XCTAssertEqual(field.title.contains("Ø"), isAverage, field.title)
      XCTAssertEqual(field.label.contains("Ø"), isAverage, field.label)
      XCTAssertEqual(field.label(ngpMinutes: 5).contains("Ø"), isAverage, field.label)
    }
    XCTAssertEqual(Set(DataField.allCases.map(\.title)).count, DataField.allCases.count)
    XCTAssertEqual(Set(DataField.allCases.map(\.label)).count, DataField.allCases.count)
  }

  func testFiguresFillTheirCell() {
    // Six fields on an Ultra: 26 pt before the figures followed their cell
    XCTAssertGreaterThan(FieldCell.valueSize("4:50", in: CGSize(width: 105, height: 64)), 38)
    // Never wider than the cell
    let long = FieldCell.valueSize("1:12:45", in: CGSize(width: 90, height: 64))
    XCTAssertLessThanOrEqual(long * 3.8, 84.01)
  }
}
