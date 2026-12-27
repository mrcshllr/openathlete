import XCTest

/// Pictures of the data pages: each layout, 1 to 8 fields, and the graphic
/// fields in their large and small forms
final class DataPageLayoutTests: XCTestCase {
  func testEachLayout() {
    picture(pages: 8, argument: "-demoLayouts", name: "Layout")
  }

  func testGraphicFields() {
    picture(pages: 9, argument: "-demoGraphics", name: "Grafik")
  }

  /// The map keeps its size under 1 to 6 values
  func testMapValues() {
    let app = XCUIApplication()
    var heights: Set<Int> = []
    for count in 1...6 {
      app.launchArguments = ["-demoRecording", "-demoPage", "200", "-demoMapFields", "\(count)"]
      app.launch()
      let map = app.buttons["Karte verschieben"]
      XCTAssertTrue(map.waitForExistence(timeout: 60), "\(count)")
      heights.insert(Int(map.frame.height.rounded()))
      sleep(4)
      let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      shot.name = "Karte mit \(count)"
      shot.lifetime = .keepAlways
      add(shot)
    }
    XCTAssertEqual(heights.count, 1, "\(heights)")
  }

  /// A step on target, the recovery after it, and the list of all steps
  func testIntervalPage() {
    let app = XCUIApplication()
    for (name, extra) in [("Belastung", []), ("Erholung", ["-demoRest"])] {
      app.launchArguments = ["-demoRecording", "-demoInterval", "-demoPage", "100"] + extra
      app.launch()
      XCTAssertTrue(app.staticTexts["page-100"].waitForExistence(timeout: 60), name)
      sleep(1)
      keep("Intervall \(name)")
    }
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    sleep(2)
    keep("Intervall alle Schritte")
  }

  private func keep(_ name: String) {
    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }

  /// Started on each page: turning the crown through them all is slow, and
  /// MapPageTests already covers it
  private func picture(pages: Int, argument: String, name: String) {
    let app = XCUIApplication()
    for page in 1...pages {
      app.launchArguments = ["-demoRecording", argument, "-demoPage", "\(page)"]
      app.launch()
      XCTAssertTrue(app.staticTexts["page-\(page)"].waitForExistence(timeout: 60), "\(page)")
      sleep(1)
      let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      shot.name = "\(name) \(page)"
      shot.lifetime = .keepAlways
      add(shot)
    }
  }
}
