import XCTest

/// The Digital Crown turns the recording's pages, also away from the map
final class CrownTests: XCTestCase {
  func testCrownLeavesTheMapAgain() {
    let app = XCUIApplication()
    app.launchArguments = ["-demoRecording"]
    app.launch()
    XCTAssertTrue(app.staticTexts["page-1"].waitForExistence(timeout: 60))
    keep("1 Datenseite")

    // Half a rotation moves a page and lets it spring back
    turn("to the map", by: 1) { app.staticTexts["page-200"].exists }
    // Time for the tiles of the simulator's network
    sleep(8)
    keep("2 Karte")

    // A tap zooms; the crown must still belong to the pages after it
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)).tap()
    sleep(4)
    keep("3 Karte nach Antippen")
    XCTAssertTrue(app.staticTexts["page-200"].exists)

    turn("away from the map", by: -1) { !app.staticTexts["page-200"].exists }
    keep("4 Zurück auf den Daten")
    turn("to the first pages", by: -1) {
      app.staticTexts["page-1"].exists || app.staticTexts["page-0"].exists
    }
  }

  private func turn(_ goal: String, by delta: CGFloat, until reached: () -> Bool) {
    for _ in 0..<20 {
      if reached() { return }
      XCUIDevice.shared.rotateDigitalCrown(delta: delta)
      sleep(2)
    }
    if reached() { return }
    keep("Nicht erreicht: \(goal)")
    XCTFail("The crown did not turn \(goal)")
  }

  private func keep(_ name: String) {
    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }
}
