import XCTest

/// Pictures of the weather during a recording: its page, the hours, the
/// route, the fields and what it tells by itself
final class WeatherPageTests: XCTestCase {
  private let app = XCUIApplication()

  private func start(_ demo: String, page: Int, _ extra: [String] = [], name: String) {
    app.launchArguments =
      ["-demoRecording", "-demoRoute", "-demoWeather", demo, "-demoPage", "\(page)"] + extra
    app.launch()
    XCTAssertTrue(app.staticTexts["page-\(page)"].waitForExistence(timeout: 60), name)
    sleep(1)
  }

  private func keep(_ name: String) {
    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }

  private func shows(_ words: String) -> Bool {
    app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
      .waitForExistence(timeout: 5)
  }

  func testWeatherPage() {
    let words = [
      "snow": "Schnee ab", "storm": "Gewitter ab etwa", "old": "vor 1:30 h",
      "gone": "Kein aktuelles Wetter", "none": "keine Verbindung",
    ]
    for (demo, text) in words.sorted(by: { $0.key < $1.key }) {
      start(demo, page: 400, name: demo)
      keep("Wetterseite \(demo)")
      XCTAssertTrue(shows(text), demo)
    }
  }

  func testHoursAndRoute() {
    for (index, name) in ["Stunden", "Route", "Warnungen"].enumerated() {
      start("storm", page: 400, ["-demoWeatherSheet", "\(index)"], name: name)
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
      sleep(2)
      keep("Wetter \(name)")
      XCTAssertTrue(shows(["Open-Meteo.com", "Gamsalm", "Sturmböen"][index]), name)
    }
  }

  func testControls() {
    for demo in ["snow", "storm"] {
      start(demo, page: 0, name: demo)
      keep("Bedienseite \(demo)")
    }
  }

  func testFields() {
    for page in 1...4 {
      start("snow", page: page, name: "\(page)")
      keep("Wetterfelder \(page)")
    }
  }

  func testNotices() {
    for demo in ["snow", "storm"] {
      start(demo, page: 1, ["-demoWeatherNotice"], name: demo)
      keep("Wetterhinweis \(demo)")
      XCTAssertTrue(shows(demo == "snow" ? "Schnee" : "DWD-Warnung"), demo)
    }
  }
}
