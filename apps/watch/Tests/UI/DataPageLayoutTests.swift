import XCTest

/// A picture of the data page in each layout, 3 to 8 fields
final class DataPageLayoutTests: XCTestCase {
  func testEachLayout() {
    let app = XCUIApplication()
    app.launchArguments = ["-demoRecording", "-demoLayouts"]
    app.launch()
    XCTAssertTrue(app.staticTexts["page-1"].waitForExistence(timeout: 60))
    for page in 1...6 {
      for _ in 0..<10 where !app.staticTexts["page-\(page)"].exists {
        XCUIDevice.shared.rotateDigitalCrown(delta: 0.5)
        sleep(2)
      }
      XCTAssertTrue(app.staticTexts["page-\(page)"].exists)
      sleep(1)
      let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      shot.name = "Layout \(page + 2) Felder"
      shot.lifetime = .keepAlways
      add(shot)
    }
    XCTAssertTrue(app.staticTexts["GESAMTZEIT"].exists)
  }
}
