import XCTest

/// Pictures of the data pages: each layout, 1 to 8 fields, and the graphic
/// fields in their large and small forms
final class DataPageLayoutTests: XCTestCase {
  func testEachLayout() {
    let app = turnThrough(pages: 8, argument: "-demoLayouts", name: "Layout")
    XCTAssertTrue(app.staticTexts["GESAMTZEIT"].exists)
  }

  func testGraphicFields() {
    _ = turnThrough(pages: 9, argument: "-demoGraphics", name: "Grafik")
  }

  private func turnThrough(pages: Int, argument: String, name: String) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-demoRecording", argument]
    app.launch()
    XCTAssertTrue(app.staticTexts["page-1"].waitForExistence(timeout: 60))
    for page in 1...pages {
      for _ in 0..<10 where !app.staticTexts["page-\(page)"].exists {
        XCUIDevice.shared.rotateDigitalCrown(delta: 0.5)
        sleep(2)
      }
      XCTAssertTrue(app.staticTexts["page-\(page)"].exists)
      sleep(1)
      let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      shot.name = "\(name) \(page)"
      shot.lifetime = .keepAlways
      add(shot)
    }
    return app
  }
}
