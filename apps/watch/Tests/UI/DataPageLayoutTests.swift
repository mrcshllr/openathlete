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
